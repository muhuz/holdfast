'use strict';
// Holdfast — deck-building game engine (Dominion-style rules).
// Card definitions live in cards/; this file runs turns, prompts, scoring and expansion mechanics.
const crypto = require('crypto');
const { AsyncLocalStorage } = require('async_hooks');
const { CARDS, isType, SETS, isKingdom, isExtra, byCost, normSets } = require('./cards');

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// Small fast seeded RNG, used in training mode so games are reproducible.
function mulberry32(seed) {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6D2B79F5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}
const counts = (list) => list.reduce((m, c) => ((m[c] = (m[c] || 0) + 1), m), {});

const KINGDOM = Object.keys(CARDS).filter(isKingdom).sort(byCost);
const EXTRAS = Object.keys(CARDS).filter(isExtra).sort(byCost);
const CARD_INFO = Object.fromEntries(Object.entries(CARDS).map(([n, d]) => [n, {
  cost: d.cost, debt: d.debt || 0, types: d.types, text: d.text, set: d.set, kind: d.kind || null, like: d.like || null,
  upgrade: d.upgrade || null, nonSupply: !!d.nonSupply, pile: d.pile || null, pileOf: d.pileOf || null,
}]));
const CURSE_TYPES = [...CARDS.Curse.types];
const CURSE_TREASURE_TYPES = [...CURSE_TYPES, 'treasure'];

// With Quack in the game, Curses are also Treasures worth $1. CARDS is shared by every game in the process, but the
// server runs several games (rooms) side by side, so Curse's types and coin are looked up from the game whose code
// is running: server.js runs each room inside gameCtx.run(game, ...), and Node carries that through awaits, timers
// and callbacks. Outside any room (training workers, simulations) the last game started decides, as before.
const gameCtx = new AsyncLocalStorage();
let curseTreasureDefault = false;
const curseTreasureNow = () => { const g = gameCtx.getStore(); return g ? !!g.curseTreasure : curseTreasureDefault; };
Object.defineProperty(CARDS.Curse, 'types', { get: () => (curseTreasureNow() ? CURSE_TREASURE_TYPES : CURSE_TYPES), enumerable: true, configurable: true });
Object.defineProperty(CARDS.Curse, 'coin', { get: () => (curseTreasureNow() ? 1 : 0), enumerable: true, configurable: true });
const TOKEN_NAMES = { card: '+1 Card', action: '+1 Action', buy: '+1 Buy', coin: '+$1', cost: '−$2 cost', trash: 'Trashing' };

const setOf = (n) => CARDS[n].set;
function randomPick(pool, n) { return shuffle([...pool]).slice(0, n); }
function randomKingdom(sets) {
  const pool = KINGDOM.filter((k) => sets.includes(setOf(k)));
  return randomPick(pool, 10).sort(byCost);
}
function randomExtras(sets) {
  const pool = EXTRAS.filter((k) => sets.includes(setOf(k)));
  return randomPick(pool, Math.min(2, pool.length)).sort(byCost);
}

// Per-player state that undo/take-back snapshots must capture.
const PLAYER_KEYS = ['deck', 'hand', 'discard', 'inPlay', 'actions', 'buys', 'coins', 'vpTokens', 'debt', 'tavern', 'nextTurn',
  'pendingNext', 'extraDraw', 'stash', 'turn', 'tokens', 'minusCard', 'minusCoin', 'journeyUp', 'inherited', 'permanent',
  'setAside', 'lastTurnGains', 'inheritanceUsed', 'calledOffTurn', 'nativeMat', 'islandMat', 'lastGained', 'extraTurns', 'archive'];

const BOT_NAMES = ['Ada', 'Grace', 'Alan', 'Edsger', 'Barbara', 'Donald', 'Margaret', 'Ken'];

class Game {
  // opts.training: headless fast mode for bots (no logging, broadcasts or undo snapshots).
  // opts.seed: makes shuffles and setup reproducible.
  constructor(opts = {}) {
    this.training = !!opts.training;
    this.rng = opts.seed != null ? mulberry32(opts.seed) : null;
    this.players = [];
    this.hostId = null;
    this.state = 'lobby';
    this.options = { undo: true, sets: ['heartland'], platColony: 'auto', timer: { on: true, turnSec: 60, bankMin: 15 }, readMin: 5 };
    this.kingdom = randomKingdom(this.options.sets);
    this.extras = [];
    this.listeners = new Set();
    this.resolvers = new Map();
    this.seq = 0;
    this._pending = false;
    this.reset();
  }

  reset() {
    this.logLines = [];
    this.fullLog = []; // every line of this game, with times, for the text export
    if (this.ready && this.ready.timer) clearTimeout(this.ready.timer);
    this.ready = null; // pre-game reading time (see startGame)
    this.paused = false;
    this.startedAt = null;
    this.supply = {};
    this.nonSupply = [];
    this.trash = [];
    this.lingering = [];
    this.setAsideFromSupply = [];
    // Iron Crown: split piles / the Forts pile (head card → its cards, top first), VP and debt tokens on piles and Landmarks.
    this.groups = {};
    this.groupOf = {};
    this.pileVP = {};
    this.pileDebt = {};
    this.landmarkVP = {};
    this.monolith = null;
    this.highPass = null;
    this.trashQ = [];
    this.current = 0;
    this.phase = null;
    this.busy = false;
    this.results = null;
    this.undoStack = [];
    this.tainted = false;
    this.ctx = null;
    this.prevTurnPlayer = null;
    this.extraTurnNoBuy = false;
    this.resolvers.clear();
    this.gen = (this.gen || 0) + 1; // invalidates stale async chains
    for (const p of this.players) this.resetPlayer(p);
  }

  resetPlayer(p) {
    Object.assign(p, {
      deck: [], hand: [], discard: [], inPlay: [], actions: 0, buys: 0, coins: 0, prompt: null, turns: 0,
      vpTokens: 0, debt: 0, tavern: [], nextTurn: [], pendingNext: [], extraDraw: 0, stash: [],
      turn: this.freshTurn(),
      tokens: { card: null, action: null, buy: null, coin: null, cost: null, trash: null },
      minusCard: false, minusCoin: false, journeyUp: true, inherited: null, permanent: [], setAside: [],
      lastTurnGains: 0, inheritanceUsed: false, calledOffTurn: [],
      nativeMat: [], islandMat: [], lastGained: [], extraTurns: 0, // Tidewater mats; cards gained on your last turn
      archive: [], // Record Room (Archive): groups of cards set aside for your next turns
    });
  }
  freshTurn() {
    return { quarry: 0, collection: 0, hoard: 0, tiara: 0, fair: 0, named: [], bought: false, gains: 0, cardBuys: 0, events: {}, mission: false, noBuy: false,
      gained: [], sailor: 0, outpostPlayed: false, outpost: false, victoryInBuy: false, corsairDone: false,
      bivouac: 0, trinket: 0, doubled: false, enchanted: false, endow: false }; // Iron Crown
  }

