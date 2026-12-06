// =============================================================
// secretBoss.ts  【データ：101階の裏ボス モノリス】
// -------------------------------------------------------------
// 開放条件（GameState.secretBossUnlocked）：
//   A. ヴァイスを80階で置いていかず、100階まで連れてきた（フラグ ally_vice）
//   B. 100階（99階の会話）で、フローラに「必ず止める。そして連れて帰る」と約束した（フラグ final_promise）
// 条件を満たしてフローラを倒すと、101階で、塔の主モノリスが、最後の問いとして立ちはだかる。
// 敵データと、戦闘前後の会話（物語イベント）をここにまとめる。
// =============================================================
import type { EnemyDef, EventDef } from '@/model/types';

const BG = 'images/bg/bg_event.webp';
const NOTHING = [{ kind: 'nothing' as const }];

/** 裏ボス モノリス（戦闘データ。ENEMIES に足される） */
export const VICE_ENEMY: EnemyDef = {
  id: 'boss_monolith', name: 'モノリス', description: '塔の主。忘れられた者の名を刻み続けてきた黒い石柱。最後の問いとして、立ちはだかる。',
  kind: 'boss', zones: [5], bossFloor: 101, hp: 100, pattern: 'cycle', image: 'images/enemies/boss_monolith.png', scale: 1.6,
  stunImmune: true,
  lines: [
    { hpBelow: 1, name: 'モノリス', text: '……ここまで来た者は、そなたが、初めてだ。我の最後の問いに、剣で、答えてもらおう。' },
    { hpBelow: 0.75, name: 'モノリス', text: '我は、忘れられたものを刻む石。……だが、本当は、誰かに、覚えていてほしかった。ただ、それだけだった。' },
    { hpBelow: 0.5, name: 'ヴァイス', text: '石よ、俺たちは、もう、忘れない。……だから、お前も、独りで刻み続けるのは、やめろ。', requireFlag: 'ally_vice' },
    { hpBelow: 0.25, name: 'モノリス', text: '……そうか。刻んだ名の、全てが、そなたの、味方だったか。……知らなかった。', skipTurn: true },
    { hpBelow: 0.1, name: 'モノリス', text: 'これで、いい。……我の問いは、終わった。……行け。そして、生きろ。', skipTurn: true },
  ],
  actions: [
    { id: 'name_rain', name: '刻まれた名の雨', intent: 'attack', effects: [{ kind: 'attack', amount: 5, hits: 4 }] },
    { id: 'old_vow', name: '千年の沈黙', intent: 'buff', effects: [{ kind: 'block', amount: 16 }, { kind: 'status', status: 'strength', amount: 2, target: 'self' }] },
    { id: 'defeat_echo', name: '忘却の重み', intent: 'special', effects: [{ kind: 'attack', amount: 14 }, { kind: 'status', status: 'weak', amount: 2, target: 'player' }, { kind: 'status', status: 'vulnerable', amount: 2, target: 'player' }] },
    { id: 'broken_blade', name: '砕けた記憶', intent: 'attack', effects: [{ kind: 'attack', amount: 22 }] },
  ],
  enrage: {
    hpBelow: 0.5, name: '全ての名が叫ぶ', statuses: [{ status: 'strength', amount: 4 }], healPercent: 0.1,
    actions: [
      { id: 'all_of_me', name: '重なる声', intent: 'attack', effects: [{ kind: 'attack', amount: 6, hits: 5 }] },
      { id: 'last_stand', name: '最後の問い', intent: 'special', effects: [{ kind: 'attack', amount: 28 }, { kind: 'status', status: 'weak', amount: 2, target: 'player' }] },
      { id: 'unbroken', name: '消えない名', intent: 'buff', effects: [{ kind: 'block', amount: 20 }, { kind: 'heal', amount: 12 }, { kind: 'status', status: 'strength', amount: 2, target: 'self' }] },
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
      'その中央に、あの黒い石柱が、立っていた。……表面の名前たちが、ゆっくりと、ざわめいている。',
      '……来たか。そなたを、待っていた。ずっと、ずっとだ。',
      'モノリス……？ ここは、何階なんだ。',
      'ここは、塔が、存在しないことにした階だ。百回目の挑戦を超えた者だけが、辿り着ける、行き止まり。',
      'フローラに、花を植えさせたのは、我だ。毎回、そなたが負けるたびに、彼女は、花を一つ植えた。その数は、……もう、数え切れない。',
      '我は、ずっと、考えていた。そなたが、強くなって、ここまで辿り着いた時、……我は、どうすればいいのか。',
      '答えは、一つだった。……最後の壁として、立つこと。',
      '我を、超えられたなら、そなたは、全ての名を、背負って、塔を降りられる。……来い。最後の問いだ。',
    ],
    names: [null, null, null, null, 'モノリス', null, 'モノリス', 'モノリス', 'モノリス', 'モノリス', 'モノリス'],
    background: BG,
    weight: 0,
    enabled: false,
    choices: [
      { label: '剣を構える', success: { name: 'モノリス', text: '……いい目だ。それが、そなたが、ずっと、持っていた目だ。', outcomes: NOTHING } },
      { label: '「なぜ、お前が戦うんだ」と問う', success: { name: 'モノリス', text: '決まっている。……そなたたちを、覚えていたかったからだ。', more: ['何度、膝をついても、立ち上がる者たちを。……だから、最後くらい、見せてくれ。そなたの、本当の強さを。'], outcomes: NOTHING } },
    ],
  },
  {
    id: 'story_vice_end',
    title: '夜明けの、その先に',
    bgm: 'bgm_flora',
    text: [
      '黒い石柱に、一筋の亀裂が走った。……そして、静かに、崩れ始める。',
      '……ああ、負けた。やっと、負けられた。',
      '石の表面から、刻まれた名前たちが、一つずつ、光の粒になって、空へ昇っていく。',
      '長かった。……だが、これで、全て、刻み終えた。……忘れられた者は、もう、いない。',
      '光の粒の一つが、人の形になった。……剣を背負った青年。ヴァイスだった。',
      '……石が、笑ったのを、初めて、見た。……そうか。これで、終わりなんだな。',
      '待て。……お前まで、いなくなるのか。',
      'ヴァイスの体が、ゆっくりと、光の粒に変わり始めた。',
      '何度も、お前に、同じ道を歩かせた。何度も、同じ場所で、置いていった。……すまなかった。',
      '違う。俺が、お前を、置いていったんだ。弱かった俺が、強いお前を、置いていった。',
      'お前が、俺を信じてくれた時、……初めて、分かったんだ。俺は、独りじゃなかった。ずっと、お前の中に、いた。',
      '行くな。……ここまで来て、また、独りに、しないでくれ。',
      '独りじゃない。……俺は、お前だ。お前が歩く限り、俺も、歩く。',
      '光の粒が、一つ、あなたの胸に溶けた。温かくて、少しだけ、涙の味がした。',
      '……フローラに、よろしくな。……ありがとう。……さよなら、俺。',
    ],
    names: [null, 'モノリス', null, 'モノリス', null, 'ヴァイス', null, null, 'ヴァイス', null, 'ヴァイス', null, 'ヴァイス', null, 'ヴァイス'],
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
            '彼女は、何も言わずに、あなたの手を握り、もう片方の手で、石の欠片を拾い上げた。',
            '……この石は、花畑に、植えましょう。そしたら、いつか、名前の形の、花が咲くかもしれません。',
            '三人分の、涙の跡が、床に落ちて、小さな白い花になった。',
            '塔の扉が、朝の光の中で、ゆっくりと、開いていく。……あなたは、フローラと、並んで、一歩を、踏み出した。',
          ],
          outcomes: [{ kind: 'flag', key: 'true_end' }],
        },
      },
    ],
  },
];
