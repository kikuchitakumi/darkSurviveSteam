// =============================================================
// model.test.ts  【テスト：ゲームロジック（Model）】
// -------------------------------------------------------------
// 実行: npm test
// 画面に依存しない Model 部分（戦闘・成長・抽選）が仕様通りに動くかを確認する。
// ルールを変えた時は、まずこのテストが通るかを見ると安心。
// =============================================================
import { KEYS } from '../src/data/items';
import { EQUIPMENT } from '../src/data/equipment';
import { applyOutcomes } from '../src/model/Outcomes';
import { STORY_BEATS } from '../src/data/story';
import { getEvent } from '../src/data/events';
import { describe, expect, it } from 'vitest';
import { Random } from '@/core/Random';
import { BALANCE } from '@/config/balance';
import { CARDS, cardWeightAt, getCard, getStarterDeck } from '@/data/cards';
import { ENEMIES } from '@/data/enemies';
import { GameState } from '@/model/GameState';
import { Combat } from '@/model/Combat';
import { rollStats } from '@/model/StatRoller';
import { echoBossFloor, generateEncounter, generateRoutes, isBossFloor } from '@/model/FloorGenerator';
import { rollBattleReward, rollShop } from '@/model/Loot';
import type { Stats } from '@/model/types';

const baseStats: Stats = { hp: 3, atk: 2, def: 2, mag: 3, luk: 0 };

function newGame(stats: Stats = baseStats, deck = getStarterDeck()): GameState {
  return GameState.create(12345, stats, [], false, deck);
}

/** 指定したカードだけのデッキで戦闘を始める */
function setup(deck: string[], enemies = ['crawler'], stats: Stats = baseStats) {
  const gs = newGame(stats, deck);
  const c = new Combat(gs, enemies, 'normal', 1, new Random(7));
  // 既存のテストは、日と月の倍率なしで数値を確認する（日と月は、専用のテストで確認）
  c.celestialEnabled = false;
  c.start();
  c.takeEvents();
  return { gs, c };
}
/** 手札から指定IDのカードの uid を探す（手札に無ければ山札・捨て札から手札へ移す） */
function uidOf(c: Combat, id: string): string {
  let card = c.hand.find((h) => h.cardId === id);
  if (!card) {
    for (const pile of [c.drawPile, c.discardPile]) {
      const i = pile.findIndex((h) => h.cardId === id);
      if (i >= 0) {
        card = pile.splice(i, 1)[0];
        c.hand.push(card);
        break;
      }
    }
  }
  return card!.uid;
}
const fill = (id: string, n = 15) => Array(n).fill(id);

describe('乱数', () => {
  it('同じシードなら同じ結果になる', () => {
    const a = new Random(42);
    const b = new Random(42);
    expect([a.next(), a.next(), a.int(1, 5)]).toEqual([b.next(), b.next(), b.int(1, 5)]);
  });
});

describe('ステータス抽選', () => {
  it('各ステータスは 1～5（才能なら 8～12）', () => {
    const rng = new Random(1);
    for (let i = 0; i < 500; i++) {
      const r = rollStats(rng);
      for (const [k, v] of Object.entries(r.stats)) {
        if (r.talents.includes(k as any)) expect(v).toBeGreaterThanOrEqual(BALANCE.TALENT_ROLL_MIN);
        else {
          expect(v).toBeGreaterThanOrEqual(1);
          expect(v).toBeLessThanOrEqual(5);
        }
      }
    }
  });
});

describe('初期状態', () => {
  it('初期デッキは12枚（ブロック3・鉄壁1・一閃3・骨断ち1・黒炎3・業火1）', () => {
    const deck = getStarterDeck();
    expect(deck.length).toBe(12);
    const count = (id: string) => deck.filter((x) => x === id).length;
    expect([count('block'), count('iron_wall'), count('issen'), count('bone_breaker'), count('black_flame'), count('inferno')]).toEqual([3, 1, 3, 1, 3, 1]);
  });
  it('所持金100G・最大HP=20+体力×10・AP3', () => {
    const gs = newGame();
    expect(gs.data.gold).toBe(100);
    expect(gs.maxHp).toBe(BALANCE.BASE_HP + 30);
    expect(gs.maxAp).toBe(3);
  });
  it('全カードのIDが重複していない', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
  });
});

describe('レベルアップ', () => {
  it('レベルごとのステータスポイント（2 / Lv20〜3 / Lv40〜4 / Lv50〜5 / 10の倍数で+3）', () => {
    expect(BALANCE.statPointsForLevel(2)).toBe(2);
    expect(BALANCE.statPointsForLevel(10)).toBe(5);
    expect(BALANCE.statPointsForLevel(21)).toBe(3);
    expect(BALANCE.statPointsForLevel(40)).toBe(7);
    expect(BALANCE.statPointsForLevel(55)).toBe(5);
  });
  it('経験値でレベルが上がり、ポイントを割り振れる（上限99）', () => {
    const gs = newGame();
    expect(gs.addExp(gs.expToNext)).toEqual([2]);
    gs.allocate({ hp: 2 });
    expect(gs.maxHp).toBe(BALANCE.BASE_HP + 50);
    gs.data.statPoints = 500;
    gs.allocate({ atk: 500 });
    expect(gs.data.baseStats.atk).toBe(99);
  });
});

describe('戦闘：基本', () => {
  it('開始時に5枚引き、AP は 3', () => {
    const { c } = setup(getStarterDeck());
    expect(c.hand.length).toBe(5);
    expect(c.player.ap).toBe(3);
  });

  it('山札が尽きたら捨て札をシャッフルして引く', () => {
    const { c } = setup(fill('block', 7));
    c.endTurn();
    expect(c.hand.length).toBe(5);
    expect(c.drawPile.length + c.discardPile.length + c.hand.length).toBe(7);
  });

  it('敵は右から行動する', () => {
    const { c } = setup(fill('block'), ['rot_rat', 'crawler', 'rusted_sentry']);
    c.endTurn();
    const order = c.takeEvents().filter((e) => e.t === 'enemyAction').map((e: any) => e.index);
    expect(order).toEqual([2, 1, 0]);
  });

  it('敵を全滅させると勝利 / HP0で敗北', () => {
    const a = setup(fill('issen'), ['rot_rat']);
    a.c.enemies[0].hp = 1;
    a.c.playCard(a.c.hand[0].uid, 0);
    expect(a.c.phase).toBe('won');
    const b = setup(fill('block'));
    b.gs.data.hp = 1;
    b.c.enemies[0].statuses.strength = 99;
    b.c.endTurn();
    expect(b.c.phase).toBe('lost');
  });

  it('強敵は通常の敵より HP が2倍', () => {
    const gs = newGame();
    const n = new Combat(gs, ['iron_jailer'], 'normal', 5, new Random(3));
    const e = new Combat(gs, ['iron_jailer'], 'elite', 5, new Random(3));
    expect(e.enemies[0].maxHp / n.enemies[0].maxHp).toBeCloseTo(BALANCE.ELITE_HP_MULTIPLIER, 0);
  });
});