  // ---- randomness ----
  rand(n) { return this.rng ? Math.floor(this.rng() * n) : crypto.randomInt(n); }
  shuffleArr(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = this.rand(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // ---- helpers ----
  defOf(p, name) { return name === 'Estate' && p && p.inherited ? CARDS[p.inherited] : CARDS[name]; }
  isAction(p, name) { return isType(name, 'action') || (name === 'Estate' && !!p.inherited && p === this.cur); }
  typeOf(p, name, t) { return this.defOf(p, name).types.includes(t) || isType(name, t); }
  actionPiles() { return this.supplyPiles().filter((n) => isType(n, 'action')); }

  // ---- Supply piles (Iron Crown split piles and the Forts pile hold several cards under one head card) ----
  head(name) { return this.groupOf[name] || name; }
  // Every Supply pile, by its head card.
  supplyPiles() { return Object.keys(this.supply).filter((n) => !this.nonSupply.includes(n) && this.head(n) === n); }
  pileEmpty(h) { return (this.groups[h] || [h]).every((n) => !(this.supply[n] > 0)); }
  // The card you can take from a pile right now (top first), or null if it's empty.
  topOf(h) { return (this.groups[h] || [h]).find((n) => this.supply[n] > 0) || null; }
  // Only the top card of a split pile can be bought or gained.
  accessible(name) { return this.supply[name] > 0 && this.topOf(this.head(name)) === name; }
  // "Costs more": at least as much in both $ and debt, and more in one of them.
  costsMore(a, b) {
    const ca = this.costOf(a), cb = this.costOf(b), da = CARDS[a].debt || 0, db = CARDS[b].debt || 0;
    return ca >= cb && da >= db && (ca > cb || da > db);
  }
  landmarks() { return this.extras.filter((e) => CARDS[e].kind === 'landmark'); }
  async landmarkHook(hook, ...args) { for (const l of this.landmarks()) if (CARDS[l][hook]) await CARDS[l][hook](this, ...args); }
  addPileVP(h, n) { this.pileVP[h] = (this.pileVP[h] || 0) + n; }
  takePileVP(p, h) {
    const n = this.pileVP[h] || 0;
    if (!n) return 0;
    this.pileVP[h] = 0; this.addVP(p, n);
    this.log(`${p.name} takes ${n} VP from the ${h} pile.`);
    return n;
  }
  takeLandmarkVP(p, lm, max = Infinity) {
    const n = Math.min(max, this.landmarkVP[lm] || 0);
    if (!n) return 0;
    this.landmarkVP[lm] -= n; this.addVP(p, n);
    this.log(`${p.name} takes ${n} VP from ${lm}.`);
    return n;
  }
  // Every trash goes through here so "when you trash" effects (Rubble, Ruined Fort, Barrow) can fire. They are
  // queued and resolved by flushTrash() once the current card or buy is done, since trashing itself is synchronous.
  trashCards(p, names) {
    this.trash.push(...names);
    for (const n of names) if (CARDS[n].onTrash || this.landmarks().some((l) => CARDS[l].onAnyTrash)) this.trashQ.push({ p, name: n });
  }
  async flushTrash() {
    while (this.trashQ.length) {
      const { p, name } = this.trashQ.shift();
      if (CARDS[name].onTrash) await CARDS[name].onTrash(this, p);
      await this.landmarkHook('onAnyTrash', p, name);
    }
  }
  // Moving from the Action phase to the Buy phase (Amphitheater triggers here).
  async enterBuy(p) {
    if (this.phase === 'buy') return;
    this.phase = 'buy';
    await this.landmarkHook('onEnterBuy', p);
  }

  // Current cost of a card, after reductions (Stone Pit, Hawker, Toll Ogre, −$2 token).
  costOf(name, p = this.cur, forBuy = false) {
    const d = CARDS[name];
    let c = d.cost;
    if (p && this.state === 'playing' && p === this.cur) {
      if (isType(name, 'action')) c -= 2 * p.turn.quarry;
      if (name === 'Hawker' && (this.phase === 'buy' || forBuy)) c -= 2 * p.inPlay.filter((x) => isType(x, 'action')).length;
      c -= p.inPlay.filter((x) => x === 'Toll Ogre').length;
      if (p.tokens.cost === this.head(name)) c -= 2;
    }
    return Math.max(0, c);
  }
  emptyPiles() { return this.supplyPiles().filter((h) => this.pileEmpty(h)).length; }

  changed() {
    if (this.training || this._pending || this.disposed) return;
    this._pending = true;
    setImmediate(() => gameCtx.run(this, () => { this._pending = false; for (const f of this.listeners) f(); }));
  }

  // The server deleted this game's room: stop every timer and async chain for good. bots.js and clock.js clear
  // their own timers through the dispose functions they return; stale awaits see the new gen and stop.
  dispose() {
    this.disposed = true;
    this.gen = (this.gen || 0) + 1;
    if (this.ready && this.ready.timer) clearTimeout(this.ready.timer);
    this.listeners.clear();
    this.resolvers.clear();
  }

  log(m) {
    if (this.training) return;
    this.logSeq = (this.logSeq || 0) + 1;
    this.logLines.push({ s: this.logSeq, m, t: Date.now() });
    if (this.logLines.length > 400) this.logLines.shift();
    if (this.fullLog.length < 50000) this.fullLog.push({ t: Date.now(), m });
    this.changed();
  }
  logSince(seq) { return this.logLines.filter((l) => l.s > seq).map((l) => ({ t: l.t, m: l.m })); }

  // The whole game as plain text: setup, every log line with its time, and the final scores.
  exportLog() {
    const pad = (n) => String(n).padStart(2, '0');
    const time = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
    const start = this.startedAt || (this.fullLog[0] && this.fullLog[0].t) || Date.now();
    const d = new Date(start);
    const out = [
      'Holdfast game log',
      `Started: ${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${time(start)}`,
      `Status: ${this.state === 'over' ? 'finished' : this.state === 'playing' ? 'in progress' : 'not started'}`,
      `Players (turn order): ${this.players.map((p) => p.name + (p.bot ? ' [bot]' : '')).join(' → ')}`,
    ];
    if (this.kingdom && this.kingdom.length) out.push(`Kingdom: ${this.kingdom.join(', ')}`);
    if (this.extras && this.extras.length) out.push(`Events/Landmarks: ${this.extras.join(', ')}`);
    if (this.supply && this.supply.Colony !== undefined) out.push('Platinum and Colony: yes');
    out.push('', '---- Log ----');
    for (const l of this.fullLog) out.push(`[${time(l.t)}] ${l.m}`);
    if (this.results) {
      out.push('', '---- Final scores ----');
      for (const r of this.results) {
        out.push(`${r.winner ? '* ' : '  '}${r.name}${r.bot ? ' [bot]' : ''}: ${r.vp} VP in ${r.turns} turns${r.winner ? ' (winner)' : ''}`);
        if (r.strategy) out.push(`    strategy: ${r.strategy}`);
      }
    }
    return out.join('\n') + '\n';
  }
  get cur() { return this.players[this.current]; }
  byToken(t) { return this.players.find((p) => p.token === t); }

  addPlayer(name) {
    const p = { id: crypto.randomUUID(), token: crypto.randomBytes(16).toString('hex'), name, connections: 0 };
    this.resetPlayer(p);
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    this.changed();
    return p;
  }

  // Computer players. Their strategies are chosen when the game starts (see bots.js); the first bot at the
  // table plays the library's best strategy for the kingdom and the others explore variations of it.
  addBot() {
    const used = new Set(this.players.map((q) => q.name));
    const name = BOT_NAMES.find((n) => !used.has(n)) || `Bot ${this.players.length + 1}`;
    const p = this.addPlayer(name);
    p.bot = true;
    this.changed();
    return p;
  }
  // Which bot plays the best strategy is picked at random when the game starts (bots.js) and kept secret:
  // views only say "bot"; the game-over results reveal it.
  botStyle(p) { return !p.bot ? null : p.kicked ? 'takeover' : p.id === this.bestBotId ? 'best' : 'explore'; }

  removePlayer(p) {
    this.players = this.players.filter((q) => q !== p);
    if (this.hostId === p.id) { const h = this.players.find((q) => !q.bot) || this.players[0]; this.hostId = h ? h.id : null; }
    this.changed();
  }

  // The host removes a player. In the lobby (or after the game) they simply leave; during a game a bot takes over
  // their seat so the game can continue. Either way their link stops working (they can rejoin from the lobby).
  kick(id) {
    const p = this.players.find((q) => q.id === id);
    if (!p) return;
    if (this.state !== 'playing') { this.log(`${p.name} was removed by the host.`); return this.removePlayer(p); }
    if (p.bot) return;
    p.token = crypto.randomBytes(16).toString('hex'); // their old link stops working
    p.bot = true;
    p.kicked = true;
    if (this.onBotTakeover) this.onBotTakeover(p);
    this.log(`${p.name} was removed by the host; a bot plays their seat for the rest of the game.`);
    const pr = p.prompt; // answer anything they were in the middle of
    if (pr) this.respond(p, pr.id, p.policy ? p.policy.answer(this, p, pr) : this.fallbackAnswer(p, pr));
    this.changed();
  }

  others(p) {
    const i = this.players.indexOf(p), n = this.players.length, out = [];
    for (let k = 1; k < n; k++) out.push(this.players[(i + k) % n]);
    return out;
  }
  rightOf(p) { const o = this.others(p); return o.length ? o[o.length - 1] : null; }

  // ---- money and cards ----
  coin(p, n) {
    if (n > 0 && p.minusCoin) { n--; p.minusCoin = false; this.log(`${p.name}'s −$1 token takes $1.`); }
    p.coins += n;
  }
  topCard(p) {
    this.tainted = true; // reveals hidden information: can't be undone
    if (!p.deck.length) {
      if (!p.discard.length) return null;
      p.deck = this.shuffleArr(p.discard);
      p.discard = [];
      this.log(`${p.name} shuffles.`);
    }
    return p.deck.pop();
  }
  peek(p) { const c = this.topCard(p); if (c) p.deck.push(c); return c; }
  draw(p, n) {
    if (n > 0 && p.minusCard) { n--; p.minusCard = false; this.log(`${p.name}'s −1 Card token makes them draw one fewer.`); }
    const out = [];
    for (let i = 0; i < n; i++) { const c = this.topCard(p); if (!c) break; p.hand.push(c); out.push(c); }
    this.changed();
    return out;
  }
  async gain(p, name, to = 'discard', verb = 'gains') {
    if (!this.accessible(name)) return false; // (only the top card of a split pile can be gained)
    this.supply[name]--;
    const d = CARDS[name];
    if (d.gainTo && to !== 'setAside') to = d.gainTo; // Country House (Villa) goes to your hand
    if (to === 'setAside') p.setAside.push([name]); // Harbor Chain (Blockade): set aside on its own
    else p[to].push(name);
    if (p === this.cur) {
      p.turn.gains++; p.turn.gained.push(name);
      if (this.phase === 'buy' && isType(name, 'victory')) p.turn.victoryInBuy = true; // for Pay Chest (Treasury)
    }
    this.log(`${p.name} ${verb} ${name}${to === 'deck' ? ' onto their deck' : to === 'hand' ? ' to their hand' : ''}.`);
    if (d.onGain) await d.onGain(this, p);
    if (p === this.cur && p.turn.collection && isType(name, 'action')) this.addVP(p, p.turn.collection);
    // Iron Crown: Gardener (Groundskeeper) in play, then Landmarks that care about gains.
    if (p === this.cur) for (const c of [...p.inPlay]) if (CARDS[c].onGainInPlay) await CARDS[c].onGainInPlay(this, p, name);
    await this.landmarkHook('onAnyGain', p, name);
    // Reactions to gaining: Beacon Tower (trash it / put on deck), then Diadem/Market Day (put on deck).
    let where = to;
    const here = () => (where === 'setAside' ? (p.setAside.at(-1) || [])[0] === name : p[where] && p[where].lastIndexOf(name) >= 0);
    const takeBack = () => { if (where === 'setAside') p.setAside.pop(); else p[where].splice(p[where].lastIndexOf(name), 1); };
    const tower = p.hand.find((c) => CARDS[c].onGainReaction);
    if (tower && here()) {
      const opts = ['Keep it', `Trash ${name}`];
      if (where !== 'deck') opts.push(`Put ${name} onto your deck`);
      const i = await this.askChoice(p, `You gained ${name}. Reveal ${tower}?`, opts);
      if (i > 0) {
        takeBack();
        if (i === 1) { this.trashCards(p, [name]); this.log(`${p.name} reveals ${tower} and trashes ${name}.`); where = null; }
        else { p.deck.push(name); where = 'deck'; this.log(`${p.name} reveals ${tower} and puts ${name} onto their deck.`); }
      }
    }
    if (where && where !== 'setAside' && p === this.cur && (p.turn.tiara || p.turn.fair) && where !== 'deck' && here() &&
        await this.askYesNo(p, `Put the ${name} you gained onto your deck?`)) {
      takeBack();
      p.deck.push(name);
      this.log(`${p.name} puts ${name} onto their deck.`);
    }
    // Mimic (Duplicate) on the Tavern mat: gain another copy of a card costing up to $6.
    for (let k = p.tavern.filter((c) => this.defOf(p, c).reserve === 'gain').length; k > 0; k--) {
      if (!(this.supply[name] > 0) || CARDS[name].debt || this.costOf(name) > 6) break;
      const mimic = p.tavern.find((c) => this.defOf(p, c).reserve === 'gain');
      if (!(await this.askYesNo(p, `Call ${mimic} from your Tavern to gain another ${name}?`))) break;
      this.moveFromTavern(p, mimic);
      await this.gain(p, name);
    }
    await this.tidewaterGainTriggers(p, name, where, here, takeBack);
    return true;
  }
  // Tidewater reactions to a gain.
  async tidewaterGainTriggers(p, name, where, here, takeBack) {
    // Deckhand (Sailor): once per Deckhand this turn, you may play a Duration card you gain.
    if (where && p === this.cur && p.turn.sailor > 0 && isType(name, 'duration') && here() &&
        await this.askYesNo(p, `Deckhand: play the ${name} you just gained?`)) {
      p.turn.sailor--;
      takeBack();
      p.inPlay.push(name);
      this.log(`${p.name} plays ${name} (Deckhand).`);
      await this.playFromAnywhere(p, name);
    }
    // Harbor Chain (Blockade): another player gaining a copy of the set-aside card on their turn gains a Curse.
    if (p === this.cur && name !== 'Curse') {
      for (const l of this.lingering) {
        if (l.kind !== 'blockade' || l.owner === p.id || l.card !== name || !l.targets.includes(p.id)) continue;
        const owner = this.players.find((q) => q.id === l.owner);
        this.log(`${owner.name}'s Harbor Chain: ${p.name} gains a Curse.`);
        await this.gain(p, 'Curse');
      }
    }
    // Parrot (Monkey): until your next turn, when the player to your right gains a card, +1 Card.
    const n = this.players.length, i = this.players.indexOf(p);
    if (n > 1 && i >= 0) {
      const left = this.players[(i + 1) % n]; // the player whose right-hand neighbour is p
      const monkeys = [...left.pendingNext, ...left.nextTurn].filter((c) => c === 'Parrot').length;
      if (monkeys && left !== p) { this.log(`${left.name}'s Parrot: ${left.name} draws ${monkeys}.`); this.draw(left, monkeys); }
    }
    // Buccaneer (Pirate): when any player gains a Treasure, you may play this from your hand.
    if (isType(name, 'treasure')) {
      for (const o of this.players) {
        while (o.hand.includes('Buccaneer') && await this.askYesNo(o, `${p.name} gained ${name}. Play Buccaneer from your hand?`)) {
          o.hand.splice(o.hand.indexOf('Buccaneer'), 1);
          o.inPlay.push('Buccaneer');
          this.log(`${o.name} plays Buccaneer.`);
          await this.resolve(o, 'Buccaneer');
        }
      }
    }
  }
  addVP(p, n) { if (n) { p.vpTokens += n; this.changed(); } }
  removeIdx(p, idxs, from = 'hand') {
    const arr = p[from];
    const names = idxs.map((i) => arr[i]);
    [...idxs].sort((a, b) => b - a).forEach((i) => arr.splice(i, 1));
    this.changed();
    return names;
  }
  trashIdx(p, idxs, from = 'hand') { const n = this.removeIdx(p, idxs, from); this.trashCards(p, n); return n; }
  discardIdx(p, idxs) { const n = this.removeIdx(p, idxs); p.discard.push(...n); return n; }
  removeFromPlay(p, name) {
    const i = p.inPlay.lastIndexOf(name);
    if (i < 0) return false;
    p.inPlay.splice(i, 1);
    return true;
  }

  // Resolve a card's effect (used for normal plays and for Encore-style repeats).
  async resolve(p, name) {
    const d = this.defOf(p, name);
    // Tokens you've put on this card's Supply pile give their bonus first.
    if (name !== 'Estate') {
      const h = this.head(name);
      if (p.tokens.card === h) this.draw(p, 1);
      if (p.tokens.action === h) p.actions++;
      if (p.tokens.buy === h) p.buys++;
      if (p.tokens.coin === h) this.coin(p, 1);
    }
    // Legend (Champion): +1 Action whenever you play an Action.
    if (d.types.includes('action') && p === this.cur) p.actions += p.permanent.filter((c) => c === 'Legend').length;
    // Spellweaver (Enchantress): the first Action each other player plays on their turn just gives +1 Card +1 Action.
    if (d.types.includes('action') && p === this.cur && !p.turn.enchanted) {
      p.turn.enchanted = true;
      const l = this.lingering.find((x) => x.kind === 'enchant' && x.owner !== p.id && x.targets.includes(p.id));
      if (l) {
        this.log(`${(this.players.find((q) => q.id === l.owner) || {}).name}'s Spellweaver: ${name} just gives ${p.name} +1 Card and +1 Action.`);
        this.draw(p, 1); p.actions++;
        return;
      }
    }
    const result = d.play ? await d.play(this, p) : undefined;
    if (d.types.includes('duration') && result !== 'discard') {
      if (d.permanent) p.permanent.push(name);
      else if (p === this.cur) p.pendingNext.push(name);
      else p.nextTurn.push(name); // played on someone else's turn: it works at the start of your next turn
    }
    await this.flushTrash();
  }
  // A Reserve card goes to the Tavern mat once it has been played.
  afterPlayed(p, name) {
    if (!this.defOf(p, name).types.includes('reserve')) return;
    if (!this.removeFromPlay(p, name)) return;
    p.tavern.push(name);
    this.log(`${p.name} puts ${name} on their Tavern mat.`);
  }
  moveFromTavern(p, name) {
    const i = p.tavern.indexOf(name);
    if (i < 0) return false;
    p.tavern.splice(i, 1);
    p.inPlay.push(name);
    if (p !== this.cur) p.calledOffTurn.push(name);
    this.log(`${p.name} calls ${name}.`);
    return true;
  }
  // Play a card that is already in play (e.g. from Scrying Orb) without using an Action.
  async playFromAnywhere(p, name) {
    if (isType(name, 'treasure')) return this.treasureEffect(p, name);
    await this.resolve(p, name);
    this.afterPlayed(p, name);
  }
  async putBackInOrder(p, cards, label) {
    const left = [...cards], order = [];
    while (left.length > 1 && new Set(left).size > 1) {
      const i = await this.askChoice(p, `${label}: which card should go on top of your deck${order.length ? ' next' : ''}?`, left);
      order.push(...left.splice(i, 1));
    }
    order.push(...left);
    for (const c of [...order].reverse()) p.deck.push(c);
  }
  async playMultiple(p, times, label, after) {
    const s = await this.askHand(p, { msg: `${label}: choose an Action to play ${times === 2 ? 'twice' : times + ' times'}.`, min: 0, max: 1, filter: (c) => this.isAction(p, c), label: 'Play it' });
    if (!s.length) return null;
    const [n] = this.removeIdx(p, s);
    p.inPlay.push(n);
    this.log(`${p.name} plays ${n} ${times === 2 ? 'twice' : times + ' times'}.`);
    for (let i = 0; i < times; i++) await this.resolve(p, n);
    this.afterPlayed(p, n);
    return n;
  }
  async treasureEffect(p, name) {
    this.coin(p, CARDS[name].coin || 0);
    if (CARDS[name].play) await CARDS[name].play(this, p);
    if (CARDS[name].types.includes('duration')) (p === this.cur ? p.pendingNext : p.nextTurn).push(name); // Sextant (Astrolabe)
    this.afterPlayed(p, name);
    this.corsairCheck(p, [name]);
    await this.flushTrash();
  }
  // Privateer (Corsair): while another player's Privateer is active, you trash the first Silver or Gold you play each turn
  // (it still gives its $).
  corsairCheck(p, played) {
    if (p.turn.corsairDone) return;
    const c = played.find((n) => n === 'Silver' || n === 'Gold');
    if (!c) return;
    const l = this.lingering.find((x) => x.kind === 'corsair' && x.owner !== p.id && x.targets.includes(p.id));
    if (!l) return;
    p.turn.corsairDone = true;
    if (this.removeFromPlay(p, c)) { this.trashCards(p, [c]); this.log(`${p.name} trashes the ${c} they played (Privateer).`); }
  }
  async callReserve(p, name, info) {
    if (!this.moveFromTavern(p, name)) return;
    await this.defOf(p, name).call(this, p, info);
  }
  async reserveTrigger(p, when, info) {
    for (const name of [...new Set(p.tavern)]) {
      const d = this.defOf(p, name);
      if (d.reserve !== when) continue;
      for (let k = p.tavern.filter((c) => c === name).length; k > 0; k--) {
        if (d.canCall && !d.canCall(this, p, info)) break;
        const msg = typeof d.callPrompt === 'function' ? d.callPrompt(info) : d.callPrompt;
        if (!(await this.askYesNo(p, msg))) break;
        await this.callReserve(p, name, info);
      }
    }
  }
  async moveToken(p, kind, { msg, filter } = {}) {
    const piles = this.actionPiles().filter((n) => !filter || filter(n));
    if (!piles.length) return;
    const pile = await this.askSupply(p, { msg: msg || `Move your ${TOKEN_NAMES[kind]} token to an Action Supply pile.`, maxCost: 99, maxDebt: 99, includeEmpty: true, filter: (n) => piles.includes(n) });
    if (!pile) return;
    p.tokens[kind] = pile;
    this.log(`${p.name} moves their ${TOKEN_NAMES[kind]} token to ${pile}.`);
  }

  // Attacks: reactions first (Escort may be played, Palisade blocks), Legend makes you immune.
  // Returns the players actually affected.
  async attack(p, fn) {
    this.tainted = true; // affects other players: can't be undone
    const hit = [];
    for (const o of this.others(p)) {
      for (let i; (i = o.hand.findIndex((c) => CARDS[c].onAttackPlay)) >= 0;) {
        const c = o.hand[i];
        if (!(await this.askYesNo(o, `${p.name} played an Attack. Play ${c} from your hand first?`))) break;
        o.hand.splice(i, 1);
        o.inPlay.push(c);
        this.log(`${o.name} plays ${c} in response.`);
        await this.resolve(o, c);
      }
      if (o.permanent.includes('Legend')) { this.log(`${o.name}'s Legend protects them.`); continue; }
      if ([...o.nextTurn, ...o.pendingNext].includes('Signal Fire')) { this.log(`${o.name}'s Signal Fire protects them.`); continue; }
      if (o.hand.some((c) => CARDS[c].blocksAttack)) {
        const yes = await this.askYesNo(o, `${p.name} played an Attack. Reveal Palisade to be unaffected?`);
        if (yes) { this.log(`${o.name} reveals Palisade and is unaffected.`); continue; }
      }
      hit.push(o);
    }
    for (const o of hit) await fn(o);
    return hit;
  }

  // ---- prompts ----
  ask(p, prompt) {
    if (p.policy) {
      // Bot player: answer synchronously (training mode / bot seats).
      prompt.id = ++this.seq;
      const v = this.validate(p, prompt, p.policy.answer(this, p, prompt));
      return Promise.resolve(v !== undefined ? v : this.fallbackAnswer(p, prompt));
    }
    const gen = this.gen, ctx = this.ctx;
    return new Promise((res) => {
      prompt.id = ++this.seq;
      p.prompt = prompt;
      // A taken-back card's pending choices are dropped and never resume.
      this.resolvers.set(p.id, (v) => { if (gen === this.gen && !(ctx && ctx.cancelled)) res(v); });
      this.changed();
    });
  }
  askHand(p, { msg, min = 0, max = 1, filter, label = 'Confirm', distinct = false, from = 'hand' }) {
    const arr = p[from];
    const allowed = arr.map((c, i) => i).filter((i) => !filter || filter(arr[i]));
    const room = distinct ? new Set(allowed.map((i) => arr[i])).size : allowed.length;
    max = Math.min(max, room);
    min = Math.min(min, max);
    if (max === 0) return Promise.resolve([]);
    return this.ask(p, { type: 'hand', from, msg, min, max, allowed, label, distinct });
  }
  askInPlay(p, opts) { return this.askHand(p, { ...opts, from: 'inPlay' }); }
  askSupply(p, { msg, maxCost = 99, exactCost = null, maxDebt = 0, filter, optional = false, includeEmpty = false }) {
    const gainer = this.cur;
    // Gaining: only the top card of each pile. Choosing a pile (includeEmpty): the pile's head card.
    const allowed = Object.keys(this.supply).filter((n) => !this.nonSupply.includes(n) && (includeEmpty ? this.head(n) === n : this.accessible(n)) &&
      (exactCost === null ? this.costOf(n, gainer) <= maxCost : this.costOf(n, gainer) === exactCost && !CARDS[n].debt) &&
      (CARDS[n].debt || 0) <= maxDebt && (!filter || filter(n)));
    if (!allowed.length) return Promise.resolve(null);
    return this.ask(p, { type: 'supply', msg, allowed, optional });
  }
  askYesNo(p, msg) { return this.ask(p, { type: 'yesno', msg }); }
  askChoice(p, msg, options) { return this.ask(p, { type: 'choice', msg, options }); }

  // Returns the cleaned-up answer, or undefined if it isn't a legal answer to the prompt.
  validate(p, pr, value) {
    if (pr.type === 'hand') {
      if (!Array.isArray(value)) return undefined;
      const arr = p[pr.from || 'hand'];
      value = [...new Set(value.map(Number))];
      if (value.length < pr.min || value.length > pr.max || !value.every((i) => pr.allowed.includes(i))) return undefined;
      if (pr.distinct && new Set(value.map((i) => arr[i])).size !== value.length) return undefined;
      return value;
    }
    if (pr.type === 'supply') {
      if (value === null) return pr.optional ? null : undefined;
      return pr.allowed.includes(value) ? value : undefined;
    }
    if (pr.type === 'choice') {
      value = Number(value);
      return Number.isInteger(value) && value >= 0 && value < pr.options.length ? value : undefined;
    }
    return !!value;
  }
  fallbackAnswer(p, pr) {
    if (pr.type === 'hand') {
      const arr = p[pr.from || 'hand'], out = [], seen = new Set();
      for (const i of pr.allowed) { if (out.length >= pr.min) break; if (pr.distinct && seen.has(arr[i])) continue; seen.add(arr[i]); out.push(i); }
      return out;
    }
    if (pr.type === 'supply') return pr.optional ? null : pr.allowed[0];
    if (pr.type === 'choice') return 0;
    return false;
  }
  respond(p, id, value) {
    const pr = p.prompt;
    if (!pr || pr.id !== id) return;
    value = this.validate(p, pr, value);
    if (value === undefined) return;
    const res = this.resolvers.get(p.id);
    this.resolvers.delete(p.id);
    p.prompt = null;
    this.changed();
    if (res) res(value);
  }

  // ---- game flow ----
  async startGame() {
    const sets = this.options.sets = normSets(this.options.sets);
    let kingdom = [...new Set(this.kingdom.filter((k) => KINGDOM.includes(k) && sets.includes(setOf(k))))];
    if (!kingdom.length) kingdom = randomKingdom(sets);
    const extras = [...new Set(this.extras.filter((k) => EXTRAS.includes(k) && sets.includes(setOf(k))))];
    this.reset();
    this.kingdom = kingdom.sort(byCost);
    this.extras = extras.sort(byCost);
    const n = this.players.length;
    const vc = n <= 2 ? 8 : 12;
    const prov = n <= 2 ? 8 : n <= 4 ? 12 : n === 5 ? 15 : 18;
    this.supply = { Copper: 60 - 7 * n, Silver: 40, Gold: 30, Estate: vc, Duchy: vc, Province: prov, Curse: Math.max(10, 10 * (n - 1)) };
    const pc = this.options.platColony;
    const usePC = pc === 'always' || (pc === 'auto' && setOf(this.kingdom[this.rand(this.kingdom.length)]) === 'gilded');
    if (usePC) { this.supply.Platinum = 12; this.supply.Colony = vc; }
    // With Quack (Charlatan) in the game, Curses are also Treasures worth $1.
    this.curseTreasure = this.kingdom.includes('Quack');
    curseTreasureDefault = this.curseTreasure; // see gameCtx above
    for (const k of this.kingdom) {
      const d = CARDS[k];
      if (d.pile) { // Iron Crown split piles and the Forts pile: several cards under one head, top first
        const sizes = d.pileCounts(n);
        this.groups[k] = [...d.pile];
        for (const m of d.pile) { this.supply[m] = sizes[m]; this.groupOf[m] = k; }
      } else this.supply[k] = isType(k, 'victory') ? vc : d.pileSize || 10;
    }
    // Traveller upgrades live in their own (non-Supply) piles.
    for (const k of this.kingdom) {
      for (let u = CARDS[k].upgrade; u; u = CARDS[u].upgrade) {
        if (!(u in this.supply)) { this.supply[u] = 5; this.nonSupply.push(u); }
      }
    }
    for (const p of this.players) {
      p.deck = this.shuffleArr([...Array(7).fill('Copper'), ...Array(3).fill('Estate')]);
      this.draw(p, 5);
    }
    this.state = 'playing';
    this.startedAt = Date.now();
    if (this.training) this.current = this.rand(n); // training keeps seats fixed (match.js swaps them itself)
    else { this.shuffleArr(this.players); this.current = 0; } // live games: a fresh random turn order every game
    this.log(`Game started. Turn order: ${this.players.map((p) => p.name).join(' → ')}.`);
    if (this.supply.Colony) this.log('Platinum and Colony are in this game.');
    if (this.curseTreasure) this.log('Quack is in this game: Curses are also Treasures worth $1.');
    // Iron Crown setup: VP on Landmarks and piles, Levy's debt, Monolith's pile.
    for (const e of [...this.extras, ...this.kingdom]) if (CARDS[e].setup) CARDS[e].setup(this);
    this.tainted = false;
    if (this.onStart) await this.onStart(this); // live games: give bot seats their strategies
    const readMs = this.training ? 0 : (this.options.readMin || 0) * 60000;
    if (readMs > 0 && this.players.some((p) => !p.bot)) {
      // Reading time: everyone can study the board; play starts when every human is ready, or when time is up.
      this.ready = { until: Date.now() + readMs, ids: [], timer: null };
      this.armReadyTimer(readMs);
      this.log(`📖 Reading time: up to ${this.options.readMin} minute${this.options.readMin > 1 ? 's' : ''} to study the board. Play starts when everyone clicks Ready.`);
      this.changed();
      return;
    }
    await this.startTurn();
  }
  armReadyTimer(ms) {
    const gen = this.gen;
    clearTimeout(this.ready.timer);
    this.ready.timer = setTimeout(() => { if (this.gen === gen && this.ready && !this.paused) { this.log('Reading time is over.'); this.beginPlay(); } }, ms);
  }
  // Host pause: freezes everything (moves, choices, Ready, bots, the turn clock and the reading-time countdown).
  setPaused(on, by) {
    if (on === !!this.paused) return;
    if (on && this.clockCharge) this.clockCharge(); // bill the clock up to this exact moment
    this.paused = on;
    if (this.ready) {
      if (on) { this.ready.left = Math.max(0, this.ready.until - Date.now()); clearTimeout(this.ready.timer); }
      else { this.ready.until = Date.now() + this.ready.left; this.armReadyTimer(this.ready.left); }
    }
    this.log(on ? `⏸ ${by.name} paused the game.` : `▶ ${by.name} resumed the game.`);
    this.changed();
  }
  async beginPlay() {
    if (!this.ready) return;
    clearTimeout(this.ready.timer);
    this.ready = null;
    this.log('All set — the game begins!');
    this.busy = true;
    try { await this.startTurn(); } finally { this.busy = false; this.changed(); }
  }
  async setReady(p, on) {
    if (!this.ready || p.bot) return;
    const ids = this.ready.ids.filter((id) => id !== p.id);
    if (on) ids.push(p.id);
    if (on !== this.ready.ids.includes(p.id)) this.log(`${p.name} is ${on ? 'ready' : 'no longer ready'}.`);
    this.ready.ids = ids;
    const humans = this.players.filter((q) => !q.bot);
    if (humans.every((q) => ids.includes(q.id))) return this.beginPlay();
    this.changed();
  }

  async startTurn() {
    const p = this.cur;
    p.actions = 1; p.buys = 1; p.coins = 0; p.turns++;
    p.turn = this.freshTurn();
    if (this.extraTurnNoBuy) { p.turn.noBuy = true; this.extraTurnNoBuy = false; }
    this.undoStack = [];
    this.phase = 'action';
    this.log(`— ${p.name}'s turn ${p.turns}${p.turn.noBuy ? ' (extra turn: no buying cards)' : ''} —`);
    // "Until your next turn" effects from your Eerie Forest / Bog Witch end now.
    this.lingering = this.lingering.filter((l) => l.owner !== p.id);
    for (const n of p.permanent) {
      const d = CARDS[n];
      if (d.eachTurn) { this.log(`${p.name}'s ${n} takes effect.`); await d.eachTurn(this, p); }
    }
    const durations = p.nextTurn;
    p.nextTurn = [];
    for (const n of durations) {
      this.log(`${p.name}'s ${n} takes effect.`);
      await this.defOf(p, n).next(this, p);
    }
    // Cards like Bailiff (Clerk) may be played from hand at the start of your turn.
    for (let i; (i = p.hand.findIndex((c) => CARDS[c].startOfTurn)) >= 0;) {
      const name = p.hand[i];
      if (!(await this.askYesNo(p, `Play ${name} now? (start of turn; it doesn't use an Action)`))) break;
      p.hand.splice(p.hand.indexOf(name), 1);
      p.inPlay.push(name);
      this.log(`${p.name} plays ${name} at the start of their turn.`);
      await this.resolve(p, name);
      this.afterPlayed(p, name);
    }
    await this.reserveTrigger(p, 'start');
    await this.flushTrash();
    await this.autoPhase();
  }
  async autoPhase() {
    const p = this.cur;
    if (this.phase === 'action' && (p.actions <= 0 || !p.hand.some((c) => this.isAction(p, c)))) await this.enterBuy(p);
  }

  snapshot() {
    return structuredClone({
      players: this.players.map((q) => Object.fromEntries(PLAYER_KEYS.map((k) => [k, q[k]]))),
      supply: this.supply, trash: this.trash, phase: this.phase, lingering: this.lingering, setAsideFromSupply: this.setAsideFromSupply,
      pileVP: this.pileVP, pileDebt: this.pileDebt, landmarkVP: this.landmarkVP, highPass: this.highPass,
    });
  }
  restore(s) {
    this.players.forEach((q, i) => Object.assign(q, s.players[i]));
    this.supply = s.supply; this.trash = s.trash; this.phase = s.phase; this.lingering = s.lingering; this.setAsideFromSupply = s.setAsideFromSupply;
    this.pileVP = s.pileVP; this.pileDebt = s.pileDebt; this.landmarkVP = s.landmarkVP; this.highPass = s.highPass;
  }

  async act(p, a) {
    if (a.type === 'pause') { if (p.id === this.hostId && this.state === 'playing') this.setPaused(!!a.on, p); return; }
    if (this.paused && this.state === 'playing' && !['kick', 'abort', 'makeHost'].includes(a.type)) return; // paused: nothing else happens
    if (a.type === 'makeHost') { // hand every host power to another human player
      const q = this.players.find((x) => x.id === a.id);
      if (p.id === this.hostId && q && q !== p && !q.bot) { this.hostId = q.id; this.log(`👑 ${p.name} made ${q.name} the host.`); this.changed(); }
      return;
    }
    if (a.type === 'respond') return this.respond(p, a.id, a.value);
    if (a.type === 'cancel') return this.cancelPlay(p);
    if (a.type === 'kick') { if (p.id === this.hostId && a.id !== p.id) { this.kick(a.id); if (this.ready) this.setReady(p, this.ready.ids.includes(p.id)); } return; }
    if (this.state === 'playing' && this.ready && a.type !== 'abort') { // reading time: only Ready / not ready (and the host's Abort)
      if (a.type === 'ready') await this.setReady(p, !!a.on);
      return;
    }
    if (this.state === 'lobby') {
      if (a.type === 'leave') return this.removePlayer(p);
      if (p.id !== this.hostId) return;
      if (a.type === 'addBot' && this.players.length < 6) this.addBot();
      if (a.type === 'removeBot') { const b = this.players.find((q) => q.id === a.id && q.bot); if (b) this.removePlayer(b); }
      if (a.type === 'setKingdom' && Array.isArray(a.kingdom)) { this.kingdom = a.kingdom.filter((k) => KINGDOM.includes(k)).sort(byCost); this.changed(); }
      if (a.type === 'setExtras' && Array.isArray(a.extras)) { this.extras = a.extras.filter((k) => EXTRAS.includes(k)).sort(byCost); this.changed(); }
      if (a.type === 'randomKingdom') { this.kingdom = randomKingdom(this.options.sets); this.extras = randomExtras(this.options.sets); this.changed(); }
      if (a.type === 'setOptions' && a.options) {
        if ('undo' in a.options) this.options.undo = !!a.options.undo;
        if ('readMin' in a.options && Number.isFinite(Number(a.options.readMin))) this.options.readMin = Math.min(30, Math.max(0, Math.round(Number(a.options.readMin))));
        if (a.options.timer && typeof a.options.timer === 'object') { // turn timer (clock.js)
          const t = a.options.timer, cur = this.options.timer;
          const num = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
          this.options.timer = { on: 'on' in t ? !!t.on : cur.on, turnSec: 'turnSec' in t ? num(t.turnSec, 10, 600, cur.turnSec) : cur.turnSec,
            bankMin: 'bankMin' in t ? num(t.bankMin, 0, 120, cur.bankMin) : cur.bankMin };
        }
        if (['auto', 'always', 'never'].includes(a.options.platColony)) this.options.platColony = a.options.platColony;
        if (Array.isArray(a.options.sets)) {
          const want = normSets(a.options.sets);
          const sets = SETS.map((s) => s.id).filter((id) => want.includes(id));
          if (sets.length) {
            const added = sets.filter((s) => !this.options.sets.includes(s));
            this.options.sets = sets;
            this.kingdom = this.kingdom.filter((k) => sets.includes(setOf(k)));
            this.extras = this.extras.filter((k) => sets.includes(setOf(k)));
            if (added.length) { this.kingdom = randomKingdom(sets); this.extras = randomExtras(sets); }
            else if (this.kingdom.length < 10) {
              const pool = shuffle(KINGDOM.filter((k) => sets.includes(setOf(k)) && !this.kingdom.includes(k)));
              this.kingdom = [...this.kingdom, ...pool.slice(0, 10 - this.kingdom.length)].sort(byCost);
            }
          }
        }
        this.changed();
      }
      if (a.type === 'start' && this.kingdom.length) await this.startGame();
      return;
    }
    if ((a.type === 'abort' && this.state === 'playing' && p.id === this.hostId) || (a.type === 'newGame' && this.state === 'over' && p.id === this.hostId)) {
      this.state = 'lobby';
      this.reset();
      this.changed();
      return;
    }
    if (this.state !== 'playing' || p !== this.cur || this.busy) return;
    const gen = this.gen;
    if (a.type === 'undo') {
      const last = this.options.undo && this.undoStack.pop();
      if (last) { this.restore(last); this.log(`${p.name} undoes their last move.`); }
      return;
    }
    const undoable = ['play', 'playAll', 'buy', 'endActions', 'payDebt'].includes(a.type);
    const snap = !this.training && ((this.options.undo && undoable) || a.type === 'play' || a.type === 'buy') ? this.snapshot() : null;
    const ctx = this.ctx = { snap, player: p, cancelled: false, name: a.type === 'buy' ? a.name : p.hand[Number(a.index)] };
    this.tainted = false;
    this.busy = true;
    try {
      if (a.type === 'play') await this.playCard(p, Number(a.index));
      else if (a.type === 'playAll') await this.playAllTreasures(p);
      else if (a.type === 'buy') await this.buy(p, a.name);
      else if (a.type === 'payDebt') this.payDebt(p);
      else if (a.type === 'endActions') { if (this.phase === 'action') await this.enterBuy(p); }
      else if (a.type === 'endTurn') await this.endTurn(p);
      if (gen === this.gen && !ctx.cancelled) await this.flushTrash();
    } catch (e) {
      console.error(e);
    } finally {
      if (this.ctx === ctx) this.ctx = null;
      if (gen === this.gen && !ctx.cancelled) {
        this.busy = false;
        if (this.tainted || a.type === 'endTurn') this.undoStack = [];
        else if (snap && this.options.undo && undoable && this.state === 'playing' && JSON.stringify(snap) !== JSON.stringify(this.snapshot())) this.undoStack.push(snap);
      }
      this.changed();
    }
  }

  // Take back a card (or Event) still waiting on its player's own choice,
  // as long as it hasn't drawn/revealed cards or affected another player.
  canCancel(p) {
    const ctx = this.ctx;
    return !!(ctx && ctx.snap && ctx.player === p && this.busy && !this.tainted && p.prompt &&
      !this.players.some((q) => q !== p && q.prompt));
  }
  cancelPlay(p) {
    if (!this.canCancel(p)) return;
    const ctx = this.ctx;
    ctx.cancelled = true;
    this.ctx = null;
    p.prompt = null;
    this.resolvers.delete(p.id);
    this.restore(ctx.snap);
    this.busy = false;
    this.tainted = false;
    this.log(`${p.name} takes back ${ctx.name || 'their card'}.`);
  }

  async playCard(p, i) {
    const name = p.hand[i];
    if (!name) return;
    if (this.isAction(p, name) && this.phase === 'action') {
      if (p.actions < 1) return;
      p.actions--;
      p.hand.splice(i, 1);
      p.inPlay.push(name);
      this.log(`${p.name} plays ${name}${name === 'Estate' && p.inherited ? ` (as ${p.inherited})` : ''}.`);
      await this.resolve(p, name);
      this.afterPlayed(p, name);
      if (this.state !== 'playing') return;
      await this.reserveTrigger(p, 'afterAction', { name });
      await this.autoPhase();
    } else if (isType(name, 'treasure')) {
      if (p.turn.bought) return; // no Treasures after you've bought something
      if (this.phase === 'action') return; // finish your Action phase first (End actions / Play treasures)
      p.hand.splice(i, 1);
      p.inPlay.push(name);
      if (CARDS[name].play) this.log(`${p.name} plays ${name}.`);
      await this.treasureEffect(p, name);
    }
  }

  async playAllTreasures(p) {
    if (p.turn.bought) return;
    const plain = p.hand.filter((c) => isType(c, 'treasure') && !CARDS[c].play && !isType(c, 'reserve'));
    if (plain.length || p.hand.some((c) => isType(c, 'treasure'))) await this.enterBuy(p);
    if (p.turn.bought) return; // (in case Amphitheater changed anything)
    p.hand = p.hand.filter((c) => !plain.includes(c));
    p.inPlay.push(...plain);
    this.coin(p, plain.reduce((s, c) => s + CARDS[c].coin, 0));
    this.corsairCheck(p, plain);
    let i;
    while ((i = p.hand.findIndex((c) => isType(c, 'treasure'))) >= 0) await this.playCard(p, i);
    this.changed();
  }

  payDebt(p) {
    const pay = Math.min(p.coins, p.debt);
    if (!pay) return;
    p.coins -= pay; p.debt -= pay;
    this.log(`${p.name} pays off ${pay} debt.`);
  }

  canBuyNow(p, name) {
    const d = CARDS[name];
    if (!d || d.kind === 'landmark') return false;
    if (d.kind === 'event') {
      if (!this.extras.includes(name)) return false;
      if (d.oncePerTurn && p.turn.events[name]) return false;
      if (d.oncePerGame && p.inheritanceUsed) return false;
    } else {
      if (!this.accessible(name) || this.nonSupply.includes(name) || p.turn.noBuy) return false;
      if (d.canBuy && !d.canBuy(this, p)) return false;
    }
    return p.buys >= 1 && p.coins >= p.debt + this.costOf(name, p, true);
  }

  async buy(p, name) {
    if (!this.canBuyNow(p, name)) return;
    const d = CARDS[name];
    await this.enterBuy(p);
    if (!this.canBuyNow(p, name)) return;
    const cost = this.costOf(name, p, true);
    this.payDebt(p);
    p.coins -= cost;
    p.buys--;
    p.turn.bought = true;
    if (d.debt) p.debt += d.debt;
    if (d.kind === 'event') {
      p.turn.events[name] = true;
      this.log(`${p.name} buys ${name}.`);
      await d.buy(this, p);
      return;
    }
    p.turn.cardBuys++;
    // Levy (Tax): take the debt on the pile you bought from.
    const h = this.head(name);
    if (this.pileDebt[h]) { p.debt += this.pileDebt[h]; this.log(`${p.name} takes ${this.pileDebt[h]} debt from the ${h} pile.`); this.pileDebt[h] = 0; }
    await this.landmarkHook('onAnyBuy', p, name);
    await this.gain(p, name, 'discard', 'buys');
    if (d.onBuy) await d.onBuy(this, p);
    // Trinket (Charm): also gain a differently named card with the same cost.
    for (; p.turn.trinket > 0; p.turn.trinket--) {
      const c = await this.askSupply(p, { msg: `Trinket: you may also gain a card other than ${name} costing exactly $${cost}${d.debt ? ` and ${d.debt} debt` : ''}.`, maxCost: 99, maxDebt: 99, optional: true,
        filter: (n) => n !== name && this.costOf(n) === cost && (CARDS[n].debt || 0) === (d.debt || 0) });
      if (c) await this.gain(p, c);
    }
    if (isType(name, 'victory')) for (let i = 0; i < p.turn.hoard; i++) await this.gain(p, 'Gold');
    if (p.tokens.trash === h) {
      const s = await this.askHand(p, { msg: `Trashing token on ${name}: you may trash a card from your hand.`, min: 0, max: 1, label: 'Trash' });
      if (s.length) this.log(`${p.name} trashes ${this.trashIdx(p, s).join(', ')}.`);
    }
    // Lingering attacks from other players' Eerie Forest (Haunted Woods) and Bog Witch (Swamp Hag).
    for (const l of this.lingering) {
      if (l.owner === p.id || !l.targets.includes(p.id)) continue;
      const owner = this.players.find((q) => q.id === l.owner);
      if (l.kind === 'hag') { this.log(`${owner.name}'s Bog Witch curses ${p.name}.`); await this.gain(p, 'Curse'); }
      if (l.kind === 'woods' && p.hand.length) {
        this.log(`${owner.name}'s Eerie Forest makes ${p.name} put their hand onto their deck.`);
        const h = p.hand; p.hand = [];
        await this.putBackInOrder(p, h, 'Eerie Forest');
      }
    }
  }

  async endTurn(p) {
    await this.landmarkHook('onEndTurn', p); // Hot Springs (Baths)
    // Pay Chest (Treasury): at the end of your Buy phase, if you didn't gain a Victory card in it, you may put them onto your deck.
    const chests = p.inPlay.filter((c) => c === 'Pay Chest').length;
    let chestsBack = 0;
    if (chests && !p.turn.victoryInBuy &&
        await this.askYesNo(p, `Put ${chests > 1 ? `your ${chests} Pay Chests` : 'Pay Chest'} onto your deck?`)) {
      for (let k = 0; k < chests; k++) this.removeFromPlay(p, 'Pay Chest');
      chestsBack = chests;
      this.log(`${p.name} puts ${chests} Pay Chest(s) onto their deck.`);
    }
    // End of Buy phase: Vintner (Wine Merchant) can leave the Tavern if you have $2+ unspent.
    for (let k = p.tavern.filter((c) => CARDS[c].reserve === 'endBuy').length; k > 0 && p.coins >= 2; k--) {
      if (!(await this.askYesNo(p, `You have $${p.coins} unspent. Discard Vintner from your Tavern mat?`))) break;
      p.tavern.splice(p.tavern.indexOf('Vintner'), 1);
      p.discard.push('Vintner');
      this.log(`${p.name} discards Vintner from their Tavern mat.`);
    }
    // Bivouac (Encampment): set-aside copies go back to the Supply at the start of Clean-up.
    if (p.turn.bivouac) { this.supply.Bivouac = (this.supply.Bivouac || 0) + p.turn.bivouac; p.turn.bivouac = 0; }
    const keepLeft = counts([...p.pendingNext, ...p.permanent]);
    const keep = [], gone = [];
    for (const c of p.inPlay) {
      if (keepLeft[c] > 0) { keep.push(c); keepLeft[c]--; } else gone.push(c);
    }
    for (const c of gone) if (CARDS[c].onDiscardFromPlay) CARDS[c].onDiscardFromPlay(this, p);
    // Travellers may be exchanged for their upgrade as they're discarded from play.
    const discarded = [];
    for (const c of gone) {
      const up = CARDS[c].upgrade;
      if (up && this.supply[up] > 0 && await this.askYesNo(p, `Exchange ${c} for ${up}?`)) {
        this.supply[c] = (this.supply[c] || 0) + 1;
        this.supply[up]--;
        discarded.push(up);
        this.log(`${p.name} exchanges ${c} for ${up}.`);
      } else discarded.push(c);
    }
    p.discard.push(...discarded, ...p.hand);
    p.inPlay = keep; p.hand = [];
    for (let k = 0; k < chestsBack; k++) p.deck.push('Pay Chest');
    // Reserve cards other players called during this turn are discarded now too.
    for (const o of this.others(p)) {
      for (const c of o.calledOffTurn) { if (this.removeFromPlay(o, c)) o.discard.push(c); }
      o.calledOffTurn = [];
    }
    p.nextTurn.push(...p.pendingNext); p.pendingNext = [];
    p.lastTurnGains = p.turn.gains;
    p.lastGained = p.turn.gained;
    p.actions = p.buys = p.coins = 0;
    this.draw(p, (p.turn.outpost ? 3 : 5) + p.extraDraw); // Far Station (Outpost): only 3 cards for the extra turn
    p.extraDraw = 0;
    if (p.stash.length) { p.hand.push(...p.stash); p.stash = []; }
    if (p.turn.endow) await this.endow(p);
    if (this.highPass && !this.highPass.done) await this.highPassAuction();
    await this.flushTrash();
    if (this.supply.Province === 0 || this.supply.Colony === 0 || this.emptyPiles() >= 3) return this.finish();
    this.prevTurnPlayer = p;
    if (p.turn.mission || p.turn.outpost) {
      // Second Wind (Mission): another turn without buying cards. Far Station (Outpost): an extra turn with a 3-card hand.
      // At most one extra turn in a row.
      if (p.turn.mission && !p.turn.outpost) this.extraTurnNoBuy = true;
      p.extraTurns++;
    } else {
      this.current = (this.current + 1) % this.players.length;
    }
    await this.startTurn();
  }
  // Endow (Donate): between turns, your whole deck goes to your hand; trash any number, shuffle the rest, draw 5.
  async endow(p) {
    p.hand.push(...p.deck, ...p.discard); p.deck = []; p.discard = [];
    this.log(`${p.name} takes their whole deck into their hand (Endow).`);
    const s = await this.askHand(p, { msg: 'Endow: trash any number of cards. The rest are shuffled into your deck and you draw 5.', min: 0, max: 999, label: 'Trash' });
    if (s.length) this.log(`${p.name} trashes ${this.trashIdx(p, s).join(', ')}.`);
    p.deck = this.shuffleArr(p.hand); p.hand = [];
    this.draw(p, 5);
  }
  // High Pass (Mountain Pass): after the turn the first Province was gained, everyone bids once (up to 40 debt),
  // starting to that player's left and ending with them. The high bidder gets +8 VP and takes the debt.
  async highPassAuction() {
    this.highPass.done = true;
    const first = this.players.find((q) => q.id === this.highPass.by);
    if (!first) return;
    this.tainted = true;
    let high = 0, winner = null;
    for (const q of [...this.others(first), first]) {
      if (high >= 40) break;
      const opts = ['Pass'];
      for (let b = high + 1; b <= 40; b++) opts.push(`Bid ${b} debt`);
      const i = await this.askChoice(q, `High Pass: bid for +8 VP (you take the debt you bid). The high bid is ${high ? `${high} by ${winner.name}` : 'nothing yet'}.`, opts);
      if (i > 0) { high += i; winner = q; this.log(`${q.name} bids ${high} debt for High Pass.`); } else this.log(`${q.name} passes on High Pass.`);
    }
    if (!winner) { this.log('Nobody bid for High Pass.'); return; }
    winner.debt += high; this.addVP(winner, 8);
    this.log(`${winner.name} wins High Pass: +8 VP and ${high} debt.`);
  }

  allCards(p) { return [...p.deck, ...p.hand, ...p.discard, ...p.inPlay, ...p.tavern, ...p.stash, ...p.setAside.flat(), ...p.nativeMat, ...p.islandMat, ...p.archive.flat()]; }
  vpBreakdown(p) {
    const all = this.allCards(p);
    const n = counts(all);
    let cards = all.reduce((s, c) => s + (c === 'Orchard' ? Math.floor(all.length / 10) : CARDS[c].vpFn ? CARDS[c].vpFn(all) : CARDS[c].vp || 0), 0);
    cards += 4 * p.tavern.filter((c) => c === 'Far Shores').length; // Distant Lands: 4 VP if on your Tavern mat
    const landmarks = this.landmarks().reduce((s, e) => s + (CARDS[e].score ? CARDS[e].score(n, this, p) : 0), 0);
    return { cards, tokens: p.vpTokens, landmarks, total: cards + p.vpTokens + landmarks };
  }
  vp(p) { return this.vpBreakdown(p).total; }

  finish() {
    const res = this.players.map((p) => {
      const b = this.vpBreakdown(p);
      return { id: p.id, name: p.name, bot: this.botStyle(p), strategy: p.botStrategy || null, vp: b.total, tokens: b.tokens, landmarks: b.landmarks, turns: p.turns, counts: counts(this.allCards(p)), tiebreakTurns: p.turns - (p.extraTurns || 0) };
    }).sort((a, b) => b.vp - a.vp || a.tiebreakTurns - b.tiebreakTurns); // extra turns don't count for the tiebreak
    const top = res[0];
    for (const r of res) r.winner = r.vp === top.vp && r.tiebreakTurns === top.tiebreakTurns;
    this.results = res;
    this.state = 'over';
    const w = res.filter((r) => r.winner);
    this.log(`Game over! ${w.map((r) => r.name).join(' & ')} win${w.length > 1 ? '' : 's'}.`);
  }

  view(p) {
    const c = this.cur;
    const base = {
      state: this.state, gen: this.gen, you: p.id, hostId: this.hostId, kingdom: this.kingdom, extras: this.extras, options: this.options,
      players: this.players.map((q) => ({
        id: q.id, name: q.name, bot: q.bot ? 'bot' : null, connected: q.connections > 0 || !!q.bot, handCount: q.hand.length, deckCount: q.deck.length,
        discardCount: q.discard.length, vp: this.state === 'lobby' ? 0 : this.vp(q), vpTokens: q.vpTokens, debt: q.debt,
        tavern: q.tavern, waitingInPlay: this.state === 'playing' && q !== c ? q.inPlay : [], waiting: !!q.prompt, turns: q.turns,
        journeyUp: q.journeyUp, minusCard: q.minusCard, minusCoin: q.minusCoin, inherited: q.inherited,
        clock: q.bankMs != null && !q.bot ? { bank: q.bankMs, turn: q.turnLeftMs } : null,
        tokens: q.tokens, setAsideCount: q.setAside.flat().length + q.archive.flat().length,
        islandMat: q.islandMat, nativeCount: q.nativeMat.length,
      })),
    };
    if (this.state === 'lobby') return base;
    const pileTokens = {};
    for (const q of this.players) {
      for (const [kind, pile] of Object.entries(q.tokens)) {
        if (pile) (pileTokens[pile] = pileTokens[pile] || []).push({ player: q.name, kind, label: TOKEN_NAMES[kind] });
      }
    }
    // Iron Crown: VP and debt sitting on piles and Landmarks, and Monolith's chosen pile.
    const addTok = (pile, kind, label) => (pileTokens[pile] = pileTokens[pile] || []).push({ player: '', kind, label });
    for (const [pile, v] of Object.entries(this.pileVP)) if (v) addTok(pile, 'vp', `${v} VP`);
    for (const [pile, v] of Object.entries(this.landmarkVP)) if (v) addTok(pile, 'vp', `${v} VP`);
    for (const [pile, v] of Object.entries(this.pileDebt)) if (v) addTok(pile, 'debt', `${v} debt`);
    if (this.monolith) addTok(this.monolith, 'monolith', 'Monolith');
    return {
      ...base, supply: this.supply, nonSupply: this.nonSupply, trashCount: this.trash.length, trashTop: this.trash[this.trash.length - 1] || null,
      currentId: c.id, phase: this.phase, actions: c.actions, buys: c.buys, coins: c.coins, debt: c.debt,
      inPlay: c.inPlay, hand: p.hand, deckCount: p.deck.length, discardCount: p.discard.length, prompt: p.prompt, results: this.results,
      stash: p.stash, nativeMat: p.nativeMat, extraDraw: p.extraDraw, curseTreasure: !!this.curseTreasure, bought: c.turn.bought, noBuy: c.turn.noBuy,
      inherited: p.inherited, pileTokens, groups: this.groups,
      // Everything you own, for the "My deck" view. The draw pile is sent as counts only, so its order stays hidden.
      myCards: {
        all: counts(this.allCards(p)), drawPile: counts(p.deck), discard: counts(p.discard), hand: counts(p.hand),
        inPlay: counts(p.inPlay), tavern: counts(p.tavern), setAside: counts([...p.setAside.flat(), ...p.stash, ...p.archive.flat()]),
        nativeMat: counts(p.nativeMat), islandMat: counts(p.islandMat),
      },
      clock: this.clockInfo ? { ...this.clockInfo, ago: Date.now() - this.clockInfo.since } : null,
      paused: !!this.paused,
      ready: this.ready ? { left: this.paused ? this.ready.left : this.ready.until - Date.now(), ids: this.ready.ids, humans: this.players.filter((q) => !q.bot).length } : null, // ago: ms already elapsed when sent
      lingering: this.lingering.map((l) => ({ kind: l.kind, card: l.card || null, owner: (this.players.find((q) => q.id === l.owner) || {}).name })),
      costs: Object.fromEntries([...Object.keys(this.supply), ...this.extras].map((n) => [n, this.costOf(n, c, true)])),
      buyable: [...Object.keys(this.supply), ...this.extras].filter((n) => this.canBuyNow(c, n)),
      canUndo: this.options.undo && p === c && this.undoStack.length > 0 && !this.busy,
      canCancel: this.canCancel(p),
    };
  }
}

module.exports = { Game, CARDS, CARD_INFO, KINGDOM, EXTRAS, SETS, isType, normSets, gameCtx };
