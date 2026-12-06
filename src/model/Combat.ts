// =============================================================
// Combat.ts  【Model：戦闘エンジン】
// -------------------------------------------------------------
// 戦闘のルールを「全て」このファイルで処理する。画面のことは一切知らない。
//
// ■ 仕組み
//   プレイヤーの操作（カード使用・アイテム使用・ターン終了）を受け取ると、
//   ルールに従って状態を更新し、起きた出来事を CombatEvent として記録する。
//   Controller は takeEvents() で出来事の一覧を受け取り、
//   View に「順番にアニメーション再生」させる。
//   → ロジックと演出が分離されるので、テストしやすく、演出も作り込みやすい。
//
// ■ ターンの流れ
//   [プレイヤーのターン開始] ブロック0 → 毒 → AP回復 → 5枚ドロー
//   [プレイヤー行動] カード/アイテムを使う
//   [ターン終了] 手札を全て捨て札へ → プレイヤーの状態異常が減る
//   [敵のターン] 右の敵から順に：ブロック0 → 毒 → 行動（封印中なら何もしない）
//   [敵のターン終了] 敵の状態異常が減る → 次の行動（意図）を決める
// =============================================================
import { FLORA_CARDS, type FloraCardDef } from '@/data/flora';
import { BALANCE, enemyDmgScale, enemyHpScale } from '@/config/balance';
import { getCard } from '@/data/cards';
import { getEnemy } from '@/data/enemies';
import { getItem } from '@/data/items';
import { Random } from '@/core/Random';
import type { DeckCard, GameState } from './GameState';
import type { BossTrait, CardDef, Effect, EnemyActionDef, EnemyDef, IntentType, StatusId, ValueFormula, ValueSource } from './types';

// -------------------------------------------------------------
// 型定義
// -------------------------------------------------------------
export type StatusMap = Partial<Record<StatusId, number>>;

/** 戦闘の参加者を指す参照（player か、何番目の敵か） */
export type Ref = { side: 'player' } | { side: 'enemy'; index: number };

/** 敵1体の戦闘中の状態 */
export interface EnemyInstance {
  index: number;
  def: EnemyDef;
  hp: number;
  maxHp: number;
  block: number;
  statuses: StatusMap;
  dead: boolean;
  /** 攻撃・ブロック量に掛かる倍率（階数・強敵補正） */
  dmgMult: number;
  /** 次に行う行動（意図） */
  nextAction: EnemyActionDef | null;
  cycleIndex: number;
  lastActionId: string | null;
  /** 第2形態になっているか */
  enraged?: boolean;
  /** もう話した会話（EnemyDef.lines の番号） */
  firedLines?: Set<number>;
  /** 次の行動を飛ばす（ためらい） */
  skipNext?: boolean;
  /** とどめを耐えた（思い出のカード以外は通らない） */
  standing?: boolean;
  stoodOnce?: boolean;
  /** 通らない攻撃（初見殺しの特性）。magic = 魔法が通らない / physical = 攻撃（物理）が通らない */
  immune?: 'magic' | 'physical' | null;
}

/** 戦闘で起きた出来事（View がこれを順番に演出する） */
export type CombatEvent =
  | { t: 'turnStart'; turn: number }
  | { t: 'celestial'; phase: 'sun' | 'moon' }
  | { t: 'enemyTurnStart' }
  | { t: 'draw'; uids: string[] }
  | { t: 'reshuffle'; count: number }
  | { t: 'discardHand'; uids: string[] }
  | { t: 'cardPlayed'; uid: string; cardId: string; target: number | null }
  | { t: 'cardToPile'; uid: string; pile: 'discard' | 'exhaust' }
  | { t: 'itemUsed'; itemId: string; target: number | null }
  | { t: 'ap'; value: number; max: number }
  | { t: 'attack'; source: Ref; target: Ref; magic?: boolean }
  | { t: 'damage'; target: Ref; amount: number; blocked: number; hpAfter: number; blockAfter: number; crit: boolean; evaded: boolean; kind: DamageKind; magic?: boolean }
  | { t: 'block'; target: Ref; amount: number; blockAfter: number }
  | { t: 'heal'; target: Ref; amount: number; hpAfter: number }
  | { t: 'status'; target: Ref; status: StatusId; delta: number; total: number }
  | { t: 'resist'; target: Ref }
  | { t: 'cost'; uid: string; cost: number }
  | { t: 'enemyAction'; index: number; name: string; intent: IntentType }
  | { t: 'stunned'; index: number }
  | { t: 'death'; target: Ref }
  | { t: 'summon'; index: number }
  /** 捨て札に役に立たないカードが混ぜられた */
  | { t: 'junk'; count: number }
  /** フローラがカードを使った */
  | { t: 'floraAct'; cardId: string }
  /** 戦闘中の会話 */
  | { t: 'immune'; index: number }
  | { t: 'dialogue'; lines: { name: string; text: string }[] }
  /** 仲間ヴァイスが斬りかかった */
  | { t: 'viceAct'; target: number }
  /** フローラが手札の1枚の数字を倍にした */
  | { t: 'floraDouble'; uid: string }
  | { t: 'intents' }
  | { t: 'victory' }
  | { t: 'defeat' };

/** ダメージの種類（演出の出し分けに使う） */
export type DamageKind = 'attack' | 'poison' | 'curse' | 'thorns' | 'item' | 'self';

/** プレイヤーに選択を求めている状態（手札から廃棄するカード・コストを下げるカードを選ぶ） */
export interface PendingChoice {
  kind: 'exhaustFromHand' | 'reduceCost' | 'floraDouble';
  count: number;
  candidates: string[];
  /** reduceCost の時：下げる量 */
  amount?: number;
}

/** 敵の意図の表示用情報 */
/** 敵の次の行動の中身（頭上の詳しい表示用） */
export interface IntentPart {
  kind: 'attack' | 'block' | 'status' | 'heal' | 'summon' | 'junk' | 'drainAp';
  amount?: number;
  hits?: number;
  status?: StatusId;
  /** 誰に効くか（status の時。省略時は自分） */
  target?: 'player' | 'self' | 'allAllies';
}

export interface IntentPreview {
  type: IntentType | 'stun';
  name: string;
  damage?: number;
  hits?: number;
  totalDamage?: number;
  parts?: IntentPart[];
}

export type BattleKind = 'normal' | 'elite' | 'boss';

// -------------------------------------------------------------
// 戦闘クラス
// -------------------------------------------------------------
export class Combat {
  enemies: EnemyInstance[] = [];
  drawPile: DeckCard[] = [];
  hand: DeckCard[] = [];
  discardPile: DeckCard[] = [];
  exhaustPile: DeckCard[] = [];

  /** プレイヤーの戦闘中の状態（HP は GameState と共有） */
  player = { block: 0, statuses: {} as StatusMap, ap: 0, maxAp: 0 };

  turn = 0;
  phase: 'player' | 'enemy' | 'won' | 'lost' = 'player';
  pending: PendingChoice | null = null;

  // ---- カードの効果で参照する「戦闘中の記録」 ----
  /** このターンに使ったカードの枚数（憤怒） */
  cardsPlayedTurn = 0;
  /** 前のプレイヤーターン終了から受けたダメージ（報復） */
  damageTakenTurn = 0;
  /** この戦闘中に減った HP の合計（死屍累々） */
  hpLostBattle = 0;
  /** この戦闘中だけ増えた最大AP（誇り） */
  maxApBonus = 0;
  /** X コストのカードを使った時の X（残りAP） */
  currentX = 0;
  // ---- 仲間フローラ ----
  /** 今ターン、フローラが差し出しているカード（使うと null） */
  floraOffer: FloraCardDef | null = null;
  /** この戦闘で、フローラの「数字を倍にする」を使ったか（1戦闘に1回） */
  floraDoubleUsed = false;
  /** 倍にされた手札（uid）。そのカードを使う時、計算式の値が2倍になる */
  doubledUids = new Set<string>();
  private doubling = false;
  /** 次のプレイヤーターンのAPから引く量（敵の行動による） */
  apPenalty = 0;
  /** この戦闘中のコスト軽減（選択）：カードの uid → 下げる量 */
  costMods = new Map<string, number>();

