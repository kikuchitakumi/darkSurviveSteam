// =============================================================
// device.ts  【Core：端末の判定】
// -------------------------------------------------------------
// スマホ・タブレットは PC よりメモリが少なく、使いすぎると
// ブラウザがページを強制的に再読み込みしてしまう（iPhone の Safari で特に起きやすい）。
// 3D 描画などでメモリを多く使う処理は、ここの判定を見て控えめにする。
// =============================================================

/** スマホ・タブレット（iPhone / iPad / Android）か */
export const IS_MOBILE: boolean = (() => {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod|Android|Mobile/i.test(ua)) return true;
  // iPadOS の Safari は Mac と名乗るため、タッチ対応かどうかで見分ける
  return /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
})();

/**
 * スマホ向けの軽量モード（URL の末尾に ?mobile=1 を付けると有効）。
 * スマホで遊ぶとメモリ不足でページが何度も再読み込みされるため、メモリを食う処理を丸ごと止める：
 *  - 3D 背景・3D カードを使わない（通常の 2D 背景・CSS のカードで表示）
 *  - 起動時に全画像を先読みしない（必要になった時に読む）
 *  - BGM を展開せず、少しずつ読み込みながら再生する
 *  - 画質を「低」に固定し、漂うパーティクル・画面全体の重ね合わせ演出を止める
 */
export const LITE_MODE: boolean = (() => {
  if (typeof location === 'undefined') return false;
  for (const [k, v] of new URLSearchParams(location.search)) {
    if (k.toLowerCase() === 'mobile') return v !== '0' && v.toLowerCase() !== 'false';
  }
  return false;
})();
