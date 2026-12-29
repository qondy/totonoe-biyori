// 夜の「今日のチェックがまだ」通知の判定（Firestore に触らない小さな関数。node で確かめやすいように分けている）
import { daysBetween } from './_push';

/** 直近この日数のあいだに1回もチェックがない人には送らない（使っていない人を追いかけない） */
export const ACTIVE_WITHIN_DAYS = 30;

/** 「ととのった日」とみなすチェック率（src/ts/templates.ts の ACHIEVE_RATE と同じ） */
const ACHIEVE_RATE = 0.7;

export type Timing = 'morning' | 'out' | 'night';

export interface ItemLite {
  id: string;
  timing: Timing;
}

/** users/{uid}/days/{YYYY-MM-DD}（日本時間の日付）ごとの、チェックした項目ID */
export interface DayDone {
  date: string;
  done: string[];
  /** 鏡の前で1分をやった日なら true */
  mirror?: boolean;
}

/** 鏡の習慣のお知らせは、直近この日数に1回でも鏡の時間をやった人にだけ送る */
export const MIRROR_ACTIVE_DAYS = 7;

/**
 * 送るのは次のどちらかのときだけ（送らない日は null）。
 *  ・今日のチェックがまだ1つもない
 *  ・夜の項目があるのに、夜のチェックがまだ1つもない
 *  ・（上の2つに当たらないとき）直近7日に鏡の時間をやったのに、今日はまだ
 * どの場合も、直近30日にチェックした日がない人には送らない。
 */
export function buildReminder(items: ItemLite[], days: DayDone[], today: string): string | null {
  if (items.length === 0) return null;
  const active = days.some((d) => {
    const ago = daysBetween(d.date, today);
    return d.done.length > 0 && ago >= 0 && ago <= ACTIVE_WITHIN_DAYS;
  });
  if (!active) return null;

  const todayDone = new Set(days.find((d) => d.date === today)?.done ?? []);
  const doneN = items.filter((i) => todayDone.has(i.id)).length;
  const night = items.filter((i) => i.timing === 'night');
  const nightDone = night.filter((i) => todayDone.has(i.id)).length;

  if (doneN === 0) {
    return night.length > 0
      ? `今日のチェックはまだです。夜の${night.length}つだけでも点検しませんか？`
      : '今日のチェックはまだです。1つだけでも記録しませんか？';
  }
  if (night.length > 0 && nightDone === 0) {
    const need = Math.max(0, Math.ceil(items.length * ACHIEVE_RATE - 1e-9) - doneN);
    return need > 0
      ? `夜のチェック（${night.length}つ）がまだです。あと${need}つで今日は「ととのった日」です。`
      : `夜のチェック（${night.length}つ）がまだです。寝る前に点検しませんか？`;
  }
  const mirrorToday = days.some((d) => d.date === today && d.mirror);
  const mirrorRecent = days.some((d) => {
    const ago = daysBetween(d.date, today);
    return d.mirror && ago > 0 && ago <= MIRROR_ACTIVE_DAYS;
  });
  if (!mirrorToday && mirrorRecent) {
    return '今日の「鏡の前で1分」がまだです。寝る前に鏡の前でととのえませんか？';
  }
  return null;
}