  private events: CombatEvent[] = [];
  /** 選択待ちで中断した効果の続き */
  private resume: { card: DeckCard; def: CardDef; rest: Effect[]; target: number | null } | null = null;

  /**
   * 日と月：プレイヤーのターンごとに入れ替わる。
   *  日：攻撃力を参照する攻撃 ×0.5 / 魔力を参照する攻撃 ×1.5
   *  月：その逆（攻撃 ×1.5 / 魔力 ×0.5）
   * 10階ごとのボス戦は月から始まり、101階の裏ボス戦は、ずっと日の下で戦う。
   */
  celestial: 'sun' | 'moon' = 'sun';
  /** false にすると、日と月の倍率を使わない（テスト用） */
  celestialEnabled = true;

  constructor(
    public readonly gs: GameState,
    enemyIds: string[],
    public readonly kind: BattleKind,
    public readonly floor: number,
    private readonly rng: Random,
  ) {
    this.celestial = kind === 'boss' && floor <= BALANCE.MAX_FLOOR ? 'moon' : 'sun';
    enemyIds.slice(0, BALANCE.MAX_ENEMIES).forEach((id, i) => this.enemies.push(this.createEnemy(id, i)));
    // ボス戦のボスだけが持つ「初見殺し」の特性
    if (kind === 'boss') {
      for (const e of this.enemies) for (const tr of e.def.traits ?? []) {
        if (tr === 'immuneMagic') e.immune = 'magic';
        else if (tr === 'immunePhysical') e.immune = 'physical';
        else if (tr === 'alternate') e.immune = 'magic';
        else this.traits.add(tr);
      }
    }
  }

  /**
   * 手札のカードが裏向き（見えない）か。
   * ボスの特性「blind」では全て裏向き。ろうそくが短い時は、カードごと・ターンごとに確率で裏向きになる
   */
  isBlind(uid: string): boolean {
    if (this.hasTrait('blind')) return true;
    const C = BALANCE.CANDLE;
    if (!this.gs.candleOn || this.gs.candleRatio >= C.CARD_BLIND_BELOW) return false;
    let h = this.turn * 2654435761;
    for (let i = 0; i < uid.length; i++) h = Math.imul(h ^ uid.charCodeAt(i), 16777619);
    const chance = this.gs.candleRatio < C.ALL_RED_BELOW ? 0.7 : 0.35;
    return ((h >>> 0) % 100) / 100 < chance;
  }

  /** この戦闘で効いている全体の特性 */
  readonly traits = new Set<BossTrait>();
  hasTrait(t: BossTrait): boolean {
    return this.traits.has(t);
  }
  /** カードごとの、初見殺しによるコストの固定（uid → コスト） */
  private costOverride = new Map<string, number>();
  private dmgCalc = false;

  /**
   * 戦闘外（報酬画面・ショップ）でカードの数値を表示するためのプレビュー。
   * 現在のステータスだけを反映した数値を返す。
   */
  static previewNumbers(gs: GameState, def: CardDef): Record<string, number> {
    return new Combat(gs, [], 'normal', 1, new Random(1)).cardNumbers(def);
  }

  /** 敵インスタンスを作る（階数・強敵補正を掛ける） */
  private createEnemy(id: string, index: number): EnemyInstance {
    const def = getEnemy(id);
    // ボスは、ボス戦では強く、ボス以外の戦闘（90階台の「かつてのボス」）では弱めに出る
    const isBoss = def.kind === 'boss';
    const bossHp = !isBoss ? 1 : this.kind === 'boss' ? BALANCE.BOSS_HP_MULTIPLIER : BALANCE.ECHO_BOSS_HP_MULTIPLIER;
    const bossDmg = isBoss && this.kind === 'boss' ? BALANCE.BOSS_DMG_MULTIPLIER : 1;
    const hpMult = enemyHpScale(this.floor) * (this.kind === 'elite' ? BALANCE.ELITE_HP_MULTIPLIER : 1) * bossHp;
    const dmgMult = enemyDmgScale(this.floor) * (this.kind === 'elite' ? BALANCE.ELITE_DMG_MULTIPLIER : 1) * bossDmg;
    // 同じ敵が並んだ時に見分けやすいよう、HP を少しだけばらつかせる
    const hp = Math.max(1, Math.round(def.hp * hpMult * (0.92 + this.rng.next() * 0.16)));
    return {
      index, def, hp, maxHp: hp, block: 0, statuses: {}, dead: false, dmgMult,
      nextAction: null, cycleIndex: 0, lastActionId: null,
    };
  }

  // =========================================================
  // 公開API（Controller から呼ばれる）
  // =========================================================

  /** 戦闘開始 */
  start(): void {
    const deck = this.gs.data.deck.map((c) => ({ ...c }));
    // 初見殺し：焼印が3枚デッキに混ざる／コストがばらばらになる
    if (this.hasTrait('heldBrand')) for (let i = 0; i < 3; i++) deck.push({ uid: `brand${i}`, cardId: 'brand' });
    if (this.hasTrait('randomCost')) for (const d of deck) if (getCard(d.cardId).cost !== 'X') this.costOverride.set(d.uid, this.rng.int(1, this.hasTrait('apCap') ? 2 : 3));
    this.drawPile = this.rng.shuffle(deck);
    this.player.maxAp = this.gs.maxAp + this.maxApBonus;
    if (this.hasTrait('apCap')) this.player.maxAp = Math.min(this.player.maxAp, 2);
    // 装備品による戦闘開始時の状態
    for (const s of this.gs.battleStartStatuses) this.addStatus({ side: 'player' }, s.status, s.amount);
    for (const e of this.enemies) for (const s of e.def.startStatus ?? []) this.addStatus({ side: 'enemy', index: e.index }, s.status, s.amount);
    this.decideIntents();
    this.checkLines();
    this.startPlayerTurn();
  }

  /** 溜まった出来事を取り出す */
  takeEvents(): CombatEvent[] {
    const ev = this.events;
    this.events = [];
    return ev;
  }

  get playerHp(): number {
    return this.gs.data.hp;
  }

  get aliveEnemies(): EnemyInstance[] {
    return this.enemies.filter((e) => !e.dead);
  }

  /** カードが使えるかどうか */
  canPlay(uid: string): { ok: boolean; reason?: 'ap' | 'phase' | 'pending' | 'limit' | 'type' } {
    if (this.phase !== 'player') return { ok: false, reason: 'phase' };
    if (this.pending) return { ok: false, reason: 'pending' };
    const c = this.hand.find((h) => h.uid === uid);
    if (!c) return { ok: false, reason: 'phase' };
    if (this.hasTrait('oneCard') && this.cardsPlayedTurn >= 1) return { ok: false, reason: 'limit' };
    if (this.hasTrait('attackOnly') && getCard(c.cardId).type !== 'attack') return { ok: false, reason: 'type' };
    if (this.costOf(uid) > this.player.ap) return { ok: false, reason: 'ap' };
    return { ok: true };
  }

  /**
   * 手札のカードの実際のコスト（「選択」による軽減を反映）。
   * X コストは 0 扱い（残りAPを全て使う）。
   */
  costOf(uid: string): number {
    const c = this.hand.find((h) => h.uid === uid) ?? this.drawPile.concat(this.discardPile).find((h) => h.uid === uid);
    if (!c) return 0;
    const def = getCard(c.cardId);
    if (def.cost === 'X') return 0;
    return Math.max(0, (this.costOverride.get(uid) ?? def.cost) - (this.costMods.get(uid) ?? 0));
  }

