// =============================================================
// debugStamp.ts  【View：ソースの最終更新日時の表示】
// -------------------------------------------------------------
// デバッグモード（URL に ?debug=1）の時、どの画面でも左上に
// 「ソース更新: 2026/12/06 13:12 JST」を小さく出す。
// 今見ているのが最新版かを確かめるためのもの。
// =============================================================
import { GAME_CONFIG } from '@/config/gameConfig';
import { t } from '@/i18n';
import { h } from './dom';
import { ui } from './ui';

/** 「ソースの更新日時」を日本時間で読みやすく整える */
export function sourceUpdatedText(): string {
  const d = new Date(__SOURCE_UPDATED__);
  if (Number.isNaN(d.getTime())) return '-';
  const text = d.toLocaleString('ja-JP', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  return `${text} JST`;
}

export function mountDebugStamp(): void {
  if (!GAME_CONFIG.DEBUG) return;
  ui.stage.el.append(h('div.debug-stamp', {}, t('title.sourceUpdated', { date: sourceUpdatedText() })));
}
