// =============================================================
// story.ts  【データ：10階ごとの展開（物語・加護の祠）】
// -------------------------------------------------------------
// 階に着いた時（道を選ぶ前）に、1回だけ起きる出来事の一覧。
//   kind: 'event' … storyEvents.ts の物語イベントを起こす
//   kind: 'boon'  … 塔の加護の祠（3つから1つ選ぶ）
//   skippable     … true の時は、最初の1回だけ会話を見せ（スキップ選択つき）、2回目以降のランでは飛ばす
//   requireFlag / notFlag … 物語の記録（フラグ）で起こすかどうかを決める
// 追加する時は、この一覧に1行足すだけでよい。
// =============================================================
export interface StoryBeat {
  /** 起きる階 */
  floor: number;
  /** 済ませた記録に使うID（ラン内で1回だけ） */
  id: string;
  kind: 'event' | 'boon';
  /** kind = 'event' の時の、storyEvents.ts のイベントID */
  eventId?: string;
  skippable?: boolean;
  requireFlag?: string;
  notFlag?: string;
}

export const STORY_BEATS: StoryBeat[] = [
  // ボスを倒した次の階（11F, 21F, …, 91F）に、塔の加護の祠
  ...[11, 21, 31, 41, 51, 61, 71, 81, 91].map((floor): StoryBeat => ({ floor, id: `boon_${floor}`, kind: 'boon' })),

  // ---- 太陽SIDE ----
  { floor: 10, id: 'story_monolith_first', kind: 'event', eventId: 'story_monolith_first', skippable: true },
  { floor: 20, id: 'story_flora_meet', kind: 'event', eventId: 'story_flora_meet' },
  { floor: 30, id: 'story_flora_taken', kind: 'event', eventId: 'story_flora_taken' },
  { floor: 40, id: 'story_reaper', kind: 'event', eventId: 'story_reaper' },

  // ---- 月SIDE ----
  { floor: 50, id: 'story_flora_return', kind: 'event', eventId: 'story_flora_return', notFlag: 'redo50' },
  { floor: 50, id: 'story_flora_again', kind: 'event', eventId: 'story_flora_again', requireFlag: 'redo50' },
  { floor: 60, id: 'story_goddess', kind: 'event', eventId: 'story_goddess' },
  { floor: 70, id: 'story_shock', kind: 'event', eventId: 'story_shock' },
  { floor: 80, id: 'story_monolith_again', kind: 'event', eventId: 'story_monolith_again' },
  { floor: 90, id: 'story_echoes', kind: 'event', eventId: 'story_echoes' },
  { floor: 100, id: 'story_flora_final', kind: 'event', eventId: 'story_flora_final' },
];
