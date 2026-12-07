import { openDB, type IDBPDatabase } from 'idb';

export type Tag = 'idea' | 'insight' | 'worry' | 'habit' | 'task';
export type Status = 'new' | 'kept' | 'done';

export interface Note {
  id: string;
  text: string;
  kind?: 'voice' | 'image';
  dur?: number;
  wave?: number[];
  tag: Tag | null;
  createdAt: number;
  day: string;
  status: Status;
  snoozeUntil?: string;
  habit: boolean;
  ticks: string[];
  updatedAt: number;
  deleted?: boolean;
}

let dbp: Promise<IDBPDatabase> | null = null;
const db = () => (dbp ??= openDB('morrow', 2, {
  upgrade(d, old) {
    if (old < 1) d.createObjectStore('notes', { keyPath: 'id' });
    if (old < 2) d.createObjectStore('media');
  },
}));

export const allNotes = async () => (await (await db()).getAll('notes')) as Note[];
export const putNote = async (n: Note) => void (await (await db()).put('notes', n));
export const getMedia = async (id: string) => (await (await db()).get('media', id)) as Blob | undefined;
export const putMedia = async (id: string, b: Blob) => void (await (await db()).put('media', b, id));
export async function putMany(ns: Note[]) {
  const tx = (await db()).transaction('notes', 'readwrite');
  await Promise.all([...ns.map(n => tx.store.put(n)), tx.done]);
}

const TAGS: Tag[] = ['idea', 'insight', 'worry', 'habit', 'task'];
const STATUSES: Status[] = ['new', 'kept', 'done'];
const ID = /^[\w-]{1,64}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isDay = (v: unknown): v is string => typeof v === 'string' && DAY.test(v);

// Notes from an import file or the sync server: keep only well-formed fields, drop the rest.
export function cleanNote(v: any): Note | null {
  if (!v || typeof v !== 'object' || typeof v.id !== 'string' || !ID.test(v.id) || typeof v.text !== 'string' || !isDay(v.day)) return null;
  const n: Note = {
    id: v.id,
    text: v.text,
    day: v.day,
    tag: TAGS.includes(v.tag) ? v.tag : null,
    status: STATUSES.includes(v.status) ? v.status : 'new',
    createdAt: num(v.createdAt) ? v.createdAt : Date.now(),
    updatedAt: num(v.updatedAt) ? v.updatedAt : 0,
    habit: v.habit === true,
    ticks: Array.isArray(v.ticks) ? v.ticks.filter(isDay) : [],
  };
  if (v.kind === 'voice' || v.kind === 'image') n.kind = v.kind;
  if (num(v.dur)) n.dur = v.dur;
  if (Array.isArray(v.wave) && v.wave.length <= 512 && v.wave.every(num)) n.wave = v.wave;
  if (isDay(v.snoozeUntil)) n.snoozeUntil = v.snoozeUntil;
  if (v.deleted === true) n.deleted = true;
  return n;
}

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const dayDate = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const addDays = (day: string, n: number) => {
  const d = dayDate(day);
  d.setDate(d.getDate() + n);
  return dayKey(d);
};
