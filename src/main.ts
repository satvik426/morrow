import './style.css';
import '@fontsource/instrument-serif/latin-400.css';
import '@fontsource/instrument-serif/latin-400-italic.css';
import { allNotes, putNote, putMany, getMedia, putMedia, dayKey, dayDate, addDays, type Note, type Tag } from './db';
import { settings, saveSettings, applySettings } from './settings';
import { canRecord, startRecording, compressImage, hydrate, imgTag, voiceHTML, togglePlay, stopPlayback, setTemp, adoptTemp, clearTemp, fmt } from './media';
import { enhance, refreshSelects } from './select';
import * as sync from './sync';

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector(s) as T;
const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const TAGS: { id: string; label: string }[] = [
  { id: 'idea', label: 'Idea' },
  { id: 'insight', label: 'Insight' },
  { id: 'worry', label: 'Worry' },
  { id: 'task', label: 'Task for tomorrow' },
  { id: 'habit', label: 'Habit' },
];
const CAP_TAGS = TAGS.map(t => (t.id === 'task' ? { ...t, label: 'To do' } : t));
const FILTERS =[{ id: '', label: 'All' }, ...TAGS, { id: 'voice', label: 'Voice' }, { id: 'image', label: 'Photos' }];
const tagLabel = (t: string | null) => TAGS.find(x => x.id === t)?.label ?? '';
const today = () => dayKey();
const time = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const speed = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--speed')) || 0;
const buzz = (ms = 8) => navigator.vibrate?.(ms);
const native = !!(window as any).Capacitor?.isNativePlatform?.();
const desktop = !!(window as any).morrowDesktop;
const touch = matchMedia('(pointer: coarse)').matches;
if (desktop) {
  document.documentElement.classList.add('desktop');
  document.body.insertAdjacentHTML('afterbegin', '<div class="titlebar" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="14" r="4"/><path d="M3 18h18M12 4v3"/></svg>Morrow</div>');
}
const title = (n: Note) => n.text || (n.kind === 'voice' ? 'Voice note' : n.kind === 'image' ? 'Photo' : '');

let notes: Note[] = [];
const live = () => notes.filter(n => !n.deleted);

function dayLabel(d: string) {
  if (d === today()) return 'Today';
  if (d === addDays(today(), 1)) return 'Tomorrow';
  if (d === addDays(today(), -1)) return 'Yesterday';
  return dayDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
}

let toastTimer = 0;
function toast(msg: string, undo?: () => void, label = 'Undo', ms = 5000) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (undo ? ` <button class="btn ghost small-btn" id="undo">${esc(label)}</button>` : '');
  if (undo) $('#undo').onclick = () => { undo(); t.dataset.show = 'false'; };
  t.dataset.show = 'true';
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (t.dataset.show = 'false'), undo ? ms : 2000);
}

async function save(n: Note) {
  n.updatedAt = Date.now();
  await putNote(n);
  const i = notes.findIndex(x => x.id === n.id);
  i < 0 ? notes.push(n) : (notes[i] = n);
  render();
  queueSync();
}

function chips(el: HTMLElement, sel: string | null, items = TAGS) {
  el.innerHTML = items
    .map(t => `<button type="button" class="chip" data-tag="${t.id}" aria-pressed="${(sel ?? '') === t.id}">${t.label}</button>`)
    .join('');
}
function onChip(el: HTMLElement, pick: (t: string | null) => void) {
  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-tag]');
    if (b) pick(b.dataset.tag || null);
  });
}

const seen = new Set<string>();
const mediaOf = (n: Note) =>
  n.kind === 'image' ? `<button type="button" class="thumb" data-id="${n.id}" aria-label="Open photo">${imgTag(n.id)}</button>` : n.kind === 'voice' ? voiceHTML(n.id, n.dur ?? 0, n.wave ?? []) : '';
const noteItem = (n: Note, i = 0) => {
  const meta = [time(n.createdAt)];
  if (n.tag) meta.push(`<span class="tag tag-${n.tag}">${tagLabel(n.tag)}</span>`);
  if (n.status === 'done') meta.push('Done');
  else if (n.status === 'kept') meta.push('Kept');
  else if (n.snoozeUntil && n.snoozeUntil > today()) meta.push('Later');
  const fresh = !seen.has(n.id);
  seen.add(n.id);
  return `<li class="note card${fresh ? ' in' : ''}" style="--k:${Math.min(i, 8)}">${mediaOf(n)}<button class="note-body" data-id="${n.id}">${n.text ? `<span class="note-text${n.status === 'done' ? ' done' : ''}">${esc(n.text)}</span>` : ''}<span class="meta">${meta.join(' · ')}</span></button></li>`;
};