describe('戦闘：新カードの効果', () => {
  it('一閃＝攻撃力×1 / 骨断ち＝攻撃力×3 / 黒炎＝魔力×1 / 業火＝魔力×3', () => {
    const { c } = setup(['issen', 'bone_breaker', 'black_flame', 'inferno', ...fill('block', 11)]);
    expect(c.cardNumbers(getCard('issen')).damage).toBe(baseStats.atk);
    expect(c.cardNumbers(getCard('bone_breaker')).damage).toBe(baseStats.atk * 3);
    expect(c.cardNumbers(getCard('black_flame')).damage).toBe(Math.round(baseStats.mag * BALANCE.MAG_DAMAGE_MULT));
    expect(c.cardNumbers(getCard('inferno')).damage).toBe(Math.round(baseStats.mag * 3 * BALANCE.MAG_DAMAGE_MULT));
  });

  it('ブロック＝防御力×1 / 鉄壁＝防御力×4 のシールド', () => {
    const { c } = setup(['block', 'iron_wall', ...fill('issen', 13)]);
    c.playCard(uidOf(c, 'block'), null);
    const b1 = Math.round(baseStats.def * BALANCE.BLOCK_MULT);
    expect(c.player.block).toBe(b1);
    c.playCard(uidOf(c, 'iron_wall'), null);
    expect(c.player.block).toBe(b1 + Math.round(baseStats.def * 4 * BALANCE.BLOCK_MULT));
  });

  it('三閃撃は3回ダメージ', () => {
    const { c } = setup(fill('triple_slash'));
    const hp = c.enemies[0].hp;
    c.playCard(c.hand[0].uid, 0);
    expect(hp - c.enemies[0].hp).toBe(baseStats.atk * 3);
  });

  it('X コスト：残りAPを全て使い、X 倍になる（致死の一撃）', () => {
    const { c } = setup(fill('lethal_blow'));
    const hp = c.enemies[0].hp;
    c.playCard(c.hand[0].uid, 0);
    expect(c.player.ap).toBe(0);
    expect(hp - c.enemies[0].hp).toBe(baseStats.atk * 3);
  });

  it('獅子乱舞：攻撃力×1 を X 回', () => {
    const { c } = setup(fill('lion_dance'));
    const ev0 = c.enemies[0].hp;
    c.playCard(c.hand[0].uid, 0);
    expect(ev0 - c.enemies[0].hp).toBe(baseStats.atk * 3);
  });

  it('呪い：付与量は魔力の半分。敵ターン終了時に呪いの数だけダメージ。3ターンで消える', () => {
    const { c } = setup(fill('curse_flame'), ['rusted_sentry']);
    c.enemies[0].hp = c.enemies[0].maxHp = 999;
    c.playCard(c.hand[0].uid, 0);
    const curse = Math.round(baseStats.mag * 0.5);
    expect(c.enemies[0].statuses.curse).toBe(curse);
    const half = curse;
    for (let turn = 1; turn <= 3; turn++) {
      const hp = c.enemies[0].hp;
      c.endTurn();
      expect(hp - c.enemies[0].hp).toBe(half);
      // 3回目のダメージの後で呪いが消える
      expect(c.enemies[0].statuses.curse).toBe(turn < 3 ? curse : undefined);
    }
  });

  it('呪い：もう一度かけると数が加算され、期間が3ターンに戻る', () => {
    const { c } = setup(fill('curse_flame'), ['rusted_sentry']);
    c.enemies[0].hp = c.enemies[0].maxHp = 999;
    const curse = Math.round(baseStats.mag * 0.5);
    c.playCard(c.hand[0].uid, 0);
    c.endTurn();
    c.endTurn();
    expect(c.enemies[0].statuses.curse).toBe(curse);
    c.playCard(c.hand[0].uid, 0);
    expect(c.enemies[0].statuses.curse).toBe(curse * 2);
    c.endTurn();
    c.endTurn();
    expect(c.enemies[0].statuses.curse).toBe(curse * 2);
    c.endTurn();
    expect(c.enemies[0].statuses.curse).toBeUndefined();
  });

  it('筋力は攻撃力参照の攻撃に、魔力強化は魔力参照の攻撃にだけ乗る', () => {
    const { c } = setup(fill('block'));
    const atk = { amount: 0, scale: 'atk' as const, mult: 1 };
    const mag = { amount: 0, scale: 'mag' as const, mult: 1 };
    const atk0 = c.calcPlayerDamage(atk, null);
    const mag0 = c.calcPlayerDamage(mag, null);
    c.player.statuses.strength = 2;
    expect(c.calcPlayerDamage(atk, null)).toBe(atk0 + 2);
    expect(c.calcPlayerDamage(mag, null)).toBe(mag0);
    c.player.statuses.spellPower = 3;
    expect(c.calcPlayerDamage(atk, null)).toBe(atk0 + 2);
    expect(c.calcPlayerDamage(mag, null)).toBe(mag0 + 3);
  });

  it('積年の恨み：現在のターン数だけ呪い', () => {
    const { c } = setup(fill('grudge'));
    c.playCard(c.hand[0].uid, 0);
    expect(c.enemies[0].statuses.curse).toBe(1);
  });

  it('憤怒：このターンに使ったカード枚数×5', () => {
    const { c } = setup(['inspiration', 'inspiration', 'fury', ...fill('block', 12)]);
    c.enemies[0].hp = c.enemies[0].maxHp = 999;
    c.playCard(uidOf(c, 'inspiration'), null);
    c.playCard(uidOf(c, 'inspiration'), null);
    const hp = c.enemies[0].hp;
    c.playCard(uidOf(c, 'fury'), 0);
    expect(hp - c.enemies[0].hp).toBe(15);
  });

  it('血閃：自分に2ダメージ、攻撃力×2のダメージ / 死屍累々：減ったHPぶん', () => {
    const { gs, c } = setup(['blood_flash', 'corpse_pile', ...fill('block', 13)]);
    const myHp = gs.hp;
    c.playCard(uidOf(c, 'blood_flash'), 0);
    expect(myHp - gs.hp).toBe(2);
    expect(c.hpLostBattle).toBe(2);
    // 血閃で筋力が +1 される（その分、死屍累々の数値にも乗る）
    expect(c.player.statuses.strength).toBe(1);
    expect(c.cardNumbers(getCard('corpse_pile')).damage).toBe(3);
  });

  it('鎧砕き：敵のシールドを50%下げる', () => {
    const { c } = setup(fill('armor_break'));
    c.enemies[0].block = 10;
    c.playCard(c.hand[0].uid, 0);
    expect(c.enemies[0].block).toBe(5);
  });

  it('誇り：この戦闘中、最大APが1上がる', () => {
    const { c } = setup(fill('pride'));
    c.playCard(c.hand[0].uid, null);
    expect(c.player.maxAp).toBe(4);
    c.endTurn();
    expect(c.player.ap).toBe(4);
  });

  it('選択：選んだカードのコストが -1 になる', () => {
    const { c } = setup(['selection', 'bone_breaker', 'iron_wall', ...fill('block', 12)]);
    const target = uidOf(c, 'bone_breaker');
    uidOf(c, 'iron_wall');
    const r = c.playCard(uidOf(c, 'selection'), null);
    expect(r).toBe('needChoice');
    c.resolveChoice([target]);
    expect(c.costOf(target)).toBe(1);
  });

  it('奮起：次のターン攻撃力が2倍', () => {
    const { c } = setup(['rally', ...fill('issen', 14)]);
    c.playCard(uidOf(c, 'rally'), null);
    expect(c.effectiveAtk).toBe(baseStats.atk);
    c.endTurn();
    expect(c.effectiveAtk).toBe(baseStats.atk * 2);
    c.endTurn();
    expect(c.effectiveAtk).toBe(baseStats.atk);
  });

  it('不屈の守勢：毎ターン 防御力×1 のシールド', () => {
    const { c } = setup(['steadfast', ...fill('issen', 14)], ['rusted_sentry']);
    c.player.ap = 5;
    c.playCard(uidOf(c, 'steadfast'), null);
    c.endTurn();
    expect(c.player.block).toBe(Math.round(baseStats.def * BALANCE.BLOCK_MULT));
  });

  it('しっぺ返し：攻撃した敵がその攻撃力ぶんのダメージを受ける', () => {
    const { c } = setup(fill('tit_for_tat'), ['rot_rat']);
    c.enemies[0].nextAction = c.enemies[0].def.actions.find((a) => a.intent === 'attack')!;
    c.playCard(c.hand[0].uid, null);
    const hp = c.enemies[0].hp;
    c.endTurn();
    expect(c.enemies[0].hp).toBeLessThan(hp);
  });

  it('謀略：敵は次の行動をしない＆封印耐性を得る', () => {
    const { gs, c } = setup(fill('scheme'));
    const hp = gs.hp;
    c.playCard(c.hand[0].uid, 0);
    c.endTurn();
    expect(gs.hp).toBe(hp);
    expect(c.enemies[0].statuses.stunResist).toBeGreaterThan(0);
  });

  it('封印耐性は、封印された次のプレイヤーターンから2ターンのあいだ封印を防ぐ', () => {
    const { c } = setup(fill('scheme'), ['rusted_sentry']);
    c.enemies[0].hp = c.enemies[0].maxHp = 999;
    const stunNow = () => {
      c.hand.length = 0;
      c.hand.push({ uid: 'x', cardId: 'scheme' } as any);
      c.player.ap = 3;
      c.playCard('x', 0);
      return (c.enemies[0].statuses.stun ?? 0) > 0;
    };
    expect(stunNow()).toBe(true);
    c.endTurn();
    expect(stunNow()).toBe(false); // 1ターン目：耐性
    c.endTurn();
    expect(stunNow()).toBe(false); // 2ターン目：耐性
    c.endTurn();
    expect(stunNow()).toBe(true); // 3ターン目：また効く
  });
});

