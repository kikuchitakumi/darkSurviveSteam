// =============================================================
// OutcomePanel.ts  【View：イベントの結果を大きく一覧で見せる】
// -------------------------------------------------------------
// 「+20G」「経験値 +60」「魔力 +1」のような結果を、小さなトーストではなく
// 画面中央に大きく並べる（良い結果は金色、悪い結果は赤）。
// クリックか、一定時間で閉じる。
// =============================================================
import { Audio } from '@/core/AudioManager';
import { animate, h, wait } from '../dom';
import { ui } from '../ui';

export async function showOutcomeList(notes: { text: string; good: boolean }[]): Promise<void> {
  if (!notes.length) return;
  const rows = notes.map((n) => h(`div.outcome-row.${n.good ? 'good' : 'bad'}`, {}, [h('span.outcome-mark', {}, n.good ? '▲' : '▼'), h('span.outcome-text', {}, n.text)]));
  const overlay = h('div.outcome-overlay', {}, [h('div.outcome-card', {}, rows)]);
  ui.stage.scene.append(overlay);
  await animate(overlay, [{ opacity: 0 }, { opacity: 1 }], 160);
  for (const [i, r] of rows.entries()) {
    Audio.play(notes[i].good ? 'se_buff' : 'se_debuff', { volume: 0.7 });
    animate(r, [{ opacity: 0, transform: 'translateX(-40px) scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,1.2,.4,1)', fill: 'backwards' });
    await wait(220);
  }
  await Promise.race([wait(1600), new Promise<void>((r) => overlay.addEventListener('click', () => r(), { once: true }))]);
  await animate(overlay, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' });
  overlay.remove();
}