/* Views */
type View = 'capture' | 'timeline' | 'habits' | 'settings';
function show(v: View) {
  document.querySelectorAll<HTMLElement>('.view').forEach(s => (s.hidden = s.id !== `v-${v}`));
  document.querySelectorAll<HTMLElement>('.nav button').forEach(b =>
    b.dataset.view === v ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  document.body.classList.remove('nav-hide');
  $('.nav').style.setProperty('--i', String(['capture', 'timeline', 'habits', 'settings'].indexOf(v)));
  scrollTo({ top: 0 });
}

/* Phones: the keyboard owns the bottom of the screen, so the floating bars step aside while typing */
const typingEl = () => !!document.activeElement?.matches('input:not([type=checkbox]), textarea');
document.addEventListener('focusin', e => {
  document.body.classList.toggle('kb', typingEl());
  if (e.target === cap && matchMedia('(pointer: coarse)').matches)
    setTimeout(() => cap.closest('form')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 320);
});
document.addEventListener('focusout', () => setTimeout(() => document.body.classList.toggle('kb', typingEl()), 60));

let lastY = 0;
addEventListener('scroll', () => {
  const d = scrollY - lastY;
  if (Math.abs(d) < 10) return;
  lastY = scrollY;
  document.body.classList.toggle('nav-hide', d > 0 && scrollY > 160);
}, { passive: true });

/* Capture */
let capTag: string | null = null;
const cap = $<HTMLTextAreaElement>('#cap');
const pool = () => live().filter(n => n.status === 'kept' && n.day < today());
function renderToday() {
  const list = live().filter(n => n.day === today()).sort((a, b) => b.createdAt - a.createdAt);
  $('#today-list').innerHTML = list.length
    ? list.map(noteItem).join('')
    : '<li class="empty"><b>Nothing saved yet.</b> Get it out of your head. It will be here tomorrow morning.</li>';
  $('#today-head').textContent = list.length ? `Today, ${list.length} waiting for tomorrow` : 'Today';
  $('#greet').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
  const days = new Set(live().map(n => n.day));
  $('#week').innerHTML = weekDays()
    .map(d => `<i class="${days.has(d) ? 'on' : ''}${d === today() ? ' now' : ''}${d > today() ? ' later' : ''}" title="${dayLabel(d)}"></i>`)
    .join('');
  $('#rediscover').hidden = !pool().length;
  const eve = new Date().getHours() >= 18;
  $('#unload-btn').classList.toggle('primary', eve);
  $('#unload-btn').classList.toggle('ghost', !eve);
}
onChip($('#cap-tags'), t => {
  capTag = capTag === t ? null : t;
  chips($('#cap-tags'), capTag, CAP_TAGS);
});

type Pending = { kind: 'voice'; blob: Blob; dur: number; wave: number[] } | { kind: 'image'; blob: Blob };
const PROMPTS = ["What's looping in your head?", 'What did you decide today?', 'Anything a customer said worth keeping?', 'What do you want to remember tomorrow?', 'What did you promise someone?', 'Where did you put something today?', 'Who are you waiting to hear from?', 'One thing that went well?', 'What would you tell a friend about this?'];
let pi = Math.floor(Math.random() * PROMPTS.length);
let pending: Pending | null = null;
let rec: Awaited<ReturnType<typeof startRecording>> | null = null;
const mic = $('#mic');

function renderAttach() {
  const a = $('#attach');
  a.hidden = !rec && !pending;
  if (rec) a.innerHTML = `<div class="rec"><span class="rec-dot"></span><span class="rec-bars">${'<i></i>'.repeat(40)}</span><span class="rec-time" id="rec-t">0:00</span></div>`;
  else if (pending)
    a.innerHTML = `<div class="pend">${pending.kind === 'voice' ? voiceHTML('pending', pending.dur, pending.wave) : `<span class="thumb sm">${imgTag('pending')}</span>`}<button type="button" class="icon-btn" data-x aria-label="Remove attachment"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  else a.innerHTML = '';
  cap.placeholder = rec || pending ? 'Add a caption, or just save.' : PROMPTS[pi % PROMPTS.length];
  mic.setAttribute('aria-pressed', String(!!rec));
  hydrate(a);
}
$('#attach').addEventListener('click', e => {
  if (!(e.target as HTMLElement).closest('[data-x]')) return;
  stopPlayback();
  pending = null;
  clearTemp();
  renderAttach();
});

let starting = false;
async function startRec() {
  if (starting) return;
  starting = true;
  stopPlayback();
  try {
    const hist = Array(40).fill(0);
    let over = false;
    pending = null;
    clearTemp();
    rec = await startRecording((l, t) => {
      hist.push(l);
      hist.shift();
      document.querySelectorAll<HTMLElement>('.rec-bars i').forEach((b, i) => (b.style.height = `${8 + hist[i] * 92}%`));
      const el = document.getElementById('rec-t');
      if (el) el.textContent = fmt(t);
      if (t > 300 && !over) { over = true; finishRec(); }
    });
    buzz(12);
    renderAttach();
  } catch {
    toast('Microphone blocked or unavailable');
  }
  starting = false;
}
async function finishRec() {
  if (!rec) return;
  const r = await rec.stop();
  rec = null;
  if (r.dur < 0.7) toast('Too short');
  else {
    pending = { kind: 'voice', blob: r.blob, dur: r.dur, wave: r.wave };
    setTemp(r.blob);
    buzz(8);
  }
  renderAttach();
}
if (canRecord) {
  mic.hidden = false;
  mic.onclick = () => (rec ? finishRec() : startRec());
}

async function attachImage(file: Blob) {
  try {
    const blob = await compressImage(file);
    stopPlayback();
    pending = { kind: 'image', blob };
    setTemp(blob);
    renderAttach();
  } catch {
    toast('Could not read that image');
  }
}
$('#photo').onclick = () => $('#photo-file').click();
$<HTMLInputElement>('#photo-file').onchange = e => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  input.value = '';
  if (f) attachImage(f);
};
cap.addEventListener('paste', e => {
  const f = [...(e.clipboardData?.files ?? [])].find(x => x.type.startsWith('image/'));
  if (f) { e.preventDefault(); attachImage(f); }
});

const saveBtn = $('#save-btn');
$<HTMLFormElement>('#cap-form').onsubmit = async e => {
  e.preventDefault();
  if (rec) await finishRec();
  const text = cap.value.trim();
  if (!text && !pending) return cap.focus();
  const id = crypto.randomUUID(), now = Date.now();
  const n: Note = { id, text, tag: capTag as Tag | null, createdAt: now, day: today(), status: 'new', habit: capTag === 'habit', ticks: [], updatedAt: now };
  try {
    if (pending) {
      await putMedia(id, pending.blob);
      adoptTemp(id);
      n.kind = pending.kind;
      if (pending.kind === 'voice') Object.assign(n, { dur: Math.round(pending.dur * 10) / 10, wave: pending.wave });
    }
  } catch {
    return void toast('Not enough storage to save that');
  }
  stopPlayback();
  pending = null;
  pi++;
  cap.value = '';
  capTag = null;
  chips($('#cap-tags'), null, CAP_TAGS);
  renderAttach();
  save(n);
  cap.focus();
  buzz(10);
  const e2 = n.text ? echoes(n.text, n.id) : null;
  if (e2) setTimeout(() => toast(`${ordinal(e2.count)} time this has come up`, () => seeEchoes(e2.key), 'See them', 7000), 700);
  saveBtn.textContent = 'Saved';
  saveBtn.classList.add('ok');
  setTimeout(() => { saveBtn.textContent = 'Save'; saveBtn.classList.remove('ok'); }, 1000);
};
cap.onkeydown = e => {
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $<HTMLFormElement>('#cap-form').requestSubmit();
  }
};

/* Timeline */
let fq = '', ftag: string | null = null;
const tile = (n: number, l: string) => `<div class="stat card"><b>${n}</b><span>${l}</span></div>`;
function renderStats() {
  const wk = new Set([...Array(7)].map((_, i) => addDays(today(), i - 6)));
  const w = live().filter(n => wk.has(n.day));
  $('#stats').innerHTML = w.length
    ? `<h2 class="eyebrow stats-head">Last 7 days</h2><div class="stats">${tile(w.length, 'Captured')}${tile(w.filter(n => n.status === 'kept').length, 'Kept')}${tile(w.filter(n => n.tag === 'worry' && n.status === 'done').length, 'Let go')}</div>`
    : '';
}
function renderTimeline() {
  renderStats();
  const q = fq.toLowerCase();
  const list = live()
    .filter(n => (!ftag || n.tag === ftag || n.kind === ftag) && (!q || n.text.toLowerCase().includes(q)))
    .sort((a, b) => b.createdAt - a.createdAt);
  const groups = new Map<string, Note[]>();
  for (const n of list) groups.has(n.day) ? groups.get(n.day)!.push(n) : groups.set(n.day, [n]);
  $('#tl').innerHTML = list.length
    ? [...groups].map(([d, ns]) => `<section><h2 class="eyebrow section-head">${dayLabel(d)}</h2><ul class="notes">${ns.map(noteItem).join('')}</ul></section>`).join('')
    : `<p class="empty">${q || ftag ? '<b>No matches.</b> Try a shorter word, or clear the filter.' : '<b>Nothing here yet.</b> Press N to save your first note.'}</p>`;
}
$<HTMLInputElement>('#search').oninput = e => {
  fq = (e.target as HTMLInputElement).value;
  renderTimeline();
  hydrate();
};
/* Repeated thoughts: the same worry written again and again is worth seeing */
const STOP = new Set('this that with have from about they them what when where will would there their were been just like into your more some than then very also need want should could really still much because think maybe going'.split(' '));
const words = (s: string) => [...new Set(s.toLowerCase().match(/\p{L}{4,}/gu) ?? [])].filter(w => !STOP.has(w));
const ordinal = (n: number) => (n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
function echoes(text: string, id: string) {
  const w = words(text);
  if (w.length < 2) return null;
  const cut = Date.now() - 30 * 864e5;
  const tally = new Map<string, number>();
  let count = 1;
  for (const n of live()) {
    if (n.id === id || n.createdAt < cut || !n.text) continue;
    const nw = words(n.text);
    const shared = nw.filter(x => w.includes(x));
    if (shared.length < 2 || shared.length / Math.min(w.length, nw.length) < 0.6) continue;
    count++;
    for (const s of shared) tally.set(s, (tally.get(s) ?? 0) + 1);
  }
  const key = [...tally].sort((a, b) => b[1] - a[1])[0]?.[0];
  return key ? { count, key } : null;
}
function seeEchoes(key: string) {
  show('timeline');
  fq = key;
  ftag = null;
  chips($('#tl-tags'), null, FILTERS);
  $<HTMLInputElement>('#search').value = key;
  renderTimeline();
  hydrate();
}
onChip($('#tl-tags'), t => {
  ftag = ftag === t ? null : t;
  chips($('#tl-tags'), ftag, FILTERS);
  renderTimeline();
  hydrate();
});

/* Habits: this week, Monday first, plus one big tick for today */
const weekDays = () => {
  const mon = addDays(today(), -((dayDate(today()).getDay() + 6) % 7));
  return [...Array(7)].map((_, i) => addDays(mon, i));
};
const CHECK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
const STAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m12 3.2 2.6 5.6 6.1.7-4.5 4.2 1.2 6.1L12 16.8l-5.4 3 1.2-6.1-4.5-4.2 6.1-.7z"/></svg>';
let popped = '';
function renderHabits() {
  const hs = live().filter(n => n.habit).sort((a, b) => a.createdAt - b.createdAt);
  const t = today(), days = weekDays();
  const pop = (h: Note, d: string) => (popped === h.id + d ? ' pop' : '');
  $('#habits').innerHTML = hs.length
    ? hs.map(h => {
        const name = esc(title(h));
        const n = days.filter(d => h.ticks.includes(d)).length, full = n === 7;
        return `<li class="habit card"><div class="habit-top"><button class="habit-name" data-id="${h.id}">${name}</button><button class="hcheck${full ? ' full' : ''}${pop(h, t)}" style="--p:${n / 7}" data-habit="${h.id}" data-day="${t}" aria-pressed="${h.ticks.includes(t)}" aria-label="${name}: ${full ? 'every day this week' : `done today, ${n} of 7 this week`}">${full ? STAR : CHECK}</button></div><div class="ticks">${days
          .map(d => `<button class="tick${d === t ? ' today' : ''}${pop(h, d)}" data-habit="${h.id}" data-day="${d}" aria-pressed="${h.ticks.includes(d)}" aria-label="${name}, ${dayLabel(d)}"${d > t ? ' disabled' : ''}><span>${dayDate(d).toLocaleDateString(undefined, { weekday: 'narrow' })}</span><i>${CHECK}</i></button>`)
          .join('')}</div></li>`;
      }).join('')
    : '<li class="empty"><b>No habits yet.</b> Tag a note as Habit, or tap Habit on a morning card.</li>';
  popped = '';
}
$('#habits').addEventListener('click', async e => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.tick, .hcheck');
  const h = b && notes.find(n => n.id === b.dataset.habit);
  if (!b || !h || b.disabled) return;
  const d = b.dataset.day!, on = !h.ticks.includes(d), kind = b.classList.contains('hcheck') ? 'hcheck' : 'tick';
  h.ticks = on ? [...h.ticks, d] : h.ticks.filter(x => x !== d);
  popped = on ? h.id + d : '';
  buzz(on ? 12 : 6);
  await save(h);
  if (!touch) $('#habits').querySelector<HTMLElement>(`.${kind}[data-habit="${h.id}"][data-day="${d}"]`)?.focus({ preventScroll: true });
});

/* Open loops: kept tasks and worries that are still waiting */
let loopsAll = false;
const loops = () => live().filter(n => (n.tag === 'task' || n.tag === 'worry') && n.status === 'kept').sort((a, b) => a.createdAt - b.createdAt);
function renderLoops() {
  const all = loops(), list = loopsAll ? all : all.slice(0, 3);
  $('#loops').hidden = !all.length;
  $('#loops-h').textContent = `Still open, ${all.length}`;
  const more = $('#loops-more');
  more.hidden = all.length <= 3;
  more.textContent = loopsAll ? 'Show less' : `Show all ${all.length}`;
  $('#loops-list').innerHTML = list
    .map(n => `<li class="loop card"><button type="button" class="loop-tick" data-fin="${n.id}" aria-label="${n.tag === 'worry' ? 'Let go of' : 'Finish'}: ${esc(title(n).split('\n')[0])}"></button><button type="button" class="note-body" data-id="${n.id}"><span class="note-text">${esc(title(n).split('\n')[0])}</span><span class="meta"><span class="tag tag-${n.tag}">${tagLabel(n.tag)}</span> · ${dayLabel(n.day)}</span></button></li>`)
    .join('');
}
$('#loops-more').onclick = () => { loopsAll = !loopsAll; renderLoops(); };
$('#loops-list').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-fin]');
  const li = b?.closest<HTMLElement>('.loop');
  const n = b && notes.find(x => x.id === b.dataset.fin);
  if (!b || !li || !n || li.classList.contains('fin')) return;
  li.classList.add('fin');
  buzz(10);
  setTimeout(() => {
    n.status = 'done';
    save(n);
    toast(n.tag === 'worry' ? 'Let go' : 'Done', () => { n.status = 'kept'; save(n); });
  }, 300 * speed());
});

/* Wind down: unload the day, sort what matters, rest */
const unload = $('#unload'), uBody = $('#u-body');
let uItems: Note[] = [], ui = 0, breath = 0;
const uStats = { act: 0, free: 0, ask: 0 };
const uStep = (n: number) => {
  $('#u-step').textContent = `Step ${n} of 3`;
  $('#u-fill').style.width = `${(n / 3) * 100}%`;
  clearTimeout(breath);
};
function openUnload() {
  uItems = [];
  ui = 0;
  Object.assign(uStats, { act: 0, free: 0, ask: 0 });
  overlay(unload, true);
  uDump();
}
function closeUnload() {
  clearTimeout(breath);
  overlay(unload, false);
  if (!touch && (!lastFocus || lastFocus === document.body)) cap.focus();
}
function uDump() {
  uStep(1);
  uBody.innerHTML = `<h2 class="display" id="u-title">Empty your <em>head</em></h2><p class="muted">One thought per line. Nothing to sort or fix yet. It is safe to write it down.</p><textarea id="u-text" class="u-dump" rows="6" placeholder="Everything still looping around..." aria-label="Thoughts to unload"></textarea><div class="row wrap"><button type="button" class="btn primary" id="u-next" disabled>Sort them</button><button type="button" class="btn ghost" id="u-skip">Nothing tonight</button></div>`;
  const ta = $<HTMLTextAreaElement>('#u-text'), next = $<HTMLButtonElement>('#u-next');
  ta.oninput = () => (next.disabled = !ta.value.trim());
  next.onclick = async () => {
    const base = Date.now();
    uItems = ta.value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 30)
      .map((text, i): Note => ({ id: crypto.randomUUID(), text, tag: 'worry', createdAt: base + i, day: today(), status: 'new', habit: false, ticks: [], updatedAt: base }));
    await putMany(uItems);
    notes.push(...uItems);
    render();
    queueSync();
    uTriage();
  };
  $('#u-skip').onclick = uRest;
  ta.focus();
}
function uTriage() {
  const n = uItems[ui];
  if (!n) return uRest();
  uStep(2);
  uBody.innerHTML = `<p class="eyebrow">${ui + 1} of ${uItems.length}</p><p class="u-card" id="u-title">${esc(n.text)}</p><p class="u-q">Can you do something about it?</p><div class="u-choices"><button type="button" class="btn" data-u="act">Yes, I can act on it</button><button type="button" class="btn" data-u="free">No, it is out of my hands</button><button type="button" class="btn" data-u="ask">Not sure yet</button></div>`;
  if (!touch) (uBody.querySelector('[data-u]') as HTMLElement).focus();
}
function uResolve(kind: 'act' | 'free' | 'ask', step = '') {
  const n = uItems[ui];
  if (kind === 'act') { n.tag = 'task'; if (step) n.text = `${step}\n${n.text}`; }
  if (kind === 'free') n.status = 'done';
  uStats[kind]++;
  save(n);
  ui++;
  buzz(8);
  uTriage();
}
uBody.addEventListener('click', e => {
  const k = (e.target as HTMLElement).closest<HTMLElement>('[data-u]')?.dataset.u;
  if (k === 'act') {
    const n = uItems[ui];
    uBody.innerHTML = `<p class="u-card">${esc(n.text)}</p><form id="u-form" class="u-form"><label class="eyebrow" for="u-in">What is the smallest next step?</label><input id="u-in" class="field" autocomplete="off" placeholder="Something that takes two minutes" /><div class="row"><button class="btn primary">Save step</button><button type="button" class="btn ghost" data-u="bare">Skip</button></div></form>`;
    $('#u-in').focus();
  } else if (k === 'bare') uResolve('act');
  else if (k === 'free' || k === 'ask') uResolve(k);
  else if ((e.target as HTMLElement).closest('#u-close')) closeUnload();
});
uBody.addEventListener('submit', e => {
  e.preventDefault();
  uResolve('act', $<HTMLInputElement>('#u-in').value.trim());
});
function uRest() {
  uStep(3);
  const parts = [
    uStats.act && `${uStats.act} ${uStats.act === 1 ? 'step' : 'steps'} planned`,
    uStats.free && `${uStats.free} let go`,
    uStats.ask && `${uStats.ask} to look at again`,
  ].filter(Boolean);
  const calm = !!speed();
  uBody.innerHTML = `<div class="u-rest"><div class="breath" aria-hidden="true"></div><p class="breath-t" id="breath-t">${calm ? 'Breathe in' : 'Breathe slowly'}</p><h2 class="display" id="u-title">Done for <em>today</em>.</h2><p class="muted">${parts.length ? parts.join(', ') + '. ' : ''}Everything else is saved and will be here in the morning. There is nothing left to hold tonight.</p><button type="button" class="btn primary" id="u-close">Close</button></div>`;
  if (!touch) $('#u-close').focus();
  if (!calm) return;
  const cycle = () => {
    const el = document.getElementById('breath-t');
    if (!el) return;
    el.textContent = 'Breathe in';
    breath = window.setTimeout(() => {
      el.textContent = 'Breathe out';
      breath = window.setTimeout(cycle, 6000 * speed());
    }, 4000 * speed());
  };
  cycle();
}
$('#unload-btn').onclick = openUnload;
$('#u-x').onclick = closeUnload;

/* Overlays */
let lastFocus: HTMLElement | null = null;
function overlay(el: HTMLElement, open: boolean) {
  const was = el.hidden;
  el.hidden = !open;
  for (const s of ['#app', '.nav', '#morning-pill']) $(s).inert = open;
  if (open) { if (was) lastFocus = document.activeElement as HTMLElement; }
  else {
    stopPlayback();
    if (stale && morning.hidden && unload.hidden) render();
    lastFocus?.focus();
  }
}

/* Deck: the morning card and Rediscover share it */
const morning = $('#morning'), stack = $('#m-stack');
const queue = () =>
  live().filter(n => n.status === 'new' && n.day < today() && (!n.snoozeUntil || n.snoozeUntil <= today())).sort((a, b) => a.createdAt - b.createdAt);
type Act = 'keep' | 'done' | 'snooze' | 'habit';
let deck: Note[] = [], di = 0, mode: 'morning' | 'rediscover' = 'morning', busy = false, backIn: Exit | null = null, letGo = 0;
let stats: Record<Act, number> = { keep: 0, done: 0, snooze: 0, habit: 0 };
interface Exit { x: number; y: number; r: number; ms: number }
let past: { n: Note; kind: Act; prev: Partial<Note>; exit: Exit; lg: boolean }[] = [];

function openDeck(m: typeof mode, list: Note[]) {
  mode = m;
  deck = list;
  di = 0;
  past = [];
  letGo = 0;
  stats = { keep: 0, done: 0, snooze: 0, habit: 0 };
  if (m === 'morning') {
    settings.lastMorning = today();
    saveSettings();
  }
  overlay(morning, true);
  stack.textContent = '';
  renderDeck();
  if (!touch) (morning.querySelector<HTMLElement>('[data-act=keep]:not([hidden])') ?? $('#m-close')).focus();
  if (m === 'morning' && list.length > 1) setTimeout(coach, 1000);
}
const openMorning = () => openDeck('morning', queue());
const openRediscover = () => openDeck('rediscover', [...pool()].sort(() => Math.random() - 0.5).slice(0, 6));
function closeDeck() {
  overlay(morning, false);
  if (!touch && (!lastFocus || lastFocus === document.body)) cap.focus();
}

const keepLabel = (n?: Note) => (n?.tag === 'worry' ? 'Still matters' : 'Keep');
const doneLabel = (n?: Note) => (n?.tag === 'worry' ? 'Let go' : 'Done');

function cardHTML(n: Note, i: number) {
  const m = n.kind === 'image' ? `<div class="thumb big">${imgTag(n.id)}</div>` : n.kind === 'voice' ? voiceHTML(n.id, n.dur ?? 0, n.wave ?? [], 'big') : '';
  return `<article class="mcard${n.text.length > 150 ? ' long' : ''}${n.text.length > 320 ? ' xlong' : ''}${i === 0 && backIn ? ' back' : ''}" data-card="${n.id}" style="--i:${i}${i === 0 && backIn ? `;--bx:${backIn.x}px;--by:${backIn.y}px;--br:${backIn.r}deg` : ''}"${i ? ' aria-hidden="true"' : ''}>
    <span class="stamp s-keep">${keepLabel(n)}</span><span class="stamp s-done">${doneLabel(n)}</span><span class="stamp s-later">Later</span>
    <p class="eyebrow">${dayLabel(n.day)} · ${time(n.createdAt)}${n.tag ? ' · ' + tagLabel(n.tag) : ''}</p>
    ${m}${n.text ? `<p class="mcard-text">${esc(n.text)}</p>` : ''}${n.tag === 'worry' ? '<p class="eyebrow ask">Does this still bother you?</p>' : ''}</article>`;
}

function summary() {
  const parts: [string, number][] = [
    ['kept', stats.keep],
    ['finished', stats.done - letGo],
    [letGo === 1 ? 'worry let go' : 'worries let go', letGo],
    ['set aside for later', stats.snooze],
    ['turned into habits', stats.habit],
  ];
  const got = parts.filter(([, c]) => c);
  return got.length ? got.map(([l, c]) => `${c} ${l}`).join(', ') + '.' : mode === 'morning' ? 'Nothing carried over from yesterday.' : 'Nothing older to revisit yet.';
}

function renderDeck() {
  const left = deck.length - di;
  const morn = mode === 'morning';
  const h = new Date().getHours();
  $('#m-title').innerHTML = morn ? `${h < 12 ? 'Good <em>morning</em>' : h < 18 ? 'Good <em>afternoon</em>' : 'Good <em>evening</em>'}` : 'Worth <em>revisiting</em>';
  $('#m-count').textContent = left ? `${left} ${left === 1 ? 'note' : 'notes'} left` : 'All clear';
  $('#m-fill').style.width = `${deck.length ? (di / deck.length) * 100 : 100}%`;
  $<HTMLButtonElement>('#m-undo').disabled = !past.length;
  $('#m-actions').hidden = $('#m-hint').hidden = !left;
  $('[data-act=snooze]').hidden = !morn;
  $('#m-hint').textContent = morn ? 'Right to keep. Left when done. Up for later.' : 'Right to keep. Left when done.';
  $('#l-keep').textContent = keepLabel(deck[di]);
  $('#l-done').textContent = doneLabel(deck[di]);
  stack.style.setProperty('--p', '0');
  stack.classList.remove('go');
  for (const v of ['--sk', '--sd', '--sl']) $('#m-actions').style.setProperty(v, '0');
  if (!left) {
    stack.innerHTML = `<div class="mdone"><p class="display">All <em>clear</em>.</p><p class="muted">${summary()}</p><div class="row wrap"><button class="btn primary" id="m-finish">${morn ? 'Start the day' : 'Done'}</button>${morn && pool().length ? '<button class="btn ghost" id="m-more">Rediscover</button>' : ''}</div></div>`;
    $('#m-finish').addEventListener('click', closeDeck);
    $('#m-more')?.addEventListener('click', openRediscover);
    if (!morning.hidden && !touch) $('#m-finish').focus();
    backIn = null;
    return;
  }
  // Keep the cards that are already on screen so their transitions carry on; only add or drop the edges.
  const want = deck.slice(di, di + 3);
  const ids = new Set(want.map(n => n.id));
  for (const c of [...stack.children] as HTMLElement[]) if (!ids.has(c.dataset.card ?? '')) c.remove();
  const have = new Map(([...stack.children] as HTMLElement[]).map(c => [c.dataset.card!, c]));
  const fresh = !have.size;
  const els = want.map((n, i) => {
    let el = have.get(n.id);
    if (!el) {
      const t = document.createElement('template');
      t.innerHTML = cardHTML(n, i).trim();
      el = t.content.firstElementChild as HTMLElement;
      if (!fresh && i) el.classList.add('enter');
    }
    el.style.setProperty('--i', String(i));
    i ? el.setAttribute('aria-hidden', 'true') : el.removeAttribute('aria-hidden');
    return el;
  });
  els.forEach((e, i) => {
    if (e.parentNode === stack) return;
    const above = els[i - 1];
    above?.parentNode === stack ? stack.insertBefore(e, above) : stack.append(e);
  });
  backIn = null;
  hydrate(stack);
  const top = stack.lastElementChild as HTMLElement | null;
  if (top?.classList.contains('mcard') && !top.dataset.bound) {
    top.dataset.bound = '1';
    swipe(top);
  }
}

const exitFor = (kind: Act): Exit => {
  const w = Math.max(innerWidth, 480) * 1.1;
  return kind === 'keep' ? { x: w, y: -30, r: 18, ms: 340 } : kind === 'done' ? { x: -w, y: -30, r: -18, ms: 340 } : { x: 0, y: -innerHeight, r: 0, ms: 360 };
};
const range = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

function swipe(el: HTMLElement) {
  const acts = $('#m-actions');
  let x0 = 0, y0 = 0, dx = 0, dy = 0, ox = 0, oy = 0, cx = 0, cy = 0, id = -1, lx = 0, ly = 0, lt = 0, vx = 0, vy = 0, armed = '', raf = 0, frame = 0, ring = '';
  const morn = mode === 'morning';
  const up = () => morn && dy < 0 && -dy > Math.abs(dx);
  const fast = (v: number) => Math.abs(v) > 0.55;
  const hot = (k: number, d: number, l: number) => {
    const r = k >= d && k >= l ? 'var(--ok)' : d >= l ? 'var(--accent)' : 'var(--info)';
    if ((k || d || l) && r !== ring) el.style.setProperty('--ring', (ring = r));
    for (const t of [el, acts]) {
      t.style.setProperty('--sk', k.toFixed(3));
      t.style.setProperty('--sd', d.toFixed(3));
      t.style.setProperty('--sl', l.toFixed(3));
    }
  };
  const track = (x: number, y: number) => {
    cx = x;
    cy = y;
    const dist = Math.hypot(x, y);
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) rotate(${(x / 20).toFixed(2)}deg) scale(${(1 + 0.02 * Math.min(1, dist / 40)).toFixed(4)})`;
    const u = morn && y < 0 && -y > Math.abs(x);
    hot(u ? 0 : range(x / 90, 0, 1), u ? 0 : range(-x / 90, 0, 1), u ? range(-y / 100, 0, 1) : 0);
    stack.style.setProperty('--p', Math.min(1, dist / 140).toFixed(3));
  };
  const settle = () => {
    const s = speed();
    const end = () => {
      el.style.transform = '';
      el.classList.remove('dragging');
      hot(0, 0, 0);
      stack.style.setProperty('--p', '0');
      cx = cy = 0;
    };
    if (!s) return end();
    let x = dx, y = dy, px = vx * 1000, py = vy * 1000, t0 = performance.now();
    const step = (now: number) => {
      if (!el.isConnected) return;
      const dt = Math.min(0.032, (now - t0) / 1000) / s;
      t0 = now;
      for (let n = 0; n < 4; n++) {
        const h = dt / 4;
        px += (-300 * x - 22 * px) * h;
        py += (-300 * y - 22 * py) * h;
        x += px * h;
        y += py * h;
      }
      if (Math.abs(x) < 0.4 && Math.abs(y) < 0.4 && Math.abs(px) < 8 && Math.abs(py) < 8) return end();
      track(x, y);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };
  // The exit curve starts at twice its average speed, so pick a duration that makes that match the finger.
  const fling = (): Exit => {
    const far = Math.max(innerWidth, 480) * 1.15;
    const sp = Math.max(Math.hypot(vx, vy), 0.6);
    const out = up() ? { x: dx * 2, y: -innerHeight * 1.05, r: range(dx / 20, -30, 30) } : (() => {
      const k = far / Math.max(Math.abs(dx), 1);
      return { x: dx * k, y: range(dy * k + vy * 80, -260, 260), r: range((dx * k) / 20, -40, 40) };
    })();
    const ms = Math.round(range((2 * Math.hypot(out.x - dx, out.y - dy)) / sp, 200, 420));
    return { ...out, ms };
  };
  el.onpointerdown = e => {
    if (busy || el !== stack.lastElementChild || (e.target as HTMLElement).closest('.vp-btn')) return;
    cancelAnimationFrame(raf);
    id = e.pointerId;
    x0 = lx = e.clientX;
    y0 = ly = e.clientY;
    ox = cx;
    oy = cy;
    lt = e.timeStamp;
    dx = ox;
    dy = oy;
    vx = vy = 0;
    armed = '';
    el.setPointerCapture(id);
    el.classList.add('dragging');
  };
  el.onpointermove = e => {
    if (e.pointerId !== id) return;
    dx = ox + e.clientX - x0;
    const raw = oy + e.clientY - y0;
    dy = raw < 0 && morn ? raw : raw * 0.18;
    const dt = e.timeStamp - lt;
    if (dt > 0) {
      vx = 0.7 * vx + (0.3 * (e.clientX - lx)) / dt;
      vy = 0.7 * vy + (0.3 * (e.clientY - ly)) / dt;
    }
    lx = e.clientX;
    ly = e.clientY;
    lt = e.timeStamp;
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; if (id >= 0) track(dx, dy); });
    const now = up() ? (-dy > 110 ? 'snooze' : '') : dx > 100 ? 'keep' : dx < -100 ? 'done' : '';
    if (now && now !== armed) buzz(6);
    armed = now;
  };
  el.onpointerup = el.onpointercancel = e => {
    if (e.pointerId !== id) return;
    id = -1;
    if (frame) { cancelAnimationFrame(frame); frame = 0; track(dx, dy); }
    if (e.timeStamp - lt > 90) vx = vy = 0;
    if (e.type === 'pointerup') {
      const go = (k: Act) => (el.classList.remove('dragging'), act(k, fling()));
      if (up() && (-dy > 110 || (vy < -0.55 && -dy > 30))) return go('snooze');
      const dir = Math.sign(fast(vx) ? vx : dx);
      if (!up() && dir === Math.sign(dx) && (Math.abs(dx) > 100 || (fast(vx) && Math.abs(dx) > 36))) return go(dir > 0 ? 'keep' : 'done');
    }
    settle();
  };
}

