// =============================================================
// lazy.ts  【View/3D：3D 描画（three.js）を後から読み込む】
// -------------------------------------------------------------
// three.js は大きい（約600KB）ので、最初の読み込みには含めず、起動時に別に読み込む。
// 軽量モード（?mobile=1）では 3D を使わないので、一切読み込まない。
// 使う側は three.CardLayer?.attach(...) のように書く（未読込・軽量モードなら null ＝ 通常のカード表示）。
// =============================================================
import { LITE_MODE } from '@/core/device';
import type { BattleWorld } from './BattleWorld';
import type { CardLayer } from './CardLayer';

export const three: { BattleWorld: typeof BattleWorld | null; CardLayer: typeof CardLayer | null } = {
  BattleWorld: null,
  CardLayer: null,
};

/** 3D 描画の部品を読み込む（失敗しても 2D 表示で続行する） */
export async function loadThree(): Promise<void> {
  if (LITE_MODE) return;
  try {
    const [bw, cl] = await Promise.all([import('./BattleWorld'), import('./CardLayer')]);
    three.BattleWorld = bw.BattleWorld;
    three.CardLayer = cl.CardLayer;
  } catch (e) {
    console.warn('3D 描画を読み込めなかったため、通常の表示で続行します', e);
  }
}
