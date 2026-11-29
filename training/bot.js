'use strict';
// Provincial-style bot (after Matthew Fisher's "Provincial" Dominion AI).
// A strategy ("genome") is a BUY MENU plus VICTORY THRESHOLDS; everything else is fixed heuristics.
//
//   genome = {
//     menu: [{ card: 'Witch', count: 1 }, { card: 'Gold', count: 99 }, ...],  // leftmost affordable entry wins
//     thresholds: { province: 8, duchy: 4, estate: 2 },  // buy that Victory card once this many Provinces (or Colonies) remain
//   }
//
// After the menu comes a fixed Big Money scaffold: Platinum (if in the game), Gold, Silver.
const { CARDS, isType } = require('../game');

const INF = 99;
// Bump when bot behaviour changes, so library results from older bots can be told apart.
const BOT_VERSION = 2;
const text = (n) => CARDS[n].text || '';
const plusActions = (n) => { const m = /\+(\d+) Actions?/.exec(text(n)); return m ? Number(m[1]) : 0; };
const plusCards = (n) => { const m = /\+(\d+) Cards?/.exec(text(n)); return m ? Number(m[1]) : 0; };
const isThrone = (n) => /play an Action card from your hand (twice|three times)/i.test(text(n));
const cost = (n) => CARDS[n].cost + (CARDS[n].debt || 0);
const isJunk = (n) => n === 'Curse' || (isType(n, 'victory') && !isType(n, 'action') && !isType(n, 'treasure'));

const BIG_MONEY = { menu: [], thresholds: { province: 8, duchy: 4, estate: 2 } };

class Bot {
  constructor(genome) {
    this.g = genome;
    this.eventBuys = {};
  }

  // ---------- helpers ----------
  owned(g, p, name) { return g.allCards(p).filter((c) => c === name).length; }
  // Provinces (or Colonies) left, in 2-player terms: thresholds were learned in 2-player games with 8 in the pile,
  // so with 3+ players (12-18 Provinces) the count is scaled down to match.
  stack(g) {
    const n = g.players.length, colony = g.supply.Colony !== undefined;
    const start = colony ? (n <= 2 ? 8 : 12) : n <= 2 ? 8 : n <= 4 ? 12 : n === 5 ? 15 : 18;
    const left = colony ? g.supply.Colony : g.supply.Province;
    return start === 8 ? left : Math.ceil((left * 8) / start);
  }
  endgame(g) { return this.stack(g) <= Math.max(this.g.thresholds.duchy, 2); }
  moneyExCopper(g, p) { return g.allCards(p).reduce((s, c) => s + (c !== 'Copper' && isType(c, 'treasure') ? (CARDS[c].coin || 0) : 0), 0); }
  trashScore(g, p, c) {
    if (c === 'Curse') return 100;
    if (c === 'Estate') return this.endgame(g) ? -1 : 80;
    if (c === 'Copper') return this.moneyExCopper(g, p) >= 4 ? 40 : -1;
    return -1;
  }
  actionScore(g, p, c, hand) {
    if (isThrone(c)) return hand.some((h) => h !== c && g.isAction(p, h) && !isThrone(h)) ? 260 : -1;
    // Tidewater specials: Torn Map only with a pair; Atoll only to bank a weak card; Strategist last (it discards your hand).
    if (c === 'Torn Map') return hand.filter((h) => h === 'Torn Map').length >= 2 ? 400 : -1;
    if (c === 'Atoll') return hand.some((h, i) => h !== 'Atoll' && (isJunk(h) || h === 'Copper')) ? 60 : -1;
    if (c === 'Strategist') return 50;
    // Iron Crown: Offering and Sanctum must trash a card, so only play them with junk to trash.
    if (c === 'Offering' || c === 'Sanctum') return hand.some((h) => h !== c && this.trashScore(g, p, h) > 0) ? 150 + cost(c) : -1;
    const a = plusActions(c), d = plusCards(c);
    if (a >= 2) return 300 + cost(c);
    if (a === 1) return 200 + d * 10 + cost(c);
    return 100 + d * 5 + cost(c);
  }