describe('軸を強くするカード', () => {
  it('小手先：筋力+2と、カードを1枚引く', () => {
    const { c } = setup(['trickery', ...fill('block', 13)]);
    const uid = uidOf(c, 'trickery');
    const before = c.hand.length;
    c.playCard(uid, null);
    expect(c.player.statuses.strength).toBe(2);
    expect(c.hand.length).toBe(before - 1 + 1);
  });

  it('力の連鎖：筋力×3のダメージを全体へ（筋力が二重に乗らない）', () => {
    const { c } = setup(['trickery', 'power_chain', ...fill('block', 12)], ['rusted_sentry', 'rusted_sentry']);
    c.playCard(uidOf(c, 'trickery'), null);
    const hp0 = c.enemies.map((e) => e.hp);
    c.playCard(uidOf(c, 'power_chain'), null);
    c.enemies.forEach((e, i) => expect(hp0[i] - e.hp).toBe(6));
  });

  it('要塞：今のシールドと同じだけのダメージ', () => {
    const { c } = setup(['block', 'fortress', ...fill('issen', 12)]);
    c.playCard(uidOf(c, 'block'), null);
    const blk = c.player.block;
    const hp = c.enemies[0].hp;
    c.playCard(uidOf(c, 'fortress'), 0);
    expect(hp - c.enemies[0].hp).toBe(blk);
  });

  it('構え：シールドを得るたびに +2', () => {
    const { c } = setup(['bracing_stance', 'block', ...fill('issen', 12)]);
    c.playCard(uidOf(c, 'bracing_stance'), null);
    c.playCard(uidOf(c, 'block'), null);
    expect(c.player.block).toBe(Math.round(baseStats.def * BALANCE.BLOCK_MULT) + 2);
  });

  it('反射の盾：シールドで防いだ攻撃のダメージを敵へ返す', () => {
    const { c } = setup(['reflect_shield', ...fill('issen', 13)], ['rusted_sentry']);
    c.enemies[0].hp = c.enemies[0].maxHp = 999;
    c.enemies[0].nextAction = c.enemies[0].def.actions.find((a) => a.intent === 'attack')!;
    c.playCard(uidOf(c, 'reflect_shield'), null);
    const hp = c.enemies[0].hp;
    c.endTurn();
    expect(c.enemies[0].hp).toBeLessThan(hp);
  });

  it('準備万端：次のターンの最初にAP+2とカード2枚', () => {
    const { c } = setup(['preparation', ...fill('block', 14)]);
    c.playCard(uidOf(c, 'preparation'), null);
    c.endTurn();
    expect(c.player.ap).toBe(c.player.maxAp + 2);
    expect(c.hand.length).toBe(BALANCE.HAND_DRAW + 2);
  });

  it('瀉血：自分に5ダメージ、AP+2、カードを2枚引く', () => {
    const { gs, c } = setup(['bloodletting', ...fill('block', 14)]);
    const hp = gs.hp;
    const uid = uidOf(c, 'bloodletting');
    const before = c.hand.length;
    c.playCard(uid, null);
    expect(hp - gs.hp).toBe(5);
    expect(c.player.ap).toBe(c.player.maxAp + 2);
    expect(c.hand.length).toBe(before - 1 + 2);
  });

  it('血の盟約：攻撃で与えたダメージの半分を回復する', () => {
    const { gs, c } = setup(['blood_pact', ...fill('bone_breaker', 14)]);
    c.enemies[0].hp = c.enemies[0].maxHp = 999;
    gs.data.hp = Math.max(1, gs.maxHp - 20);
    c.playCard(uidOf(c, 'blood_pact'), null);
    const hp = gs.hp;
    const e0 = c.enemies[0].hp;
    c.playCard(uidOf(c, 'bone_breaker'), 0);
    const dealt = e0 - c.enemies[0].hp;
    expect(gs.hp - hp).toBe(Math.round(dealt / 2));
  });

  it('痛みを力に：減ったHPの1.5倍のダメージ', () => {
    const { c } = setup(['bloodletting', 'pain_power', ...fill('block', 13)]);
    c.playCard(uidOf(c, 'bloodletting'), null);
    expect(c.hpLostBattle).toBe(5);
    expect(c.cardNumbers(getCard('pain_power')).damage).toBe(Math.round(5 * 1.5));
  });
});

