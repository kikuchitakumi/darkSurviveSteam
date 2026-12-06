// =============================================================
// moreEvents.ts  【データ：追加のランダムイベント】
// -------------------------------------------------------------
// events.ts の EVENTS に足される。書き方は events.ts と同じ。
// =============================================================
import type { EventDef } from '@/model/types';

const BG = 'images/bg/bg_event.webp';
const NOTHING = [{ kind: 'nothing' as const }];
const leave = (label = '立ち去る', text = 'あなたは関わらないことにした。') => ({ label, success: { text, outcomes: NOTHING } });

export const MORE_EVENTS: EventDef[] = [
  // ---- 振れ幅の大きいイベント（階が上がるほど、ゴールドもダメージも大きくなる） ----
  {
    id: 'blood_furnace',
    title: '血の炉',
    text: ['煮えたぎる炉が、部屋の中央で唸っている。', '縁に刻まれた文字：「身を焼く者に、黄金を」'],
    background: BG,
    weight: 5,
    minFloor: 15,
    enabled: true,
    choices: [
      { label: '炉に腕を突っ込む', success: { text: '激痛と引き換えに、溶けた黄金が掌に溜まった。', outcomes: [{ kind: 'damage', amount: 30 }, { kind: 'gold', amount: 150 }] } },
      leave(),
    ],
  },
  {
    id: 'devil_dice',
    title: '悪魔の賽',
    text: ['黒い賽が二つ、石の机の上で転がっている。', '「振れ。出目が良ければ、望みのものを。悪ければ、命を」'],
    background: BG,
    weight: 5,
    minFloor: 20,
    enabled: true,
    choices: [
      {
        label: '賽を振る（運判定）',
        luckCheck: { base: 0.4, perLuck: 0.008, max: 0.8 },
        success: { text: '賽が揃った。机の下から、金貨の山が現れた。', outcomes: [{ kind: 'gold', amount: 250 }, { kind: 'exp', amount: 60 }] },
        failure: { text: '賽が割れ、黒い炎があなたの体を貫いた。', outcomes: [{ kind: 'damage', amount: 50 }] },
      },
      leave(),
    ],
  },
  {
    id: 'collapsing_bridge',
    title: '崩れる回廊',
    text: ['床が音を立てて崩れ始めた。', '向こう岸には、倒れた探索者の荷物が見える。'],
    background: BG,
    weight: 5,
    minFloor: 25,
    enabled: true,
    choices: [
      {
        label: '荷物まで走り抜ける（運判定）',
        luckCheck: { base: 0.45, perLuck: 0.008, max: 0.85 },
        success: { text: '崩れる床を駆け抜け、荷物をつかんだ。中には、大金が入っていた。', outcomes: [{ kind: 'gold', amount: 200 }, { kind: 'item', itemId: 'potion' }] },
        failure: { text: '足元が抜け、下の階まで叩きつけられた。', outcomes: [{ kind: 'damage', amount: 70 }] },
      },
      leave('引き返す'),
    ],
  },

  {
    id: 'ghost_child',
    title: '迷子の影',
    text: ['廊下の隅で、小さな影がうずくまっている。', '「……おうち、どっち？」', '子供の声だ。けれど、その足は、床に触れていない。'],
    background: BG,
    weight: 6,
    enabled: true,
    choices: [
      {
        label: '手を引いて、階段まで送る',
        success: { text: '影は、階段の前でふっと笑って消えた。……ありがとう、と聞こえた気がする。', outcomes: [{ kind: 'exp', amount: 35 }, { kind: 'stat', stat: 'luk', amount: 1 }] },
      },
      {
        label: '「ここは危ない。帰れ」と追い払う',
        success: { text: '影は悲しそうに揺れて、壁の中へ溶けていった。', outcomes: [{ kind: 'exp', amount: 10 }] },
      },
      leave(),
    ],
  },
  {
    id: 'abandoned_camp',
    title: '打ち捨てられた野営地',
    text: ['焚き火の跡が残る、小さな野営地を見つけた。', '寝袋は破れ、荷物は散らばっている。持ち主は、戻ってこなかったようだ。'],
    background: BG,
    weight: 8,
    enabled: true,
    choices: [
      { label: '残っていた食料を食べる', success: { text: '固いパンだったが、腹は満たされた。', outcomes: [{ kind: 'heal', amount: 15 }] } },
      {
        label: '荷物を漁る（運判定）',
        luckCheck: { base: 0.45, perLuck: 0.01, max: 0.9 },
        success: { text: '底のほうに、まだ使える薬が残っていた。', outcomes: [{ kind: 'item', itemId: 'potion' }] },
        failure: { text: '荷物に仕掛けられた罠が作動した。', outcomes: [{ kind: 'damage', amount: 10 }] },
      },
      { label: '寝袋で少し眠る', success: { text: '短い眠りだったが、体は軽くなった。', outcomes: [{ kind: 'heal', amount: 25 }] } },
    ],
  },
  {
    id: 'chained_prisoner',
    title: '鎖につながれた男',
    text: ['壁に鎖でつながれた男が、顔を上げた。', '「……頼む。この鎖を外してくれ。礼は、必ずする」', '男の目は落ち着いている。嘘をついているようには見えない。'],
    background: BG,
    weight: 6,
    minFloor: 5,
    enabled: true,
    choices: [
      {
        label: '鎖を外す（運判定）',
        luckCheck: { base: 0.5, perLuck: 0.01, max: 0.9 },
        success: { text: '男は礼を言い、隠していた金貨を差し出した。', outcomes: [{ kind: 'gold', amount: 70 }, { kind: 'exp', amount: 25 }] },
        failure: { text: '男は鎖が外れた途端、襲いかかってきた！', outcomes: [{ kind: 'battle' }] },
      },
      {
        label: '事情を聞く',
        success: { text: '男は、この塔の昔の話を語ってくれた。聞き入っているうちに、時間が過ぎた。', outcomes: [{ kind: 'exp', amount: 45 }] },
      },
      leave(),
    ],
  },
  {
    id: 'scale_altar',
    title: '秤の祭壇',
    text: ['二つの皿を持つ、大きな秤が置かれている。', '片方の皿には金貨のくぼみ、もう片方には血の跡が残っている。', '「釣り合うものを捧げよ。さすれば、釣り合う力を与えよう」'],
    background: BG,
    object: 'images/objects/obj_altar.png',
    weight: 6,
    minFloor: 8,
    enabled: true,
    choices: [
      { label: '50G を捧げる', requireGold: 50, success: { text: '金貨が皿に沈み、体の奥に力がみなぎった。', outcomes: [{ kind: 'gold', amount: -50 }, { kind: 'stat', stat: 'atk', amount: 1 }] } },
      { label: '血を捧げる（HP -10）', success: { text: '皿の血が淡く光り、頭が冴えていく。', outcomes: [{ kind: 'damage', amount: 10 }, { kind: 'stat', stat: 'mag', amount: 1 }] } },
      leave(),
    ],
  },
  {
    id: 'old_well',
    title: '古い井戸',
    text: ['中庭の真ん中に、古い井戸がある。', '縁に耳を近づけると、遠くで水の音がした。'],
    background: BG,
    weight: 7,
    enabled: true,
    choices: [
      {
        label: '井戸を覗き込む（運判定）',
        luckCheck: { base: 0.5, perLuck: 0.01, max: 0.9 },
        success: { text: '底に、誰かが落とした財布が沈んでいた。', outcomes: [{ kind: 'gold', amount: 80 }] },
        failure: { text: '足を滑らせて、縁に体を打ちつけた。', outcomes: [{ kind: 'damage', amount: 8 }] },
      },
      { label: '水を汲んで飲む', success: { text: '冷たくて、驚くほどおいしい水だった。', outcomes: [{ kind: 'heal', amount: 12 }] } },
      { label: '石を投げ入れる', success: { text: 'ずっと遅れて、小さな水音が返ってきた。……深い。', outcomes: [{ kind: 'exp', amount: 15 }] } },
    ],
  },
  {
    id: 'black_cat',
    title: '黒猫',
    text: ['廊下の真ん中に、黒い猫が座っている。', '金色の目が、じっとこちらを見ている。人に慣れているようだ。'],
    background: BG,
    weight: 6,
    enabled: true,
    choices: [
      {
        label: '撫でてやる（運判定）',
        luckCheck: { base: 0.55, perLuck: 0.01, max: 0.95 },
        success: { text: '猫は喉を鳴らし、足元に何かをそっと置いて去っていった。', outcomes: [{ kind: 'stat', stat: 'luk', amount: 1 }, { kind: 'gold', amount: 30 }] },
        failure: { text: '猫は爪を立てて、さっと逃げていった。', outcomes: [{ kind: 'damage', amount: 4 }] },
      },
      { label: '持っていた食料を分けてやる', success: { text: '猫は嬉しそうに食べ終えると、あなたの肩に頭を寄せた。', outcomes: [{ kind: 'exp', amount: 25 }, { kind: 'heal', amount: 10 }] } },
      leave('そっと脇を通り抜ける'),
    ],
  },
];
