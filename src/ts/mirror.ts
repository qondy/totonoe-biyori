/** 鏡の前で1分：上から順に1か所ずつ見ていく */
export interface MirrorStep {
  id: string;
  title: string;
  look: string;
}

export const MIRROR_STEPS: MirrorStep[] = [
  { id: 'hair', title: '髪', look: '寝ぐせ・はね・前髪の向きを見る' },
  { id: 'skin', title: '肌・ひげ', look: 'テカリ・乾燥・剃り残しがないか' },
  { id: 'brow', title: '眉・鼻・耳まわり', look: 'はみ出した毛がないか、明るい所で顔を近づけて' },
  { id: 'mouth', title: '口元', look: '歯に何かついていないか、唇が乾いていないか' },
  { id: 'face', title: '表情', look: '口角を少し上げて3秒。これが今日の顔' },
  { id: 'clothes', title: '服', look: '襟・袖口・胸元のシワとシミ、毛玉を見る' },
  { id: 'hands', title: '手・爪', look: '爪の長さと汚れ、ささくれを見る' },
  { id: 'posture', title: '姿勢', look: '横を向いて、耳・肩・腰が縦にそろっているか' },
];

export const MIRROR_HINT = '歯みがきのあと、そのまま鏡の前で。毎日同じタイミングにすると続きやすくなります。';
