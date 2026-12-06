// =============================================================
// story.ts  【データ：10階ごとの展開（物語・加護の祠）】
// -------------------------------------------------------------
// 階に着いた時（道を選ぶ前）に、1回だけ起きる出来事の一覧。
//   kind: 'event' … storyEvents.ts の物語イベントを起こす
//   kind: 'boon'  … 塔の加護の祠（3つから1つ選ぶ）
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
}

export const STORY_BEATS: StoryBeat[] = [
  // ボスを倒した次の階（11F, 21F, …, 91F）に、塔の加護の祠
  ...[11, 21, 31, 41, 51, 61, 71, 81, 91].map((floor): StoryBeat => ({ floor, id: `boon_${floor}`, kind: 'boon' })),
  { floor: 25, id: 'story_monolith', kind: 'event', eventId: 'story_monolith' },
  { floor: 40, id: 'story_legend_sword', kind: 'event', eventId: 'story_legend_sword' },
  { floor: 50, id: 'story_flora', kind: 'event', eventId: 'story_flora' },
  { floor: 75, id: 'story_monolith_again', kind: 'event', eventId: 'story_monolith_again' },
];
