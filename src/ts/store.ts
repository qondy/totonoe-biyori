import {
  collection, doc, onSnapshot, setDoc, addDoc, updateDoc, deleteDoc, deleteField,
  serverTimestamp, writeBatch, Timestamp,
} from 'firebase/firestore';
import { db } from './firebase';
import { isTiming } from './templates';
import { CareItem, DayLog, PeriodicItem, Timing } from './types';
import { PlanStep } from './care-set';

type ErrorHandler = (err: Error) => void;

const toMillis = (v: unknown): number => (v instanceof Timestamp ? v.toMillis() : Date.now());
const isDateKey = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

// ===== 毎日のチェック項目 =====
export function subscribeItems(uid: string, onData: (items: CareItem[]) => void, onError: ErrorHandler): () => void {
  return onSnapshot(collection(db, 'users', uid, 'items'), (snap) => {
    const list: CareItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      if (typeof data.title !== 'string' || !isTiming(data.timing)) return;
      list.push({ id: d.id, title: data.title, timing: data.timing, createdAt: toMillis(data.createdAt) });
    });
    list.sort((a, b) => a.createdAt - b.createdAt);
    onData(list);
  }, onError);
}

export async function createItem(uid: string, title: string, timing: Timing): Promise<void> {
  await addDoc(collection(db, 'users', uid, 'items'), { title, timing, createdAt: serverTimestamp() });
}

export function updateItem(uid: string, id: string, title: string, timing: Timing): Promise<void> {
  return updateDoc(doc(db, 'users', uid, 'items', id), { title, timing });
}

export function deleteItem(uid: string, id: string): Promise<void> {
  return deleteDoc(doc(db, 'users', uid, 'items', id));
}

// ===== 周期ケア =====
export function subscribePeriodic(uid: string, onData: (items: PeriodicItem[]) => void, onError: ErrorHandler): () => void {
  return onSnapshot(collection(db, 'users', uid, 'periodic'), (snap) => {
    const list: PeriodicItem[] = [];
    snap.forEach((d) => {
      const data = d.data();
      const interval = Number(data.intervalDays);
      if (typeof data.title !== 'string' || !Number.isFinite(interval) || interval < 1) return;
      list.push({
        id: d.id,
        title: data.title,
        intervalDays: Math.floor(interval),
        lastDone: isDateKey(data.lastDone) ? data.lastDone : null,
        createdAt: toMillis(data.createdAt),
      });
    });
    onData(list);
  }, onError);
}

export async function createPeriodic(uid: string, title: string, intervalDays: number, lastDone: string | null): Promise<void> {
  await addDoc(collection(db, 'users', uid, 'periodic'), { title, intervalDays, lastDone, createdAt: serverTimestamp() });
}

export function updatePeriodic(uid: string, id: string, title: string, intervalDays: number, lastDone: string | null): Promise<void> {
  return updateDoc(doc(db, 'users', uid, 'periodic', id), { title, intervalDays, lastDone });
}

export function markPeriodicDone(uid: string, id: string, date: string): Promise<void> {
  return updateDoc(doc(db, 'users', uid, 'periodic', id), { lastDone: date });
}

export function deletePeriodic(uid: string, id: string): Promise<void> {
  return deleteDoc(doc(db, 'users', uid, 'periodic', id));
}

// ===== 日ごとの記録 =====
export function subscribeDays(uid: string, onData: (days: Map<string, DayLog>) => void, onError: ErrorHandler): () => void {
  return onSnapshot(collection(db, 'users', uid, 'days'), (snap) => {
    const map = new Map<string, DayLog>();
    snap.forEach((d) => {
      const data = d.data();
      const done = new Set<string>();
      if (data.done && typeof data.done === 'object') {
        Object.entries(data.done as Record<string, unknown>).forEach(([k, v]) => {
          if (v === true) done.add(k);
        });
      }
      const total = typeof data.total === 'number' && data.total > 0 ? Math.floor(data.total) : 0;
      const note = typeof data.note === 'string' && data.note.trim() ? data.note.slice(0, 200) : undefined;
      const practice = new Set<string>();
      if (data.practice && typeof data.practice === 'object') {
        Object.entries(data.practice as Record<string, unknown>).forEach(([k, v]) => {
          if (v === true) practice.add(k);
        });
      }
      const mirror = data.mirror && typeof data.mirror === 'object' && Array.isArray((data.mirror as { fixed?: unknown }).fixed)
        ? ((data.mirror as { fixed: unknown[] }).fixed.filter((v) => typeof v === 'string') as string[])
        : undefined;
      map.set(d.id, { date: d.id, done, total, note, practice, mirror });
    });
    onData(map);
  }, onError);
}