  // ---------- main decisions ----------
  pickAction(g, p) {
    let best = -1, bestScore = -1;
    p.hand.forEach((c, i) => {
      if (!g.isAction(p, c)) return;
      const s = this.actionScore(g, p, c, p.hand);
      if (s > bestScore) { bestScore = s; best = i; }
    });
    return best;
  }
  // The card to buy right now (or null). Victory thresholds override the menu.
  pickBuy(g, p) {
    const can = (n) => (n in g.supply || g.extras.includes(n)) && g.canBuyNow(p, n);
    const t = this.g.thresholds, st = this.stack(g);
    const vp = [];
    if (g.supply.Colony !== undefined) vp.push('Colony');
    if (st <= t.province) vp.push('Province');
    if (st <= t.duchy) vp.push('Duchy');
    if (st <= t.estate) vp.push('Estate');
    for (const n of vp) if (can(n)) return n;
    for (const n of this.menuOrder(g, p)) if (can(n)) return n;
    return null;
  }
  // Menu entries still wanted, in order, then the Big Money scaffold.
  menuOrder(g, p) {
    const out = [], target = {};
    for (const e of this.g.menu) {
      target[e.card] = (target[e.card] || 0) + e.count;
      const have = CARDS[e.card].kind === 'event' ? (this.eventBuys[e.card] || 0) : this.owned(g, p, e.card);
      if (have < target[e.card]) out.push(e.card);
    }
    if (g.supply.Platinum !== undefined) out.push('Platinum');
    out.push('Gold', 'Silver');
    return out;
  }
  noteBuy(name) { if (CARDS[name].kind === 'event') this.eventBuys[name] = (this.eventBuys[name] || 0) + 1; }

  // ---------- prompts ----------
  answer(g, p, pr) {
    try {
      if (pr.type === 'hand') return this.answerHand(g, p, pr);
      if (pr.type === 'supply') return this.answerSupply(g, p, pr);
      if (pr.type === 'yesno') return this.answerYesNo(g, p, pr);
      if (pr.type === 'choice') return this.answerChoice(g, p, pr);
    } catch (e) { /* fall back to a safe default */ }
    return undefined;
  }

  answerHand(g, p, pr) {
    const arr = p[pr.from || 'hand'];
    const idx = [...pr.allowed];
    const label = (pr.label || '').toLowerCase(), msg = pr.msg || '';
    const take = (sorted, n) => {
      const out = [], seen = new Set();
      for (const i of sorted) {
        if (out.length >= n) break;
        if (pr.distinct && seen.has(arr[i])) continue;
        seen.add(arr[i]); out.push(i);
      }
      return out;
    };
    const fill = (chosen) => {
      if (chosen.length >= pr.min) return chosen.slice(0, pr.max);
      const rest = idx.filter((i) => !chosen.includes(i)).sort((a, b) => this.keepValue(g, p, arr[a]) - this.keepValue(g, p, arr[b]));
      return take([...chosen, ...rest], pr.min);
    };
    if (label === 'trash') {
      const junk = idx.filter((i) => this.trashScore(g, p, arr[i]) > 0).sort((a, b) => this.trashScore(g, p, arr[b]) - this.trashScore(g, p, arr[a]));
      // Upgrade-style trashers (Renovate, Expansion, Smelter…) with a forced trash: trash the cheapest card.
      return fill(take(junk, pr.max));
    }
    if (label === 'discard') {
      const any = pr.min === 0;
      const junk = idx.filter((i) => isJunk(arr[i])).sort((a, b) => this.keepValue(g, p, arr[a]) - this.keepValue(g, p, arr[b]));
      return fill(any ? take(junk, pr.max) : []);
    }
    if (/play (it|twice)/.test(label) || label === 'play twice') {
      const acts = idx.filter((i) => !isThrone(arr[i])).sort((a, b) => this.actionScore(g, p, arr[b], arr) - this.actionScore(g, p, arr[a], arr));
      return take(acts.length ? acts : idx, 1).slice(0, pr.max);
    }
    if (label === 'play') return take(idx, pr.max); // Bard: play Treasures
    if (label === 'reveal' || label === 'gain copies') {
      const best = idx.filter((i) => !isJunk(arr[i])).sort((a, b) => cost(arr[b]) - cost(arr[a]));
      return take(best, label === 'reveal' ? 1 : pr.max);
    }
    if (label === 'discard' && /^Amphitheater/.test(msg)) { // only discard an Action you can't play any more
      return p.actions > 0 && g.phase === 'action' ? [] : take([...idx].sort((a, b) => cost(arr[a]) - cost(arr[b])), 1);
    }
    if (label === 'set aside' && /^Atoll/.test(msg)) { // bank your weakest card
      return take([...idx].sort((a, b) => this.keepValue(g, p, arr[a]) - this.keepValue(g, p, arr[b])), 1);
    }
    if (label === 'set aside') {
      const best = idx.filter((i) => !isJunk(arr[i]) && arr[i] !== 'Copper').sort((a, b) => cost(arr[b]) - cost(arr[a]));
      return fill(take(best, pr.max));
    }
    if (label === 'put on deck') {
      // Topdeck the card you need least this turn (e.g. against Bailiff/Clerk: keep your best 4).
      return fill([]);
    }
    return fill([]);
  }
  keepValue(g, p, c) {
    if (c === 'Curse') return -10;
    if (isJunk(c)) return -5 + cost(c) * 0.01;
    return cost(c) + (isType(c, 'action') ? 0.5 : 0);
  }

