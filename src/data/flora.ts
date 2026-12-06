// =============================================================
// flora.ts  【データ：仲間フローラ（20F〜29F）】
// -------------------------------------------------------------
// フローラは仲間の間（フラグ flora_ally）、毎ターン1枚「フローラのカード」を差し出す。
// プレイヤーは HUD の「フローラ」から、そのカードを使ってもらえる（自動で使う設定もある）。
// カードは主人公のデッキとは別の、フローラ専用のデッキ（自分では引かず、毎ターン抽選）。
// 数値は階が上がるほど少し大きくなる（Combat.floraEffects）。
// =============================================================
import type { Effect } from '@/model/types';

export interface FloraCardDef {
  id: string;
  name: string;
  description: string;
  effects: Effect[];
  /** 抽選の重み */
  weight: number;
}

export const FLORA_CARDS: FloraCardDef[] = [
  { id: 'flora_heal', name: '癒しの花', description: 'HPを回復する。', weight: 4, effects: [{ kind: 'heal', amount: 8, scale: 'mag', mult: 0.5 }] },
  { id: 'flora_wall', name: '蔦の壁', description: 'シールドを得る。', weight: 4, effects: [{ kind: 'block', amount: 10, scale: 'none' }] },
  { id: 'flora_thorn', name: '棘の蔓', description: '敵全体にダメージを与える。', weight: 3, effects: [{ kind: 'damage', amount: 7, scale: 'none', target: 'all' }] },
  { id: 'flora_pollen', name: '眠りの花粉', description: '敵全体を衰弱させる。', weight: 2, effects: [{ kind: 'status', status: 'weak', amount: 2, scale: 'none', target: 'all' }] },
  { id: 'flora_bless', name: '花の祝福', description: 'APを1得る。', weight: 2, effects: [{ kind: 'gainAp', amount: 1 }] },
  { id: 'flora_lullaby', name: '子守唄', description: '敵全体に呪いを付与する。', weight: 2, effects: [{ kind: 'status', status: 'curse', amount: 2, scale: 'none', target: 'all' }] },
];

export function getFloraCard(id: string): FloraCardDef {
  return FLORA_CARDS.find((c) => c.id === id)!;
}

/** 話しかけた時のセリフ（状況別） */
export const FLORA_LINES = {
  normal: [
    '花はね、暗いところでも咲くんです。……あなたも、きっと。',
    '大丈夫。私がついています。',
    'ここまで来られたのは、あなたが諦めなかったからですよ。',
    '少し休んでもいいんです。灯りは、逃げませんから。',
    '勇者さまの話、また聞いてくださいますか？ ……なんて、今は先を急ぎましょう。',
  ],
  lowHp: ['血が……！ 無理はしないでください。', '痛いですよね。……私の花で、少しは楽になりますか？'],
  lowCandle: ['灯りが、小さくなっています。足元に気をつけて。', '暗くなるほど、見えないものが増えます。……でも、私には聞こえるんです。'],
  boss: ['この先に、大きな気配があります。……深呼吸を。', '怖いのは、当たり前です。それでも進むあなたを、私は信じています。'],
  veryLowCandle: ['……全部、赤く見えませんか？ 私にだけ見える数字が、あるんです。', '灯りが消えそうな時にだけ、使える力があります。……内緒ですよ。'],
};