  /**
   * カードを使う。
   * @param target 敵を選ぶカードの場合、敵の index
   * @returns 'needChoice' の場合は pending を見てプレイヤーに選ばせ、resolveChoice を呼ぶ
   */
  playCard(uid: string, target: number | null): 'done' | 'needChoice' | 'invalid' {
    if (!this.canPlay(uid).ok) return 'invalid';
    const card = this.hand.find((h) => h.uid === uid)!;
    const def = getCard(card.cardId);
    if (def.target === 'enemy') {
      if (target === null || !this.enemies[target] || this.enemies[target].dead) return 'invalid';
    }
    if (def.cost === 'X') {
      // X コスト：残りAPを全て使い、その数を X とする
      this.currentX = this.player.ap;
      this.player.ap = 0;
    } else {
      this.currentX = 0;
      this.player.ap -= this.costOf(uid);
    }
    this.emit({ t: 'ap', value: this.player.ap, max: this.player.maxAp });
    this.hand = this.hand.filter((h) => h.uid !== uid);
    this.playingCardId = def.id;
    this.cardsPlayedTurn++;
    this.emit({ t: 'cardPlayed', uid, cardId: def.id, target });
    this.gs.data.stats.cardsPlayed++;
    return this.runCardEffects(card, def, def.effects, target);
  }

  /**
   * カードを使う「前」に、選択（廃棄・コスト減）が必要か調べる。
   * 選択が最初の効果の時だけ、使う前に選ばせられる（戻れるようにするため）。
   */
  choiceFor(uid: string): PendingChoice | null {
    const card = this.hand.find((h) => h.uid === uid);
    if (!card) return null;
    const eff = getCard(card.cardId).effects[0];
    const others = this.hand.filter((h) => h.uid !== uid);
    if (eff?.kind === 'exhaustChoice') {
      if (others.length === 0 || others.length <= eff.amount) return null;
      return { kind: 'exhaustFromHand', count: eff.amount, candidates: others.map((h) => h.uid) };
    }
    if (eff?.kind === 'reduceCostChoice') {
      const candidates = others.filter((h) => getCard(h.cardId).cost !== 'X').map((h) => h.uid);
      if (candidates.length <= 1) return null;
      return { kind: 'reduceCost', count: 1, candidates, amount: eff.amount };
    }
    return null;
  }

  /** 選択待ち（手札から廃棄）の決定 */
  resolveChoice(uids: string[]): void {
    if (!this.pending || !this.resume) return;
    const picked = uids.filter((u) => this.pending!.candidates.includes(u)).slice(0, this.pending.count);
    if (this.pending.kind === 'reduceCost') {
      for (const u of picked) this.reduceCost(u, this.pending.amount ?? 1);
    } else {
      for (const u of picked) this.exhaustFromHand(u);
    }
    this.pending = null;
    const r = this.resume;
    this.resume = null;
    this.runCardEffects(r.card, r.def, r.rest, r.target);
  }

  /** アイテムを使う（APは消費しない・何回でも使える） */
  useItem(itemIndex: number, target: number | null): boolean {
    if (this.phase !== 'player' || this.pending) return false;
    const id = this.gs.data.items[itemIndex];
    if (!id) return false;
    const def = getItem(id);
    if (def.target === 'enemy' && (target === null || !this.enemies[target] || this.enemies[target].dead)) return false;
    this.gs.data.items.splice(itemIndex, 1);
    this.emit({ t: 'itemUsed', itemId: id, target });
    for (const eff of def.effects) {
      this.applyEffect(eff, target, true);
      if (this.checkEnd()) break;
    }
    if (def.candle) this.gs.addCandle(def.candle);
    this.gs.changed();
    return true;
  }

  /** ターン終了 → 敵のターン → 次のプレイヤーターン */
  endTurn(): void {
    if (this.phase !== 'player' || this.pending) return;
    // --- プレイヤーのターン終了処理 ---
    // 手札に持ったままの焼印は、ダメージを与える
    for (const h of this.hand) {
      const dmg = getCard(h.cardId).heldDamage;
      if (dmg) this.dealDamage({ side: 'player' }, dmg, false, 'self');
    }
    if (this.checkEnd()) return;
    const uids = this.hand.map((h) => h.uid);
    this.discardPile.push(...this.hand);
    this.hand = [];
    if (uids.length) this.emit({ t: 'discardHand', uids });
    this.endOfTurnStatuses({ side: 'player' });
    if (this.checkEnd()) return;
    // 仲間ヴァイス：ターンの終わりに、一番弱った敵へ斬りかかる
    this.viceStrike();
    if (this.checkEnd()) return;
    // 「このターン受けたダメージ（報復）」は、ここから次のプレイヤーターン中までを数える
    this.damageTakenTurn = 0;

    // --- 敵のターン ---
    this.phase = 'enemy';
    this.emit({ t: 'enemyTurnStart' });
    // 仕様：基本的には右の敵から行動する（index が大きいほど右）
    const actors = this.enemies.filter((e) => !e.dead).sort((a, b) => b.index - a.index);
    for (const e of actors) {
      if (e.dead) continue;
      this.enemyAct(e);
      if (this.checkEnd()) return;
    }
    // 敵ターンの終了時：呪いの数と同じだけダメージ（シールド無視）。呪いは3ターンで消える
    for (const e of this.enemies) {
      const curse = e.statuses.curse ?? 0;
      if (e.dead || curse <= 0) continue;
      this.dealDamage({ side: 'enemy', index: e.index }, curse, false, 'curse');
      this.tickCurseTurns({ side: 'enemy', index: e.index });
    }
    if (this.checkEnd()) return;
    for (const e of this.enemies) if (!e.dead) this.endOfTurnStatuses({ side: 'enemy', index: e.index });
    if (this.checkEnd()) return;

    this.decideIntents();
    this.startPlayerTurn();
  }

  // =========================================================
  // 数値計算（View のプレビュー表示にも使う）
  // =========================================================

  /** 攻撃力（奮起中は2倍） */
  get effectiveAtk(): number {
    return this.gs.stats.atk * ((this.player.statuses.atkDouble ?? 0) > 0 ? 2 : 1);
  }

  /** 計算式の「もと」の値 */
  sourceValue(src: ValueSource): number {
    // 初見殺し：全てのカードの攻撃を、攻撃力・魔力ではなく「運」で計算する
    if (this.dmgCalc && this.hasTrait('luckAttacks') && (src === 'atk' || src === 'mag')) return this.gs.stats.luk;
    switch (src) {
      case 'atk': return this.effectiveAtk;
      case 'mag': return this.gs.stats.mag;
      case 'def': return this.gs.stats.def;
      case 'cardsPlayedTurn': return this.cardsPlayedTurn;
      case 'damageTakenTurn': return this.damageTakenTurn;
      case 'hpLostBattle': return this.hpLostBattle;
      case 'strength': return (this.player.statuses.strength ?? 0) + (this.player.statuses.turnStrength ?? 0);
      case 'block': return this.player.block;
      case 'turn': return this.turn;
      default: return 0;
    }
  }

  /**
   * 計算式の値：amount + mult × (scale の値) × (xMult なら X)
   * @param defaultScale scale 省略時の扱い（旧カード互換：ダメージ=攻撃力、シールド=防御力）
   * @param x X の値（プレビュー時は現在のAPを渡す）
   */
  formulaValue(f: ValueFormula, defaultScale: ValueSource, x = this.currentX): number {
    const scale = f.scale ?? defaultScale;
    const mult = f.mult ?? 1;
    return ((f.amount ?? 0) + mult * this.sourceValue(scale) * (f.xMult ? x : 1)) * (this.doubling ? 2 : 1);
  }

