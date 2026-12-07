import { getMedia } from './db';

export const canRecord = typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices;
export interface Recording { blob: Blob; dur: number; wave: number[] }

const urls = new Map<string, string>();
export async function mediaUrl(id: string) {
  const hit = urls.get(id);
  if (hit) return hit;
  const b = await getMedia(id);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  urls.set(id, u);
  return u;
}
export function setTemp(blob: Blob) {
  clearTemp();
  urls.set('pending', URL.createObjectURL(blob));
}
export function clearTemp() {
  const u = urls.get('pending');
  if (u) URL.revokeObjectURL(u);
  urls.delete('pending');
}
export function adoptTemp(id: string) {
  urls.set(id, urls.get('pending')!);
  urls.delete('pending');
}

export const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const imgTag = (id: string) => `<img data-media="${id}" alt="" draggable="false"${urls.has(id) ? ` src="${urls.get(id)}"` : ''}>`;

export function hydrate(root: ParentNode = document) {
  root.querySelectorAll<HTMLImageElement>('img[data-media]:not([src])').forEach(async img => {
    const u = await mediaUrl(img.dataset.media!);
    if (u) img.src = u;
    else img.closest('.thumb')?.classList.add('missing');
  });
}

export async function compressImage(file: Blob) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return new Promise<Blob>((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('encode'))), 'image/jpeg', 0.82));
}

function bins(a: number[], n: number) {
  const out = [...Array(n)].map((_, i) => {
    const part = a.slice(Math.floor((i * a.length) / n), Math.max(Math.floor(((i + 1) * a.length) / n), Math.floor((i * a.length) / n) + 1));
    return part.length ? part.reduce((s, v) => s + v, 0) / part.length : 0;
  });
  const top = Math.max(...out, 0.01);
  return out.map(v => Math.round(Math.max(0.1, v / top) * 100) / 100);
}

export async function startRecording(onLevel: (level: number, seconds: number) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  const ctx = new AudioContext();
  ctx.resume();
  const an = ctx.createAnalyser();
  an.fftSize = 512;
  ctx.createMediaStreamSource(stream).connect(an);
  const buf = new Uint8Array(an.fftSize);
  const levels: number[] = [];
  const t0 = performance.now();
  let raf = 0;
  const tick = () => {
    an.getByteTimeDomainData(buf);
    let s = 0;
    for (const v of buf) s += (v - 128) ** 2;
    const l = Math.min(1, Math.sqrt(s / buf.length) / 28);
    levels.push(l);
    onLevel(l, (performance.now() - t0) / 1000);
    raf = requestAnimationFrame(tick);
  };
  tick();
  rec.start();
  const end = () => {
    cancelAnimationFrame(raf);
    stream.getTracks().forEach(t => t.stop());
    ctx.close();
  };
  return {
    stop: () =>
      new Promise<Recording>(done => {
        rec.onstop = () => {
          end();
          done({ blob: new Blob(chunks, { type: rec.mimeType }), dur: (performance.now() - t0) / 1000, wave: bins(levels, 40) });
        };
        rec.stop();
      }),
  };
}

const PLAY = '<svg class="pl" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.9l10-6.5a1 1 0 0 0 0-1.8l-10-6.5A1 1 0 0 0 8 5.5Z"/></svg>';
const PAUSE = '<svg class="pa" viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1.2"/><rect x="14" y="5" width="4" height="14" rx="1.2"/></svg>';
export const voiceHTML = (id: string, dur: number, wave: number[], cls = '') =>
  `<div class="vp ${cls}" data-voice="${id}" data-dur="${dur}"><button type="button" class="vp-btn" aria-label="Play voice note">${PLAY}${PAUSE}</button><span class="vp-wave" aria-hidden="true">${(wave.length ? wave : Array(40).fill(0.3)).map(w => `<i style="height:${Math.round(10 + w * 90)}%"></i>`).join('')}</span><span class="vp-time">${fmt(dur)}</span></div>`;

let cur: { a: HTMLAudioElement; id: string; dur: number } | null = null;
let raf = 0;
function paint() {
  if (!cur) return;
  const p = cur.dur ? Math.min(1, cur.a.currentTime / cur.dur) : 0;
  document.querySelectorAll<HTMLElement>(`.vp[data-voice="${cur.id}"]`).forEach(el => {
    el.classList.toggle('playing', !cur!.a.paused);
    const bars = el.querySelectorAll('i');
    const n = Math.round(p * bars.length);
    bars.forEach((b, i) => b.classList.toggle('on', i < n));
    el.querySelector('.vp-time')!.textContent = fmt(cur!.a.paused && !p ? cur!.dur : cur!.a.currentTime);
  });
  if (!cur.a.paused) raf = requestAnimationFrame(paint);
}
export function stopPlayback() {
  if (!cur) return;
  cur.a.pause();
  cur.a.currentTime = 0;
  cancelAnimationFrame(raf);
  paint();
  cur = null;
}
export async function togglePlay(el: HTMLElement) {
  const id = el.dataset.voice!;
  if (cur?.id === id) {
    cur.a.paused ? await cur.a.play() : cur.a.pause();
    return true;
  }
  stopPlayback();
  const url = await mediaUrl(id);
  if (!url) return false;
  const a = new Audio(url);
  cur = { a, id, dur: Number(el.dataset.dur) || 0 };
  a.onended = () => {
    a.currentTime = 0;
    paint();
    cur = null;
  };
  a.onpause = paint;
  a.onplay = () => (cancelAnimationFrame(raf), paint());
  await a.play();
  return true;
}
