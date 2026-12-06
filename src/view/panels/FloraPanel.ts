// =============================================================
// FloraPanel.ts  【View パネル：仲間フローラのメニュー】
// -------------------------------------------------------------
// HUD の「フローラ」を押すと開く。
//   ・話しかける（状況に応じたセリフ）
//   ・今ターンのカードを使ってもらう／自動で使う設定（戦闘中）
//   ・手札1枚の数字を倍にしてもらう（戦闘中・1戦闘に1回）
//   ・先の階の情報（次のボス）
//   ・扉の先を視てもらう（扉を選ぶ画面）
//   ・隠し：ろうそくが20%未満の時だけ、階数・ステータスの赤い数字を倍にできる
// =============================================================
import { Audio } from '@/core/AudioManager';
import { BALANCE } from '@/config/balance';
import { ENEMIES, TRAIT_TEXT } from '@/data/enemies';
import { FLORA_LINES } from '@/data/flora';
import type { Combat } from '@/model/Combat';
import { FLORA_HIDDEN_COST, FLORA_HIDDEN_MAX, floraDoubleNumber, floraHiddenBlock, floraJumpTarget, type FloraNumber } from '@/model/Flora';
import type { GameState } from '@/model/GameState';
import { STAT_KEYS } from '@/model/types';
import { button, clear, h } from '../dom';
import { openModal } from '../components/Modal';

export interface FloraMenuOpts {
  gs: GameState;
  /** 戦闘中だけ渡す */
  combat?: Combat;
  /** 戦闘中：Combat に起きたことを演出して、勝敗を確認する */
  afterCombat?: () => Promise<void>;
  /** 戦闘中：倍にする手札を選ばせる（戻る = null） */
  pickCard?: (candidates: string[]) => Promise<string | null>;
  /** 扉を選ぶ画面：扉の先を見せる */
  revealDoors?: () => void;
  /** 階数が変わった（扉の選択をやり直す） */
  onFloorChanged?: () => void;
}

const STAT_LABEL: Record<string, string> = { hp: '体力', atk: '攻撃力', def: '防御力', mag: '魔力', luk: '運' };

function pickLine(gs: GameState): string {
  const L = FLORA_LINES;
  const pool = gs.candleOn && gs.candleRatio < BALANCE.CANDLE.ALL_RED_BELOW ? L.veryLowCandle
    : gs.candleOn && gs.candleRatio < BALANCE.CANDLE.ENEMY_SHADOW_BELOW ? L.lowCandle
      : gs.hp < gs.maxHp * 0.3 ? L.lowHp
        : gs.data.floor % 10 >= 8 || gs.data.floor % 10 === 0 ? L.boss : L.normal;
  return pool[Math.floor(Math.random() * pool.length)];
}

/** 先の階の情報：次のボス */
export function nextBossInfo(floor: number): string {
  const boss = ENEMIES.filter((e) => e.kind === 'boss' && e.bossFloor !== undefined && e.bossFloor >= floor).sort((a, b) => a.bossFloor! - b.bossFloor!)[0];
  if (!boss) return 'この先に、もう大きな気配はありません。……あとは、私たちだけです。';
  const lines = [`${boss.bossFloor}階に、「${boss.name}」がいます。`, boss.description];
  for (const tr of boss.traits ?? []) lines.push(`◆ ${TRAIT_TEXT[tr]}`);
  if (boss.enrage) lines.push('体力が半分を切ると、姿を変えて、もっと激しく襲ってきます。');
  if (boss.actions.some((a) => a.effects.some((e) => e.kind === 'drainAp'))) lines.push('行動する力を、奪ってくる攻撃があります。');
  if (boss.actions.some((a) => a.effects.some((e) => e.kind === 'junk'))) lines.push('役に立たないカードを、山札に混ぜてきます。');
  return lines.join('\n');
}

export function openFloraMenu(o: FloraMenuOpts): void {
  const { gs, combat } = o;
  const body = h('div.flora-root');
  const m = openModal('🌸 フローラ', body, { cls: 'modal-flora' });
  const say = h('div.flora-say', {}, `「${pickLine(gs)}」`);

  const render = () => {
    clear(body);
    body.append(say);
    const list = h('div.flora-menu');

    if (combat) {
      const offer = combat.floraOffer;
      list.append(button(offer ? `🌸 ${offer.name} を使ってもらう` : '今ターンは、もう手を貸してくれた', async () => {
        m.close();
        if (combat.useFlora()) await o.afterCombat?.();
      }, { disabled: !offer || combat.phase !== 'player', sub: offer?.description }));
      const auto = gs.getFlag('flora_auto') > 0;
      list.append(button(`自動で使ってもらう：${auto ? 'ON' : 'OFF'}`, () => { gs.setFlag('flora_auto', auto ? 0 : 1); render(); }));
      list.append(button(combat.floraDoubleUsed ? '数字を倍にする（この戦闘では使用済み）' : '手札の数字を倍にしてもらう', async () => {
        m.close();
        const cands = combat.floraDoubleCandidates();
        const uid = o.pickCard ? await o.pickCard(cands) : null;
        if (uid && combat.floraDouble(uid)) await o.afterCombat?.();
      }, { disabled: combat.floraDoubleUsed || combat.phase !== 'player', sub: '赤い数字のあるカード1枚を、使う時だけ2倍に（1戦闘に1回）' }));
    }

    list.append(button('先の階の情報を聞く', () => { say.textContent = nextBossInfo(gs.data.floor); }));
    if (o.revealDoors) {
      list.append(button('扉の先を視てもらう', () => { o.revealDoors!(); m.close(); }, { sub: '影に隠れた扉の中身が分かる' }));
    }
    list.append(button('話しかける', () => { say.textContent = `「${pickLine(gs)}」`; }));
    body.append(list);

    // ---- 隠し：ろうそくが20%を下回ると、画面の全ての数字が赤くなる ----
    if (gs.candleOn && gs.candleRatio < BALANCE.CANDLE.ALL_RED_BELOW && !combat) {
      const block = floraHiddenBlock(gs);
      const reds = h('div.flora-reds', {}, [
        h('div.flora-reds-title', {}, `赤く染まった数字（代償：ろうそく -${FLORA_HIDDEN_COST}% ／ 残り ${Math.max(0, FLORA_HIDDEN_MAX - gs.getFlag('flora_hidden'))}回）`),
      ]);
      const num = (label: string, value: string, what: FloraNumber, disabled: boolean) => reds.append(h('div.flora-red-item', {}, [
        h('div.flora-red-label', {}, label),
        button(value, () => {
          const r = floraDoubleNumber(gs, what);
          if (r === null) { Audio.play('se_error'); return; }
          Audio.play('se_talent');
          say.textContent = `「倍にしました。……${r}」`;
          if (what === 'floor') { o.onFloorChanged?.(); m.close(); return; }
          render();
        }, { cls: 'flora-red-num', disabled: !!block || disabled }),
      ]));
      num('階数', `${gs.data.floor}`, 'floor', floraJumpTarget(gs.data.floor) === null);
      for (const k of STAT_KEYS) num(STAT_LABEL[k], `${gs.data.baseStats[k]}`, k, gs.data.baseStats[k] <= 0 || gs.data.baseStats[k] >= BALANCE.STAT_MAX);
      body.append(reds);
      if (block) body.append(h('div.flora-note', {}, `今は使えない（${block}）`));
    }
  };
  render();
}
