import { addDays, dateKey, todayKey } from './dates';
import { periodicInfo, PeriodicStatus } from './stats';
import { CareItem, DayLog, PeriodicItem, Timing } from './types';

/** 清潔感で人がよく見る7か所 */
export type LookArea = 'hair' | 'skin' | 'hands' | 'clothes' | 'smell' | 'belongings' | 'posture';

export interface LookAreaDef {
  id: LookArea;
  label: string;
  /** 人から見てどこが気になるか（ひとことで） */
  hint: string;
  /** 項目名に含まれていたらこの場所とみなすことば */
  keywords: string[];
  /** まだ項目がないときにワンタップで足せる毎日の点検 */
  suggest: { title: string; timing: Timing };
}

/** 表示の順番（頭から足元、最後に全体） */
export const LOOK_AREAS: LookAreaDef[] = [
  {
    id: 'hair', label: '髪', hint: '寝ぐせがなく、長さが整っている',
    keywords: ['髪', '寝ぐせ', '寝癖', '散髪', 'ヘア', '頭皮', 'フケ', 'シャンプー'],
    suggest: { title: '髪をととのえる（寝ぐせ）', timing: 'morning' },
  },
  {
    id: 'skin', label: '肌・ひげ', hint: 'テカリや乾燥が目立たず、剃り残しがない',
    keywords: ['肌', '洗顔', 'スキンケア', '保湿', '日焼け', 'ヒゲ', 'ひげ', '髭', '眉', '鼻', '耳', 'リップ', '唇', 'テカリ'],
    suggest: { title: 'ヒゲの剃り残し・肌のテカリ', timing: 'morning' },
  },
  {
    id: 'hands', label: '手・爪', hint: '爪が短く、指先がきれい',
    keywords: ['爪', 'ささくれ', 'ハンドクリーム', '手元', '手洗', '指先', '手'],
    suggest: { title: '手・爪の汚れとささくれ', timing: 'out' },
  },
  {
    id: 'clothes', label: '服', hint: 'シワ・毛玉・首まわりのよれがなく、サイズが合っている',
    keywords: ['服', 'シワ', 'しわ', '毛玉', 'アイロン', 'シャツ', '襟', 'えり', 'よれ', 'ホコリ', 'ほこり'],
    suggest: { title: '服のシワ・汚れ・毛玉', timing: 'out' },
  },
  {
    id: 'smell', label: 'におい', hint: '汗や口臭がなく、香りも強すぎない',
    keywords: ['におい', '匂い', '臭', '口臭', '汗', '制汗', '香水', '歯', 'フロス', '舌', 'デオドラント'],
    suggest: { title: '口臭・汗のにおいケア', timing: 'out' },
  },
  {
    id: 'belongings', label: '靴・持ち物', hint: '靴の汚れやカバンの傷みが目立たない',
    keywords: ['靴', 'くつ', 'カバン', 'かばん', 'バッグ', '財布', 'ハンカチ', 'ティッシュ', 'メガネ', '眼鏡', '持ち物'],
    suggest: { title: '靴の汚れ・カバンの中', timing: 'out' },
  },
  {
    id: 'posture', label: '姿勢・表情', hint: '背すじが伸びて、表情が明るい',
    keywords: ['姿勢', '表情', '笑顔', '背すじ', '背筋', '猫背', '口角'],
    suggest: { title: '鏡で姿勢と表情をチェック', timing: 'out' },
  },
];

/** 項目名から見るべき場所を探す順番（重なりやすいことばを先に判定する） */
const MATCH_ORDER: LookArea[] = ['posture', 'belongings', 'hands', 'clothes', 'smell', 'hair', 'skin'];

const DEF_BY_ID = new Map(LOOK_AREAS.map((d) => [d.id, d]));

export const areaDef = (id: LookArea): LookAreaDef => DEF_BY_ID.get(id) as LookAreaDef;

/** 項目名から、人が見る7か所のどれにあたるかを推定する。当てはまらなければ null */
export function areaOf(title: string): LookArea | null {
  for (const id of MATCH_ORDER) {
    if (areaDef(id).keywords.some((k) => title.includes(k))) return id;
  }
  return null;
}

