// =============================================================
// GameController.ts  【Controller：ゲーム全体の流れ】
// -------------------------------------------------------------
// ゲームの「進行役」。画面遷移の順番は全てこのファイルを読めば分かる。
//
//  起動 → ローディング → タイトル
//    START    → ステータス抽選 → 1F → 2F → … → 100F（ラスボス）→ クリア
//    CONTINUE → セーブした階から再開
//
//  各階の流れ（runLoop）
//    1F       : 扉を開ける / 帰る / 探索（隠し通路→宝物庫）/ 祈る
//    10Fごと  : ボス戦
//    それ以外 : 2択（戦闘・戦闘(危険)・イベント・ショップ）＋たまに隠し通路
//
// 実際の処理は各 Controller（Battle/Reward/Shop/Event/Treasure）に任せる。
// =============================================================
import { loadThree, three } from '@/view/three/lazy';
import { Audio } from '@/core/AudioManager';
import { Random } from '@/core/Random';
import { Storage } from '@/core/Storage';
import { BALANCE, zoneOfFloor } from '@/config/balance';
import { getStarterDeck, getCard } from '@/data/cards';
import { getEquipment } from '@/data/equipment';
import { FIRST_FLOOR, ROUTE_VISUALS, getStage, getZone } from '@/data/floors';
import { getItem } from '@/data/items';
import { IMAGES, collectAllImagePaths } from '@/data/images';
import { t } from '@/i18n';
import { GameState } from '@/model/GameState';
import { Content } from '@/services/content';
import { rollStats } from '@/model/StatRoller';
import { echoBossFloor, generateRoutes, isBossFloor } from '@/model/FloorGenerator';
import { useItemOutOfBattle } from '@/model/Outcomes';
import type { RouteType } from '@/model/types';
import { asset, button, h, wait } from '@/view/dom';
import { ui } from '@/view/ui';
import { showTitle } from '@/view/scenes/TitleScene';
import { showStatRoll } from '@/view/scenes/StatRollScene';
import { showObjectScene } from '@/view/scenes/ObjectScene';
import { showClear, showGameOver, showLoading, waitFirstClick } from '@/view/scenes/EndScenes';
import { confirmDialog, isModalOpen, openModal } from '@/view/components/Modal';
import { setDeckNumbersProvider, showDeck } from '@/view/panels/DeckViewer';
import { Combat } from '@/model/Combat';
import { openStatusPanel } from '@/view/panels/StatusPanel';
import { STORY_BEATS, type StoryBeat } from '@/data/story';
import { getEvent } from '@/data/events';
import { runBoonShrine } from './BoonController';
import { UpdateWatcher } from '@/services/updateWatcher';
import { openOptions } from '@/view/panels/OptionsPanel';
import { askEquipSwap } from '@/view/panels/EquipDialog';
import { equipName, itemDesc, itemName } from '@/view/text';
import { runBattle } from './BattleController';
import { runRewards } from './RewardController';
import { runShop } from './ShopController';
import { runEvent } from './EventController';
import { runTreasure } from './TreasureController';
import { towerBgm } from '@/data/audio';
import { openFloraMenu } from '@/view/panels/FloraPanel';
import { LITE_MODE } from '@/core/device';
import { shardsForRun, skillBonus } from '@/data/skillTree';

type RouteResult = 'ok' | 'lost' | 'clear';

/** アイテム説明の {heal} に入れる回復量 */
function healAmount(def: ReturnType<typeof getItem>, mag: number): number {
  const e = def.effects.find((x) => x.kind === 'heal');
  return e && e.kind === 'heal' ? e.amount + (e.scale === 'mag' ? mag : 0) : 0;
}

export class GameController {
  /** 現在のラン（タイトル画面では null） */
  gs: GameState | null = null;
  /** デバッグ開始（好きな階から）で始めたランか。最高到達階の記録を汚さないために使う */
  private isDebugRun = false;
  /** 扉を選んでいる間だけ入る：フローラが扉の先を視る／階数が変わって選び直す */
  private routeReveal: (() => void) | null = null;
  private routeRedo: (() => void) | null = null;
  /** デバッグ・自動テスト用：次の階の選択肢を固定する（通常は null） */
  debugRoutes: RouteType[] | null = null;

  // =========================================================
  // 起動
  // =========================================================
  async boot(): Promise<void> {
    // 開発メニュー・Firebase で登録したカード・敵・イベントを読み込む（失敗しても同梱データで続行）
    // 3D 描画（three.js）は別に読み込む（軽量モードでは読み込まない）
    await Promise.all([Content.loadAll(), loadThree()]);
    // 登録されたデータの変更を、リロードなしでプレイ中のゲームに反映する
    void Content.watch();
    // 新しい版が出たら知らせる（タイトル画面なら自動で読み込み直す）
    UpdateWatcher.start({ beforeReload: () => this.save() });
    await this.preload();
    await waitFirstClick();
    this.restoreHudHandlers();
    await this.titleLoop();
  }

