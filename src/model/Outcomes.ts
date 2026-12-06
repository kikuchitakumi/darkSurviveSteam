// =============================================================
// Outcomes.ts  【Model：戦闘外での効果の適用】
// -------------------------------------------------------------
//  - マップ画面でのアイテム使用（回復薬など）
//  - イベントの結果（G・回復・ダメージ・経験値・ステータス・鍵…）
// を GameState に反映する。画面表示用に「何が起きたか」を返す。
// 装備・カード・戦闘など、プレイヤーの確認や画面遷移が必要な結果は
// Controller 側で処理するため、ここでは pending として返す。
// =============================================================
import { getItem } from '@/data/items';
import { Random } from '@/core/Random';
import { getBoon } from '@/data/boons';
import type { GameState } from './GameState';
import type { EventOutcome, ItemDef, KeyColor } from './types';
import { KEY_COLORS, STAT_KEYS } from './types';

const STAT_NAME: Record<string, string> = { hp: '体力', atk: '攻撃力', def: '防御力', mag: '魔力', luk: '運' };
import { rollCardChoices } from './Loot';

/** 戦闘外でアイテムを使う。使えたら true */
export function useItemOutOfBattle(gs: GameState, index: number): boolean {
  const id = gs.data.items[index];
  if (!id) return false;
  const def: ItemDef = getItem(id);
  if (def.usable !== 'anytime') return false;
  for (const e of def.effects) {
    if (e.kind === 'heal') gs.heal(e.amount + (e.scale === 'mag' ? gs.stats.mag : 0));
    else if (e.kind === 'healPercent') gs.heal(Math.round((gs.maxHp * e.percent) / 100));
  }
  if (def.candle) gs.addCandle(def.candle);
  gs.removeItemAt(index);
  return true;
}

/** イベント結果のうち、Controller が追加で処理すべきもの */
export type PendingOutcome =
  | { kind: 'card'; cardId: string }
  | { kind: 'equipment'; equipmentId: string }
  | { kind: 'battle'; elite: boolean }
  | { kind: 'levelUp'; levels: number[] }
  | { kind: 'itemFull'; itemId: string }
  | { kind: 'halveDeckChoose' }
  | { kind: 'unlockSkillTree' };

export interface AppliedOutcome {
  /** 画面に出す短い結果メッセージ（トースト等） */
  notes: { text: string; good: boolean }[];
  pending: PendingOutcome[];
}

/**
 * イベントの結果を適用する
 * @param labels 表示用の文言を作る関数（View の翻訳を Model に持ち込まないため外から渡す）
 */