/** 直近何日ぶんで「できている度合い」を見るか */
export const LOOK_DAYS = 7;
/** この割合以上なら「ととのっている」 */
export const LOOK_GOOD = 0.7;

export interface AreaSummary {
  def: LookAreaDef;
  items: CareItem[];
  periodic: PeriodicItem[];
  /** 毎日の点検の直近7日のチェック率。毎日の点検がなければ null */
  rate: number | null;
  /** 周期ケアのうち、いちばん急ぐものの状態 */
  periodicStatus: PeriodicStatus | null;
  /** 並べ替え用の点数（0〜1、低いほど手薄）。項目がまったくなければ -1 */
  score: number;
  /** 毎日の点検を今日足したばかり（まだ手薄かどうか判断しない） */
  fresh: boolean;
}

const PERIODIC_SCORE: Record<PeriodicStatus, number> = { ok: 0.8, soon: 0.6, none: 0.4, over: 0.2 };
const PERIODIC_URGENCY: PeriodicStatus[] = ['over', 'soon', 'none', 'ok'];

export function summarizeAreas(
  items: CareItem[],
  periodic: PeriodicItem[],
  days: Map<string, DayLog>,
  today = todayKey(),
): AreaSummary[] {
  return LOOK_AREAS.map((def) => {
    const areaItems = items.filter((i) => areaOf(i.title) === def.id);
    const areaPeriodic = periodic.filter((p) => areaOf(p.title) === def.id);

    let rate: number | null = null;
    if (areaItems.length > 0) {
      let total = 0;
      let done = 0;
      for (let i = LOOK_DAYS - 1; i >= 0; i--) {
        const key = addDays(today, -i);
        const log = days.get(key);
        areaItems.forEach((it) => {
          // 項目を作る前の日は数えない
          if (dateKey(new Date(it.createdAt)) > key) return;
          total++;
          if (log?.done.has(it.id)) done++;
        });
      }
      rate = total > 0 ? done / total : 0;
    }

    let periodicStatus: PeriodicStatus | null = null;
    if (areaPeriodic.length > 0) {
      const statuses = areaPeriodic.map((p) => periodicInfo(p, today).status);
      periodicStatus = PERIODIC_URGENCY.find((s) => statuses.includes(s)) ?? null;
    }

    let score: number;
    if (rate !== null) {
      score = periodicStatus === 'over' ? Math.max(0, rate - 0.3) : rate;
    } else if (periodicStatus !== null) {
      score = PERIODIC_SCORE[periodicStatus];
    } else {
      score = -1;
    }

    const fresh = areaItems.length > 0 && areaPeriodic.length === 0
      && areaItems.every((it) => dateKey(new Date(it.createdAt)) === today);

    return { def, items: areaItems, periodic: areaPeriodic, rate, periodicStatus, score, fresh };
  });
}

export interface LookHeadline {
  kind: 'empty' | 'weak' | 'good';
  text: string;
  /** 気にかけたい場所（いちばん手薄、または未点検のもの） */
  focus: AreaSummary | null;
}

/** 一番上に出す、今いちばん気にかけたい場所のひとこと */
export function lookHeadline(list: AreaSummary[]): LookHeadline {
  const empty = list.filter((a) => a.score < 0);
  if (empty.length > 0) {
    const names = empty.map((a) => `「${a.def.label}」`).join('');
    return {
      kind: 'empty',
      text: `${names}はまだ点検していません。人から見られやすい場所なので、ひとつ足しておくと安心です`,
      focus: empty[0],
    };
  }
  const judged = list.filter((a) => !a.fresh);
  const weakest = judged.length > 0 ? judged.reduce((a, b) => (b.score < a.score ? b : a)) : null;
  if (!weakest || weakest.score >= LOOK_GOOD) {
    return { kind: 'good', text: '7か所とも、この1週間ととのっています。この調子です', focus: null };
  }
  const lead = weakest.periodicStatus === 'over'
    ? `「${weakest.def.label}」の周期ケアが目安を過ぎています。`
    : `この1週間でいちばん手薄なのは「${weakest.def.label}」です。`;
  return {
    kind: 'weak',
    text: `${lead}人は「${weakest.def.hint}」かを見ています`,
    focus: weakest,
  };
}
