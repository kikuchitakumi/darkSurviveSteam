// =============================================================
// CardZoom.ts  【View部品：カードを大きく表示して確認する】
// -------------------------------------------------------------
// デッキ一覧・ショップ・カード選択で、カードをクリックした時に
// 1枚だけ大きく出して、説明をじっくり読めるようにする。
// confirmLabel を渡すと「購入」「選ぶ」などの確定ボタンも出る。
// 戻り値は、確定ボタンが押されたら true。
// =============================================================
import { t } from '@/i18n';
import type { CardDef } from '@/model/types';
import { button, h } from '../dom';
import { cardName } from '../text';
import { three } from '../three/lazy';
import { createCardEl } from './CardView';
import { openModal } from './Modal';

export function openCardZoom(def: CardDef, opts: { numbers?: Record<string, number>; confirmLabel?: string } = {}): Promise<boolean> {
  return new Promise((resolve) => {
    let confirmed = false;
    const host = h('div.card-zoom', {}, [createCardEl(def, { numbers: opts.numbers })]);
    const footer = [button(opts.confirmLabel ? t('reward.back') : t('common.close'), () => m.close(), { se: 'se_cancel' })];
    if (opts.confirmLabel) footer.push(button(opts.confirmLabel, () => { confirmed = true; m.close(); }, { cls: 'primary', se: 'se_card_play' }));
    const m = openModal(cardName(def), host, { cls: 'modal-card-zoom', onClose: () => resolve(confirmed), footer });
    const wrap = m.el.parentElement;
    if (wrap) three.CardLayer?.attach({ host, parent: wrap, clip: m.body });
    // 確定ボタンが無い時は、カードをクリックしても閉じる
    if (!opts.confirmLabel) host.addEventListener('click', () => m.close());
  });
}