  /** 日と月による、ダメージの倍率（魔力を参照する攻撃と、攻撃力を参照する攻撃だけ） */
  celestialMult(f: ValueFormula): number {
    if (!this.celestialEnabled) return 1;
    const sun = this.celestial === 'sun';
    if (f.scale === 'mag') return sun ? BALANCE.CELESTIAL.STRONG : BALANCE.CELESTIAL.WEAK;
    if (f.scale === 'atk' || f.scale === 'strength') return sun ? BALANCE.CELESTIAL.WEAK : BALANCE.CELESTIAL.STRONG;
    return 1;
  }

  /** プレイヤーの攻撃1回あたりのダメージ（クリティカル前）。筋力は魔力を参照しない攻撃に、魔力強化は魔力を参照する攻撃に乗る */
  calcPlayerDamage(f: ValueFormula, targetIndex: number | null, fromItem = false, x = this.currentX): number {
    const s = this.player.statuses;
    this.dmgCalc = true;
    let dmg = this.formulaValue(f, fromItem ? 'none' : 'atk', x);
    this.dmgCalc = false;
    // 筋力・奮起は、魔力を参照しない攻撃にだけ乗る。魔力を参照する攻撃には、魔力強化が乗る
    if (!fromItem) {
      if (f.scale === 'mag') dmg += s.spellPower ?? 0;
      else if (f.scale !== 'strength') dmg += (s.strength ?? 0) + (s.turnStrength ?? 0);
    }
    if (!fromItem) dmg *= this.celestialMult(f);
    if (!fromItem && f.scale === 'mag') dmg *= BALANCE.MAG_DAMAGE_MULT;
    if ((s.weak ?? 0) > 0) dmg *= BALANCE.WEAK_MULTIPLIER;
    const t = targetIndex !== null ? this.enemies[targetIndex] : null;
    if (t && (t.statuses.vulnerable ?? 0) > 0) dmg *= BALANCE.VULNERABLE_MULTIPLIER;
    return Math.max(0, Math.round(dmg));
  }

  /** プレイヤーが得るシールド量 */
  calcPlayerBlock(f: ValueFormula, fromItem = false, x = this.currentX): number {
    const s = this.player.statuses;
    let b = this.formulaValue(f, fromItem ? 'none' : 'def', x);
    if (!fromItem) b += s.dexterity ?? 0;
    if (!fromItem) b *= BALANCE.BLOCK_MULT;
    if ((s.frail ?? 0) > 0) b *= BALANCE.FRAIL_MULTIPLIER;
    return Math.max(0, Math.round(b));
  }

  /** 回復量 */
  calcHeal(f: ValueFormula, x = this.currentX): number {
    return Math.max(0, Math.round(this.formulaValue(f, 'none', x)));
  }

  /** 敵の攻撃1回あたりのダメージ（プレイヤーの脆弱も考慮） */
  calcEnemyDamage(e: EnemyInstance, amount: number): number {
    let dmg = Math.round(amount * e.dmgMult) + (e.statuses.strength ?? 0);
    if ((e.statuses.weak ?? 0) > 0) dmg *= BALANCE.WEAK_MULTIPLIER;
    if ((this.player.statuses.vulnerable ?? 0) > 0) dmg *= BALANCE.VULNERABLE_MULTIPLIER;
    return Math.max(0, Math.round(dmg));
  }

  /** 敵の意図（頭上に表示する情報） */
  /** 91〜99階：かつてのボスが蘇る戦い（強さ・特性は元の階のまま） */
  echoMode = false;
  /** 残響のボスか */
  isEcho(e: EnemyInstance): boolean {
    return this.echoMode && e.def.kind === 'boss';
  }

  /**
   * 敵の行動が、ろうそくの影に隠れているか。
   * ろうそくが半分を下回ると、敵ごと・ターンごとに一定の確率で隠れる（同じターンの間は変わらない）
   */
  isIntentShadowed(e: EnemyInstance): boolean {
    const C = BALANCE.CANDLE;
    if (!this.gs.candleOn || this.gs.candleRatio >= C.ENEMY_SHADOW_BELOW) return false;
    const h = (Math.imul(this.turn + 1, 73856093) ^ Math.imul(e.index + 1, 19349663) ^ Math.imul(this.floor, 83492791)) >>> 0;
    return (h % 100) / 100 < C.ENEMY_SHADOW_CHANCE;
  }

  intentOf(e: EnemyInstance): IntentPreview | null {
    if (e.dead || !e.nextAction) return null;
    if ((e.statuses.stun ?? 0) > 0) return { type: 'stun', name: '封印' };
    const a = e.nextAction;
    // 攻撃は、回数ぶん別々の行動として並べる（「攻撃2回」ではなく「攻撃・攻撃」）
    const parts = a.effects.flatMap((x): IntentPart[] => {
      if (x.kind === 'attack') return Array.from({ length: x.hits ?? 1 }, () => ({ kind: 'attack' as const, amount: this.calcEnemyDamage(e, x.amount), hits: 1 }));
      if (x.kind === 'status') return [{ kind: 'status', status: x.status, amount: x.amount, target: x.target }];
      if (x.kind === 'summon') return [{ kind: 'summon' }];
      if (x.kind === 'junk') return [{ kind: 'junk', amount: x.count }];
      if (x.kind === 'drainAp') return [{ kind: 'drainAp', amount: x.amount }];
      return [{ kind: x.kind, amount: x.amount, target: x.target }];
    });
    const attacks = parts.filter((p) => p.kind === 'attack');
    return {
      type: a.intent,
      name: a.name,
      damage: attacks.length ? attacks[0].amount : undefined,
      hits: attacks.length || undefined,
      /** 攻撃の合計ダメージ（予想ダメージの計算用） */
      totalDamage: attacks.reduce((sum, p) => sum + (p.amount ?? 0), 0),
      parts,
    };
  }

  /**
   * カード説明文の {damage} {hits} {block} {heal} {curse} {self} {x} に入れる数値。
   * X コストのカードは「今のAP」を X として計算する。
   */
  cardNumbers(def: CardDef, targetIndex: number | null = null): Record<string, number> {
    const out: Record<string, number> = {};
    const x = def.cost === 'X' ? this.player.ap : 0;
    out.x = x;
    for (const eff of def.effects) {
      if (eff.kind === 'damage' && out.damage === undefined) {
        out.damage = this.calcPlayerDamage(eff, eff.target === 'all' ? null : targetIndex, false, x);
        out.hits = eff.hits === 'X' ? x : eff.hits ?? 1;
      } else if (eff.kind === 'block' && out.block === undefined) out.block = this.calcPlayerBlock(eff, false, x);
      else if (eff.kind === 'heal' && out.heal === undefined) out.heal = this.calcHeal(eff, x);
      else if (eff.kind === 'selfDamage' && out.self === undefined) out.self = Math.round(this.formulaValue(eff, 'none', x));
      else if (eff.kind === 'status' && eff.status === 'curse' && out.curse === undefined) out.curse = Math.round(this.formulaValue(eff, 'none', x));
    }
    return out;
  }

  // =========================================================
  // 内部処理
  // =========================================================

  private emit(e: CombatEvent): void {
    this.events.push(e);
  }

  /** カードの効果を順番に実行（選択が必要な効果で一時停止する） */
  private runCardEffects(card: DeckCard, def: CardDef, effects: Effect[], target: number | null): 'done' | 'needChoice' {
    // フローラに倍にされたカードは、使う間だけ計算式の値が2倍になる
    this.doubling = this.doubledUids.has(card.uid);
    try {
      const r = this.runCardEffectsInner(card, def, effects, target);
      if (r === 'done') this.doubledUids.delete(card.uid);
      return r;
    } finally {
      this.doubling = false;
    }
  }

