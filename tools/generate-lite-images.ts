// =============================================================
// generate-lite-images.ts  【ツール：スマホ軽量モード用の縮小画像を作る】
// -------------------------------------------------------------
// 実行: npm run gen:lite
//
// 軽量モード（URL に ?mobile=1）では、メモリ不足を防ぐため解像度を落とした画像を使う。
// public/assets/images/ の大きい画像（背景・敵・カード・オブジェクト）を縮小して
//   public/assets/images_lite/<元のパス>.webp
// に保存し、一覧を src/data/liteImages.ts に書き出す。
// ★画像を差し替え・追加したら、このコマンドを実行し直すこと（一覧に無い画像は元画像のまま使われる）。
//
// 縮小は Edge（ヘッドレス）の canvas で行う（画像処理ライブラリを追加しないため）。
// =============================================================
import { chromium } from 'playwright-core';
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';

const SRC = 'public/assets';
/** フォルダごとの縮小率（元の何倍の大きさにするか） */
const SCALE: Record<string, number> = { bg: 0.4, enemies: 0.75, cards: 0.5, objects: 0.5 };
const QUALITY = 0.6;

const files: string[] = [];
function walk(dir: string) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(png|webp|jpe?g)$/i.test(f)) files.push(p.split('\\').join('/').slice(SRC.length + 1));
  }
}
for (const folder of Object.keys(SCALE)) walk(join(SRC, 'images', folder));

const MIME: Record<string, string> = { '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

async function main() {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const page = await browser.newPage();
  // 同じオリジンから配信して canvas を書き出せるようにする
  await page.route('http://lite.local/**', (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname.slice(1));
    if (!path) return route.fulfill({ body: '<html></html>', contentType: 'text/html' });
    route.fulfill({ body: readFileSync(join(SRC, path)), contentType: MIME[extname(path).toLowerCase()] ?? 'application/octet-stream' });
  });
  await page.goto('http://lite.local/');
  const done: string[] = [];
  let before = 0;
  let after = 0;
  for (const f of files) {
    const scale = SCALE[f.split('/')[1]];
    const res = await page.evaluate(async ({ f, scale, q }) => {
      const im = new Image();
      im.src = '/' + f;
      await im.decode();
      const w = Math.max(1, Math.round(im.naturalWidth * scale));
      const h = Math.max(1, Math.round(im.naturalHeight * scale));
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(im, 0, 0, w, h);
      return { url: c.toDataURL('image/webp', q), src: im.naturalWidth * im.naturalHeight, dst: w * h };
    }, { f, scale, q: QUALITY });
    const out = join(SRC, 'images_lite', f.slice('images/'.length) + '.webp');
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, Buffer.from(res.url.split(',')[1], 'base64'));
    before += res.src * 4;
    after += res.dst * 4;
    done.push(f);
  }
  await browser.close();
  done.sort();
  writeFileSync(
    'src/data/liteImages.ts',
    `// 自動生成（tools/generate-lite-images.ts）。手で編集しない。\n` +
      `// 軽量モード（?mobile=1）で縮小版 images_lite/<パス>.webp を使う画像の一覧。\n` +
      `export const LITE_IMAGES: ReadonlySet<string> = new Set([\n${done.map((f) => `  '${f}',`).join('\n')}\n]);\n`,
  );
  console.log(`${done.length} 枚を縮小しました（展開時のメモリ ${(before / 1e6).toFixed(0)}MB → ${(after / 1e6).toFixed(0)}MB）`);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
