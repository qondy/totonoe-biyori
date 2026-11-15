// ととのえ日和のワクワク要素: ととのった日とケアのチェックの積み上げで、ランク（称号）が上がる。
// 保存データは増やさず、記録（days）から計算する。
import { DayLog } from './types';
import { RankDef, RankState, rankOf } from './wakuwaku';

export const RANKS: RankDef[] = [
  { name: '身だしなみ見習い', min: 0 },
  { name: 'こざっぱり人', min: 100 },
  { name: '清潔マスター', min: 300 },
  { name: '好印象の達人', min: 600 },
  { name: 'ととのえ名人', min: 1000 },
  { name: 'ととのえの神様', min: 1600 },
];

export const XP_HINT = 'ととのった日 +10 / チェック1つ +1';

/** 経験値 = ととのった日×10 + 項目をチェックした回数（achievedOn は呼び出し側の達成判定） */
export function computeRank(days: Map<string, DayLog>, achievedOn: (key: string) => boolean): RankState {
  let xp = 0;
  days.forEach((d, key) => {
    xp += d.done.size;
    if (achievedOn(key)) xp += 10;
  });
  return rankOf(xp, RANKS);
}
