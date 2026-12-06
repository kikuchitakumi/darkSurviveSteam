// =============================================================
// boons.ts  【データ：塔の加護】
// -------------------------------------------------------------
// ボスを倒した次の階（11F・21F…91F）の「加護の祠」で、3つの中から1つ選ぶ。
// 選んだ加護は、そのランの間ずっと効く（戦闘開始時に状態を得る／ステータス補正）。
//   status … 戦闘開始時に得る状態
//   stats  … ステータス補正（装備と同じ扱い）
// 加護を増やす時は、この一覧に足すだけでよい。
// =============================================================
import type { StatusId } from '@/model/types';
import type { Stats } from '@/model/types';

export interface BoonDef {
  id: string;
  name: string;
  description: string;
  status?: { status: StatusId; amount: number };
  stats?: Partial<Stats>;
  /** true の加護は、祠のランダムな候補には出ない（物語で授かるもの） */
  special?: boolean;
}

export const BOONS: BoonDef[] = [
  { id: 'boon_might', name: '剛力の加護', description: '戦闘開始時、筋力 +2。', status: { status: 'strength', amount: 2 } },
  { id: 'boon_arcane', name: '魔導の加護', description: '戦闘開始時、魔力強化 +2。', status: { status: 'spellPower', amount: 2 } },
  { id: 'boon_regen', name: '再生の加護', description: '戦闘開始時、再生 +3。', status: { status: 'regen', amount: 3 } },
  { id: 'boon_thorns', name: '茨の加護', description: '戦闘開始時、棘 +3。', status: { status: 'thorns', amount: 3 } },
  { id: 'boon_fortify', name: '不屈の加護', description: '戦闘開始時、不屈 +1。', status: { status: 'fortify', amount: 1 } },
  { id: 'boon_vitality', name: '生命の加護', description: '体力 +4。', stats: { hp: 4 } },
  { id: 'boon_fortune', name: '幸運の加護', description: '運 +4。', stats: { luk: 4 } },
  { id: 'boon_guard', name: '守護の加護', description: '防御力 +3。', stats: { def: 3 } },
    { id: 'boon_flora', name: 'フローラの加護', description: '戦闘開始時、再生 +2（毎ターン HP が少し回復する）。', status: { status: 'regen', amount: 2 }, special: true },
];

export const getBoon = (id: string): BoonDef => {
  const b = BOONS.find((x) => x.id === id);
  if (!b) throw new Error(`加護が見つからない: ${id}`);
  return b;
};