function coach() {
  const el = stack.querySelector<HTMLElement>('.mcard:last-child');
  const s = speed();
  if (!el || !s || busy || morning.hidden || el.classList.contains('dragging') || settings.coached) return;
  settings.coached = true;
  saveSettings();
  const ms = 1500 * s;
  el.animate(
    [{ transform: 'none' }, { transform: 'translateX(52px) rotate(2.6deg)', offset: 0.3 }, { transform: 'translateX(-44px) rotate(-2.2deg)', offset: 0.65 }, { transform: 'none' }],
    { duration: ms, easing: 'cubic-bezier(.45, 0, .25, 1)' },
  );
  const set = (k: number, d: number, at: number) =>
    setTimeout(() => {
      for (const t of [el, $('#m-actions')]) { t.style.setProperty('--sk', String(k)); t.style.setProperty('--sd', String(d)); }
    }, ms * at);
  set(0.55, 0, 0.18);
  set(0, 0, 0.42);
  set(0, 0.55, 0.5);
  set(0, 0, 0.85);
}

function act(kind: Act, exit = exitFor(kind)) {
  const d = deck[di];
  if (!d || busy) return;
  busy = true;
  stopPlayback();
  buzz(12);
  const ms = exit.ms * speed();
  const el = stack.querySelector<HTMLElement>(`[data-card="${d.id}"]`);
  if (el) {
    el.classList.remove('dragging');
    el.style.transition = `transform ${ms}ms cubic-bezier(.25, .5, .3, 1), opacity ${ms * 0.55}ms ease-in ${ms * 0.45}ms`;
    el.style.transform = `translate3d(${exit.x}px, ${exit.y}px, 0) rotate(${exit.r}deg)`;
    el.style.opacity = '0';
    const stamp = { keep: '--sk', done: '--sd', snooze: '--sl', habit: '' }[kind];
    if (stamp) {
      el.style.setProperty(stamp, '1');
      el.style.setProperty('--ring', { keep: 'var(--ok)', done: 'var(--accent)', snooze: 'var(--info)', habit: '' }[kind]);
    }
  }
  stack.classList.add('go');
  stack.style.setProperty('--p', '1');
  const lit = { keep: '--sk', done: '--sd', snooze: '--sl', habit: '' }[kind];
  if (lit) $('#m-actions').style.setProperty(lit, '1');
  setTimeout(async () => {
    const n = notes.find(x => x.id === d.id) ?? d;
    const lg = kind === 'done' && n.tag === 'worry';
    past.push({ n, kind, exit, lg, prev: { status: n.status, snoozeUntil: n.snoozeUntil, habit: n.habit, tag: n.tag } });
    if (kind === 'keep') n.status = 'kept';
    if (kind === 'done') n.status = 'done';
    if (kind === 'snooze') n.snoozeUntil = addDays(today(), 1);
    if (kind === 'habit') Object.assign(n, { habit: true, tag: 'habit', status: 'kept' });
    stats[kind]++;
    if (lg) letGo++;
    di++;
    busy = false;
    await save(n);
  }, ms);
}
function rewind() {
  const p = past.pop();
  if (!p || busy) return;
  Object.assign(p.n, p.prev);
  stats[p.kind]--;
  if (p.lg) letGo--;
  di--;
  backIn = p.exit;
  buzz(8);
  save(p.n);
}
$('#m-actions').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (b) act(b.dataset.act as Act);
});
$('#m-undo').onclick = rewind;
$('#m-close').onclick = closeDeck;
$('#morning-pill').onclick = openMorning;
$('#open-morning').onclick = openMorning;
$('#rediscover').onclick = openRediscover;

