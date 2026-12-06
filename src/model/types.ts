// =============================================================
// types.ts  【Model】
// -------------------------------------------------------------
// ゲーム全体で使う「型（データの形）」の定義ファイル。
// data/ フォルダのカード・敵・アイテム等は全てここで定義した型に従う。
// 新しい効果の種類を追加したい時は、まずここに型を足し、
// model/Combat.ts の処理を追加する、という流れになる。
// =============================================================

/** ステータスの種類（AP以外） */
export type StatKey = 'hp' | 'atk' | 'def' | 'mag' | 'luk';
export const STAT_KEYS: StatKey[] = ['hp', 'atk', 'def', 'mag', 'luk'];

/** ステータス値の集合 */
export type Stats = Record<StatKey, number>;

/** 鍵の色（宝物庫の宝箱に対応） */
export type KeyColor = 'red' | 'blue' | 'yellow' | 'green';
export const KEY_COLORS: KeyColor[] = ['red', 'blue', 'yellow', 'green'];

/** レア度 */
export type Rarity = 'basic' | 'common' | 'rare' | 'legendary';

// -------------------------------------------------------------
// 状態異常（バフ・デバフ）
// -------------------------------------------------------------
export type StatusId =
  | 'strength' // 筋力：攻撃ダメージ +N（戦闘中ずっと）
  | 'turnStrength' // 奮起：このターンだけ攻撃ダメージ +N
  | 'spellPower' // 魔力強化：魔力を参照する攻撃のダメージ +N（戦闘中ずっと）
  | 'dexterity' // 敏捷：獲得ブロック +N
  | 'weak' // 衰弱：与ダメージ -25%
  | 'vulnerable' // 脆弱：被ダメージ +50%
  | 'frail' // 萎縮：獲得ブロック -25%
  | 'poison' // 毒：ターン開始時にN ダメージ、Nは1減る
  | 'stun' // 封印：次の行動ができない
  | 'stunResist' // 封印耐性：封印を受け付けない
  | 'regen' // 再生：ターン終了時にN回復
  | 'thorns' // 棘：攻撃を受けるとNダメージを返す
  | 'curse' // 呪い：敵ターンの終了時に、呪いの数だけダメージ（減らない）
  | 'fortify' // 不屈：毎ターン開始時に 防御力×N のシールドを得る
  | 'atkDoubleNext' // 奮起（予約）：次のターン、攻撃力が2倍になる
  | 'atkDouble' // 奮起：このターン、攻撃力が2倍
  | 'bloodPrice' // 血の代償：毎ターン開始時に自分に N ダメージ
  | 'prepared' // 準備：次のターンの最初に AP+2 とカード2枚
  | 'reflect' // 反射：このターン、ブロックで防いだダメージを攻撃した敵に返す
  | 'bracing' // 構え：シールドを得るたびに +N
  | 'lifesteal' // 血の盟約：攻撃で与えたダメージの半分を回復
  | 'retribution'; // しっぺ返し：敵は攻撃した後、その攻撃力と同じダメージを受ける

// -------------------------------------------------------------
// カード
// -------------------------------------------------------------
/**
 * カードの種類。
 *  attack(攻撃) / defense(防御) / support(サポート)
 *  ※ debuff / buff / special は旧カード用（互換のため残している）
 */
export type CardType = 'attack' | 'defense' | 'support' | 'debuff' | 'buff' | 'special';

/** 攻撃の系統（攻撃・剣 / 攻撃・魔力 / 攻撃・血 / 攻撃・呪） */
export type CardElement = 'sword' | 'magic' | 'blood' | 'curse';

/**
 * 効果の数値の“もと”になる値。
 *  atk / mag / def … ステータス
 *  cardsPlayedTurn … このターンに使ったカードの枚数（使用中のカードを含む）
 *  damageTakenTurn … 前のターン終了から今までに受けたダメージ
 *  hpLostBattle    … この戦闘中に減った自分の HP の合計
 *  strength        … 今の筋力（奮起を含む）
 *  block           … 今のシールドの量
 *  turn            … 現在のターン数
 *  none            … 何も足さない（amount だけ）
 */