  private runCardEffectsInner(card: DeckCard, def: CardDef, effects: Effect[], target: number | null): 'done' | 'needChoice' {
    for (let i = 0; i < effects.length; i++) {
      const eff = effects[i];
      if (eff.kind === 'exhaustChoice') {
        const candidates = this.hand.map((h) => h.uid);
        if (candidates.length === 0) continue;
        if (candidates.length <= eff.amount) {
          // 選ぶ余地がない場合は自動で廃棄
          candidates.forEach((u) => this.exhaustFromHand(u));
          continue;
        }
        this.pending = { kind: 'exhaustFromHand', count: eff.amount, candidates };
        this.resume = { card, def, rest: effects.slice(i + 1), target };
        return 'needChoice';
      }
      if (eff.kind === 'reduceCostChoice') {
        const candidates = this.hand.filter((h) => getCard(h.cardId).cost !== 'X').map((h) => h.uid);
        if (candidates.length === 0) continue;
        if (candidates.length === 1) {
          this.reduceCost(candidates[0], eff.amount);
          continue;
        }
        this.pending = { kind: 'reduceCost', count: 1, candidates, amount: eff.amount };
        this.resume = { card, def, rest: effects.slice(i + 1), target };
        return 'needChoice';
      }
      this.applyEffect(eff, target, false);
      if (this.checkEnd()) break;
    }
    // 使い終わったカードの行き先
    if (def.exhaust) {
      this.exhaustPile.push(card);
      this.emit({ t: 'cardToPile', uid: card.uid, pile: 'exhaust' });
    } else {
      this.discardPile.push(card);
      this.emit({ t: 'cardToPile', uid: card.uid, pile: 'discard' });
    }
    this.gs.changed();
    return 'done';
  }

  /** この戦闘中、カードのコストを下げる（選択） */
  private reduceCost(uid: string, amount: number): void {
    this.costMods.set(uid, (this.costMods.get(uid) ?? 0) + amount);
    this.emit({ t: 'cost', uid, cost: this.costOf(uid) });
  }

  private exhaustFromHand(uid: string): void {
    const c = this.hand.find((h) => h.uid === uid);
    if (!c) return;
    this.hand = this.hand.filter((h) => h.uid !== uid);
    this.exhaustPile.push(c);
    this.emit({ t: 'cardToPile', uid, pile: 'exhaust' });
  }

  /** 効果1つを実行（カード・アイテム共通） */
  private applyEffect(eff: Effect, target: number | null, fromItem: boolean): void {
    switch (eff.kind) {
      case 'damage': {
        const targets = this.resolveTargets(eff.target ?? 'target', target);
        const hits = eff.hits === 'X' ? this.currentX : eff.hits ?? 1;
        for (let h = 0; h < hits; h++) {
          for (const ti of targets) {
            const en = this.enemies[ti];
            if (!en || en.dead) continue;
            let dmg = this.calcPlayerDamage(eff, ti, fromItem);
            const memory = !fromItem && !!en.def.lastStand && this.playingCardId === en.def.lastStand.cardId;
            if (memory) {
              this.emit({ t: 'attack', source: { side: 'player' }, target: { side: 'enemy', index: ti }, magic: false });
              this.memoryHit = true;
              this.dealDamage({ side: 'enemy', index: ti }, 1, false, 'item', { side: 'player' });
              this.memoryHit = false;
              continue;
            }
            // 初見殺し：魔法／物理が通らない敵
            const isMagic = !fromItem && eff.scale === 'mag';
            if (!fromItem && en.immune && (en.immune === 'magic') === isMagic) {
              this.emit({ t: 'immune', index: ti });
              continue;
            }
            let crit = false;
            // クリティカル判定（カードのみ。運/99×50%、威力3倍）
            if (!fromItem && this.rng.chance(this.gs.critRate)) {
              crit = true;
              dmg *= BALANCE.CRIT_MULTIPLIER;
              this.gs.data.stats.crits++;
            }
            // 魔力を参照するダメージは、演出と効果音を魔法のものにする
            const magic = !fromItem && eff.scale === 'mag';
            this.emit({ t: 'attack', source: { side: 'player' }, target: { side: 'enemy', index: ti }, magic });
            this.dealDamage({ side: 'enemy', index: ti }, dmg, crit, fromItem ? 'item' : 'attack', { side: 'player' }, magic);
          }
          if (this.aliveEnemies.length === 0) break;
        }
        break;
      }
      case 'block': {
        this.gainBlock({ side: 'player' }, this.calcPlayerBlock(eff, fromItem));
        break;
      }
      case 'status': {
        const t = eff.target ?? 'target';
        const amount = Math.round(this.formulaValue(eff, 'none'));
        if (amount === 0) break;
        if (t === 'self') this.addStatus({ side: 'player' }, eff.status, amount);
        else for (const ti of this.resolveTargets(t === 'all' ? 'all' : 'target', target)) this.addStatus({ side: 'enemy', index: ti }, eff.status, amount);
        break;
      }
      case 'selfDamage':
        this.dealDamage({ side: 'player' }, Math.round(this.formulaValue(eff, 'none')), false, 'self');
        break;
      case 'breakBlock': {
        for (const ti of this.resolveTargets(eff.target ?? 'target', target)) {
          const en = this.enemies[ti];
          if (!en || en.dead || en.block <= 0) continue;
          en.block = Math.round(en.block * (1 - eff.percent / 100));
          this.emit({ t: 'block', target: { side: 'enemy', index: ti }, amount: 0, blockAfter: en.block });
        }
        break;
      }
      case 'maxAp':
        this.maxApBonus += eff.amount;
        this.player.maxAp += eff.amount;
        this.player.ap += eff.amount;
        this.emit({ t: 'ap', value: this.player.ap, max: this.player.maxAp });
        break;
      case 'stun': {
        for (const ti of this.resolveTargets(eff.target ?? 'target', target)) this.addStatus({ side: 'enemy', index: ti }, 'stun', 1);
        break;
      }
      case 'draw':
        this.drawCards(eff.amount);
        break;
      case 'gainAp':
        this.player.ap += eff.amount;
        this.emit({ t: 'ap', value: this.player.ap, max: this.player.maxAp });
        break;
      case 'heal':
        this.healTarget({ side: 'player' }, this.calcHeal(eff));
        break;
      case 'healPercent':
        this.healTarget({ side: 'player' }, Math.round((this.gs.maxHp * eff.percent) / 100));
        break;
      case 'exhaustChoice':
      case 'reduceCostChoice':
        break; // runCardEffects で処理
    }
  }

  private resolveTargets(mode: 'target' | 'all' | 'random', target: number | null): number[] {
    const alive = this.aliveEnemies.map((e) => e.index);
    if (mode === 'all') return alive;
    if (mode === 'random') return alive.length ? [this.rng.pick(alive)] : [];
    return target !== null && alive.includes(target) ? [target] : [];
  }

  // ---------------------------------------------------------
  // ダメージ・ブロック・回復・状態異常
  // ---------------------------------------------------------
  private getBlock(r: Ref): number {
    return r.side === 'player' ? this.player.block : this.enemies[r.index].block;
  }
  private setBlock(r: Ref, v: number): void {
    if (r.side === 'player') this.player.block = v;
    else this.enemies[r.index].block = v;
  }
  private getHp(r: Ref): number {
    return r.side === 'player' ? this.gs.data.hp : this.enemies[r.index].hp;
  }
  private setHp(r: Ref, v: number): void {
    if (r.side === 'player') this.gs.data.hp = Math.max(0, v);
    else this.enemies[r.index].hp = Math.max(0, v);
  }
  statusesOf(r: Ref): StatusMap {
    return r.side === 'player' ? this.player.statuses : this.enemies[r.index].statuses;
  }