export function applyOutcomes(gs: GameState, outcomes: EventOutcome[], rng: Random, labels: {
  gold: (n: number) => string; heal: (n: number) => string; damage: (n: number) => string;
  exp: (n: number) => string; item: (id: string) => string; itemFull: (id: string) => string;
  key: (c: KeyColor) => string; stat: (s: string, n: number) => string;
}): AppliedOutcome {
  const res: AppliedOutcome = { notes: [], pending: [] };
  // イベントの振れ幅は、10階ごとに大きくなる（報酬もリスクも）
  const vol = eventVolatility(gs.data.floor);
  for (const o of outcomes) {
    switch (o.kind) {
      case 'gold': { const n = Math.round(o.amount * vol.gold); gs.addGold(n); res.notes.push({ text: labels.gold(n), good: n >= 0 }); break; }
      case 'heal': { const v = gs.heal(Math.round(o.amount * vol.heal)); res.notes.push({ text: labels.heal(v), good: true }); break; }
      case 'damage': { const v = gs.damage(Math.round(o.amount * vol.damage)); res.notes.push({ text: labels.damage(v), good: false }); break; }
      case 'exp': {
        const lv = gs.addExp(o.amount);
        res.notes.push({ text: labels.exp(o.amount), good: true });
        if (lv.length) res.pending.push({ kind: 'levelUp', levels: lv });
        break;
      }
      case 'item':
        if (gs.addItem(o.itemId)) res.notes.push({ text: labels.item(o.itemId), good: true });
        else res.pending.push({ kind: 'itemFull', itemId: o.itemId });
        break;
      case 'key': { const c = o.color === 'random' ? rng.pick(KEY_COLORS) : o.color; gs.addKey(c); res.notes.push({ text: labels.key(c), good: true }); break; }
      case 'stat': gs.addBaseStat(o.stat, o.amount); res.notes.push({ text: labels.stat(o.stat, o.amount), good: o.amount >= 0 }); break;
      case 'card': res.pending.push({ kind: 'card', cardId: o.cardId }); break;
      case 'randomCard': res.pending.push({ kind: 'card', cardId: rollCardChoices(rng, 1, gs.data.floor)[0] }); break;
      case 'equipment': res.pending.push({ kind: 'equipment', equipmentId: o.equipmentId }); break;
      case 'battle': res.pending.push({ kind: 'battle', elite: !!o.elite }); break;
      case 'flag': gs.setFlag(o.key, o.value ?? 1); break;
      case 'boon': gs.addBoon(o.boonId); res.notes.push({ text: `${getBoon(o.boonId).name}を授かった`, good: true }); break;
      case 'halveDeck':
        if (o.mode === 'choose') res.pending.push({ kind: 'halveDeckChoose' });
        else {
          const lost = gs.removeRandomHalfOfDeck();
          gs.data.reaperDeck = [...(gs.data.reaperDeck ?? []), ...lost];
          res.notes.push({ text: `デッキの${lost.length}枚を失った`, good: false });
        }
        break;
      case 'seizeDeck': {
        // 今のデッキはフローラの手に渡り、死神が持っていた半分が戻る
        const back = gs.data.reaperDeck ?? [];
        gs.data.floraDeck = gs.data.deck;
        gs.data.deck = back;
        gs.data.reaperDeck = [];
        gs.changed();
        res.notes.push({ text: `デッキを奪われ、${back.length}枚が戻った`, good: false });
        break;
      }
      case 'swapFloraDeck': {
        const mine = gs.data.deck;
        gs.data.deck = gs.data.floraDeck ?? [];
        gs.data.floraDeck = mine;
        gs.changed();
        res.notes.push({ text: `デッキを入れ替えた（${gs.data.deck.length}枚）`, good: true });
        break;
      }
      case 'gotoFloor': gs.data.floor = o.floor; break;
      case 'randomStatZero': {
        const keys = STAT_KEYS.filter((k) => gs.data.baseStats[k] > 0);
        if (keys.length) {
          const k = rng.pick(keys);
          gs.data.baseStats[k] = 0;
          gs.changed();
          res.notes.push({ text: `${STAT_NAME[k]}が0になった`, good: false });
        }
        break;
      }
      case 'unlockSkillTree': res.pending.push({ kind: 'unlockSkillTree' }); break;
      case 'removeBoon':
        if (gs.hasBoon(o.boonId)) { gs.removeBoon(o.boonId); res.notes.push({ text: `${getBoon(o.boonId).name}を失った`, good: false }); }
        break;
      case 'candle': { const v = gs.addCandle(o.amount); res.notes.push({ text: `ろうそく ${v >= 0 ? '+' : ''}${Math.round(v)}%`, good: v >= 0 }); break; }
      case 'nothing': break;
    }
  }
  return res;
}

/**
 * イベントの数値の倍率（階が上がるほど、ゴールドの増減・回復・ダメージが大きくなる）。
 * 10階ごとに、ゴールド +60%、回復 +30%、ダメージ +80%。
 */
export function eventVolatility(floor: number): { gold: number; heal: number; damage: number } {
  const t = Math.floor(Math.max(0, floor - 1) / 10);
  return { gold: 1 + 0.6 * t, heal: 1 + 0.3 * t, damage: 1 + 0.8 * t };
}

/** 運判定の成功率（0～1） */
export function luckChance(luck: number, check: { base: number; perLuck: number; max?: number }): number {
  return Math.min(check.max ?? 0.95, check.base + luck * check.perLuck);
}
