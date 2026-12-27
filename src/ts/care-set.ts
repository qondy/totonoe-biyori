import { LookArea, areaOf } from './look-points';
import { CareItem, PeriodicItem, Timing } from './types';

interface SetDaily {
  area: LookArea;
  title: string;
  timing: Timing;
  /** 置きかえ候補とみなす、今ある項目名のことば（空なら置きかえずに追加だけ） */
  match: string[];
}

interface SetPeriodic {
  area: LookArea;
  title: string;
  intervalDays: number;
  match: string[];
}

export type CareSetId = 'nail-clothes-shoes' | 'smell' | 'confidence' | 'skin-night';

export interface CareSet {
  id: CareSetId;
  name: string;
  /** どんなセットか（ひとこと） */
  lead: string;
  daily: SetDaily[];
  periodic: SetPeriodic[];
  /** あると便利な道具（名前と用途だけ。値段や売り場は変わるので載せない） */
  tools: string[];
  /** 気をつけたいこと */
  note?: string;
  /** 改善ステップの中だけで使う（セット一覧には出さない） */
  stepOnly?: boolean;
}

export const CARE_SETS: CareSet[] = [
  {
    id: 'nail-clothes-shoes',
    name: '爪・手、服、靴の清潔感セット',
    lead: '毎朝1分（出かける前の3つ）と週1回15分（7日おきの3つ）。仕事や面接の前の晩は、週1の3つだけ先に済ませれば当日の朝は外出前の3つで足ります。',
    daily: [
      { area: 'hands', title: '手を洗ってハンドクリームを少し（乾燥・ささくれ）', timing: 'out', match: ['ハンドクリーム', '手・爪', '手元', '手'] },
      { area: 'clothes', title: '襟・袖口・胸元のシワとシミを見る', timing: 'out', match: ['シワ', 'シミ', '襟', '服'] },
      { area: 'belongings', title: '靴のつま先を見て、汚れていたらさっと拭く', timing: 'out', match: ['靴'] },
    ],
    periodic: [
      { area: 'hands', title: '爪切り＋やすりで角を丸める（白い部分1mm以下・爪の間も）', intervalDays: 7, match: ['爪'] },
      { area: 'clothes', title: '来週のシャツをハンガーでシワ伸ばし・毛玉取り', intervalDays: 7, match: ['シャツ', '毛玉', 'アイロン'] },
      { area: 'belongings', title: '靴の汚れ落とし・かかとのすり減りチェック', intervalDays: 7, match: ['靴'] },
    ],
    tools: ['爪やすり（ガラス製）', '毛玉取り（充電式）', '靴の汚れ落とし（消しゴムタイプ）'],
  },
  {
    id: 'smell',
    name: 'においケアセット',
    lead: 'わき・汗、頭皮と首の後ろ、足と靴、口臭、全体の5か所を毎日ケア。枕カバーは週2回（3日おき）の周期ケアにします。',
    daily: [
      { area: 'smell', title: '制汗剤は夜、乾いた肌に塗る（わき・汗）', timing: 'night', match: [] },
      { area: 'smell', title: 'においケア：シャンプーは指の腹で2分、耳の後ろと首の後ろも洗う', timing: 'night', match: [] },
      { area: 'smell', title: '足のにおい：指の間まで洗って、よく乾かす', timing: 'night', match: [] },
      { area: 'smell', title: '歯みがきのあとに舌も軽くみがく（口臭）', timing: 'night', match: [] },
      { area: 'clothes', title: '汗をかいた服は早めに洗う', timing: 'night', match: [] },
      { area: 'belongings', title: '同じ靴は2日続けて履かない', timing: 'out', match: [] },
      { area: 'smell', title: '水をこまめに飲む（口臭予防）', timing: 'out', match: [] },
    ],
    periodic: [
      { area: 'smell', title: '枕カバーを替える（におい対策・週2回）', intervalDays: 3, match: ['枕'] },
    ],
    tools: ['頭皮・体の皮脂のにおい向けの薬用ボディソープ', 'わき用のロールオン制汗剤', '足の指の間に塗る制汗クリーム'],
    note: 'においが急に強くなったり、今までと違うにおいがしたりしたら、一度内科で相談を。口臭が続くときは歯医者さんへ。',
  },
  {
    id: 'confidence',
    name: '見た目の自信セット',
    lead: '月1回、同じ場所・同じ光・同じ格好で写真を撮って、少しずつの変化を目で確かめます。あわせて上の「今月のテーマ」で1か月に1つずつ取り組みましょう。',
    daily: [],
    periodic: [
      { area: 'posture', title: '変化の記録：同じ場所・同じ光・同じ格好で写真を撮る（月1回）', intervalDays: 30, match: ['写真'] },
    ],
    tools: [],
  },
  {
    id: 'skin-night',
    name: '肌の夜の手順',
    lead: '夜の洗顔と保湿を4つの手順で。今ある夜の「洗顔・スキンケア」は置きかえます。',
    daily: [
      { area: 'skin', title: '洗顔：ぬるま湯で濡らし、泡2プッシュをこすらず30秒', timing: 'night', match: ['洗顔', 'スキンケア'] },
      { area: 'skin', title: '洗顔のすすぎは20回、タオルは押し当てるだけ', timing: 'night', match: [] },
      { area: 'skin', title: '保湿：1分以内に化粧水を顔全体へ', timing: 'night', match: [] },
      { area: 'skin', title: '鏡で頬・小鼻・あごのカサつきとテカりを見て一言メモ', timing: 'night', match: [] },
    ],
    periodic: [],
    tools: ['泡タイプの洗顔料', '顔にも使える化粧水'],
    stepOnly: true,
  },
];