function maybeMorning() {
  if (morning.hidden && $<HTMLElement>('#sheet-wrap').hidden && new Date().getHours() >= settings.morningHour && settings.lastMorning !== today() && queue().length)
    openMorning();
}

/* Edit sheet */
const wrap = $('#sheet-wrap'), sText = $<HTMLTextAreaElement>('#s-text');
let editing: Note | null = null, editTag: string | null = null;
function openSheet(id: string) {
  editing = notes.find(n => n.id === id) ?? null;
  if (!editing) return;
  editTag = editing.tag;
  sText.value = editing.text;
  $('#s-media').innerHTML = editing.kind === 'image' ? `<div class="thumb view">${imgTag(editing.id)}</div>` : editing.kind === 'voice' ? voiceHTML(editing.id, editing.dur ?? 0, editing.wave ?? []) : '';
  hydrate($('#s-media'));
  chips($('#s-tags'), editTag);
  const later = editing.snoozeUntil && editing.snoozeUntil > today() ? editing.snoozeUntil : '';
  $('#s-back').innerHTML = `<option value="">${later ? (dayLabel(later) === 'Tomorrow' ? 'Back tomorrow' : 'Back ' + dayLabel(later)) : 'Not scheduled'}</option><option value="1">Tomorrow</option><option value="3">In 3 days</option><option value="7">Next week</option>`;
  refreshSelects();
  $('#s-done').textContent = editing.status === 'done' ? 'Reopen' : 'Mark done';
  $('#s-habit').textContent = editing.habit ? 'Remove from habits' : 'Make habit';
  overlay(wrap, true);
  sText.focus();
}
const closeSheet = () => overlay(wrap, false);
function commit(change: (n: Note) => void) {
  if (!editing) return;
  change(editing);
  save(editing);
  closeSheet();
}
onChip($('#s-tags'), t => {
  editTag = editTag === t ? null : t;
  chips($('#s-tags'), editTag);
});
$<HTMLFormElement>('#sheet').onsubmit = e => {
  e.preventDefault();
  const text = sText.value.trim();
  if (!text && !editing?.kind) return sText.focus();
  commit(n => {
    n.text = text;
    if (editTag === 'habit') n.habit = true;
    n.tag = editTag as Tag | null;
    const back = Number($<HTMLSelectElement>('#s-back').value);
    if (back) Object.assign(n, { status: 'new', snoozeUntil: addDays(today(), back) });
  });
};
$('#s-done').onclick = () => commit(n => (n.status = n.status === 'done' ? 'kept' : 'done'));
$('#s-habit').onclick = () =>
  commit(n => {
    n.habit = !n.habit;
    if (n.habit && !n.tag) n.tag = 'habit';
    if (!n.habit && n.tag === 'habit') n.tag = null;
  });
