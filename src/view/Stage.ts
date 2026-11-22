// =============================================================
// Stage.ts  【View：画面全体の土台（レイヤー構成と拡大縮小）】
// -------------------------------------------------------------
// 1920x1080 の「ステージ」を作り、ウィンドウサイズに合わせて
// 縦横比を保ったまま拡大縮小する（余白は黒帯＝レターボックス）。
//
// ■ レイヤー（下から順に重なる）
//   bg        … 背景画像（シーンごとに切り替え、クロスフェード）
//   scene     … 各シーンの中身（敵・ボタン・カードなど）
//   fx        … パーティクル（塵・火の粉）用 canvas
//   overlay   … ビネット（周辺減光）・フィルムグレイン・赤い点滅
//   hud       … 上部のステータスバー
//   message   … 下部のメッセージウィンドウ
//   modal     … モーダルウィンドウ（デッキ一覧・オプション等）
//   toast     … 短い通知
//   transition… 画面切り替えの暗転
// =============================================================
import { GAME_CONFIG } from '@/config/gameConfig';
import { LITE_MODE } from '@/core/device';
import { asset, h, wait } from './dom';

export class Stage {
  readonly root: HTMLElement;
  readonly el: HTMLElement;
  readonly bg: HTMLElement;
  readonly scene: HTMLElement;
  readonly fxCanvas: HTMLCanvasElement;
  readonly overlay: HTMLElement;
  readonly hud: HTMLElement;
  readonly message: HTMLElement;
  readonly modal: HTMLElement;
  readonly toast: HTMLElement;
  readonly transition: HTMLElement;
  readonly fxLayer: HTMLElement;
  /** 現在の拡大率（ステージ座標 → 画面座標） */
  scale = 1;

  private currentBg: string | null = null;