export const careSet = (id: CareSetId): CareSet => CARE_SETS.find((s) => s.id === id) as CareSet;

export type PlanStep =
  | { kind: 'createItem'; title: string; timing: Timing }
  | { kind: 'updateItem'; id: string; from: string; title: string; timing: Timing }
  | { kind: 'createPeriodic'; title: string; intervalDays: number }
  | { kind: 'updatePeriodic'; id: string; from: string; title: string; intervalDays: number; lastDone: string | null };

const ALL_SET_TITLES = new Set(CARE_SETS.flatMap((s) => [...s.daily.map((d) => d.title), ...s.periodic.map((p) => p.title)]));

/**
 * セットを入れるときの手順を作る。
 * 同じ名前がすでにあれば何もしない。同じ場所の近い項目（例: 靴の汚れ、爪切り）があれば置きかえ、なければ追加する。
 */
export function buildSetPlan(set: CareSet, items: CareItem[], periodic: PeriodicItem[]): PlanStep[] {
  const steps: PlanStep[] = [];

  const usedItems = new Set<string>();
  set.daily.forEach((d) => {
    if (items.some((i) => i.title === d.title)) return;
    const near = d.match.length === 0 ? undefined : items.find((i) => !usedItems.has(i.id) && !ALL_SET_TITLES.has(i.title)
      && i.timing === d.timing && areaOf(i.title) === d.area && d.match.some((k) => i.title.includes(k)));
    if (near) {
      usedItems.add(near.id);
      steps.push({ kind: 'updateItem', id: near.id, from: near.title, title: d.title, timing: d.timing });
    } else {
      steps.push({ kind: 'createItem', title: d.title, timing: d.timing });
    }
  });

  const usedPeriodic = new Set<string>();
  set.periodic.forEach((w) => {
    if (periodic.some((p) => p.title === w.title)) return;
    const near = periodic.find((p) => !usedPeriodic.has(p.id) && !ALL_SET_TITLES.has(p.title)
      && (areaOf(p.title) === w.area || areaOf(p.title) === null) && w.match.some((k) => p.title.includes(k)));
    if (near) {
      usedPeriodic.add(near.id);
      steps.push({
        kind: 'updatePeriodic', id: near.id, from: near.title, title: w.title, intervalDays: w.intervalDays, lastDone: near.lastDone,
      });
    } else {
      steps.push({ kind: 'createPeriodic', title: w.title, intervalDays: w.intervalDays });
    }
  });
  return steps;
}

const TIMING_JA: Record<Timing, string> = { morning: '朝', out: '外出前', night: '夜' };

/** 確認ダイアログに出す説明 */
export function describePlan(steps: PlanStep[]): string {
  return steps.map((s) => {
    switch (s.kind) {
      case 'createItem': return `・${TIMING_JA[s.timing]}に追加：${s.title}`;
      case 'updateItem': return `・${TIMING_JA[s.timing]}「${s.from}」→「${s.title}」`;
      case 'createPeriodic': return `・${s.intervalDays}日おきの周期ケアに追加：${s.title}`;
      default: return `・周期ケア「${s.from}」→「${s.title}」（${s.intervalDays}日おき、前回の日付はそのまま）`;
    }
  }).join('\n');
}

/** 前の晩に済ませる3つ（爪・シャツのシワ・靴）。セットの名前がなければ同じ場所の近い周期ケアを使う */
export function nightBeforeItems(periodic: PeriodicItem[]): { label: string; item: PeriodicItem | null }[] {
  const labels = ['爪', 'シャツのシワ', '靴'];
  return careSet('nail-clothes-shoes').periodic.map((w, i) => {
    const exact = periodic.find((p) => p.title === w.title);
    const near = exact ?? periodic.find((p) => areaOf(p.title) === w.area && w.match.some((k) => p.title.includes(k))) ?? null;
    return { label: labels[i], item: near };
  });
}
