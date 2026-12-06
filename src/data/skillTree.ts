// =============================================================
// skillTree.ts  【データ：スキルツリー（死んでも引き継ぐ強化）】
// -------------------------------------------------------------
// ドラクエ風のスキルツリー。4つの系統（枝）が上から下へ伸び、
// 前のスキルを覚えないと次のスキルは開かない。
// ポイント（魂のかけら）は、死んだ時・クリアした時に到達階に応じて貯まる。
// 覚えたスキルは「新しいラン」を始める時に反映される（ラン中は変わらない）。
// 追加する時は SKILLS に1つ足すだけ。
// =============================================================
import type { StatKey } from '@/model/types';

export interface SkillEffect {
  /** 最大AP +N */
  ap?: number;
  /** ステータス抽選の振り直し回数 +N */
  rerolls?: number;
  /** 初期ステータス +N */
  stats?: Partial<Record<StatKey, number>>;
  /** 初期所持金 +N */
  gold?: number;
  /** ろうそくの最大の長さ +N（%） */
  candle?: number;
}

export interface SkillDef {
  id: string;
  name: string;
  description: string;
  /** どの枝か */
  branch: 'life' | 'might' | 'wisdom' | 'fate';
  /** 枝の中の段（0 が一番上） */
  tier: number;
  /** 必要なポイント */
  cost: number;
  /** 先に覚えておく必要があるスキル */
  requires: string[];
  effect: SkillEffect;
}

export const SKILL_BRANCHES: { id: SkillDef['branch']; name: string; icon: string }[] = [
  { id: 'life', name: '生命', icon: '❤' },
  { id: 'might', name: '武技', icon: '⚔' },
  { id: 'wisdom', name: '叡智', icon: '✦' },
  { id: 'fate', name: '運命', icon: '☾' },
];

export const SKILLS: SkillDef[] = [
  // ---- 生命 ----
  { id: 'life1', name: '丈夫な体', description: '体力 +1', branch: 'life', tier: 0, cost: 2, requires: [], effect: { stats: { hp: 1 } } },
  { id: 'life2', name: '鉄の胃袋', description: '体力 +1', branch: 'life', tier: 1, cost: 4, requires: ['life1'], effect: { stats: { hp: 1 } } },
  { id: 'life3', name: '生への執着', description: '体力 +2', branch: 'life', tier: 2, cost: 8, requires: ['life2'], effect: { stats: { hp: 2 } } },
  { id: 'life4', name: '不死の血', description: '体力 +2 / 防御力 +1', branch: 'life', tier: 3, cost: 14, requires: ['life3'], effect: { stats: { hp: 2, def: 1 } } },
  // ---- 武技 ----
  { id: 'might1', name: '握力', description: '攻撃力 +1', branch: 'might', tier: 0, cost: 2, requires: [], effect: { stats: { atk: 1 } } },
  { id: 'might2', name: '受け流し', description: '防御力 +1', branch: 'might', tier: 1, cost: 4, requires: ['might1'], effect: { stats: { def: 1 } } },
  { id: 'might3', name: '剛腕', description: '攻撃力 +2', branch: 'might', tier: 2, cost: 8, requires: ['might2'], effect: { stats: { atk: 2 } } },
  { id: 'might4', name: '鋼の構え', description: '攻撃力 +1 / 防御力 +2', branch: 'might', tier: 3, cost: 14, requires: ['might3'], effect: { stats: { atk: 1, def: 2 } } },
  // ---- 叡智 ----
  { id: 'wis1', name: '見習いの知識', description: '魔力 +1', branch: 'wisdom', tier: 0, cost: 2, requires: [], effect: { stats: { mag: 1 } } },
  { id: 'wis2', name: '運命の再考', description: 'ステータスの振り直し +1回', branch: 'wisdom', tier: 1, cost: 5, requires: ['wis1'], effect: { rerolls: 1 } },
  { id: 'wis3', name: '深き洞察', description: '魔力 +2', branch: 'wisdom', tier: 2, cost: 8, requires: ['wis2'], effect: { stats: { mag: 2 } } },
  { id: 'wis4', name: '第四の灯', description: '最大AP +1（生命の「生への執着」も必要）', branch: 'wisdom', tier: 3, cost: 20, requires: ['wis3', 'life3'], effect: { ap: 1 } },
  // ---- 運命 ----
  { id: 'fate1', name: '拾いもの', description: '運 +1', branch: 'fate', tier: 0, cost: 2, requires: [], effect: { stats: { luk: 1 } } },
  { id: 'fate2', name: '隠し財布', description: '初期所持金 +100G', branch: 'fate', tier: 1, cost: 3, requires: ['fate1'], effect: { gold: 100 } },
  { id: 'fate3', name: '長持ちするろうそく', description: 'ろうそくの長さ +20%', branch: 'fate', tier: 2, cost: 8, requires: ['fate2'], effect: { candle: 20 } },
  { id: 'fate4', name: '二度目の運命', description: 'ステータスの振り直し +1回 / 運 +1', branch: 'fate', tier: 3, cost: 12, requires: ['fate3'], effect: { rerolls: 1, stats: { luk: 1 } } },
];

export function getSkill(id: string): SkillDef | undefined {
  return SKILLS.find((s) => s.id === id);
}

/** 覚えたスキルの効果を合計する */
export function skillBonus(ids: readonly string[] | undefined): Required<Pick<SkillEffect, 'ap' | 'rerolls' | 'gold' | 'candle'>> & { stats: Partial<Record<StatKey, number>> } {
  const total = { ap: 0, rerolls: 0, gold: 0, candle: 0, stats: {} as Partial<Record<StatKey, number>> };
  for (const id of ids ?? []) {
    const e = getSkill(id)?.effect;
    if (!e) continue;
    total.ap += e.ap ?? 0;
    total.rerolls += e.rerolls ?? 0;
    total.gold += e.gold ?? 0;
    total.candle += e.candle ?? 0;
    for (const [k, v] of Object.entries(e.stats ?? {})) total.stats[k as StatKey] = (total.stats[k as StatKey] ?? 0) + (v ?? 0);
  }
  return total;
}

/** 覚えられるか（前提を満たし、ポイントが足りて、まだ覚えていない） */
export function canLearn(id: string, learned: readonly string[], points: number): boolean {
  const s = getSkill(id);
  return !!s && !learned.includes(id) && points >= s.cost && s.requires.every((r) => learned.includes(r));
}

/** ラン終了時にもらえるポイント（魂のかけら） */
export function shardsForRun(floor: number, bossesKilled: number, cleared: boolean): number {
  return Math.floor(floor / 2) + bossesKilled * 2 + (cleared ? 30 : 0);
}