$('#s-delete').onclick = () => {
  const n = editing;
  commit(x => (x.deleted = true));
  if (n) toast('Note deleted', () => { n.deleted = false; save(n); });
};
$('#s-cancel').onclick = closeSheet;
$('#scrim').onclick = closeSheet;
sText.onkeydown = e => {
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) $<HTMLFormElement>('#sheet').requestSubmit();
};

document.addEventListener('click', async e => {
  const t = e.target as HTMLElement;
  const b = t.closest<HTMLElement>('.note-body[data-id], .thumb[data-id], .habit-name[data-id]');
  if (b) openSheet(b.dataset.id!);
  const nav = t.closest<HTMLElement>('.nav [data-view]');
  if (nav) show(nav.dataset.view as View);
  const vp = t.closest<HTMLElement>('.vp-btn')?.closest<HTMLElement>('.vp');
  if (vp && !(await togglePlay(vp).catch(() => false))) toast('That recording is on another device');
});

/* Settings */
const sel = <T extends HTMLInputElement | HTMLSelectElement>(id: string) => $<T>(id);
const hourSel = sel<HTMLSelectElement>('#set-hour');
hourSel.innerHTML = [3, 4, 5, 6, 7, 8, 9, 10, 11].map(h => `<option value="${h}">${new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</option>`).join('');
function renderSettings() {
  sel('#set-theme').value = settings.theme;
  sel<HTMLInputElement>('#set-blur').checked = settings.blur;
  sel('#set-speed').value = String(settings.speed);
  hourSel.value = String(settings.morningHour);
  sel<HTMLInputElement>('#set-sync').checked = settings.sync;
  refreshSelects();
  renderSync();
}
sel('#set-theme').onchange = e => { settings.theme = (e.target as HTMLSelectElement).value as any; saveSettings(); };
sel('#set-blur').onchange = e => { settings.blur = (e.target as HTMLInputElement).checked; saveSettings(); };
sel('#set-speed').onchange = e => { settings.speed = Number((e.target as HTMLSelectElement).value); saveSettings(); };
hourSel.onchange = () => { settings.morningHour = Number(hourSel.value); saveSettings(); };
sel('#set-sync').onchange = e => {
  settings.sync = (e.target as HTMLInputElement).checked;
  saveSettings();
  renderSync();
  doSync();
};
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applySettings);