export type ValueSource = 'atk' | 'mag' | 'def' | 'strength' | 'block' | 'cardsPlayedTurn' | 'damageTakenTurn' | 'hpLostBattle' | 'turn' | 'none';

/** カードの対象 */
export type CardTarget = 'enemy' | 'allEnemies' | 'self' | 'none';

/**
 * カード/アイテムの効果。
 * 「何をするか」を小さな部品として並べることで、新しいカードを
 * プログラムを書かずにデータだけで追加できるようにしている。
 */
/**
 * 数値の計算式（ダメージ・シールド・回復・状態異常の量に共通）
 *   値 = amount + mult × (scale の値) × (xMult なら X)
 *   例) 攻撃力の3倍 … { amount: 0, scale: 'atk', mult: 3 }
 *       3のダメージ  … { amount: 3, scale: 'none' }
 *       魔力のX倍    … { amount: 0, scale: 'mag', mult: 1, xMult: true }
 *   ※ 旧カードとの互換：mult を省略すると 1（= amount + ステータス）
 */
export interface ValueFormula {
  amount: number;
  scale?: ValueSource;
  mult?: number;
  /** X コストのカードで、X（使用時の残りAP）を掛ける */
  xMult?: boolean;
}

export type Effect =
  /** ダメージ：計算式の値を hits 回（hits: 'X' なら X 回） */
  | ({ kind: 'damage'; hits?: number | 'X'; target?: 'target' | 'all' | 'random' } & ValueFormula)
  /** シールド（ブロック）を得る */
  | ({ kind: 'block' } & ValueFormula)
  /** 状態異常を付与（量は計算式） */
  | ({ kind: 'status'; status: StatusId; target?: 'target' | 'self' | 'all' } & ValueFormula)
  /** カードを引く */
  | { kind: 'draw'; amount: number }
  /** 手札から選んで廃棄（プレイヤーに選ばせる） */
  | { kind: 'exhaustChoice'; amount: number }
  /** 手札から1枚選び、この戦闘中そのカードのコストを amount 下げる */
  | { kind: 'reduceCostChoice'; amount: number }
  /** AP を得る（このターンだけ） */
  | { kind: 'gainAp'; amount: number }
  /** この戦闘中、最大AP（行動値）を amount 上げる */
  | { kind: 'maxAp'; amount: number }
  /** HP 回復 */
  | ({ kind: 'heal' } & ValueFormula)
  /** 自分にダメージ（シールドを無視） */
  | ({ kind: 'selfDamage' } & ValueFormula)
  /** 敵のシールドを percent% 減らす */
  | { kind: 'breakBlock'; percent: number; target?: 'target' | 'all' }
  /** 敵の行動を1回キャンセル（＝封印。耐性付き） */
  | { kind: 'stun'; target?: 'target' | 'all' }
  /** 最大HPの割合で回復 */
  | { kind: 'healPercent'; percent: number };

/** 効果の種類の一覧（開発メニューのプルダウン用） */
export const EFFECT_KINDS: Effect['kind'][] = ['damage', 'block', 'status', 'draw', 'exhaustChoice', 'reduceCostChoice', 'gainAp', 'maxAp', 'heal', 'selfDamage', 'breakBlock', 'stun', 'healPercent'];