  /**
   * ダメージを与える。ブロックで先に受け止め、残りが HP から引かれる。
   * kind = 'poison' の場合はブロックを無視する。
   */
  private dealDamage(target: Ref, amount: number, crit: boolean, kind: DamageKind, source?: Ref, magic = false): void {
    if (target.side === 'enemy' && this.enemies[target.index].dead) return;
    // プレイヤーへの攻撃は運で回避できる（最大50%）
    if (target.side === 'player' && kind === 'attack' && this.rng.chance(this.gs.evadeRate)) {
      this.emit({ t: 'damage', target, amount: 0, blocked: 0, hpAfter: this.getHp(target), blockAfter: this.getBlock(target), crit: false, evaded: true, kind });
      return;
    }
    let blocked = 0;
    let rest = amount;
    if (target.side === 'enemy') {
      const en = this.enemies[target.index];
      const ls = en.def.lastStand;
      if (ls && en.standing && !this.memoryHit) {
        // 耐えている間は、思い出のカード以外は通らない
        this.emit({ t: 'damage', target, amount: 0, blocked: 0, hpAfter: en.hp, blockAfter: en.block, crit: false, evaded: false, kind });
        return;
      }
      if (ls && !en.standing && !en.stoodOnce && en.hp - Math.max(0, rest - Math.min(en.block, rest)) <= 0) {
        // とどめの一撃：HP1 で耐える
        const blk = Math.min(en.block, rest);
        en.block -= blk;
        const lost = en.hp - 1;
        en.hp = 1;
        en.standing = true;
        en.stoodOnce = true;
        this.emit({ t: 'damage', target, amount: lost, blocked: blk, hpAfter: 1, blockAfter: en.block, crit, evaded: false, kind, magic });
        const text = ls.altFlag && this.gs.getFlag(ls.altFlag) && ls.altText ? ls.altText : ls.text;
        this.emit({ t: 'dialogue', lines: [{ name: ls.name, text }] });
        en.skipNext = true;
        this.giveMemoryCard(en);
        return;
      }
    }
    // 毒・呪い・自傷はシールドを無視する
    if (kind !== 'poison' && kind !== 'curse' && kind !== 'self') {
      const blk = this.getBlock(target);
      blocked = Math.min(blk, rest);
      rest -= blocked;
      this.setBlock(target, blk - blocked);
    }
    const before = this.getHp(target);
    this.setHp(target, before - rest);
    this.emit({ t: 'damage', target, amount: rest, blocked, hpAfter: this.getHp(target), blockAfter: this.getBlock(target), crit, evaded: false, kind, magic });
    // 反射：シールドで防いだダメージを、攻撃してきた敵に返す
    if (target.side === 'player' && kind === 'attack' && blocked > 0 && source && (this.player.statuses.reflect ?? 0) > 0) {
      this.dealDamage(source, blocked, false, 'thorns');
    }
    // 血の盟約：攻撃で与えたダメージの半分を回復
    if (target.side === 'enemy' && kind === 'attack' && rest > 0 && (this.player.statuses.lifesteal ?? 0) > 0) {
      this.healTarget({ side: 'player' }, Math.round((rest * this.player.statuses.lifesteal!) / 2));
    }
    if (target.side === 'player') {
      const lost = before - this.getHp(target);
      this.hpLostBattle += lost;
      this.damageTakenTurn += lost;
    }

    if (target.side === 'enemy' && kind !== 'thorns') {
      this.gs.data.stats.damageDealt += rest;
      this.gs.data.stats.maxHit = Math.max(this.gs.data.stats.maxHit, rest);
    }
    // 棘：攻撃してきた相手にダメージを返す
    const thorns = this.statusesOf(target).thorns ?? 0;
    if (kind === 'attack' && thorns > 0 && source && this.getHp(target) > 0) {
      this.dealDamage(source, thorns, false, 'thorns');
    }
    this.checkDeath(target);
  }

  private checkDeath(r: Ref): void {
    if (r.side === 'enemy') {
      const e = this.enemies[r.index];
      if (!e.dead && e.hp <= 0) {
        e.dead = true;
        e.nextAction = null;
        this.gs.data.stats.enemiesKilled++;
        if (e.def.kind === 'boss') this.gs.data.stats.bossesKilled++;
        this.emit({ t: 'death', target: r });
      }
    }
  }

  private gainBlock(r: Ref, amount: number): void {
    if (amount <= 0) return;
    // 構え：プレイヤーがシールドを得るたびに、さらに +N
    if (r.side === 'player') amount += this.player.statuses.bracing ?? 0;
    this.setBlock(r, this.getBlock(r) + amount);
    this.emit({ t: 'block', target: r, amount, blockAfter: this.getBlock(r) });
  }

  private healTarget(r: Ref, amount: number): void {
    if (r.side === 'enemy' && this.enemies[r.index].standing) return;
    const max = r.side === 'player' ? this.gs.maxHp : this.enemies[r.index].maxHp;
    const before = this.getHp(r);
    this.setHp(r, Math.min(max, before + Math.max(0, amount)));
    const healed = this.getHp(r) - before;
    if (healed > 0) this.emit({ t: 'heal', target: r, amount: healed, hpAfter: this.getHp(r) });
  }

  /** 状態異常を付与（封印は耐性チェックあり） */
  private addStatus(r: Ref, status: StatusId, amount: number): void {
    if (r.side === 'enemy' && this.enemies[r.index].dead) return;
    const s = this.statusesOf(r);
    if (status === 'stun') {
      const immune = r.side === 'enemy' && this.enemies[r.index].def.stunImmune;
      if (immune || (s.stunResist ?? 0) > 0) {
        this.emit({ t: 'resist', target: r });
        return;
      }
      s.stun = 1;
      this.emit({ t: 'status', target: r, status, delta: 1, total: 1 });
      return;
    }
    s[status] = (s[status] ?? 0) + amount;
    if ((s[status] ?? 0) <= 0) delete s[status];
    // 呪いは付与のたびに残りターンを3に戻し、数は加算される
    if (status === 'curse' && amount > 0) this.curseTurns.set(this.refKey(r), BALANCE.CURSE_TURNS);
    this.emit({ t: 'status', target: r, status, delta: amount, total: s[status] ?? 0 });
  }

  /** 呪いの残りターン数（呪いが無ければ 0）。画面表示用 */
  curseTurnsOf(r: Ref): number {
    return (this.statusesOf(r).curse ?? 0) > 0 ? this.curseTurns.get(this.refKey(r)) ?? BALANCE.CURSE_TURNS : 0;
  }

  /** 呪いの残りターン（付与した対象ごと） */
  private curseTurns = new Map<string, number>();
  private refKey(r: Ref): string {
    return r.side === 'player' ? 'p' : `e${r.index}`;
  }

  /** 呪いの残りターンを1減らし、0になったら呪いを消す */
  private tickCurseTurns(r: Ref): void {
    const key = this.refKey(r);
    const left = (this.curseTurns.get(key) ?? BALANCE.CURSE_TURNS) - 1;
    if (left > 0) {
      this.curseTurns.set(key, left);
      return;
    }
    this.curseTurns.delete(key);
    const s = this.statusesOf(r);
    const v = s.curse ?? 0;
    if (v <= 0) return;
    delete s.curse;
    this.emit({ t: 'status', target: r, status: 'curse', delta: -v, total: 0 });
  }

  /** ターン終了時の状態異常の減少処理 */
  private endOfTurnStatuses(r: Ref): void {
    const s = this.statusesOf(r);
    // 再生：回復してから1減る
    if ((s.regen ?? 0) > 0) {
      this.healTarget(r, s.regen!);
      this.decStatus(r, 'regen');
    }
    for (const k of ['turnStrength', 'atkDouble'] as StatusId[]) {
      const v = s[k];
      if (!v) continue;
      delete s[k];
      this.emit({ t: 'status', target: r, status: k, delta: -v, total: 0 });
    }
    for (const k of ['weak', 'vulnerable', 'frail', 'stunResist'] as StatusId[]) if ((s[k] ?? 0) > 0) this.decStatus(r, k);
  }

