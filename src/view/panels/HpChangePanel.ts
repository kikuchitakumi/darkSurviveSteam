// =============================================================
// HpChangePanel.ts  【View：HP が増減した時の大きな表示】
// -------------------------------------------------------------
// 戦闘外（イベントなど）で HP が変わった時に、画面中央へ
//   「-12」の大きな数字と、HP バー（減った分が白く残って縮む）を出す。
// 小さなトーストだけだと「どれだけ減ったか」が分かりにくいため。
// クリックか、一定時間で閉じる。
// =============================================================
import { Audio } from '@/core/AudioManager';
import { IMAGES } from '@/data/images';
import { animate, h, img, wait } from '../dom';
import { ui } from '../ui';

export async function showHpChange(before: number, after: number, max: number): Promise<void> {
  const diff = after - before;
  if (diff === 0) return;
  const loss = diff < 0;
  const pct = (v: number) => `${Math.max(0, Math.min(100, (v / max) * 100))}%`;

  const fill = h('div.bar-fill.hp');
  const lag = h('div.bar-lag');
  // 減る時は元の長さを白く残して赤だけ縮め、増える時は増えた分を緑で先に見せる
  fill.style.width = pct(before);
  lag.style.width = pct(before);
  const text = h('div.bar-text', {}, `${before} / ${max}`);
  const num = h(`div.hpchange-num.${loss ? 'loss' : 'gain'}`, {}, `${loss ? '−' : '＋'}${Math.abs(diff)}`);
  const card = h('div.hpchange-card', {}, [
    h('div.hpchange-label', {}, 'HP'),
    num,
    h('div.hpchange-bar', {}, [img(IMAGES.icon.hp, 'hud-icon'), h('div.bar.bar-hp.big', {}, [lag, fill, text])]),
    h('div.hpchange-from-to', {}, `${before} → ${after}`),
  ]);
  const overlay = h('div.hpchange-overlay', {}, [card]);
  ui.stage.scene.append(overlay);

  await animate(overlay, [{ opacity: 0 }, { opacity: 1 }], 160);
  animate(num, [{ transform: 'scale(2.2)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(.2,1.3,.4,1)' });
  Audio.play(loss ? 'se_debuff' : 'se_buff');
  await wait(380);

  // バーを動かし、数字をカウントさせる
  if (loss) {
    fill.style.width = pct(after);
    animate(card, [{ transform: 'translateX(0)' }, { transform: 'translateX(-10px)' }, { transform: 'translateX(8px)' }, { transform: 'translateX(0)' }], 260);
  } else {
    lag.style.width = pct(after);
    lag.style.background = 'linear-gradient(180deg,#e6ffd8,#7ac878)';
    setTimeout(() => (fill.style.width = pct(after)), 300);
  }
  const steps = Math.min(Math.abs(diff), 24);
  for (let i = 1; i <= steps; i++) {
    text.textContent = `${Math.round(before + (diff * i) / steps)} / ${max}`;
    await wait(500 / steps);
  }
  text.textContent = `${after} / ${max}`;

  // 少し見せてから閉じる（クリックで早く閉じられる）
  await Promise.race([wait(1500), new Promise<void>((r) => overlay.addEventListener('click', () => r(), { once: true }))]);
  await animate(overlay, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
  overlay.remove();
}