  /** 画像の先読み（ローディング画面） */
  private async preload(): Promise<void> {
    // 軽量モード（?mobile=1）では全画像を抱え込まないよう先読みしない（表示する時に読む）
    if (LITE_MODE) return;
    const loader = showLoading();
    const paths = collectAllImagePaths();
    let done = 0;
    await Promise.all(paths.map((p) => new Promise<void>((resolve) => {
      const im = new Image();
      im.onload = im.onerror = () => {
        done++;
        loader.progress(done / paths.length);
        resolve();
      };
      im.src = asset(p);
    })));
    await loader.done();
  }

  // =========================================================
  // タイトル
  // =========================================================
  private async titleLoop(): Promise<void> {
    while (true) {
      this.gs = null;
      this.isDebugRun = false;
      ui.hud.bind(null);
      Audio.playBgm('bgm_title');
      // タイトル画面にいる間に、戦闘で使う 3D 描画の下準備（シェーダー作り）を済ませておく
      window.setTimeout(() => {
        three.BattleWorld?.prewarm();
        three.CardLayer?.prewarm();
      }, 1500);
      const meta = Storage.loadMeta();
      UpdateWatcher.setOnTitle(true);
      const choice = await showTitle({ hasSave: Storage.hasSave(), bestFloor: meta.bestFloor });
      UpdateWatcher.setOnTitle(false);
      if (choice.action === 'start') {
        if (Storage.hasSave() && !(await confirmDialog(t('title.confirmNew')))) continue;
        Storage.deleteRun();
        await this.newRun();
      } else if (choice.action === 'debug') {
        if (Storage.hasSave() && !(await confirmDialog(t('title.confirmNew')))) continue;
        Storage.deleteRun();
        await this.newDebugRun(choice.floor);
      } else {
        const data = Storage.loadRun();
        if (!data) continue;
        this.gs = new GameState(data);
      }
      await this.runLoop();
    }
  }

  // =========================================================
  // デバッグ：好きな階から開始（ステータスはランダム・初期デッキ）
  // =========================================================
  private async newDebugRun(floor: number): Promise<void> {
    const seed = Random.randomSeed();
    const rng = new Random(seed ^ 0x5eed);
    const result = rollStats(rng);
    this.gs = GameState.create(seed, result.stats, result.talents, result.rich, getStarterDeck());
    this.gs.applySkills(Storage.loadMeta().skills ?? []);
    this.gs.data.floor = Math.min(BALANCE.MAX_FLOOR, Math.max(1, Math.floor(floor)));
    this.isDebugRun = true;
  }

  // =========================================================
  // 新しいラン（ステータス抽選）
  // =========================================================
  private async newRun(): Promise<void> {
    const seed = Random.randomSeed();
    const rng = new Random(seed ^ 0x5eed);
    let view!: ReturnType<typeof showStatRoll>;
    const skills = Storage.loadMeta().skills ?? [];
    const bonus = skillBonus(skills);
    await ui.stage.fadeTransition(() => {
      view = showStatRoll(seed, BALANCE.BASE_AP + bonus.ap);
    });
    let rerolls = BALANCE.STAT_REROLLS + bonus.rerolls;
    let result = rollStats(rng);
    while (true) {
      await view.reveal(result, rerolls);
      const c = await view.waitChoice();
      if (c === 'accept') break;
      rerolls--;
      result = rollStats(rng);
    }
    this.gs = GameState.create(seed, result.stats, result.talents, result.rich, getStarterDeck());
    this.gs.applySkills(skills);
    const meta = Storage.loadMeta();
    meta.totalRuns++;
    Storage.saveMeta(meta);
    // 最初に、好きなステータスへ振れるポイントをもらう（「あとで振る」も可）
    this.gs.data.statPoints += BALANCE.START_STAT_POINTS;
    await openStatusPanel(this.gs);
    this.save();
  }

  /** セーブ（各階の到着時・選択時・購入時など） */
  save(): void {
    if (!this.gs || this.gs.isDead) return;
    Storage.saveRun(this.gs.serialize());
    const meta = Storage.loadMeta();
    if (!this.isDebugRun && this.gs.data.floor > meta.bestFloor) {
      meta.bestFloor = this.gs.data.floor;
      Storage.saveMeta(meta);
    }
  }

