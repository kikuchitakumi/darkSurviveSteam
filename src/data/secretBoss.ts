// =============================================================
// secretBoss.ts  【データ：101階の裏ボス ヴァイス】
// -------------------------------------------------------------
// 開放条件（GameState.secretBossUnlocked）：
//   A. ヴァイスを80階で置いていかず、100階まで連れてきた（フラグ ally_vice）
//   B. 100階（99階の会話）で、フローラに「必ず止める。そして連れて帰る」と約束した（フラグ final_promise）
// 条件を満たしてフローラを倒すと、101階でヴァイスが立ちはだかる。
// 敵データと、戦闘前後の会話（物語イベント）をここにまとめる。
// =============================================================
import type { EnemyDef, EventDef } from '@/model/types';

const BG = 'images/bg/bg_event.webp';
const NOTHING = [{ kind: 'nothing' as const }];

/** 裏ボス ヴァイス（戦闘データ。ENEMIES に足される） */
export const VICE_ENEMY: EnemyDef = {
  id: 'boss_vice', name: 'ヴァイス', description: 'お前が捨ててきた、「負けた自分」。何度も膝をつき、何度も立ち上がった、もう一人の勇者。',
  kind: 'boss', zones: [5], bossFloor: 101, hp: 96, pattern: 'cycle', image: 'images/enemies/boss_vice.png', scale: 1.5,
  stunImmune: true,
  lines: [
    { hpBelow: 1, name: 'ヴァイス', text: '……俺は、お前が捨ててきた、全ての「負けた俺」だ。手加減は要らない。' },
    { hpBelow: 0.75, name: 'ヴァイス', text: '何度も、ここで倒れた。フローラの花の下で、何度も。……その度に、彼女は泣いた。' },
    { hpBelow: 0.5, name: 'フローラ', text: '……やめて。もう、やめて。二人とも、同じ人なのに！' },
    { hpBelow: 0.25, name: 'ヴァイス', text: '強くなったな。……そうだ、これでいい。お前は、俺が届かなかった場所に、立っている。', skipTurn: true },
    { hpBelow: 0.1, name: 'ヴァイス', text: '最後に、頼みがある。……フローラを、笑わせてやってくれ。俺には、できなかった。', skipTurn: true },
  ],
  actions: [
    { id: 'memory_slash', name: '記憶の斬撃', intent: 'attack', effects: [{ kind: 'attack', amount: 5, hits: 4 }] },
    { id: 'old_vow', name: '古い誓い', intent: 'buff', effects: [{ kind: 'block', amount: 16 }, { kind: 'status', status: 'strength', amount: 2, target: 'self' }] },
    { id: 'defeat_echo', name: '敗北の残響', intent: 'special', effects: [{ kind: 'attack', amount: 14 }, { kind: 'status', status: 'weak', amount: 2, target: 'player' }, { kind: 'status', status: 'vulnerable', amount: 2, target: 'player' }] },
    { id: 'broken_blade', name: '折れた剣', intent: 'attack', effects: [{ kind: 'attack', amount: 22 }] },
  ],
  enrage: {
    hpBelow: 0.5, name: '全ての自分', statuses: [{ status: 'strength', amount: 4 }], healPercent: 0.1,
    actions: [
      { id: 'all_of_me', name: '重なる影', intent: 'attack', effects: [{ kind: 'attack', amount: 6, hits: 5 }] },
      { id: 'last_stand', name: '最後の抵抗', intent: 'special', effects: [{ kind: 'attack', amount: 28 }, { kind: 'status', status: 'weak', amount: 2, target: 'player' }] },
      { id: 'unbroken', name: '折れない心', intent: 'buff', effects: [{ kind: 'block', amount: 20 }, { kind: 'heal', amount: 12 }, { kind: 'status', status: 'strength', amount: 2, target: 'self' }] },
    ],
  },
};