/** カード定義（data/cards.ts に並べる） */
export interface CardDef {
  /** 一意なID（英数字）。セーブデータにも使うので変更しないこと */
  id: string;
  /** カード名（日本語。英語は i18n/en.ts の card.<id>.name で上書き） */
  name: string;
  /**
   * 説明文。{damage} {block} {heal} {hits} {amount} は実際の数値に置き換わる。
   */
  description: string;
  type: CardType;
  /** 攻撃の系統（剣・魔力・血・呪）。リボンの色と種類の表示に使う */
  element?: CardElement;
  rarity: Rarity;
  /** 消費AP。'X' は「残りAPを全て使い、その数を X として効果に使う」 */
  cost: number | 'X';
  target: CardTarget;
  effects: Effect[];
  /** true: 使用後に廃棄（この戦闘中デッキから除外） */
  exhaust?: boolean;
  /** 手札に持ったままターンを終えると、このダメージを受ける（焼印など） */
  heldDamage?: number;
  /** カードイラストの画像パス（assets/ からの相対） */
  image: string;
  /** 基本価格（ショップ） */
  price: number;
  /**
   * 入手できる場所。
   *  starter: 初期デッキ / reward: 戦闘報酬・宝箱 / shop: 通常ショップ / dark: 闇商人
   */
  pools: Array<'starter' | 'reward' | 'shop' | 'dark'>;
  /** 初期デッキに入れる枚数（0 または省略で入れない） */
  starterCount?: number;
  /** 報酬・ショップに出る階の範囲（省略時は全階） */
  minFloor?: number;
  maxFloor?: number;
  /** 出やすさ（基本 10。大きいほど出やすい。0 で出ない） */
  weight?: number;
}

// -------------------------------------------------------------
// アイテム（消費アイテム）・鍵
// -------------------------------------------------------------
export interface ItemDef {
  id: string;
  name: string;
  description: string;
  rarity: Rarity;
  /** battle: 戦闘中のみ使用可 / anytime: いつでも使用可 */
  usable: 'battle' | 'anytime';
  /** 対象を選ぶ必要があるか */
  target: CardTarget;
  effects: Effect[];
  image: string;
  price: number;
  pools: Array<'shop' | 'dark' | 'drop' | 'treasure'>;
  /** ろうそくを回復する量（%・任意） */
  candle?: number;
}

// -------------------------------------------------------------
// 装備品
// -------------------------------------------------------------
export type EquipSlot = 'weapon' | 'armor' | 'accessory';

export interface EquipmentDef {
  id: string;
  name: string;
  description: string;
  slot: EquipSlot;
  rarity: Rarity;
  /** ステータス補正 */
  stats: Partial<Stats>;
  /** AP 補正（最大AP が増える） */
  ap?: number;
  /** 戦闘開始時に得る状態（例：筋力+1） */
  battleStartStatus?: { status: StatusId; amount: number }[];
  image: string;
  price: number;
  pools: Array<'shop' | 'dark' | 'drop' | 'treasure'>;
}

// -------------------------------------------------------------
// 敵
// -------------------------------------------------------------
/** 敵の行動の種類（仕様書の5種類）＝「意図」アイコンの種類 */
export type IntentType = 'attack' | 'debuff' | 'buff' | 'block' | 'special';

/** 敵の行動の効果 */
export type EnemyEffect =
  | { kind: 'attack'; amount: number; hits?: number }
  | { kind: 'block'; amount: number; target?: 'self' | 'allAllies' }
  | { kind: 'status'; status: StatusId; amount: number; target: 'player' | 'self' | 'allAllies' }
  | { kind: 'heal'; amount: number; target?: 'self' | 'allAllies' }
  | { kind: 'summon'; enemyId: string }
  /** プレイヤーの捨て札に、役に立たないカード（傷跡など）を混ぜる。戦闘が終わると消える */
  | { kind: 'junk'; cardId: string; count: number }
  /** 次のプレイヤーターンのAPを減らす */
  | { kind: 'drainAp'; amount: number };

export interface EnemyActionDef {
  id: string;
  /** 行動名（意図のツールチップに表示） */
  name: string;
  intent: IntentType;
  effects: EnemyEffect[];
  /** pattern = 'random' の時の重み */
  weight?: number;
}

/**
 * ボスの「初見殺し」特性。
 *  全体に効くもの：heldBrand / oneCard / apCap / blind / randomCost / attackOnly / luckAttacks
 *  その敵だけに効くもの：immuneMagic / immunePhysical / alternate
 */