  // =========================================================
  // 塔を登るメインループ
  // =========================================================
  private async runLoop(): Promise<void> {
    const gs = this.gs!;
    ui.hud.bind(gs);
    setDeckNumbersProvider((id) => Combat.previewNumbers(gs, getCard(id)));
    while (true) {
      this.save();
      const floor = gs.data.floor;

      // ---- 1F（塔の入口） ----
      if (floor === 1) {
        await this.firstFloor();
        gs.advanceFloor();
        continue;
      }

      // ---- 10階ごとの展開（物語イベント・塔の加護）。道を選ぶ前に、ラン中1回だけ ----
      if (!gs.data.chosenRoute && !gs.data.currentRoutes) {
        // その階の展開を、順に（物語 → 加護の祠）。済んだものは飛ばす
        for (let guard = 0; guard < 6; guard++) {
          const beat = STORY_BEATS.find((b) => b.floor === floor
            && !(gs.data.storyDone ?? []).includes(b.id)
            && (!b.requireFlag || gs.getFlag(b.requireFlag))
            && (!b.notFlag || !gs.getFlag(b.notFlag)));
          if (!beat) break;
          gs.markStoryDone(beat.id);
          this.save();
          let r: 'ok' | 'lost' = 'ok';
          if (beat.kind === 'boon') await runBoonShrine(this);
          else if (await this.shouldPlayStory(beat)) r = await runEvent(this, getEvent(beat.eventId!));
          if (r === 'lost') {
            await this.gameOver();
            return;
          }
          this.save();
        }
      }

      // ---- 91〜99階：かつてのボスが1体ずつ蘇る一本道（扉の選択なし。戦闘だけ） ----
      if (echoBossFloor(floor) !== null && !gs.data.chosenRoute) {
        gs.data.currentRoutes = ['boss'];
        gs.data.chosenRoute = 'boss';
      }

      // ---- 2F以降：選択肢を決める（再開時は保存済みのものを使う） ----
      if (!gs.data.currentRoutes) {
        gs.data.currentRoutes = this.debugRoutes ?? generateRoutes(floor, gs.rng, gs.totalKeys > 0);
        this.debugRoutes = null;
        this.save();
      }
      const picked = gs.data.chosenRoute ?? (await this.chooseRoute(gs.data.currentRoutes));
      if (picked === 'redo') continue;
      const route: RouteType = picked;
      gs.data.chosenRoute = route;
      this.save();

      const result = await this.runRoute(route);
      if (result === 'lost') {
        await this.gameOver();
        return;
      }
      if (result === 'clear') {
        await this.gameClear();
        return;
      }
      gs.advanceFloor();
    }
  }

  /**
   * 物語を見せるか。skippable の物語は、最初の1回だけ見せ（スキップも選べる）、
   * 2回目以降のランでは飛ばす。
   */
  private async shouldPlayStory(beat: StoryBeat): Promise<boolean> {
    if (!beat.skippable) return true;
    const meta = Storage.loadMeta();
    const seen = meta.storySeen ?? [];
    if (seen.includes(beat.id)) return false;
    // 最初の1回：見るか、飛ばすかを選ばせる（どちらでも「見た」ことにする）
    meta.storySeen = [...seen, beat.id];
    Storage.saveMeta(meta);
    await ui.stage.fadeTransition(() => {
      ui.msg.hide();
    });
    const pick = await ui.msg.choose([{ label: t('story.watch') }, { label: t('story.skip') }], t('story.askSkip'));
    ui.msg.hide();
    return pick === 0;
  }

  /** 選んだ道を実行する */
  private async runRoute(route: RouteType): Promise<RouteResult> {
    const gs = this.gs!;
    switch (route) {
      case 'battle':
      case 'elite':
      case 'boss': {
        const kind = route === 'battle' ? 'normal' : route;
        const r = await runBattle(this, kind);
        if (r === 'lost') return 'lost';
        if (route === 'boss' && gs.data.floor >= BALANCE.MAX_FLOOR) {
          // フローラを倒したあとの、エンディングの会話
          await runEvent(this, getEvent('story_ending'));
          // 条件を満たしていれば、101階の裏ボス モノリスが立ちはだかる。満たさなければ、塔の輪廻のエンディング
          if (!gs.secretBossUnlocked) {
            await runEvent(this, getEvent('story_loop_end'));
          } else {
            gs.data.floor = BALANCE.MAX_FLOOR + 1;
            this.save();
            await runEvent(this, getEvent('story_vice_pre'));
            const rv = await runBattle(this, 'boss', ['boss_monolith']);
            if (rv === 'lost') return 'lost';
            await runEvent(this, getEvent('story_vice_end'));
          }
          return 'clear';
        }
        await runRewards(this, kind);
        return 'ok';
      }
      case 'event':
        return runEvent(this);
      case 'shop':
        await runShop(this);
        return 'ok';
      case 'hidden':
        await runTreasure(this);
        return 'ok';
    }
  }

