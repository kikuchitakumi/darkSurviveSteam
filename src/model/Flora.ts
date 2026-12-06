// =============================================================
// Flora.ts  【Model：仲間フローラの力（戦闘外）】
// -------------------------------------------------------------
// ろうそくが20%を下回ると、画面の数字が全て赤くなる。
// その時だけ、フローラは「階数」や「ステータス」の数字も倍にできる（隠し要素）。
//  ・代償：ろうそくが 5% 縮む
//  ・回数：1回のランで2回まで
//  ・階数は、次のボス階の1つ手前までしか進めない（ボスは飛ばせない）
// =============================================================
import { BALANCE } from '@/config/balance';
import type { GameState } from './GameState';
import type { StatKey } from './types';

export const FLORA_HIDDEN_COST = 5;
export const FLORA_HIDDEN_MAX = 2;

export type FloraNumber = 'floor' | StatKey;

/** 隠しの力を使えるか。使えない時は理由を返す */
export function floraHiddenBlock(gs: GameState): string | null {
  if (gs.getFlag('flora_ally') <= 0) return 'いない';
  if (!gs.candleOn || gs.candleRatio >= BALANCE.CANDLE.ALL_RED_BELOW) return '赤くない';
  if (gs.getFlag('flora_hidden') >= FLORA_HIDDEN_MAX) return '使い切った';
  if (gs.candle <= FLORA_HIDDEN_COST + 1) return '灯りが足りない';
  return null;
}

/** 階数の倍化で行ける階（行けないなら null） */
export function floraJumpTarget(floor: number): number | null {
  const nextBoss = Math.ceil((floor + 1) / BALANCE.BOSS_INTERVAL) * BALANCE.BOSS_INTERVAL;
  const to = Math.min(floor * 2, nextBoss - 1);
  return to > floor ? to : null;
}

/** 赤い数字を倍にする。成功したら結果の説明、できなければ null */
export function floraDoubleNumber(gs: GameState, what: FloraNumber): string | null {
  if (floraHiddenBlock(gs)) return null;
  let text: string;
  if (what === 'floor') {
    const to = floraJumpTarget(gs.data.floor);
    if (to === null) return null;
    text = `${gs.data.floor}階 → ${to}階`;
    gs.data.floor = to;
    gs.data.currentRoutes = null;
    gs.data.chosenRoute = null;
  } else {
    const base = gs.data.baseStats[what];
    if (base <= 0 || base >= BALANCE.STAT_MAX) return null;
    gs.addBaseStat(what, base);
    text = `${base} → ${gs.data.baseStats[what]}`;
  }
  gs.setFlag('flora_hidden', gs.getFlag('flora_hidden') + 1);
  gs.addCandle(-FLORA_HIDDEN_COST);
  return text;
}