let installEvt: any = null;
addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installEvt = e;
  $('#install-row').hidden = false;
});
$('#install').onclick = async () => {
  installEvt?.prompt();
  await installEvt?.userChoice;
  installEvt = null;
  $('#install-row').hidden = true;
};

const dataUrl = (b: Blob) => new Promise<string>(ok => { const f = new FileReader(); f.onload = () => ok(f.result as string); f.readAsDataURL(b); });
$('#export').onclick = async () => {
  const media: Record<string, string> = {};
  for (const n of notes) {
    const b = n.kind && (await getMedia(n.id));
    if (b) media[n.id] = await dataUrl(b);
  }
  const blob = new Blob([JSON.stringify({ app: 'morrow', version: 2, exportedAt: new Date().toISOString(), notes, media }, null, 2)], { type: 'application/json' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `morrow-${today()}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
$('#import').onclick = () => $('#import-file').click();
$<HTMLInputElement>('#import-file').onchange = async e => {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const list: Note[] = Array.isArray(data) ? data : data.notes;
    if (!Array.isArray(list)) throw 0;
    const have = new Map(notes.map(n => [n.id, n]));
    const now = Date.now();
    const fresh = list
      .filter(n => n && typeof n.id === 'string' && typeof n.text === 'string' && typeof n.day === 'string' && (have.get(n.id)?.updatedAt ?? -1) < n.updatedAt)
      .map(n => ({ ...n, ticks: n.ticks ?? [], habit: !!n.habit, updatedAt: now }));
    for (const n of fresh) {
      const u = n.kind && data.media?.[n.id];
      if (typeof u === 'string' && u.startsWith('data:')) await putMedia(n.id, await (await fetch(u)).blob());
    }
    await putMany(fresh);
    notes = await allNotes();
    render();
    queueSync();
    toast(`Imported ${fresh.length} ${fresh.length === 1 ? 'note' : 'notes'}`);
  } catch {
    toast('That file is not a Morrow backup');
  }
};

/* Optional sync: text and metadata only, never required */
let syncTimer = 0, syncMsg = '';
const canSync = () => settings.sync && sync.configured && sync.signedIn() && navigator.onLine;
function queueSync() {
  if (!canSync()) return;
  clearTimeout(syncTimer);
  syncTimer = window.setTimeout(doSync, 1500);
}
async function doSync(manual = false) {
  if (!canSync()) return;
  try {
    if (await sync.sync()) {
      notes = await allNotes();
      render();
      maybeMorning();
    }
    syncMsg = `Synced at ${time(Date.now())}`;
    if (manual) toast('Synced');
  } catch (err) {
    syncMsg = (err as Error).message;
    if (manual) toast(syncMsg);
  }
  renderSync();
}
function renderSync() {
  const box = $('#sync-box');
  if (!settings.sync) return void (box.innerHTML = '');
  if (!sync.configured)
    box.innerHTML = '<p class="muted small pad">Connecting is not set up in this build. Morrow works fully without it. Use Export and Import to move notes between devices.</p>';
  else if (sync.signedIn())
    box.innerHTML = `<div class="setting"><span class="muted small">${esc(syncMsg || 'Connected')}</span><span class="row"><button type="button" class="btn" id="sync-now">Sync now</button><button type="button" class="btn ghost" id="sign-out">Disconnect</button></span></div><p class="muted small pad">Notes and tags sync. Photos and voice stay on the device that made them.</p>`;
  else
    box.innerHTML = `<form id="sign-in" class="setting"><input type="email" id="email" class="field" required placeholder="you@example.com" aria-label="Email for sign-in link" autocomplete="email" /><button class="btn primary">Send link</button></form><p class="muted small pad">We email you a sign-in link. Open it on this device.</p>`;
}
$('#sync-box').addEventListener('click', e => {
  const id = (e.target as HTMLElement).id;
  if (id === 'sync-now') doSync(true);
  if (id === 'sign-out') {
    sync.signOut();
    syncMsg = '';
    renderSync();
    toast('Disconnected. Notes stay on this device.');
  }
});
$('#sync-box').addEventListener('submit', async e => {
  e.preventDefault();
  try {
    await sync.sendMagicLink($<HTMLInputElement>('#email').value.trim());
    toast('Check your email for the link');
  } catch (err) {
    toast((err as Error).message);
  }
});

/* Keyboard */
document.addEventListener('keydown', e => {
  const typing = !!(e.target as HTMLElement).matches?.('input, textarea, select');
  if (e.key === 'Escape') {
    if (!wrap.hidden) return closeSheet();
    if (!morning.hidden) return closeDeck();
    if (!unload.hidden) return closeUnload();
    if (typing) (e.target as HTMLElement).blur();
    return;
  }
  const free = morning.hidden && unload.hidden && wrap.hidden;
  if (desktop && (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && free) {
    const go = { n: () => (show('capture'), cap.focus()), f: () => (show('timeline'), $('#search').focus()), ',': () => show('settings') }[e.key.toLowerCase()];
    if (go) { e.preventDefault(); go(); }
    return;
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (!morning.hidden) {
    if (e.key === 'u' || e.key === 'U') return rewind();
    const k = { ArrowRight: 'keep', ArrowLeft: 'done', ArrowUp: 'snooze', s: 'snooze', h: 'habit' }[e.key] as Act | undefined;
    if (k && (k !== 'snooze' || mode === 'morning')) { e.preventDefault(); act(k); }
    return;
  }
  if (!free) return;
  if (e.key === 'n' || e.key === 'N') {
    e.preventDefault();
    show('capture');
    cap.focus();
  } else if (e.key === '/') {
    e.preventDefault();
    show('timeline');
    $('#search').focus();
  }
});

// While a full-screen layer covers the app, only the layer is redrawn; the views catch up when it closes.
let stale = false;
function render() {
  if (!morning.hidden && !busy) renderDeck();
  if (!morning.hidden || !unload.hidden) stale = true;
  else {
    stale = false;
    renderToday();
    renderLoops();
    renderTimeline();
    renderHabits();
    hydrate();
  }
  const c = queue().length;
  $('#morning-pill').hidden = !c;
  $('#pill-sub').textContent = `${c} ${c === 1 ? 'note' : 'notes'} from yesterday`;
}

async function init() {
  applySettings();
  document.querySelectorAll<HTMLSelectElement>('select').forEach(enhance);
  navigator.storage?.persist?.();
  if (sync.captureAuthRedirect()) {
    settings.sync = true;
    saveSettings();
    toast('Connected. Syncing.');
  }
  notes = await allNotes();
  chips($('#cap-tags'), null, CAP_TAGS);
  chips($('#tl-tags'), null, FILTERS);
  renderSettings();
  renderAttach();
  render();
  // Reveal once data and the display face are ready, so the first frame is the finished screen (no font swap, no empty lists).
  await Promise.race([document.fonts?.load('400 1em "Instrument Serif"'), new Promise(r => setTimeout(r, 450))]).catch(() => {});
  show('capture');
  if (!touch) cap.focus();
  const quick = new URLSearchParams(location.search).get('new');
  if (quick) {
    history.replaceState(null, '', location.pathname);
    if (quick === 'voice' && canRecord) startRec();
    else cap.focus();
  } else maybeMorning();
  (window as any).morrowDesktop?.onCommand?.((cmd: string) => {
    if (!morning.hidden) closeDeck();
    if (!unload.hidden) closeUnload();
    if (!wrap.hidden) closeSheet();
    show('capture');
    if (cmd === 'voice' && canRecord && !rec) startRec();
    else cap.focus();
  });
  doSync();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    render();
    maybeMorning();
    doSync();
  });
  addEventListener('online', () => doSync());
  // Installed builds (Android, Windows) ship their files locally; the offline cache is only for the web version.
  if ('serviceWorker' in navigator && import.meta.env.PROD && !native && !desktop) navigator.serviceWorker.register('./sw.js').catch(() => {});
  // stop Safari from evicting notes when storage is low
  if (!native && !desktop) navigator.storage?.persist?.().catch(() => {});
}
init();