  // =========================================================
  // 1F
  // =========================================================
  private async firstFloor(): Promise<void> {
    const build = () => showObjectScene({
      background: FIRST_FLOOR.background,
      ambient: 'dust',
      objects: [{ id: 'door', image: IMAGES.door1F, x: 960, y: 700, height: 500 }],
    });
    Audio.playBgm('bgm_tower');
    await ui.stage.fadeTransition(() => { build(); });
    await this.floorBanner(1);
    await ui.msg.sayAll(FIRST_FLOOR.intro);

    while (true) {
      const c = await ui.msg.choose([
        { label: t('f1.openDoor'), cls: 'accent' },
        { label: t('f1.goHome') },
        { label: t('f1.explore') },
        { label: t('f1.pray') },
      ]);
      if (c === 0) {
        Audio.play('se_door');
        ui.msg.hide();
        return;
      }
      if (c === 1) {
        ui.fx.shake(0.5);
        await ui.msg.say(this.gs!.rng.pick(FIRST_FLOOR.goHomeScold));
      } else if (c === 2) {
        await ui.msg.say(FIRST_FLOOR.explore);
        const go = await ui.msg.choose([{ label: t('f1.proceed'), cls: 'accent' }, { label: t('f1.stop') }], FIRST_FLOOR.exploreConfirm);
        if (go === 0) {
          await runTreasure(this);
          await ui.stage.fadeTransition(() => { build(); });
        }
      } else {
        await ui.msg.say(FIRST_FLOOR.pray);
      }
    }
  }

  // =========================================================
  // 2F以降：分かれ道
  // =========================================================
  private async chooseRoute(routes: RouteType[]): Promise<RouteType | 'redo'> {
    const gs = this.gs!;
    const floor = gs.data.floor;
    const zone = getZone(zoneOfFloor(floor));
    Audio.playBgm(towerBgm(floor, zone.bgm as any));
    // ろうそくが30%を切ると、扉が影に隠れて、どこへ続くか分からなくなる
    const dark = gs.candleOn && gs.candleRatio < BALANCE.CANDLE.DOOR_SHADOW_BELOW && !isBossFloor(floor);
    const xs = routes.length === 1 ? [960] : routes.length === 2 ? [620, 1300] : [480, 960, 1440];
    let scene!: ReturnType<typeof showObjectScene>;
    await ui.stage.fadeTransition(() => {
      scene = showObjectScene({
        background: getStage(floor).floorBackground,
        ambient: zone.zone >= 4 ? 'embers' : zone.zone === 3 ? 'ash' : 'dust',
        tint: isBossFloor(floor) ? 'rgba(80,0,0,0.3)' : undefined,
        objects: routes.map((r, i) => ({
          id: `${i}`,
          image: ROUTE_VISUALS[r].image,
          x: xs[i],
          y: 690,
          height: r === 'boss' ? 540 : 460,
          label: dark ? t('candle.hiddenDoor') : ROUTE_VISUALS[r].label,
          sub: dark ? '' : ROUTE_VISUALS[r].description,
          clickable: true,
          cls: dark ? 'route-shadowed' : `route-${r}`,
        })),
      });
    });
    await this.floorBanner(floor);
    ui.msg.say(isBossFloor(floor) ? t('floor.bossWarning') : `${gs.rng.pick(zone.flavor)}\n${t('floor.choose')}`, { wait: false });
    // 扉を選んでいる間も、ろうそくは減り続ける（メニューなどを開いている間は止まる）
    const timer = window.setInterval(() => {
      if (isModalOpen() || !gs.candleOn) return;
      // ろうそくが尽きたら、死ぬ代わりに最大HPが1ずつ削られていく
      if (gs.candle <= 0) gs.drainMaxHp(BALANCE.CANDLE.EMPTY_MAXHP_PER_SEC);
      else gs.burnCandle(BALANCE.CANDLE.ROUTE_PER_SEC);
    }, 1000);
    const stop = () => window.clearInterval(timer);
    // フローラの力：扉の先を視る／階数が変わったら選び直す
    let redo!: () => void;
    const redoP = new Promise<'redo'>((resolve) => (redo = () => resolve('redo')));
    this.routeRedo = redo;
    this.routeReveal = gs.getFlag('flora_ally') > 0 && dark ? () => {
      routes.forEach((r, i) => {
        const el = scene.get(`${i}`);
        el?.classList.remove('route-shadowed');
        const label = el?.querySelector('.scene-obj-label');
        if (label) label.innerHTML = `<div>${ROUTE_VISUALS[r].label}</div><div class="scene-obj-sub">${ROUTE_VISUALS[r].description}</div>`;
      });
      this.routeReveal = null;
    } : null;
    const id = await Promise.race([scene.waitPick(), redoP]);
    this.routeRedo = null;
    this.routeReveal = null;
    stop();
    ui.msg.hide();
    if (id === 'redo') return 'redo';
    return routes[Number(id)];
  }