  constructor(root: HTMLElement) {
    this.root = root;
    this.bg = h('div.layer.layer-bg');
    this.scene = h('div.layer.layer-scene');
    // 軽量モードではパーティクルを描かないので、画面全体分（約8MB）の canvas を持たない
    this.fxCanvas = LITE_MODE
      ? h<'canvas'>('canvas.layer.layer-fx', { width: 1, height: 1, style: { display: 'none' } })
      : h<'canvas'>('canvas.layer.layer-fx', { width: GAME_CONFIG.STAGE_WIDTH, height: GAME_CONFIG.STAGE_HEIGHT });
    this.fxLayer = h('div.layer.layer-fx-dom');
    this.overlay = h('div.layer.layer-overlay', {}, [h('div.vignette'), h('div.grain'), h('div.hurt-flash'), h('div.lowhp-pulse')]);
    this.hud = h('div.layer.layer-hud');
    this.message = h('div.layer.layer-message');
    this.modal = h('div.layer.layer-modal');
    this.toast = h('div.layer.layer-toast');
    this.transition = h('div.layer.layer-transition');
    this.el = h('div#stage', {}, [this.bg, this.scene, this.fxCanvas, this.fxLayer, this.overlay, this.hud, this.message, this.modal, this.toast, this.transition]);
    root.append(this.el);
    window.addEventListener('resize', () => this.fit());
    // マウスの位置に合わせて背景をわずかにずらす（奥行き感＝パララックス）
    let raf = 0;
    window.addEventListener('pointermove', (e) => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        this.bg.style.setProperty('--px', ((e.clientX / window.innerWidth) * 2 - 1).toFixed(3));
        this.bg.style.setProperty('--py', ((e.clientY / window.innerHeight) * 2 - 1).toFixed(3));
      });
    });
    // 要素へのフォーカス等でブラウザが勝手にスクロールすると画面がずれるため、常に0に戻す。
    // ただし overflow: auto / scroll の要素（一覧・開発メニューの各欄など）は
    // スクロールさせるための場所なので戻さない。
    document.addEventListener('scroll', (e) => {
      const t = e.target as HTMLElement | Document;
      if (t instanceof HTMLElement && (t.scrollTop || t.scrollLeft) && !isScrollArea(t)) {
        t.scrollTop = 0;
        t.scrollLeft = 0;
      }
    }, true);
    this.fit();
    if (LITE_MODE) this.setupPinchZoom();
  }

  private fitW = 0;
  private fitH = 0;
  /** 画面に収める拡大率（ズーム前） */
  private fitScale = 1;
  /** 軽量モードのゲーム内ズーム（1 = 画面に収まる大きさ）と、ずらし量（画面 px） */
  private zoom = 1;
  private panX = 0;
  private panY = 0;

  /** ウィンドウに合わせて拡大縮小 */
  fit(): void {
    const W = GAME_CONFIG.STAGE_WIDTH;
    const H = GAME_CONFIG.STAGE_HEIGHT;
    // window.innerWidth はスマホでピンチズームすると変わってしまう（＝ズームのたびに縮小し直して
    // 画面全体を描き直し、メモリ不足で再読み込みされる）。ズームで変わらない画面の大きさを使う。
    const vw = document.documentElement.clientWidth || window.innerWidth;
    const vh = document.documentElement.clientHeight || window.innerHeight;
    if (vw === this.fitW && vh === this.fitH) return;
    this.fitW = vw;
    this.fitH = vh;
    this.fitScale = Math.min(vw / W, vh / H);
    this.applyTransform();
  }

  /** 拡大率・位置を反映（ズーム中は画面からはみ出さない範囲にずらす） */
  private applyTransform(): void {
    const W = GAME_CONFIG.STAGE_WIDTH;
    const H = GAME_CONFIG.STAGE_HEIGHT;
    const vw = this.fitW;
    const vh = this.fitH;
    this.scale = this.fitScale * this.zoom;
    const sw = W * this.scale;
    const sh = H * this.scale;
    // 画面より小さい向きは中央寄せ、大きい向きは端が画面の内側に入らない範囲でずらせる
    const clampPan = (pan: number, size: number, view: number) => {
      if (size <= view) return 0;
      const max = (size - view) / 2;
      return Math.max(-max, Math.min(max, pan));
    };
    this.panX = clampPan(this.panX, sw, vw);
    this.panY = clampPan(this.panY, sh, vh);
    const x = (vw - sw) / 2 + this.panX;
    const y = (vh - sh) / 2 + this.panY;
    this.el.style.transform = `translate(${x}px, ${y}px) scale(${this.scale})`;
  }

  /**
   * 軽量モード（?mobile=1）用：ブラウザのズームの代わりに、ゲームの中で2本指のピンチ拡大・移動をする。
   * ブラウザのズームはページ全体を拡大した解像度で描き直すため、iPhone ではメモリ不足で落ちてしまう。
   * こちらは画面に見えている範囲だけを描くので軽い。拡大は最大 MAX_ZOOM 倍まで。
   */
  private setupPinchZoom(): void {
    const MAX_ZOOM = 2.5;
    // ブラウザ自体のズームは止める（スクロールはできる）
    document.documentElement.style.touchAction = 'pan-x pan-y';
    const stop = (e: Event) => e.preventDefault();
    document.addEventListener('gesturestart', stop, { passive: false });
    document.addEventListener('gesturechange', stop, { passive: false });
    // ピンチ直後の指離れでボタン等が押されないようにする
    let pinchedAt = -1e9;
    document.addEventListener('click', (e) => {
      if (performance.now() - pinchedAt < 400) {
        e.preventDefault();
        e.stopPropagation();
      }
    }, true);
    let start: { d: number; mx: number; my: number; zoom: number; panX: number; panY: number } | null = null;
    const info = (t: TouchList) => {
      const a = t[0];
      const b = t[1];
      return { d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY) || 1, mx: (a.clientX + b.clientX) / 2, my: (a.clientY + b.clientY) / 2 };
    };
    document.addEventListener('touchstart', (e) => {
      if (e.touches.length !== 2) return;
      const i = info(e.touches);
      start = { ...i, zoom: this.zoom, panX: this.panX, panY: this.panY };
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault();
      const i = info(e.touches);
      const zoom = Math.max(1, Math.min(MAX_ZOOM, start.zoom * (i.d / start.d)));
      const k = zoom / start.zoom;
      // 指の間の点が、指と一緒に動くようにずらす（画面中央を基準にした座標で計算）
      const cx = this.fitW / 2;
      const cy = this.fitH / 2;
      this.zoom = zoom;
      this.panX = i.mx - cx - (start.mx - cx - start.panX) * k;
      this.panY = i.my - cy - (start.my - cy - start.panY) * k;
      if (zoom < 1.03) this.zoom = 1;
      pinchedAt = performance.now();
      this.applyTransform();
    }, { passive: false });
    const end = (e: TouchEvent) => {
      if (e.touches.length < 2) start = null;
    };
    document.addEventListener('touchend', end, { passive: true });
    document.addEventListener('touchcancel', end, { passive: true });
  }

  /** 背景画像を切り替える（クロスフェード） */
  setBackground(path: string | null, opts: { tint?: string; zoom?: boolean } = {}): void {
    if (path === this.currentBg && !opts.tint) return;
    this.currentBg = path;
    const layer = h('div.bg-image', {
      style: { backgroundImage: path ? `url("${asset(path)}")` : 'none' },
    });
    if (opts.zoom !== false) layer.classList.add('bg-drift');
    if (opts.tint) layer.append(h('div.bg-tint', { style: { background: opts.tint } }));
    this.bg.append(layer);
    requestAnimationFrame(() => layer.classList.add('visible'));
    const olds = Array.from(this.bg.children).slice(0, -1);
    // 軽量モードでは古い背景をすぐ捨てる（大きな画像を2枚抱えない）
    setTimeout(() => olds.forEach((o) => o.remove()), LITE_MODE ? 50 : 900);
  }

  /** 暗転 → 処理 → 明転 */
  async fadeTransition(during: () => void | Promise<void>, ms = 450): Promise<void> {
    this.transition.classList.add('active');
    await wait(ms);
    await during();
    await wait(60);
    this.transition.classList.remove('active');
    await wait(ms * 0.6);
  }

  /** 被ダメージ時の赤いフラッシュ */
  hurtFlash(strength = 1): void {
    const el = this.overlay.querySelector('.hurt-flash') as HTMLElement;
    el.style.setProperty('--strength', String(strength));
    el.classList.remove('on');
    void el.offsetWidth;
    el.classList.add('on');
  }

  /** 低HP時の赤い脈動 ON/OFF */
  setLowHp(on: boolean): void {
    this.overlay.querySelector('.lowhp-pulse')!.classList.toggle('on', on);
  }
}

/** ユーザーがスクロールするための要素か（CSS で overflow: auto / scroll を指定した要素） */
function isScrollArea(el: HTMLElement): boolean {
  const cs = getComputedStyle(el);
  return /auto|scroll/.test(cs.overflowY) || /auto|scroll/.test(cs.overflowX);
}