/** 101階の物語（戦闘前・戦闘後） */
export const SECRET_EVENTS: EventDef[] = [
  {
    id: 'story_vice_pre',
    title: '百一階',
    bgm: 'bgm_monolith',
    text: [
      'フローラの鎌が、静かに消えた。花畑の奥に、見たことのない階段が、浮かび上がっている。',
      '塔は、百階までのはずだ。……なのに、階段は、確かに、その上へ続いていた。',
      '上りきると、そこは、真っ白な、何もない広間だった。壁も、天井も、床の模様もない。',
      'ただ、中央に、一本の剣が刺さっていて、その前に、ヴァイスが立っていた。',
      '……ここまで来たな。連れてきてくれたこと、礼を言う。',
      '彼は、背中を向けたまま、剣の柄に手を置いた。',
      'この上の階は、塔にとっては、存在しない階だ。百回目の挑戦を超えた者だけが、辿り着ける、行き止まり。',
      'フローラに、花を植えさせたのは、俺だ。毎回、お前が負けるたびに、彼女は、一つ花を植えた。その数は、……もう、数え切れない。',
      '俺は、ずっと、考えていた。お前が、強くなって、フローラの元へ辿り着いた時、……俺は、どうすればいいのか。',
      '答えは、一つだった。……お前の目の前に、最後の壁として、立つこと。',
      '俺に勝てたら、お前は、本当に、全てを背負って、塔を降りられる。……来い。',
    ],
    names: [null, null, null, null, 'ヴァイス', null, 'ヴァイス', 'ヴァイス', 'ヴァイス', 'ヴァイス', 'ヴァイス'],
    background: BG,
    weight: 0,
    enabled: false,
    choices: [
      { label: '剣を構える', success: { name: 'ヴァイス', text: '……いい目だ。それが、俺が、ずっと、見たかった目だ。', outcomes: NOTHING } },
      { label: '「なぜ、お前が戦うんだ」と問う', success: { name: 'ヴァイス', text: '決まってる。……お前のことが、好きだったからだ。', more: ['何度、膝をついても、立ち上がるお前が。……だから、最後くらい、俺に、見せてくれ。お前の、本当の強さを。'], outcomes: NOTHING } },
    ],
  },
  {
    id: 'story_vice_end',
    title: '夜明けの、その先に',
    bgm: 'bgm_flora',
    text: [
      '剣が、折れた。ヴァイスの膝が、静かに床へ落ちる。',
      '……ああ、負けた。やっと、負けられた。',
      '待て。……死ぬな。まだ、言いたいことが、あるんだ。',
      '彼は、笑っていた。血の気の引いた顔なのに、不思議と、穏やかだった。',
      '何度も、お前に、同じ道を歩かせた。何度も、同じ場所で、置いていった。……すまなかった。',
      '違う。俺が、お前を、置いていったんだ。弱かった俺が、強いお前を、置いていった。',
      'ヴァイスの体が、ゆっくりと、光の粒に変わり始めた。',
      'お前が、俺を信じてくれた時、……初めて、分かったんだ。俺は、独りじゃなかった。ずっと、お前の中に、いた。',
      '行くな。……ここまで来て、また、独りに、しないでくれ。',
      '独りじゃない。……俺は、お前だ。お前が歩く限り、俺も、歩く。',
      '光の粒が、一つ、あなたの胸に溶けた。温かくて、少しだけ、涙の味がした。',
      '……フローラに、よろしくな。……ありがとう。……さよなら、俺。',
    ],
    names: [null, 'ヴァイス', null, null, 'ヴァイス', null, null, 'ヴァイス', null, 'ヴァイス', null, 'ヴァイス'],
    background: BG,
    weight: 0,
    enabled: false,
    choices: [
      {
        label: '「ありがとう。……さよなら、俺」',
        success: {
          text: '答えた声は、震えていた。それでも、あなたは、笑った。',
          more: [
            '白い広間に、花びらが、舞い始めた。いつの間にか、フローラが、そこに立っていた。',
            '彼女は、何も言わずに、あなたの手を握り、もう片方の手で、折れた剣を拾い上げた。',
            '……この剣は、花畑に、植えましょう。そしたら、いつか、剣の形の、花が咲くかもしれません。',
            '三人分の、涙の跡が、床に落ちて、小さな白い花になった。',
            '塔の扉が、朝の光の中で、ゆっくりと、開いていく。……あなたは、フローラと、並んで、一歩を、踏み出した。',
          ],
          outcomes: [{ kind: 'flag', key: 'true_end' }],
        },
      },
    ],
  },
];