  answerSupply(g, p, pr) {
    const allowed = pr.allowed;
    if (/name a card/i.test(pr.msg)) {
      const pick = allowed.filter((n) => cost(n) <= 5 && n !== 'Curse' && n !== 'Copper').sort((a, b) => cost(b) - cost(a));
      return pick[0] || allowed[0];
    }
    if (/token/i.test(pr.msg)) {
      const menuCards = this.g.menu.map((e) => e.card).filter((n) => allowed.includes(n));
      return menuCards[0] || [...allowed].sort((a, b) => cost(b) - cost(a))[0];
    }
    const t = this.g.thresholds, st = this.stack(g);
    for (const n of ['Colony', 'Province', 'Duchy', 'Estate']) {
      if (!allowed.includes(n)) continue;
      if (n === 'Colony' || (n === 'Province' && st <= t.province) || (n === 'Duchy' && st <= t.duchy) || (n === 'Estate' && st <= t.estate)) return n;
    }
    for (const n of this.menuOrder(g, p)) if (allowed.includes(n)) return n;
    const good = allowed.filter((n) => !isJunk(n) && n !== 'Copper').sort((a, b) => cost(b) - cost(a));
    if (good.length) return good[0];
    if (pr.optional) return null;
    return [...allowed].sort((a, b) => (a === 'Curse') - (b === 'Curse') || cost(b) - cost(a))[0];
  }

  answerYesNo(g, p, pr) {
    const m = pr.msg || '';
    if (/put your deck into your discard/i.test(m)) return false;
    const another = /to gain another (.+)\?$/.exec(m); // Mimic (Duplicate)
    if (another) return !isJunk(another[1]) && another[1] !== 'Copper';
    if (/Trail Guide to discard your hand/.test(m)) {
      const money = p.hand.reduce((s, c) => s + (isType(c, 'treasure') ? (CARDS[c].coin || 0) : 0), 0);
      return money < 5 && !p.hand.some((c) => g.isAction(p, c) && !isJunk(c));
    }
    const gained = /Put the (.+) you gained onto your deck/.exec(m);
    if (gained) return !isJunk(gained[1]) && gained[1] !== 'Copper';
    return true; // Palisade, Exchange, Call…, start-of-turn plays, Escort, discard a Curse, Vintner, reveal Gold…
  }