/** その日の項目のチェックを付け外しする。total は記録時点の項目数 */
export function setCheck(uid: string, date: string, itemId: string, on: boolean, total: number): Promise<void> {
  return setDoc(doc(db, 'users', uid, 'days', date), {
    done: { [itemId]: on ? true : deleteField() },
    total,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

// ===== テンプレート投入 =====
export async function seedTemplates(
  uid: string,
  items: { title: string; timing: Timing }[],
  periodic: { title: string; intervalDays: number }[],
): Promise<void> {
  const batch = writeBatch(db);
  // createdAt の並び順を保つため、1ms ずつずらしたクライアント時刻で入れる
  const base = Date.now();
  items.forEach((it, i) => {
    batch.set(doc(collection(db, 'users', uid, 'items')), {
      title: it.title, timing: it.timing, createdAt: Timestamp.fromMillis(base + i),
    });
  });
  periodic.forEach((p, i) => {
    batch.set(doc(collection(db, 'users', uid, 'periodic')), {
      title: p.title, intervalDays: p.intervalDays, lastDone: null, createdAt: Timestamp.fromMillis(base + i),
    });
  });
  await batch.commit();
}

// ===== セットの一括反映 =====
export async function applyPlan(uid: string, steps: PlanStep[]): Promise<void> {
  const batch = writeBatch(db);
  const base = Date.now();
  steps.forEach((s, i) => {
    switch (s.kind) {
      case 'createItem':
        batch.set(doc(collection(db, 'users', uid, 'items')), {
          title: s.title, timing: s.timing, createdAt: Timestamp.fromMillis(base + i),
        });
        break;
      case 'updateItem':
        batch.update(doc(db, 'users', uid, 'items', s.id), { title: s.title, timing: s.timing });
        break;
      case 'createPeriodic':
        batch.set(doc(collection(db, 'users', uid, 'periodic')), {
          title: s.title, intervalDays: s.intervalDays, lastDone: null, createdAt: Timestamp.fromMillis(base + i),
        });
        break;
      default:
        batch.update(doc(db, 'users', uid, 'periodic', s.id), { title: s.title, intervalDays: s.intervalDays, lastDone: s.lastDone });
    }
  });
  await batch.commit();
}

// ===== 設定（今月のテーマ） =====
export interface Meta {
  /** テーマを決めた月（YYYY-MM） */
  focusMonth: string | null;
  focusArea: string | null;
  /** 改善ステップの番号（0始まり）。始めていなければ null */
  kaizenIndex: number | null;
  /** 今のステップを始めた日（YYYY-MM-DD） */
  kaizenStart: string | null;
  /** 初対面の最初の一言 */
  firstIntro: string;
  /** 会議の最初の発言 */
  firstMeeting: string;
}

export function subscribeMeta(uid: string, onData: (meta: Meta) => void, onError: ErrorHandler): () => void {
  return onSnapshot(doc(db, 'users', uid, 'meta', 'settings'), (snap) => {
    const data = snap.data() ?? {};
    onData({
      focusMonth: typeof data.focusMonth === 'string' && /^\d{4}-\d{2}$/.test(data.focusMonth) ? data.focusMonth : null,
      focusArea: typeof data.focusArea === 'string' ? data.focusArea : null,
      kaizenIndex: Number.isInteger(data.kaizenIndex) && data.kaizenIndex >= 0 ? data.kaizenIndex : null,
      kaizenStart: isDateKey(data.kaizenStart) ? data.kaizenStart : null,
      firstIntro: typeof data.firstIntro === 'string' ? data.firstIntro.slice(0, 200) : '',
      firstMeeting: typeof data.firstMeeting === 'string' ? data.firstMeeting.slice(0, 200) : '',
    });
  }, onError);
}

export function setFocus(uid: string, month: string, area: string | null): Promise<void> {
  return setDoc(doc(db, 'users', uid, 'meta', 'settings'), {
    focusMonth: area ? month : null,
    focusArea: area,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export function setKaizen(uid: string, index: number | null, start: string | null): Promise<void> {
  return setDoc(doc(db, 'users', uid, 'meta', 'settings'), {
    kaizenIndex: index,
    kaizenStart: start,
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

/** その日の一言メモを保存する（空なら消す） */
export function setNote(uid: string, date: string, note: string): Promise<void> {
  return setDoc(doc(db, 'users', uid, 'days', date), {
    note: note ? note.slice(0, 200) : deleteField(),
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

/** 堂々と見せる練習のチェックを付け外しする（ととのった日の判定には入れない） */
export function setPractice(uid: string, date: string, id: string, on: boolean): Promise<void> {
  return setDoc(doc(db, 'users', uid, 'days', date), {
    practice: { [id]: on ? true : deleteField() },
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

export function setFirstLines(uid: string, intro: string, meeting: string): Promise<void> {
  return setDoc(doc(db, 'users', uid, 'meta', 'settings'), {
    firstIntro: intro.slice(0, 200),
    firstMeeting: meeting.slice(0, 200),
    updatedAt: serverTimestamp(),
  }, { merge: true });
}

/** 鏡の前で1分をやった記録（直したところ） */
export function setMirror(uid: string, date: string, fixed: string[]): Promise<void> {
  return setDoc(doc(db, 'users', uid, 'days', date), {
    mirror: { fixed, at: serverTimestamp() },
    updatedAt: serverTimestamp(),
  }, { merge: true });
}
