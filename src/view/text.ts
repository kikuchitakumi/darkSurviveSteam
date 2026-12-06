// =============================================================
// text.ts  【View：データの表示名を現在の言語で取り出す補助】
// -------------------------------------------------------------
// data/ の日本語をそのまま使うのではなく、必ずここを通して表示することで
// 言語切り替え（i18n）に対応する。
// =============================================================
import { td } from '@/i18n';
import { STATUS_EFFECTS } from '@/data/statusEffects';
import { KEYS } from '@/data/items';
import type { CardDef, EnemyDef, EquipmentDef, ItemDef, KeyColor, StatusId } from '@/model/types';

export const cardName = (d: CardDef) => td('card', d.id, 'name', d.name);
export const cardDesc = (d: CardDef) => td('card', d.id, 'description', d.description);
export const enemyName = (d: EnemyDef) => td('enemy', d.id, 'name', d.name);
export const enemyDesc = (d: EnemyDef) => td('enemy', d.id, 'description', d.description);
export const itemName = (d: ItemDef) => td('item', d.id, 'name', d.name);
export const itemDesc = (d: ItemDef) => td('item', d.id, 'description', d.description);
export const equipName = (d: EquipmentDef) => td('equipment', d.id, 'name', d.name);
export const equipDesc = (d: EquipmentDef) => td('equipment', d.id, 'description', d.description);
export const statusName = (id: StatusId) => td('status', id, 'name', STATUS_EFFECTS[id].name);
export const statusDesc = (id: StatusId, n: number) => td('status', id, 'description', STATUS_EFFECTS[id].description, { n });
export const keyName = (c: KeyColor) => td('key', c, 'name', KEYS[c].name);

/**
 * カードに書かれている「特殊な効果」の用語説明（呪い・筋力など）。
 * カードにマウスを乗せた時に、カードの左へ出す。
 */
export function cardKeywords(def: CardDef): { name: string; desc: string }[] {
  const list: { name: string; desc: string }[] = [];
  const seen = new Set<string>();
  for (const e of def.effects) {
    if (e.kind !== 'status' || seen.has(e.status)) continue;
    seen.add(e.status);
    const n = typeof e.amount === 'number' && e.amount > 0 ? e.amount : 0;
    list.push({ name: statusName(e.status), desc: statusDesc(e.status, n || 1) });
  }
  if (def.exhaust) list.push({ name: td('ui', 'kw', 'exhaust', '廃棄'), desc: td('ui', 'kw', 'exhaustDesc', '使うと、この戦闘中は、もう使えなくなる。') });
  return list;
}
