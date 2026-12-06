// =============================================================
// BoonController.ts  【Controller：塔の加護の祠】
// -------------------------------------------------------------
// ボスを倒した次の階（11F・21F…91F）で、持っていない加護から3つを提示し、
// 1つ選ばせる。選んだ加護は、そのランの間ずっと効く。
// =============================================================
import { BOONS, getBoon } from '@/data/boons';
import { t } from '@/i18n';
import { ui } from '@/view/ui';
import { showObjectScene } from '@/view/scenes/ObjectScene';
import type { GameController } from './GameController';

export async function runBoonShrine(ctx: GameController): Promise<void> {
  const gs = ctx.gs!;
  const owned = new Set(gs.data.boons ?? []);
  const pool = BOONS.filter((b) => !b.special && !owned.has(b.id));
  if (!pool.length) return;
  // 3つ（足りなければある分だけ）をランダムに選ぶ
  const offers = gs.rng.shuffle(pool.slice()).slice(0, 3);

  await ui.stage.fadeTransition(() => {
    showObjectScene({
      background: 'images/bg/bg_event.webp',
      objects: [{ id: 'shrine', image: 'images/objects/obj_altar.png', x: 960, y: 680, height: 440 }],
      title: t('boon.title'),
      ambient: 'dust',
    });
  });
  await ui.msg.say(t('boon.text0'));
  await ui.msg.say(t('boon.text1'));
  const idx = await ui.msg.choose(offers.map((b) => ({ label: b.name, sub: b.description })));
  const picked = getBoon(offers[idx].id);
  gs.addBoon(picked.id);
  await ui.msg.say(t('boon.got', { name: picked.name }));
  ui.msg.hide();
  ui.toast(t('boon.got', { name: picked.name }), 'good');
  ctx.save();
}
