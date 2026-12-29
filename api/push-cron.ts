// 毎晩21時ごろ（Vercel Cron・UTC 12時）、今日のチェック・夜のチェック・鏡の時間がまだの人に知らせる。直近30日にチェックがない人には送らない
import { FieldPath } from 'firebase-admin/firestore';
import { runCron, jstToday } from './_push';
import type { Req, Res } from './_push';
import { ACTIVE_WITHIN_DAYS, buildReminder } from './_reminder';
import type { DayDone, ItemLite } from './_reminder';

const isTiming = (v: unknown): v is ItemLite['timing'] => v === 'morning' || v === 'out' || v === 'night';

export default function handler(req: Req, res: Res): Promise<void> {
  return runCron(req, res, async (db, uid, today) => {
    const userRef = db.collection('users').doc(uid);
    const itemSnap = await userRef.collection('items').get();
    const items: ItemLite[] = [];
    itemSnap.forEach((d) => {
      const data = d.data();
      if (typeof data.title === 'string' && isTiming(data.timing)) items.push({ id: d.id, timing: data.timing });
    });
    if (items.length === 0) return null;

    // 日付（ドキュメントID）で直近30日ぶんだけ読む
    const from = jstToday(new Date(Date.parse(`${today}T12:00:00+09:00`) - ACTIVE_WITHIN_DAYS * 86_400_000));
    const daySnap = await userRef
      .collection('days')
      .where(FieldPath.documentId(), '>=', from)
      .where(FieldPath.documentId(), '<=', today)
      .get();
    const days: DayDone[] = daySnap.docs.map((d) => {
      const done = d.get('done');
      const ids = done && typeof done === 'object' ? Object.keys(done).filter((k) => (done as Record<string, unknown>)[k] === true) : [];
      const mirror = d.get('mirror');
      return { date: d.id, done: ids, mirror: Boolean(mirror && typeof mirror === 'object') };
    });

    const body = buildReminder(items, days, today);
    if (!body) return null;
    return { title: 'ととのえ日和', body, tag: 'daily-reminder' };
  });
}
