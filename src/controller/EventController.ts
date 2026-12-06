// =============================================================
// EventController.ts  【Controller：ランダムイベント】
// -------------------------------------------------------------
// data/events.ts からイベントを1つ選び、
//   本文表示 → 選択肢 → （運判定）→ 結果の適用
// を行う。結果の適用は Model（Outcomes.applyOutcomes）。
// 結果が「戦闘」の場合はそのまま戦闘・報酬に進む。
// =============================================================
import { Audio } from '@/core/AudioManager';
import { button } from '@/view/dom';
import { towerBgm } from '@/data/audio';
import { Storage } from '@/core/Storage';
import { getCard } from '@/data/cards';
import { pickCard } from '@/view/panels/DeckViewer';
import { getItem } from '@/data/items';
import { t } from '@/i18n';
import { pickEvent } from '@/model/FloorGenerator';
import type { EventDef } from '@/model/types';
import { applyOutcomes, luckChance } from '@/model/Outcomes';
import { ui } from '@/view/ui';
import { animate, h } from '@/view/dom';
import { showObjectScene } from '@/view/scenes/ObjectScene';
import { cardName, itemName, keyName } from '@/view/text';
import { openStatusPanel } from '@/view/panels/StatusPanel';
import { showHpChange } from '@/view/panels/HpChangePanel';
import { offerItemSwap } from '@/view/panels/ItemSwapPanel';
import { showOutcomeList } from '@/view/panels/OutcomePanel';
import { td } from '@/i18n';
import { runBattle } from './BattleController';
import { runRewards } from './RewardController';
import type { GameController } from './GameController';

/** 選択肢の文末にある（…）の書き添え（効果の説明）を取り除く */
function hideEffectHint(label: string): string {
  return label.replace(/\s*[（(][^）)]*[）)]\s*$/, '') || label;
}

/** 物語の衝撃の場面の演出 */
async function pageFx(kind: 'shake' | 'flash' | 'beat'): Promise<void> {
  if (kind === 'beat') {
    Audio.play('se_heartbeat');
    return;
  }
  Audio.play(kind === 'flash' ? 'se_crit' : 'se_hit');
  ui.fx.shake(kind === 'shake' ? 1.2 : 0.6, 500);
  if (kind === 'flash') {
    const el = h('div', { style: { position: 'absolute', inset: '0', background: '#fff', pointerEvents: 'none' } });
    ui.stage.fxLayer.append(el);
    await animate(el, [{ opacity: 0.95 }, { opacity: 0 }], { duration: 900 });
    el.remove();
  }
}