  answerChoice(g, p, pr) {
    const m = pr.msg || '', o = pr.options;
    const find = (re) => o.findIndex((x) => re.test(x));
    if (/^Charm Stone/.test(m)) {
      if (p.hand.some((c) => this.trashScore(g, p, c) >= 80)) return 1;
      return p.turns < 10 ? 2 : 0;
    }
    if (/^You gained (.+)\. Reveal/.test(m)) {
      const c = /^You gained (.+)\. Reveal/.exec(m)[1];
      if (c === 'Curse' || (c === 'Estate' && !this.endgame(g)) || c === 'Copper') return 1;
      return o.length > 2 && !isJunk(c) ? 2 : 0;
    }
    if (/^Scrying Orb/.test(m)) {
      const c = /is (.+)\.$/.exec(m)[1];
      if (c === 'Curse' || (c === 'Estate' && !this.endgame(g))) return 1;
      if (isJunk(c)) return 2;
      return o.length > 3 ? 3 : 0;
    }
    if (/^Speculation/.test(m)) { const v = Number((/\+(\d+) VP/.exec(o[1]) || [0, 0])[1]); return v >= 3 && this.endgame(g) ? 1 : 0; }
    if (/which card should go on top/.test(m)) return o.reduce((bi, c, i) => (this.keepValue(g, p, c) > this.keepValue(g, p, o[bi]) ? i : bi), 0);
    if (/^Demolish: trash what/.test(m)) return p.hand.some((c) => this.trashScore(g, p, c) > 0) ? 1 : 0;
    if (/put one of these into your hand/.test(m)) return o.reduce((bi, c, i) => (this.keepValue(g, p, c) > this.keepValue(g, p, o[bi]) ? i : bi), 0);
    if (/choose a card to discard/.test(m)) return o.reduce((bi, c, i) => (this.keepValue(g, p, c) < this.keepValue(g, p, o[bi]) ? i : bi), 0);
    if (/^Skinflint/.test(m)) return p.hand.includes('Copper') && p.tavern.filter((c) => c === 'Copper').length < 4 ? 0 : 1;
    if (/^Errand/.test(m)) { const i = find(/Attack|two Curses/); return i >= 0 ? i : 0; }
    if (/^Watch Post: trash/.test(m)) return o.reduce((bi, c, i) => (this.trashScore(g, p, c) - this.keepValue(g, p, c) > this.trashScore(g, p, o[bi]) - this.keepValue(g, p, o[bi]) ? i : bi), 0);
    if (/^Watch Post: discard/.test(m)) return o.reduce((bi, c, i) => (this.keepValue(g, p, c) < this.keepValue(g, p, o[bi]) ? i : bi), 0);
    if (/^Reef Hamlet/.test(m)) return p.nativeMat.length >= 2 ? 1 : 0;
    // Iron Crown
    if (/^Great Hunt/.test(m)) return (g.pileVP['Great Hunt'] || 0) >= 3 ? 1 : 0;
    if (/^High Pass/.test(m)) { const hi = Number((/high bid is (\d+)/.exec(m) || [0, 0])[1]); return hi + 1 <= 5 ? 1 : 0; } // +8 VP is worth a few debt
    if (/^Little Fort: trash what/.test(m)) return 1; // trash a cheaper Fort from your hand rather than Little Fort
    if (/^Record Room/.test(m)) return o.reduce((bi, c, i) => (this.keepValue(g, p, c) > this.keepValue(g, p, o[bi]) ? i : bi), 0);
    return 0;
  }
}

// Drive one game to completion with bots in every seat. Returns the engine's results.
// The bot's next move on its own turn (used by the training driver below and by live bot seats in bots.js).
function nextAction(g, p) {
  const bot = p.policy;
  if (g.phase === 'action') {
    const i = bot.pickAction(g, p);
    return i >= 0 ? { type: 'play', index: i } : { type: 'endActions' };
  }
  if (!p.turn.bought && p.hand.some((c) => isType(c, 'treasure'))) return { type: 'playAll' };
  const n = bot.pickBuy(g, p);
  if (n) { bot.noteBuy(n); return { type: 'buy', name: n }; }
  if (p.debt > 0 && p.coins > 0) return { type: 'payDebt' };
  return { type: 'endTurn' };
}
const stateSig = (g, p) => `${p.turns}|${g.phase}|${p.hand.length}|${p.coins}|${p.buys}|${p.actions}|${p.inPlay.length}|${g.current}`;

async function playGame(g, maxDecisions = 5000) {
  let guard = 0, lastSig = '', stuck = 0;
  while (g.state === 'playing' && guard++ < maxDecisions) {
    const p = g.cur;
    if (p.turns > 60) { g.finish(); break; }
    let a = nextAction(g, p);
    const sig = stateSig(g, p);
    stuck = sig === lastSig ? stuck + 1 : 0;
    lastSig = sig;
    if (stuck > 3) a = { type: 'endTurn' }; // safety valve: never loop on a refused move
    await g.act(p, a);
  }
  if (g.state === 'playing') g.finish();
  return g.results;
}

module.exports = { Bot, playGame, nextAction, stateSig, BIG_MONEY, INF, BOT_VERSION, cost, isJunk };
