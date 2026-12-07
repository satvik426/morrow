import { allNotes, putMany, type Note } from './db';

const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
export const configured = !!(URL_ && KEY);

interface Session { access: string; refresh: string; exp: number }
const SK = 'morrow.session', CK = 'morrow.cursor', PK = 'morrow.pushed';
let session: Session | null = JSON.parse(localStorage.getItem(SK) || 'null');

const setSession = (s: Session | null) => {
  session = s;
  s ? localStorage.setItem(SK, JSON.stringify(s)) : localStorage.removeItem(SK);
};
export const signedIn = () => !!session;

export function captureAuthRedirect() {
  if (!location.hash.includes('access_token=')) return false;
  const p = new URLSearchParams(location.hash.slice(1));
  setSession({ access: p.get('access_token')!, refresh: p.get('refresh_token')!, exp: Date.now() + Number(p.get('expires_in') || 3600) * 1000 });
  history.replaceState(null, '', location.pathname + location.search);
  return true;
}

const authPost = (path: string, body: object) =>
  fetch(`${URL_}/auth/v1/${path}`, { method: 'POST', headers: { apikey: KEY!, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export async function sendMagicLink(email: string) {
  const r = await authPost(`otp?redirect_to=${encodeURIComponent(location.origin + location.pathname)}`, { email, create_user: true });
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).msg || `Could not send link (${r.status})`);
}

export function signOut() {
  setSession(null);
  localStorage.removeItem(CK);
  localStorage.removeItem(PK);
}

async function token() {
  if (!session) throw new Error('Not signed in');
  if (Date.now() > session.exp - 60_000) {
    const r = await authPost('token?grant_type=refresh_token', { refresh_token: session.refresh });
    if (!r.ok) {
      setSession(null);
      throw new Error('Session expired. Sign in again.');
    }
    const j = await r.json();
    setSession({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + j.expires_in * 1000 });
  }
  return session!.access;
}

async function rest(path: string, init: RequestInit = {}) {
  const r = await fetch(`${URL_}/rest/v1/${path}`, {
    ...init,
    headers: { apikey: KEY!, Authorization: `Bearer ${await token()}`, 'Content-Type': 'application/json', ...init.headers },
  });
  if (!r.ok) throw new Error(`Sync failed (${r.status})`);
  return r;
}

let running: Promise<boolean> | null = null;
export const sync = () => (running ??= run().finally(() => (running = null)));

async function run() {
  const start = Date.now();
  const pushed = Number(localStorage.getItem(PK) || 0);
  let cursor = localStorage.getItem(CK) || '1970-01-01T00:00:00Z';
  const remote: Note[] = [];
  for (;;) {
    const rows: { data: Note; synced_at: string }[] = await (
      await rest(`notes?select=data,synced_at&synced_at=gt.${encodeURIComponent(cursor)}&order=synced_at&limit=1000`)
    ).json();
    remote.push(...rows.map(r => r.data));
    if (rows.length) cursor = rows[rows.length - 1].synced_at;
    if (rows.length < 1000) break;
  }
  const local = new Map((await allNotes()).map(n => [n.id, n]));
  const incoming = remote.filter(n => (local.get(n.id)?.updatedAt ?? -1) < n.updatedAt);
  if (incoming.length) await putMany(incoming);
  const fresh = new Set(incoming.map(n => n.id));
  const outgoing = [...local.values()].filter(n => n.updatedAt > pushed && !fresh.has(n.id));
  if (outgoing.length)
    await rest('notes?on_conflict=id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(outgoing.map(n => ({ id: n.id, data: n, updated_at: n.updatedAt }))),
    });
  localStorage.setItem(CK, cursor);
  localStorage.setItem(PK, String(start));
  return incoming.length > 0;
}
