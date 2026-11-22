// =============================================================
// Settings.ts  【Core：現在のオプション設定を保持】
// -------------------------------------------------------------
// ゲーム中どこからでも settings.current で設定を参照できる。
// 変更は update() を通して行い、自動で保存＆画面に通知される。
// =============================================================
import { bus } from './EventBus';
import { Storage, type Settings } from './Storage';
import { LITE_MODE } from './device';

/** 軽量モード（?mobile=1）では画質を常に「低」にする */
const withLite = (s: Settings): Settings => (LITE_MODE ? { ...s, quality: 'low' } : s);

class SettingsStore {
  current: Settings = withLite(Storage.loadSettings());

  update(patch: Partial<Settings>): void {
    const langChanged = patch.language !== undefined && patch.language !== this.current.language;
    const next = { ...this.current, ...patch };
    // 軽量モードで強制した「低」は保存しない（PC 側の画質設定を上書きしないため）
    Storage.saveSettings(LITE_MODE ? { ...next, quality: patch.quality ?? Storage.loadSettings().quality } : next);
    this.current = withLite(next);
    bus.emit('settingsChanged');
    if (langChanged) bus.emit('languageChanged');
  }
}

export const settings = new SettingsStore();