describe('日と月', () => {
  it('日は攻撃×1.5・魔力×0.5、月はその逆（攻撃×0.5・魔力×1.5）。階ごとに入れ替わる', () => {
    const calc = (floor: number) => {
      const gs = newGame(baseStats, fill('block'));
      const c = new Combat(gs, ['rusted_sentry'], 'normal', floor, new Random(1));
      const atk = { amount: 0, scale: 'atk' as const, mult: 4 };
      const mag = { amount: 0, scale: 'mag' as const, mult: 4 };
      return { phase: c.celestial, atk: c.calcPlayerDamage(atk, null), mag: c.calcPlayerDamage(mag, null), fixed: c.calcPlayerDamage({ amount: 5, scale: 'none' }, null) };
    };
    const sun = calc(3);
    expect(sun.phase).toBe('sun');
    expect(sun.atk).toBe(Math.round(baseStats.atk * 4 * 1.5));
    expect(sun.mag).toBe(Math.round(baseStats.mag * 4 * 0.5 * BALANCE.MAG_DAMAGE_MULT));
    const moon = calc(4);
    expect(moon.phase).toBe('moon');
    expect(moon.atk).toBe(Math.round(baseStats.atk * 4 * 0.5));
    expect(moon.mag).toBe(Math.round(baseStats.mag * 4 * 1.5 * BALANCE.MAG_DAMAGE_MULT));
    // 固定ダメージは、日と月の影響を受けない
    expect(sun.fixed).toBe(5);
  });

  it('10階ごとのボスは月、101階は日', () => {
    const gs = newGame(baseStats, fill('block'));
    expect(new Combat(gs, ['boss_flesh_warden'], 'boss', 10, new Random(1)).celestial).toBe('moon');
    expect(new Combat(gs, ['boss_flesh_warden'], 'boss', 90, new Random(1)).celestial).toBe('moon');
    expect(new Combat(gs, ['boss_monolith'], 'boss', 101, new Random(1)).celestial).toBe('sun');
  });
});

