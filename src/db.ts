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