  private decStatus(r: Ref, k: StatusId): void {
    const s = this.statusesOf(r);
    s[k] = (s[k] ?? 0) - 1;
    const total = Math.max(0, s[k]!);
    if (total <= 0) delete s[k];
    this.emit({ t: 'status', target: r, status: k, delta: -1, total });
  }

  /** 毒：ターン開始時にダメージを受け、1減る */
  private tickPoison(r: Ref): void {
    const p = this.statusesOf(r).poison ?? 0;
    if (p <= 0) return;
    this.dealDamage(r, p, false, 'poison');
    this.decStatus(r, 'poison');
  }

  // ---------------------------------------------------------
  // ドロー
  // ---------------------------------------------------------
  /** カードを引く。山札が足りなければ捨て札をシャッフルして山札にする */
  private drawCards(n: number): void {
    const drawn: string[] = [];
    for (let i = 0; i < n; i++) {
      if (this.hand.length >= BALANCE.HAND_LIMIT) break;
      if (this.drawPile.length === 0) {
        if (this.discardPile.length === 0) break;
        if (drawn.length) this.emit({ t: 'draw', uids: drawn.splice(0) });
        this.drawPile = this.rng.shuffle(this.discardPile);
        this.discardPile = [];
        this.emit({ t: 'reshuffle', count: this.drawPile.length });
      }
      const c = this.drawPile.shift()!;
      this.hand.push(c);
      drawn.push(c.uid);
    }
    if (drawn.length) this.emit({ t: 'draw', uids: drawn });
  }

  // ---------------------------------------------------------
  // ターン進行
  // ---------------------------------------------------------
  private startPlayerTurn(): void {
    this.turn += 1;
    this.phase = 'player';
    // 日と月の入れ替え（最初のターンは、そのまま。101階は、ずっと日）
    if (this.turn > 1 && this.floor <= BALANCE.MAX_FLOOR) this.celestial = this.celestial === 'sun' ? 'moon' : 'sun';
    this.emit({ t: 'turnStart', turn: this.turn });
    this.emit({ t: 'celestial', phase: this.celestial });
    if (this.player.block > 0) {
      this.player.block = 0;
      this.emit({ t: 'block', target: { side: 'player' }, amount: 0, blockAfter: 0 });
    }
    this.cardsPlayedTurn = 0;
    // 反射は、敵のターンが終わるまで効く（次のプレイヤーターンの最初に消える）
    if (this.player.statuses.reflect) {
      delete this.player.statuses.reflect;
      this.emit({ t: 'status', target: { side: 'player' }, status: 'reflect', delta: -1, total: 0 });
    }
    // ろうそくが減る（最初のターンは減らない）。尽きている間は、代わりに最大HPが削られる
    if (this.turn > 1 && this.gs.candleOn) {
      if (this.gs.candle <= 0) this.gs.drainMaxHp(BALANCE.CANDLE.EMPTY_MAXHP_PER_TURN);
      else this.gs.burnCandle(BALANCE.CANDLE.BATTLE_TURN_COST);
    }
    const st = this.player.statuses;
    this.tickPoison({ side: 'player' });
    // 血の代償：毎ターン自分にダメージ
    if ((st.bloodPrice ?? 0) > 0) this.dealDamage({ side: 'player' }, st.bloodPrice!, false, 'self');
    if (this.checkEnd()) return;
    // 奮起：予約していた「攻撃力2倍」をこのターンに適用
    if ((st.atkDoubleNext ?? 0) > 0) {
      delete st.atkDoubleNext;
      this.emit({ t: 'status', target: { side: 'player' }, status: 'atkDoubleNext', delta: -1, total: 0 });
      this.addStatus({ side: 'player' }, 'atkDouble', 1);
    }
    // 不屈の守勢：毎ターン 防御力×N のシールド
    if ((st.fortify ?? 0) > 0) this.gainBlock({ side: 'player' }, this.calcPlayerBlock({ amount: 0, scale: 'def', mult: st.fortify! }));
    if (this.hasTrait('apCap')) this.player.maxAp = Math.min(this.player.maxAp, 2);
    this.player.ap = Math.max(1, this.player.maxAp - this.apPenalty);
    this.apPenalty = 0;
    // 準備：前のターンに予約した、AP+2 とカード2枚
    const prep = st.prepared ?? 0;
    if (prep > 0) {
      delete st.prepared;
      this.emit({ t: 'status', target: { side: 'player' }, status: 'prepared', delta: -prep, total: 0 });
      this.player.ap += 2 * prep;
    }
    this.emit({ t: 'ap', value: this.player.ap, max: this.player.maxAp });
    this.drawCards(BALANCE.HAND_DRAW + 2 * prep);
    for (const e of this.enemies) {
      if (e.standing && !e.dead && e.def.lastStand && !this.hand.some((h) => h.cardId === e.def.lastStand!.cardId)) this.giveMemoryCard(e);
    }
    this.rollFlora();
  }

  // =========================================================
  // 仲間フローラ
  // =========================================================
  /** フローラが仲間として一緒にいるか */
  get floraActive(): boolean {
    return this.gs.getFlag('flora_ally') > 0;
  }

  /** ターン開始：フローラが今ターン差し出すカードを抽選する（自動設定なら、すぐ使う） */
  private rollFlora(): void {
    this.floraOffer = null;
    if (!this.floraActive) return;
    this.floraOffer = this.rng.weighted(FLORA_CARDS, (c) => c.weight);
    if (this.gs.getFlag('flora_auto') > 0) this.useFlora();
  }

  /** 階が上がるほど、フローラのカードの数値も少し大きくなる */
  private floraEffects(def: FloraCardDef): Effect[] {
    const k = 1 + this.floor * 0.03;
    return def.effects.map((e) => ('amount' in e && e.kind !== 'status' && e.kind !== 'draw' && e.kind !== 'gainAp' && e.kind !== 'maxAp' ? { ...e, amount: Math.round(e.amount * k) } : { ...e }));
  }

  /** フローラのカードを使ってもらう */
  useFlora(): boolean {
    const def = this.floraOffer;
    if (!def || this.phase !== 'player' || this.pending) return false;
    this.floraOffer = null;
    this.emit({ t: 'floraAct', cardId: def.id });
    for (const eff of this.floraEffects(def)) {
      this.applyEffect(eff, null, true);
      if (this.checkEnd()) break;
    }
    this.gs.changed();
    return true;
  }

  /** 仲間ヴァイスがいるか（70階で仲間になり、80階でモノリスに返すと去る） */
  get viceActive(): boolean {
    return this.gs.getFlag('ally_vice') > 0;
  }

  /** ヴァイスの一撃のダメージ（階数と攻撃力で伸びる） */
  get viceDamage(): number {
    return Math.round(6 + this.floor * 0.4 + this.gs.stats.atk * 0.5);
  }

  private viceStrike(): void {
    if (!this.viceActive) return;
    const alive = this.aliveEnemies;
    if (!alive.length) return;
    const t = alive.reduce((a, b) => (b.hp < a.hp ? b : a));
    this.emit({ t: 'viceAct', target: t.index });
    this.dealDamage({ side: 'enemy', index: t.index }, this.viceDamage, false, 'item');
  }

  /** フローラが倍にできる手札（効果のあるカード） */
  floraDoubleCandidates(): string[] {
    return this.hand.filter((h) => getCard(h.cardId).effects.length > 0).map((h) => h.uid);
  }

  /** フローラが、手札1枚の数字を倍にする（このカードを使う時だけ。1戦闘に1回） */
  floraDouble(uid: string): boolean {
    if (!this.floraActive || this.floraDoubleUsed || this.phase !== 'player' || !this.floraDoubleCandidates().includes(uid)) return false;
    this.floraDoubleUsed = true;
    this.doubledUids.add(uid);
    this.emit({ t: 'floraDouble', uid });
    return true;
  }