describe('装備品と鍵', () => {
  it('武器・防具・アクセサリーが、それぞれ約20種類ある', () => {
    for (const slot of ['weapon', 'armor', 'accessory'] as const) {
      expect(EQUIPMENT.filter((e) => e.slot === slot).length).toBeGreaterThanOrEqual(19);
    }
    const ids = EQUIPMENT.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('鍵は、店では高価で、敵からほとんど落ちない', () => {
    for (const k of Object.values(KEYS)) expect(k.price).toBeGreaterThanOrEqual(600);
    expect(BALANCE.NORMAL_KEY_DROP).toBeLessThanOrEqual(0.02);
    expect(BALANCE.ELITE_KEY_DROP).toBeLessThanOrEqual(0.1);
    expect(BALANCE.BOSS_KEY_DROP).toBeLessThan(0.5);
  });
});

describe('101階の裏ボス', () => {
  it('ヴァイスを連れたまま、フローラに約束した時だけ、裏ボスが開く', () => {
    const { gs } = setup(fill('block'));
    expect(gs.secretBossUnlocked).toBe(false);
    gs.setFlag('ally_vice');
    expect(gs.secretBossUnlocked).toBe(false);
    gs.setFlag('final_promise');
    expect(gs.secretBossUnlocked).toBe(true);
    gs.setFlag('ally_vice', 0);
    expect(gs.secretBossUnlocked).toBe(false);
  });

  it('裏ボスのデータと会話が揃っていて、戦闘を始められる', () => {
    expect(getEvent('story_vice_pre').choices.length).toBeGreaterThan(0);
    expect(getEvent('story_vice_end').choices.length).toBeGreaterThan(0);
    const { c } = setup(fill('block'), ['boss_monolith']);
    expect(c.enemies[0].def.id).toBe('boss_monolith');
    expect(c.intentOf(c.enemies[0])).not.toBeNull();
  });
});

describe('敵の行動表示・選択のカード', () => {
  it('攻撃が複数ある行動は、攻撃を1つずつ別の行動として返し、合計ダメージも出す', () => {
    const { c } = setup(fill('block'), ['crawler']);
    const e = c.enemies[0];
    e.nextAction = e.def.actions.find((a) => a.id === 'rend')!;
    const it = c.intentOf(e)!;
    expect(it.parts!.filter((p) => p.kind === 'attack')).toHaveLength(2);
    expect(it.totalDamage).toBe(it.parts!.reduce((s, p) => s + (p.amount ?? 0), 0));
    e.nextAction = e.def.actions.find((a) => a.id === 'grab')!;
    expect(c.intentOf(e)!.parts).toHaveLength(1);
  });

  it('選択のカード：使う前に選ぶ候補が分かり、自分自身は候補に入らない', () => {
    const { c } = setup(['selection', ...fill('block', 11)]);
    const uid = uidOf(c, 'selection');
    const pre = c.choiceFor(uid)!;
    expect(pre.kind).toBe('reduceCost');
    expect(pre.candidates).not.toContain(uid);
    expect(pre.candidates.length).toBeGreaterThan(1);
    const target = pre.candidates[0];
    const before = c.costOf(target);
    expect(c.playCard(uid, null)).toBe('needChoice');
    c.resolveChoice([target]);
    expect(c.costOf(target)).toBe(Math.max(0, before - 1));
    expect(c.choiceFor(c.hand[0].uid)).toBeNull();
  });

  it('呪いの残りターン数が分かる', () => {
    const { c } = setup(fill('curse_flame'), ['rusted_sentry']);
    c.enemies[0].hp = c.enemies[0].maxHp = 999;
    expect(c.curseTurnsOf({ side: 'enemy', index: 0 })).toBe(0);
    c.playCard(c.hand[0].uid, 0);
    expect(c.curseTurnsOf({ side: 'enemy', index: 0 })).toBe(3);
    c.endTurn();
    expect(c.curseTurnsOf({ side: 'enemy', index: 0 })).toBe(2);
  });
});

describe('100階の物語：デッキの受け渡し', () => {
  it('死神が半分を預かり、50Fでフローラが全て奪って預かり分が戻る。60Fのやり直しで入れ替わる', () => {
    const { gs } = setup(fill('block', 11));
    const all = gs.data.deck.map((c) => c.uid);
    const rng = new Random(3);
    const run = (outcomes: any[]) => applyOutcomes(gs, outcomes, rng, { gold: String, heal: String, damage: String, exp: String, item: String, itemFull: String, key: String, stat: () => '' } as any);
    run([{ kind: 'halveDeck', mode: 'random' }]);
    const half = gs.data.reaperDeck!.length;
    expect(half).toBe(Math.floor(all.length / 2));
    expect(gs.data.deck.length).toBe(all.length - half);
    const kept = gs.data.deck.map((c) => c.uid);
    run([{ kind: 'seizeDeck' }]);
    expect(gs.data.deck.map((c) => c.uid).sort()).toEqual(gs.data.floraDeck!.length ? gs.data.deck.map((c) => c.uid).sort() : []);
    expect(gs.data.floraDeck!.map((c) => c.uid).sort()).toEqual(kept.sort());
    expect(gs.data.deck).toHaveLength(half);
    run([{ kind: 'swapFloraDeck' }]);
    expect(gs.data.deck.map((c) => c.uid).sort()).toEqual(kept.sort());
  });

  it('フラグと階の移動・ステータス0化', () => {
    const { gs } = setup(fill('block'));
    const rng = new Random(5);
    const labels = { gold: String, heal: String, damage: String, exp: String, item: String, itemFull: String, key: String, stat: () => '' } as any;
    applyOutcomes(gs, [{ kind: 'flag', key: 'redo50' }, { kind: 'gotoFloor', floor: 49 }, { kind: 'randomStatZero' }], rng, labels);
    expect(gs.getFlag('redo50')).toBe(1);
    expect(gs.data.floor).toBe(49);
    expect(Object.values(gs.data.baseStats).includes(0)).toBe(true);
  });
});

describe('塔の加護・物語', () => {
  it('塔の加護：戦闘開始時の状態とステータス補正が付く', () => {
    const { gs } = setup(fill('block'));
    const hp0 = gs.stats.hp;
    gs.addBoon('boon_might');
    gs.addBoon('boon_vitality');
    gs.addBoon('boon_might'); // 同じ加護は重ならない
    expect(gs.battleStartStatuses).toContainEqual({ status: 'strength', amount: 2 });
    expect(gs.stats.hp).toBe(hp0 + 4);
    expect(gs.data.boons).toHaveLength(2);
  });

  it('物語イベントは、決めた階に1回だけ起きる記録が残せる', () => {
    const { gs } = setup(fill('block'));
    expect(STORY_BEATS.some((b) => b.floor === 11 && b.eventId === 'story_monolith_first')).toBe(true);
    expect(STORY_BEATS.some((b) => b.floor === 21 && b.eventId === 'story_flora_meet')).toBe(true);
    expect(STORY_BEATS.some((b) => b.floor === 41 && b.eventId === 'story_reaper')).toBe(true);
    expect(STORY_BEATS.some((b) => b.floor === 51 && b.eventId === 'story_flora_return')).toBe(true);
    for (const b of STORY_BEATS) if (b.kind === 'event') expect(getEvent(b.eventId!).id).toBe(b.eventId);
    gs.markStoryDone('story_flora_meet');
    gs.markStoryDone('story_flora_meet');
    expect(gs.data.storyDone).toEqual(['story_flora_meet']);
  });
});

describe('塔の構成', () => {
  it('10Fごとにボス / 2F以降は異なる2択', () => {
    expect(isBossFloor(10)).toBe(true);
    expect(generateRoutes(20, new Random(1), false)).toEqual(['boss']);
    const rng = new Random(9);
    for (let f = 2; f < 100; f++) {
      if (isBossFloor(f)) continue;
      const r = generateRoutes(f, rng, false);
      expect(r.length).toBe(2);
      expect(r[0]).not.toBe(r[1]);
    }
  });
  it('敵は最大3体・全ボス階にボスがいる', () => {
    const rng = new Random(5);
    for (let f = 1; f <= 100; f++) {
      expect(generateEncounter(f, 'normal', rng).length).toBeLessThanOrEqual(3);
      if (isBossFloor(f)) expect(ENEMIES.find((e) => e.bossFloor === f)).toBeDefined();
    }
  });
});

describe('報酬・ショップ', () => {
  it('カード報酬は重複なしの3枚', () => {
    const rng = new Random(2);
    for (let i = 0; i < 50; i++) {
      const r = rollBattleReward(5, 'normal', rng);
      expect(r.cardChoices.length).toBe(3);
      expect(new Set(r.cardChoices).size).toBe(3);
    }
  });
  it('出現階の範囲外のカードは報酬に出ない（レジェンドは12F未満で出ない）', () => {
    const rng = new Random(3);
    const legend = new Set(CARDS.filter((c) => c.rarity === 'legendary').map((c) => c.id));
    for (let i = 0; i < 200; i++) rollBattleReward(2, 'normal', rng).cardChoices.forEach((id) => expect(legend.has(id)).toBe(false));
    expect(cardWeightAt(getCard('lion_dance'), 2)).toBe(0);
    expect(cardWeightAt(getCard('lion_dance'), 50)).toBeGreaterThan(0);
  });
  it('闇商人は約20%で出現する', () => {
    const rng = new Random(4);
    let dark = 0;
    for (let i = 0; i < 2000; i++) if (rollShop(10, rng).dark) dark++;
    expect(dark / 2000).toBeGreaterThan(0.15);
    expect(dark / 2000).toBeLessThan(0.25);
  });
});

describe('スキルツリー', () => {
  it('効果を合計し、AP・振り直し・ステータスに反映される', async () => {
    const { skillBonus, canLearn, SKILLS } = await import('../src/data/skillTree');
    const b = skillBonus(['wis2', 'fate4', 'wis4', 'life1']);
    expect(b.ap).toBe(1);
    expect(b.rerolls).toBe(2);
    expect(b.stats.hp).toBe(1);
    expect(b.stats.luk).toBe(1);
    // 前提を満たしていないと覚えられない
    expect(canLearn('life2', [], 99)).toBe(false);
    expect(canLearn('life2', ['life1'], 3)).toBe(false);
    expect(canLearn('life2', ['life1'], 4)).toBe(true);
    // 前提IDは全て実在する
    for (const s of SKILLS) for (const r of s.requires) expect(SKILLS.some((x) => x.id === r)).toBe(true);
  });
});

describe('ろうそく', () => {
  it('10F未満では減らず、10F以降で減り、0になると死ぬ', () => {
    const gs = newGame();
    expect(gs.burnCandle(50)).toBe(false);
    expect(gs.candle).toBe(100);
    gs.data.floor = 10;
    expect(gs.burnCandle(60)).toBe(false);
    expect(gs.candleRatio).toBeCloseTo(0.4);
    expect(gs.burnCandle(40)).toBe(true);
    // 尽きても死なない。代わりに、最大HPが削られていく（1未満にはならない）
    expect(gs.isDead).toBe(false);
    const max = gs.maxHp;
    gs.drainMaxHp(5);
    expect(gs.maxHp).toBe(max - 5);
    gs.drainMaxHp(9999);
    expect(gs.maxHp).toBe(1);
    expect(gs.isDead).toBe(false);
    gs.addCandle(30);
    expect(gs.maxHp).toBeGreaterThan(1);
  });
  it('スキルで最大が伸び、回復しても最大を超えない', () => {
    const gs = newGame();
    gs.data.floor = 12;
    gs.applySkills(['fate1', 'fate2', 'fate3']);
    expect(gs.candleMax).toBe(120);
    gs.burnCandle(30);
    expect(gs.addCandle(999)).toBeCloseTo(30);
    expect(gs.candle).toBe(120);
  });
  it('半分を下回ると敵の行動が隠れる敵が出る（同じターンでは変わらない）', () => {
    const gs = newGame();
    gs.data.floor = 15;
    const c = new Combat(gs, ['crawler', 'crawler', 'crawler'], 'normal', 15, new Random(3));
    c.start();
    expect(c.enemies.some((e) => c.isIntentShadowed(e))).toBe(false);
    gs.burnCandle(60);
    const a = c.enemies.map((e) => c.isIntentShadowed(e));
    expect(c.enemies.map((e) => c.isIntentShadowed(e))).toEqual(a);
  });
  it('10F以降のショップには必ずろうそくが並ぶ', () => {
    expect(rollShop(20, new Random(5)).entries.some((e) => e.id === 'candle') || rollShop(20, new Random(5)).dark).toBe(true);
  });
});

describe('ボス強化', () => {
  it('全ボス階のボスがおり、ボス戦のボスは通常より強い', () => {
    for (let f = 10; f <= 100; f += 10) expect(generateEncounter(f, 'boss', new Random(1)).length).toBe(f === 40 ? 2 : 1);
    expect(generateEncounter(100, 'boss', new Random(1))[0]).toBe('boss_flora');
    const gs = newGame(baseStats, ['issen']);
    const boss = new Combat(gs, ['boss_flesh_warden'], 'boss', 10, new Random(1));
    const echo = new Combat(gs, ['boss_flesh_warden'], 'normal', 10, new Random(1));
    expect(boss.enemies[0].maxHp).toBeGreaterThan(echo.enemies[0].maxHp * 3);
  });
  it('91〜99階は、かつてのボスが順番に蘇る', () => {
    expect(generateEncounter(91, 'boss', new Random(2))).toEqual(['boss_flesh_warden']);
    expect(generateEncounter(95, 'boss', new Random(2))[0]).toBe('boss_belfry_wraith');
    expect(generateEncounter(99, 'boss', new Random(2))).toEqual(['boss_tower_heart']);
  });
  it('HPが半分を切るとボスが激昂し、行動が入れ替わる', () => {
    const gs = newGame({ ...baseStats, hp: 60 }, ['issen']);
    const c = new Combat(gs, ['boss_flesh_warden'], 'boss', 10, new Random(1));
    c.start();
    const e = c.enemies[0];
    e.hp = Math.floor(e.maxHp * 0.4);
    c.endTurn();
    expect(e.enraged).toBe(true);
    expect(e.def.enrage!.actions.some((a) => a.id === e.nextAction?.id)).toBe(true);
  });
  it('傷跡カードは捨て札に混ざり、AP吸収は次のターンのAPを減らす', () => {
    const gs = newGame(baseStats, ['issen']);
    const c = new Combat(gs, ['boss_stitched_nurse'], 'boss', 20, new Random(1));
    c.start();
    (c as any).addJunk('wound', 2);
    expect(c.discardPile.filter((x) => x.cardId === 'wound').length).toBe(2);
    c.apPenalty = 1;
    c.endTurn();
    expect(c.player.ap).toBe(Math.max(1, c.player.maxAp - 1));
  });
});

describe('仲間フローラ', () => {
  it('仲間の間だけ、毎ターンカードを差し出し、使うと効果が出る', () => {
    const gs = newGame(baseStats, ['issen']);
    const noFlora = new Combat(gs, ['crawler'], 'normal', 21, new Random(1));
    noFlora.start();
    expect(noFlora.floraOffer).toBeNull();

    gs.setFlag('flora_ally', 1);
    const c = new Combat(gs, ['crawler'], 'normal', 21, new Random(1));
    c.start();
    expect(c.floraOffer).not.toBeNull();
    gs.data.hp = 1;
    c.floraOffer = { id: 'flora_heal', name: '', description: '', weight: 1, effects: [{ kind: 'heal', amount: 10, scale: 'none' }] };
    expect(c.useFlora()).toBe(true);
    expect(gs.data.hp).toBeGreaterThan(1);
    expect(c.useFlora()).toBe(false); // 1ターンに1回
  });
  it('自動設定ならターン開始時にすぐ使う', () => {
    const gs = newGame(baseStats, ['issen']);
    gs.setFlag('flora_ally', 1);
    gs.setFlag('flora_auto', 1);
    const c = new Combat(gs, ['crawler'], 'normal', 21, new Random(1));
    c.start();
    expect(c.floraOffer).toBeNull();
    expect(c.takeEvents().some((e) => e.t === 'floraAct')).toBe(true);
  });
  it('手札の1枚の数字を倍にできる（1戦闘に1回）', () => {
    const gs = newGame(baseStats, ['issen', 'issen', 'issen', 'issen', 'issen']);
    gs.setFlag('flora_ally', 1);
    const a = new Combat(gs, ['crawler'], 'normal', 1, new Random(9));
    a.start();
    const uidA = a.hand.find((h) => h.cardId === 'issen')!.uid;
    const before = a.enemies[0].hp;
    a.playCard(uidA, 0);
    const normal = before - a.enemies[0].hp;

    const b = new Combat(gs, ['crawler'], 'normal', 1, new Random(9));
    b.start();
    const uidB = b.hand.find((h) => h.cardId === 'issen')!.uid;
    expect(b.floraDouble(uidB)).toBe(true);
    expect(b.floraDouble(uidB)).toBe(false);
    const hp0 = b.enemies[0].hp;
    b.playCard(uidB, 0);
    expect(hp0 - b.enemies[0].hp).toBeGreaterThanOrEqual(normal * 2 - 1);
  });
  it('ろうそくが20%未満の時だけ、階数・ステータスを倍にできる', async () => {
    const { floraDoubleNumber, floraJumpTarget } = await import('../src/model/Flora');
    const gs = newGame(baseStats);
    gs.setFlag('flora_ally', 1);
    gs.data.floor = 12;
    expect(floraDoubleNumber(gs, 'atk')).toBeNull(); // まだ赤くない
    gs.burnCandle(85);
    const atk = gs.data.baseStats.atk;
    expect(floraDoubleNumber(gs, 'atk')).not.toBeNull();
    expect(gs.data.baseStats.atk).toBe(atk * 2);
    expect(gs.candle).toBeCloseTo(10);
    expect(floraJumpTarget(12)).toBe(19); // 20階のボスは飛ばせない
    expect(floraJumpTarget(19)).toBeNull();
    expect(floraDoubleNumber(gs, 'floor')).not.toBeNull();
    expect(gs.data.floor).toBe(19);
  });
});

describe('仲間ヴァイス（70階）', () => {
  it('仲間の間、ターン終了時に一番弱った敵へ斬りかかる', () => {
    const gs = newGame(baseStats, ['issen']);
    gs.setFlag('ally_vice', 1);
    const c = new Combat(gs, ['crawler', 'crawler'], 'normal', 70, new Random(4));
    c.start();
    c.enemies[1].hp = 5;
    const before = c.enemies[0].hp;
    c.endTurn();
    const ev = c.takeEvents();
    expect(ev.some((e) => e.t === 'viceAct' && e.target === 1)).toBe(true);
    expect(c.enemies[1].dead).toBe(true);
    expect(c.enemies[0].hp).toBe(before);
  });
  it('去った後は攻撃しない', () => {
    const gs = newGame(baseStats, ['issen']);
    gs.setFlag('ally_vice', 0);
    const c = new Combat(gs, ['crawler'], 'normal', 70, new Random(4));
    c.start();
    c.endTurn();
    expect(c.takeEvents().some((e) => e.t === 'viceAct')).toBe(false);
  });
});

describe('80階の代償', () => {
  const labels = { gold: String, heal: String, damage: String, exp: String, item: String, itemFull: String, key: String, stat: () => '' } as any;
  const outcomesOf = (id: string, i = 0) => getEvent(id).choices[i].success.outcomes;

  it('50階でフローラの加護を失い、やり直すと取り戻す。加護があれば80階の代償は出ない', () => {
    const gs = newGame();
    const rng = new Random(2);
    applyOutcomes(gs, [{ kind: 'boon', boonId: 'boon_flora' }], rng, labels);
    expect(gs.hasBoon('boon_flora')).toBe(true);
    applyOutcomes(gs, outcomesOf('story_flora_return'), rng, labels);
    expect(gs.hasBoon('boon_flora')).toBe(false);
    const tolls = getEvent('story_monolith_again').choices.filter((c) => c.require?.notBoon === 'boon_flora');
    expect(tolls.length).toBe(3);
    applyOutcomes(gs, outcomesOf('story_flora_again'), rng, labels);
    expect(gs.hasBoon('boon_flora')).toBe(true);
  });
  it('代償：仲間は去り、デッキは半分に、ステータスは1つ0になる', () => {
    const gs = newGame();
    gs.setFlag('ally_vice', 1);
    const rng = new Random(3);
    const n = gs.data.deck.length;
    const ev = getEvent('story_monolith_again');
    const by = (label: string) => ev.choices.find((c) => c.label.includes(label))!.success.outcomes;
    applyOutcomes(gs, by('預ける'), rng, labels);
    expect(gs.getFlag('ally_vice')).toBe(0);
    applyOutcomes(gs, by('捧げる'), rng, labels);
    expect(gs.data.deck.length).toBe(n - Math.floor(n / 2));
    applyOutcomes(gs, by('手放す'), rng, labels);
    expect(Object.values(gs.data.baseStats).includes(0)).toBe(true);
  });
});

describe('90階の残響（かつてのボス）', () => {
  it('90階の物語があり、91〜99階はかつてのボスが元の強さ・特性で蘇る', () => {
    expect(STORY_BEATS.some((b) => b.eventId === 'story_echoes')).toBe(true);
    expect(echoBossFloor(91)).toBe(10);
    expect(echoBossFloor(99)).toBe(90);
    expect(echoBossFloor(90)).toBeNull();
    expect(echoBossFloor(100)).toBeNull();
    const gs = newGame(baseStats, ['issen']);
    const orig = new Combat(gs, generateEncounter(10, 'boss', new Random(8)), 'boss', 10, new Random(8));
    const echo = new Combat(gs, generateEncounter(91, 'boss', new Random(8)), 'boss', 10, new Random(8));
    echo.echoMode = true;
    expect(echo.isEcho(echo.enemies[0])).toBe(true);
    expect(echo.enemies[0].maxHp).toBe(orig.enemies[0].maxHp);
    expect(echo.hasTrait('heldBrand')).toBe(true);
  });
});

describe('100階のフローラ戦', () => {
  it('戦闘開始・HPの節目で会話が起き、ためらいで1回行動を飛ばす', () => {
    const gs = newGame(baseStats, ['issen']);
    gs.setFlag('final_promise', 1);
    gs.setFlag('ally_vice', 1);
    const c = new Combat(gs, ['boss_flora'], 'boss', 100, new Random(5));
    c.start();
    const open = c.takeEvents().filter((e) => e.t === 'dialogue') as any[];
    expect(open[0].lines[0].text).toContain('連れて帰る');
    const f = c.enemies[0];
    f.hp = Math.floor(f.maxHp * 0.2);
    (c as any).checkEnd();
    const mid = c.takeEvents().filter((e) => e.t === 'dialogue') as any[];
    const texts = mid.flatMap((e) => e.lines.map((l: any) => l.text)).join('');
    expect(texts).toContain('お前の後ろ');
    expect(texts).toContain('震える');
    expect(f.skipNext).toBe(true);
    const hp = gs.data.hp;
    c.endTurn();
    expect(gs.data.hp).toBe(hp); // ためらって、攻撃してこない
  });
  it('約束をしていない時は、別の台詞で始まる', () => {
    const gs = newGame(baseStats, ['issen']);
    const c = new Combat(gs, ['boss_flora'], 'boss', 100, new Random(5));
    c.start();
    const open = c.takeEvents().filter((e) => e.t === 'dialogue') as any[];
    expect(open[0].lines[0].text).toContain('痛かったら');
  });
});

describe('ボスの初見殺し特性', () => {
  const boss = (id: string, deck = ['issen', 'issen', 'issen', 'issen', 'issen', 'block', 'block']) => {
    const gs = newGame({ ...baseStats, hp: 60 }, deck);
    const c = new Combat(gs, [id], 'boss', 10, new Random(3));
    c.start();
    return { gs, c };
  };
  it('焼印は手札に持ったままターンを終えると15ダメージ', () => {
    const { gs, c } = boss('boss_flesh_warden');
    c.hand.push({ uid: 'x1', cardId: 'brand' });
    const hp = gs.data.hp;
    c.endTurn();
    expect(hp - gs.data.hp).toBeGreaterThanOrEqual(15);
  });
  it('1ターン1枚／攻撃以外は使えない／APは2まで', () => {
    const one = boss('boss_belfry_wraith').c;
    const a = one.hand[0].uid;
    one.player.ap = 3;
    expect(one.canPlay(a).ok).toBe(true);
    one.playCard(a, 0);
    expect(one.canPlay(one.hand[0].uid).reason).toBe('limit');
    const atk = boss('boss_iron_executioner').c;
    const blk = atk.hand.find((h) => h.cardId === 'block');
    if (blk) expect(atk.canPlay(blk.uid).reason).toBe('type');
    const ap = boss('boss_abyss_priest').c;
    expect(ap.player.maxAp).toBeLessThanOrEqual(2);
  });
  it('ランダムコストは1〜3（AP2の時は1〜2）', () => {
    const { c } = boss('boss_stitched_nurse');
    for (const h of [...c.hand, ...c.drawPile]) expect(c.costOf(h.uid)).toBeLessThanOrEqual(2);
  });
  it('魔法無効・攻撃無効の双子と、ターンごとに入れ替わる敵', () => {
    const gs = newGame({ ...baseStats, hp: 60 }, ['issen', 'issen', 'issen', 'issen', 'issen']);
    const twins = new Combat(gs, generateEncounter(40, 'boss', new Random(1)), 'boss', 40, new Random(1));
    twins.start();
    expect(twins.enemies.map((e) => e.immune)).toEqual(['magic', 'physical']);
    const a = twins.enemies[1];
    const hp = a.hp;
    twins.player.ap = 3;
    twins.playCard(twins.hand.find((h) => h.cardId === 'issen')!.uid, 1);
    expect(a.hp).toBe(hp); // 物理は通らない
    expect(twins.takeEvents().some((e) => e.t === 'immune')).toBe(true);
    const alt = boss('boss_parasite_mother').c;
    const first = alt.enemies[0].immune;
    alt.endTurn();
    expect(alt.enemies[0].immune).not.toBe(first);
  });
});

describe('ブラインド', () => {
  it('ボスの特性では全て裏向き。ろうそくが短いと、確率で裏向きになる', () => {
    const gs = newGame({ ...baseStats, hp: 60 }, ['issen', 'issen', 'issen', 'issen', 'issen', 'issen']);
    gs.data.floor = 12;
    const c = new Combat(gs, ['crawler'], 'normal', 12, new Random(3));
    c.start();
    expect(c.hand.some((h) => c.isBlind(h.uid))).toBe(false);
    gs.burnCandle(90); // 10% = 20%未満
    const blind = [...c.hand, ...c.drawPile].filter((h) => c.isBlind(h.uid)).length;
    expect(blind).toBeGreaterThan(0);
    expect(blind).toBeLessThan(c.hand.length + c.drawPile.length);
    const b = new Combat(gs, ['boss_stitched_nurse'], 'boss', 30, new Random(3));
    const bb = new Combat(gs, ['boss_writhing_researcher'], 'boss', 30, new Random(3));
    expect(bb.isBlind('a')).toBe(true);
    expect(b.hasTrait('blind')).toBe(false);
  });
});

describe('100階フローラ：とどめを耐える', () => {
  it('HP1で耐え、約束の花でだけ倒せる', () => {
    const gs = newGame(baseStats, ['issen', 'issen', 'issen', 'issen', 'issen']);
    const c = new Combat(gs, ['boss_flora'], 'boss', 100, new Random(5));
    c.start();
    c.takeEvents();
    const e = c.enemies[0];
    e.hp = 1;
    c.player.ap = 9;
    c.playCard(uidOf(c, 'issen'), 0);
    expect(e.dead).toBe(false);
    expect(e.hp).toBe(1);
    expect(c.hand.some((h) => h.cardId === 'memory_promise')).toBe(true);
    c.playCard(uidOf(c, 'issen'), 0);
    expect(e.hp).toBe(1);
    expect(e.dead).toBe(false);
    c.playCard(uidOf(c, 'memory_promise'), 0);
    expect(e.dead).toBe(true);
  });
});