  /** 階数の大きな表示 */
  private async floorBanner(floor: number): Promise<void> {
    const zone = getZone(zoneOfFloor(floor));
    await ui.fx.banner(`${floor}F`, { sub: zone.name, cls: 'banner-floor', hold: 700 });
  }

  // =========================================================
  // 共通処理（他の Controller から呼ばれる）
  // =========================================================
  /** 装備品を入手（同じ部位に装備があれば入れ替え確認） */
  async giveEquipment(id: string): Promise<void> {
    const gs = this.gs!;
    const def = getEquipment(id);
    const current = gs.data.equipment[def.slot];
    if (!current || (await askEquipSwap(current, id))) {
      gs.equip(id);
      Audio.play('se_buff');
      ui.toast(t('equip.got', { name: equipName(def) }), 'good');
    }
  }

  /** HUD ボタンの処理を通常（マップ画面）用に戻す */
  restoreHudHandlers(): void {
    ui.hudHandlers = {
      onDeck: () => this.gs && showDeck(this.gs.data.deck),
      onStatus: () => this.gs && openStatusPanel(this.gs),
      onMenu: () => openOptions(this.gs ? {
        onToTitle: () => { this.save(); location.reload(); },
        onAbandon: () => { Storage.deleteRun(); location.reload(); },
      } : undefined),
      onItem: (i) => this.itemMenu(i),
      onFlora: () => this.gs && openFloraMenu({ gs: this.gs, revealDoors: this.routeReveal ?? undefined, onFloorChanged: this.routeRedo ?? undefined }),
    };
  }

  /** マップ画面でアイテムをクリックした時のメニュー（使う／捨てる） */
  private itemMenu(index: number): void {
    const gs = this.gs;
    if (!gs) return;
    const id = gs.data.items[index];
    if (!id) return;
    const def = getItem(id);
    const canUse = def.usable === 'anytime';
    const m = openModal(itemName(def), h('div.item-menu', {}, [
      h('img.item-menu-icon', { src: asset(def.image) }),
      h('div.item-menu-desc', {}, itemDesc(def).replace('{heal}', String(healAmount(def, gs.stats.mag)))),
      canUse ? null : h('div.item-menu-note', {}, t('item.cannotUseHere')),
    ]), {
      cls: 'modal-small',
      footer: [
        button(t('item.discard'), () => { gs.removeItemAt(index); this.save(); m.close(); }, { se: 'se_cancel' }),
        button(t('item.use'), () => {
          if (useItemOutOfBattle(gs, index)) {
            Audio.play('se_heal');
            ui.particles.burst(960, 600, 'heal', 1.5);
            this.save();
          }
          m.close();
        }, { cls: 'primary', disabled: !canUse }),
      ],
    });
  }

  // =========================================================
  // ゲームオーバー・クリア
  // =========================================================
  private async gameOver(): Promise<void> {
    const gs = this.gs!;
    Storage.deleteRun();
    this.awardShards(false);
    const r = await showGameOver(gs);
    if (r === 'retry') {
      await this.newRun();
      await this.runLoop();
    }
  }

  /** ラン終了時に、スキルツリーのポイント（魂のかけら）を与える（スキルツリー解放後のみ） */
  private awardShards(cleared: boolean): void {
    const gs = this.gs!;
    const meta = Storage.loadMeta();
    if (this.isDebugRun || !meta.skillTree) return;
    const n = shardsForRun(gs.data.floor, gs.data.stats.bossesKilled, cleared);
    meta.skillPoints = (meta.skillPoints ?? 0) + n;
    Storage.saveMeta(meta);
    ui.toast(t('skill.earned', { n }), 'good');
  }

  private async gameClear(): Promise<void> {
    const gs = this.gs!;
    Storage.deleteRun();
    const meta = Storage.loadMeta();
    meta.clears++;
    meta.bestFloor = Math.max(meta.bestFloor, gs.data.floor);
    Storage.saveMeta(meta);
    this.awardShards(true);
    await wait(300);
    await showClear(gs);
  }
}