/** forced を渡すと、そのイベントを起こす（物語イベント用）。省略時はランダム */
export async function runEvent(ctx: GameController, forced?: EventDef): Promise<'ok' | 'lost'> {
  const gs = ctx.gs!;
  const ev = forced ?? pickEvent(gs.data.floor, gs.rng);
  if (!ev) return 'ok';

  await ui.stage.fadeTransition(() => {
    showObjectScene({
      background: ev.background,
      objects: ev.object ? [{ id: 'obj', image: ev.object, x: 960, y: 680, height: 440 }] : [],
      title: td('event', ev.id, 'title', ev.title),
      ambient: 'dust',
    });
  });

  // 会話専用のBGM（任意）
  if (ev.bgm) void Audio.playBgm(ev.bgm as any);
  // 物語イベントには「スキップ」ボタンを出す（押すと、会話を飛ばして選択肢へ進む）
  let skipping = false;
  let skipBtn: HTMLElement | null = null;
  if (forced) {
    skipBtn = button(t('story.skipButton'), () => {
      skipping = true;
      skipBtn?.remove();
      // いま表示中のページを、すぐ送る
      for (let k = 0; k < 2; k++) document.querySelector<HTMLElement>('.msg-box')?.click();
    }, { cls: 'story-skip', se: 'se_click' });
    ui.stage.scene.append(skipBtn);
  }
  for (const [i, page] of ev.text.entries()) {
    if (skipping) break;
    const fx = ev.pageFx?.[i];
    if (fx) void pageFx(fx);
    await ui.msg.say(td('event', ev.id, `text${i}`, page), { name: ev.names?.[i] ?? undefined });
  }

  const luk = gs.stats.luk;
  // 物語の記録・加護で、出す選択肢を絞る
  const visible = ev.choices.map((c, i) => ({ c, i })).filter(({ c }) => {
    const r = c.require;
    if (!r) return true;
    if (r.flag && !gs.getFlag(r.flag)) return false;
    if (r.notFlag && gs.getFlag(r.notFlag)) return false;
    if (r.boon && !gs.hasBoon(r.boon)) return false;
    if (r.notBoon && gs.hasBoon(r.notBoon)) return false;
    return true;
  });
  const pick = await ui.msg.choose(visible.map(({ c, i }) => ({
    // 「（HP 20回復）」「（運判定）」のような、選んだ後の効果が分かる書き添えは出さない
    label: hideEffectHint(td('event', ev.id, `choice${i}`, c.label)),
    sub: c.luckCheck ? t('event.luck', { n: Math.round(luckChance(luk, c.luckCheck) * 100) }) : undefined,
    disabled: c.requireGold !== undefined && gs.data.gold < c.requireGold,
  })));
  const idx = visible[pick].i;
  const choice = ev.choices[idx];
  const success = !choice.luckCheck || gs.rng.chance(luckChance(luk, choice.luckCheck));
  const result = success ? choice.success : choice.failure ?? choice.success;

  const hpBefore = gs.data.hp;
  const applied = applyOutcomes(gs, result.outcomes, gs.rng, {
    gold: (n) => `+${n}G`,
    heal: (n) => `HP +${n}`,
    damage: (n) => `HP -${n}`,
    exp: (n) => t('reward.exp', { n }),
    item: (id) => t('reward.item', { name: itemName(getItem(id)) }),
    itemFull: (id) => t('reward.itemFull', { name: itemName(getItem(id)) }),
    key: (c) => t('reward.key', { name: keyName(c) }),
    stat: (s, n) => `${t(`stat.${s}` as any)} ${n >= 0 ? '+' : ''}${n}`,
  });
  if (!skipping) await ui.msg.say(td('event', ev.id, `result${idx}${success ? '' : 'f'}`, result.text), { name: result.name });
  for (const page of result.more ?? []) {
    if (skipping) break;
    await ui.msg.say(page, { name: result.name });
  }
  skipBtn?.remove();
  ui.msg.hide();
  // HP が増減した時は、どれだけ変わったかを大きく見せる
  await showHpChange(hpBefore, gs.data.hp, gs.maxHp);
  // 結果（G・経験値・ステータス・アイテムなど）を、大きく一覧で見せる（HP は上の表示があるので省く）
  await showOutcomeList(applied.notes.filter((n) => !/^HP\s/.test(n.text)));

  if (gs.isDead) return 'lost';
  for (const p of applied.pending) {
    if (p.kind === 'card') {
      gs.addCard(p.cardId);
      ui.toast(t('reward.cardAdded', { name: cardName(getCard(p.cardId)) }), 'good');
    } else if (p.kind === 'equipment') await ctx.giveEquipment(p.equipmentId);
    else if (p.kind === 'levelUp') await openStatusPanel(gs, { levelUp: p.levels });
    else if (p.kind === 'itemFull') {
      // 枠がいっぱいの時は、持ち物と交換するか選ばせる
      const name = itemName(getItem(p.itemId));
      if (await offerItemSwap(gs, p.itemId)) ui.toast(t('item.swapped', { name }), 'good');
      else ui.toast(t('reward.itemFull', { name }), 'bad');
    }
    else if (p.kind === 'halveDeckChoose') {
      // 死神に差し出すカードを、デッキの半分になるまで自分で選ぶ
      const n = Math.floor(gs.data.deck.length / 2);
      for (let k = 0; k < n; k++) {
        const c = (await pickCard(gs.data.deck, t('story.reaperPick', { n: n - k }))) ?? gs.data.deck[0];
        gs.removeCard(c.uid);
        (gs.data.reaperDeck ??= []).push(c);
      }
      ui.toast(t('story.reaperTook', { n }), 'bad');
    } else if (p.kind === 'unlockSkillTree') {
      const meta = Storage.loadMeta();
      meta.skillTree = true;
      Storage.saveMeta(meta);
      ui.toast(t('story.skillTreeUnlocked'), 'good');
    }
    else if (p.kind === 'battle') {
      const r = await runBattle(ctx, p.elite ? 'elite' : 'normal');
      if (r === 'lost') return 'lost';
      await runRewards(ctx, p.elite ? 'elite' : 'normal');
    }
  }
  if (ev.bgm) void Audio.playBgm(towerBgm(gs.data.floor));
  return 'ok';
}