  /** 全ての敵の次の行動を決める */
  private decideIntents(): void {
    for (const e of this.enemies) {
      if (e.dead) continue;
      this.checkEnrage(e);
      // 1ターンごとに、通る攻撃が入れ替わる
      if (this.kind === 'boss' && e.def.traits?.includes('alternate')) e.immune = e.immune === 'magic' ? 'physical' : 'magic';
      const acts = e.enraged && e.def.enrage ? e.def.enrage.actions : e.def.actions;
      let a: EnemyActionDef;
      if (e.def.pattern === 'cycle') {
        a = acts[e.cycleIndex % acts.length];
        e.cycleIndex++;
      } else {
        a = this.rng.weighted(acts, (x) => x.weight ?? 1);
        // 同じ行動が続きすぎないよう、1回だけ選び直す
        if (acts.length > 1 && a.id === e.lastActionId) a = this.rng.weighted(acts, (x) => x.weight ?? 1);
      }
      e.nextAction = a;
    }
    this.emit({ t: 'intents' });
  }

  /** 戦闘中の会話：HP が一定以下になったら、ボスや仲間が話す */
  private checkLines(): void {
    const said: { name: string; text: string }[] = [];
    for (const e of this.enemies) {
      if (e.dead || !e.def.lines) continue;
      e.def.lines.forEach((l, i) => {
        if (e.firedLines?.has(i) || e.hp > e.maxHp * l.hpBelow) return;
        (e.firedLines ??= new Set()).add(i);
        if (l.requireFlag && !this.gs.getFlag(l.requireFlag)) return;
        if (l.notFlag && this.gs.getFlag(l.notFlag)) return;
        said.push({ name: l.name, text: l.text });
        if (l.skipTurn) e.skipNext = true;
      });
    }
    if (said.length) this.emit({ t: 'dialogue', lines: said });
  }

  /** ボスの第2形態：HP が一定以下になったら、行動を入れ替える */
  private checkEnrage(e: EnemyInstance): void {
    const en = e.def.enrage;
    if (!en || e.enraged || e.hp > e.maxHp * en.hpBelow) return;
    e.enraged = true;
    e.cycleIndex = 0;
    const ref: Ref = { side: 'enemy', index: e.index };
    this.emit({ t: 'enemyAction', index: e.index, name: en.name, intent: 'special' });
    for (const s of en.statuses ?? []) this.addStatus(ref, s.status, s.amount);
    if (en.healPercent) this.healTarget(ref, Math.round(e.maxHp * en.healPercent));
    delete e.statuses.stun;
  }

  private memoryHit = false;
  private playingCardId = '';

  /** 思い出のカードを手札に加える（手札がいっぱいでも入る） */
  private giveMemoryCard(e: EnemyInstance): void {
    const cardId = e.def.lastStand?.cardId;
    if (!cardId) return;
    const uid = `memory${this.junkSeq++}`;
    this.hand.push({ uid, cardId });
    this.emit({ t: 'draw', uids: [uid] });
  }

  /** 捨て札に、役に立たないカードを混ぜる（デッキ本体には入らない） */
  private addJunk(cardId: string, count: number): void {
    for (let i = 0; i < count; i++) this.discardPile.push({ uid: `junk${this.junkSeq++}`, cardId });
    this.emit({ t: 'junk', count });
  }
  private junkSeq = 0;

  /** 敵1体の行動 */
  private enemyAct(e: EnemyInstance): void {
    const ref: Ref = { side: 'enemy', index: e.index };
    if (e.block > 0) {
      e.block = 0;
      this.emit({ t: 'block', target: ref, amount: 0, blockAfter: 0 });
    }
    this.tickPoison(ref);
    if (e.dead) return;

    // 封印されていたら行動しない。次のターンは封印耐性を得る
    if ((e.statuses.stun ?? 0) > 0) {
      delete e.statuses.stun;
      this.emit({ t: 'stunned', index: e.index });
      this.emit({ t: 'status', target: ref, status: 'stun', delta: -1, total: 0 });
      // 付与したそのターンの終わりにも1減るので、実際に2ターン効かせるために3を付ける
      this.addStatus(ref, 'stunResist', 3);
      return;
    }
    if (e.skipNext) {
      e.skipNext = false;
      this.emit({ t: 'enemyAction', index: e.index, name: '……', intent: 'special' });
      return;
    }
    const a = e.nextAction;
    if (!a) return;
    e.lastActionId = a.id;
    this.emit({ t: 'enemyAction', index: e.index, name: a.name, intent: a.intent });
    for (const eff of a.effects) {
      switch (eff.kind) {
        case 'attack': {
          const hits = eff.hits ?? 1;
          for (let h = 0; h < hits; h++) {
            if (e.dead || this.gs.data.hp <= 0) break;
            this.emit({ t: 'attack', source: ref, target: { side: 'player' } });
            const dmg = this.calcEnemyDamage(e, eff.amount);
            this.dealDamage({ side: 'player' }, dmg, false, 'attack', ref);
            // しっぺ返し：攻撃した敵は、その攻撃力と同じダメージを受ける
            if ((this.player.statuses.retribution ?? 0) > 0 && !e.dead && dmg > 0) this.dealDamage(ref, dmg, false, 'thorns');
          }
          break;
        }
        case 'block': {
          const amt = Math.round(eff.amount * e.dmgMult);
          if (eff.target === 'allAllies') this.aliveEnemies.forEach((x) => this.gainBlock({ side: 'enemy', index: x.index }, amt));
          else this.gainBlock(ref, amt);
          break;
        }
        case 'status': {
          if (eff.target === 'player') this.addStatus({ side: 'player' }, eff.status, eff.amount);
          else if (eff.target === 'allAllies') this.aliveEnemies.forEach((x) => this.addStatus({ side: 'enemy', index: x.index }, eff.status, eff.amount));
          else this.addStatus(ref, eff.status, eff.amount);
          break;
        }
        case 'heal': {
          const amt = Math.round(eff.amount * e.dmgMult);
          if (eff.target === 'allAllies') this.aliveEnemies.forEach((x) => this.healTarget({ side: 'enemy', index: x.index }, amt));
          else this.healTarget(ref, amt);
          break;
        }
        case 'summon':
          this.summon(eff.enemyId);
          break;
        case 'junk':
          this.addJunk(eff.cardId, eff.count);
          break;
        case 'drainAp':
          this.apPenalty += eff.amount;
          break;
      }
      if (this.checkEnd()) return;
    }
  }

  /** 召喚：空いている位置（倒れた敵の位置 or 新しい位置）に敵を出す */
  private summon(enemyId: string): void {
    if (this.aliveEnemies.length >= BALANCE.MAX_ENEMIES) return;
    let index = this.enemies.findIndex((x) => x.dead);
    if (index < 0) index = this.enemies.length;
    if (index >= BALANCE.MAX_ENEMIES) return;
    const inst = this.createEnemy(enemyId, index);
    // ボス戦の召喚は強敵補正を受けない（kind は戦闘全体のもの）
    this.enemies[index] = inst;
    this.emit({ t: 'summon', index });
  }

  /** 勝敗判定 */
  private checkEnd(): boolean {
    if (this.phase === 'won' || this.phase === 'lost') return true;
    this.checkLines();
    if (this.gs.data.hp <= 0) {
      this.phase = 'lost';
      this.emit({ t: 'defeat' });
      return true;
    }
    if (this.aliveEnemies.length === 0) {
      this.phase = 'won';
      this.gs.data.stats.battlesWon++;
      this.emit({ t: 'victory' });
      return true;
    }
    return false;
  }
}
