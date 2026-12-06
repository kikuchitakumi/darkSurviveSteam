// =============================================================
// updateWatcher.ts  【サービス：新しいバージョンの検知】
// -------------------------------------------------------------
// 公開ページのゲームは、ブラウザに読み込んだプログラムのまま動き続ける。
// そこで定期的に version.json（ビルドごとに作られる）を見て、
// 新しい版が出たら画面に「更新あり」を出す。
//  - タイトル画面にいる時 … 自動で読み込み直す（セーブ済みなので「つづきから」で戻れる）
//  - プレイ中              … 「更新する」ボタンを押した時だけ読み込み直す
//                            （戦闘の途中などを勝手に消さないため）
// 開発サーバー・Electron（file://）では動かさない。
// =============================================================
import { t } from '@/i18n';
import { h } from '@/view/dom';

const POLL_MS = 45_000;

let pending = false;
let onTitle = false;
let beforeReload: () => void = () => {};
let banner: HTMLElement | null = null;
let dismissed = false;

function reload(): void {
  try {
    beforeReload();
  } catch {
    /* セーブに失敗しても読み込み直しは行う */
  }
  location.reload();
}

function showBanner(): void {
  if (banner || dismissed) return;
  banner = h('div.update-banner', {}, [
    h('span', {}, t('update.available')),
    h('button.update-btn', { type: 'button', onclick: reload }, t('update.now')),
    // ×で閉じられる（次の新しい版が出るまで、もう出さない）
    h('button.update-close', { type: 'button', 'aria-label': t('common.close'), onclick: () => { banner?.remove(); dismissed = true; } }, '×'),
  ]);
  document.body.append(banner);
}

async function check(): Promise<void> {
  if (pending) return;
  try {
    const res = await fetch(new URL(`version.json?t=${Date.now()}`, document.baseURI).href, { cache: 'no-store' });
    if (!res.ok) return;
    const v = (await res.json()) as { id?: string };
    if (!v.id || v.id === __BUILD_ID__) return;
    pending = true;
    if (onTitle) reload();
    else showBanner();
  } catch {
    /* オフラインなどは無視して次の確認を待つ */
  }
}

export const UpdateWatcher = {
  /** 監視を始める。beforeReload は読み込み直す直前に呼ぶ（セーブなど） */
  start(opts: { beforeReload?: () => void } = {}): void {
    if (opts.beforeReload) beforeReload = opts.beforeReload;
    if (import.meta.env.DEV || !/^https?:$/.test(location.protocol)) return;
    window.setInterval(() => void check(), POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void check();
    });
    void check();
  },
  /** タイトル画面にいる間は true。新しい版が出ていたら、その場で読み込み直す */
  setOnTitle(v: boolean): void {
    onTitle = v;
    if (v && pending) reload();
  },
};