export type BossTrait =
  | 'heldBrand' // 手札に持っていると15ダメージを受ける「焼印」3枚が、デッキに混ざる
  | 'oneCard' // 1ターンに1枚しかカードを使えない
  | 'apCap' // APが2になる
  | 'blind' // 手札のカードが裏向きで見えない
  | 'randomCost' // デッキのカードのコストが、1〜3のランダムになる
  | 'attackOnly' // 攻撃カード以外は使えない
  | 'luckAttacks' // 全てのカードの攻撃が「運」で計算される
  | 'immuneMagic' // 魔法が通らない（攻撃しか通らない）
  | 'immunePhysical' // 物理が通らない（魔法しか通らない）
  | 'alternate'; // 1ターンごとに「魔法しか通らない」「攻撃しか通らない」が入れ替わる

/** 戦闘中の会話（HP が一定以下になった時に、ボスや仲間が話す） */
/** とどめの一撃を HP1 で耐え、思い出のカードでだけ倒せる（100階のフローラ） */
export interface EnemyLastStand {
  cardId: string;
  name: string;
  text: string;
  /** この記録（フラグ）がある時は、代わりに言う台詞 */
  altFlag?: string;
  altText?: string;
}

export interface EnemyLine {
  /** HP の割合がこれ以下になった時（1 なら戦闘開始時） */
  hpBelow: number;
  name: string;
  text: string;
  /** この物語の記録（フラグ）がある時だけ */
  requireFlag?: string;
  /** この物語の記録（フラグ）が無い時だけ */
  notFlag?: string;
  /** 話した後、そのボスの次の行動を1回飛ばす（ためらい） */
  skipTurn?: boolean;
}

/** ボスの第2形態（HP が一定以下になると、行動が入れ替わる） */
export interface EnemyEnrage {
  /** HP の割合がこれ以下になると発動（例: 0.5） */
  hpBelow: number;
  /** 発動時に画面に出す名前 */
  name: string;
  /** 発動後の行動（発動後は、こちらの行動を順番に繰り返す） */
  actions: EnemyActionDef[];
  /** 発動時に自分が得る状態 */
  statuses?: { status: StatusId; amount: number }[];
  /** 発動時に回復するHPの割合（0～1） */
  healPercent?: number;
}

export interface EnemyDef {
  id: string;
  name: string;
  description: string;
  kind: 'normal' | 'elite' | 'boss';
  /** 出現ゾーン（1:1-20F, 2:21-40F ...）。ボスは floor を使う */
  zones: number[];
  /** ボスの場合の出現階 */
  bossFloor?: number;
  /** 1F 時点での HP（階が上がると倍率がかかる） */
  hp: number;
  /** 行動パターン：cycle=順番に / random=重み付きランダム */
  pattern: 'cycle' | 'random';
  actions: EnemyActionDef[];
  /** 戦闘開始時の状態 */
  startStatus?: { status: StatusId; amount: number }[];
  /** 封印を無効化する */
  stunImmune?: boolean;
  /** ボスの第2形態（任意） */
  enrage?: EnemyEnrage;
  /** 戦闘中の会話（任意） */
  lines?: EnemyLine[];
  /** とどめを HP1 で耐える */
  lastStand?: EnemyLastStand;
  /** 初見殺しの特性（ボス戦のボスだけ） */
  traits?: BossTrait[];
  /** 一緒に出る双子（ボス戦でだけ、この敵も同時に出る） */
  twin?: string;
  image: string;
  /** 画面上の表示サイズ倍率（1 = 標準） */
  scale?: number;
}

