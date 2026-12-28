/** 会議・発表、初対面、家族や知人の前で、堂々と見せるための小さな練習 */
export interface Practice {
  id: string;
  title: string;
  how: string;
  /** どの場面で使うか */
  scenes: string;
}

export const PRACTICES: Practice[] = [
  { id: 'kirikiru', title: '語尾まで言い切る', how: '「〜かなと…」で終わらず「〜です。」で止める。会議と家で1回ずつ。', scenes: '会議・家族' },
  { id: 'pause', title: '一文ごとに1秒止まる', how: '句点で一呼吸置くと、早口が自然に落ち着きます。', scenes: 'すべての場面' },
  { id: 'eyes', title: '目線は一文に一人', how: '会議では一文ごとに見る人を変える。初対面は相手の目と眉間を行き来すれば十分です。', scenes: '会議・初対面' },
  { id: 'voice', title: '一番遠い人に届く声', how: '発表やオンライン会議で、少しだけ大きめに。', scenes: '発表・オンライン' },
  { id: 'first', title: '最初の一言を決めておく', how: '初対面は名前＋一言、会議は最初の発言を一つ用意しておく。', scenes: '初対面・会議' },
];

export const CALM_TIPS: { title: string; how: string }[] = [
  { title: '話す速さを半分に', how: '緊張すると速くなるので、「遅すぎるかな」くらいでちょうどいいです。' },
  { title: '言い換える', how: '「緊張している」を「準備ができてきた」と心の中で言い換える。' },
];

/** 呼吸ガイド：4秒吸って7秒で吐くを2回 */
export const BREATH = { inhale: 4, exhale: 7, rounds: 2 };
