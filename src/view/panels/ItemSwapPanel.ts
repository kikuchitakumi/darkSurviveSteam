// =============================================================
// ItemSwapPanel.ts  【View：アイテム枠がいっぱいの時に、持ち物と交換するか選ぶ】
// -------------------------------------------------------------
// 拾ったアイテムを持てない時に、今持っているアイテムのどれかと交換できる。
// 交換したら true、拾うのをやめたら false を返す。
// =============================================================
import { getItem } from '@/data/items';
import { t } from '@/i18n';
import type { GameState } from '@/model/GameState';
import { asset, button, h } from '../dom';
import { openModal } from '../components/Modal';
import { itemDesc, itemName } from '../text';

export function offerItemSwap(gs: GameState, newItemId: string): Promise<boolean> {
  return new Promise((resolve) => {
    let swapped = false;
    const nu = getItem(newItemId);
    const row = (id: string, label: string, onPick?: () => void) => {
      const def = getItem(id);
      const el = h(`div.swap-item${onPick ? '.pickable' : ''}`, {}, [
        h('img', { src: asset(def.image) }),
        h('div.swap-text', {}, [h('div.swap-name', {}, `${label}${itemName(def)}`), h('div.swap-desc', {}, itemDesc(def).replace('{heal}', '15+'))]),
      ]);
      if (onPick) el.addEventListener('click', onPick);
      return el;
    };
    const body = h('div.swap-body', {}, [
      h('div.swap-head', {}, t('item.swapNew')),
      row(newItemId, ''),
      h('div.swap-head', {}, t('item.swapPick')),
      ...gs.data.items.map((id, i) => row(id, '', () => {
        gs.removeItemAt(i);
        gs.addItem(newItemId);
        swapped = true;
        m.close();
      })),
    ]);
    const m = openModal(t('item.swapTitle', { name: itemName(nu) }), body, {
      cls: 'modal-small',
      onClose: () => resolve(swapped),
      footer: [button(t('item.swapSkip'), () => m.close(), { se: 'se_cancel' })],
    });
  });
}