// -------------------------------------------------------------
// イベント
// -------------------------------------------------------------
export type EventOutcome =
  | { kind: 'gold'; amount: number }
  | { kind: 'heal'; amount: number }
  | { kind: 'damage'; amount: number }
  | { kind: 'exp'; amount: number }
  | { kind: 'card'; cardId: string }
  | { kind: 'randomCard' }
  | { kind: 'item'; itemId: string }
  | { kind: 'key'; color: KeyColor | 'random' }
  | { kind: 'equipment'; equipmentId: string }
  | { kind: 'stat'; stat: StatKey; amount: number }
  | { kind: 'battle'; elite?: boolean }
  /** 物語の記録（フラグ）を立てる／値を変える */
  | { kind: 'flag'; key: string; value?: number }
  /** 塔の加護を直接授かる */
  | { kind: 'boon'; boonId: string }
  /** デッキの半分を手放す。choose = 自分で選ぶ（死神が持っていく）／random = ランダムに失う */
  | { kind: 'halveDeck'; mode: 'choose' | 'random' }
  /** 今のデッキを全てフローラに奪われ、死神が持っていたカードが戻る */
  | { kind: 'seizeDeck' }
  /** 今のデッキと、フローラが持つデッキを入れ替える */
  | { kind: 'swapFloraDeck' }
  /** 階を移動する（やり直しなど） */
  | { kind: 'gotoFloor'; floor: number }
  /** ランダムなステータスを0にする */
  | { kind: 'randomStatZero' }
  /** 死んでも引き継げるスキルツリーを解放する */
  | { kind: 'unlockSkillTree' }
  /** 塔の加護を失う */
  | { kind: 'removeBoon'; boonId: string }
  /** ろうそくの長さを増減する（%） */
  | { kind: 'candle'; amount: number }
  | { kind: 'nothing' };

/** 選択肢の結果。text が1ページ目、more が2ページ目以降。name はその文を話す人 */
export interface EventResultDef {
  text: string;
  more?: string[];
  name?: string;
  outcomes: EventOutcome[];
}

export interface EventChoiceDef {
  /** ボタンに表示する文言 */
  label: string;
  /**
   * 運判定（任意）。成功率 = base + 運 × perLuck（最大 max）
   * 成功時 success、失敗時 failure の結果になる。
   */
  luckCheck?: { base: number; perLuck: number; max?: number };
  success: EventResultDef;
  failure?: EventResultDef;
  /** 選択に必要な条件（例：所持金） */
  requireGold?: number;
  /** 出す条件（物語の記録・加護）。満たさない選択肢は出さない */
  require?: { flag?: string; notFlag?: string; boon?: string; notBoon?: string };
}

export interface EventDef {
  id: string;
  title: string;
  /** 本文（1要素 = メッセージウィンドウ1ページ） */
  text: string[];
  /** 本文の各ページを話す人の名前（text と同じ並び。null や省略は地の文） */
  names?: (string | null)[];
  /** 本文のページごとの演出（ページ番号 → 画面揺れ／閃光／心音）。衝撃の場面用 */
  pageFx?: Record<number, 'shake' | 'flash' | 'beat'>;
  /** この間だけ流すBGM（任意。終わると塔のBGMに戻る） */
  bgm?: string;
  /** 背景画像 */
  background: string;
  /** 背景の上に表示する透過画像（任意） */
  object?: string;
  choices: EventChoiceDef[];
  /** 出現の重み / 出現階の範囲 */
  weight: number;
  minFloor?: number;
  maxFloor?: number;
  /** false にすると出現しない（作りかけのイベント用） */
  enabled: boolean;
}

// -------------------------------------------------------------
// 宝箱
// -------------------------------------------------------------
export type TreasureContent =
  | { kind: 'gold'; min: number; max: number }
  | { kind: 'randomEquipment'; slot?: EquipSlot; minRarity?: Rarity }
  | { kind: 'randomItem'; count: number }
  | { kind: 'randomCard' }
  | { kind: 'stat'; amount: number };

export interface TreasureChestDef {
  color: KeyColor;
  name: string;
  image: string;
  /** 箱を開けた時に得られるもの（全て得る） */
  contents: TreasureContent[];
}

// -------------------------------------------------------------
// マップ（2F以降の選択肢）
// -------------------------------------------------------------
export type RouteType = 'battle' | 'elite' | 'event' | 'shop' | 'boss' | 'hidden';
