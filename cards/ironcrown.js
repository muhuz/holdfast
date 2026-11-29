'use strict';
// Iron Crown set: Holdfast's own names, wording and art. `like` records which card each one plays like.
//
// New mechanics (engine support is in game.js):
//   - Debt: some cards and Events cost debt (red hexagon) instead of, or as well as, $. Buying one gives you that
//     much debt; you must pay it all off ($1 per debt) before you can buy anything else.
//   - Split piles: `pile` lists the cards in one Supply pile, top first; only the top card you can reach can be
//     bought or gained. `pileCounts(players)` says how many of each.
//   - VP tokens on Supply piles (`gathering` cards and some Landmarks) and on Landmarks.
//   - Landmarks: `setup`, `score`, and the hooks onAnyGain / onAnyBuy / onAnyTrash / onEnterBuy / onEndTurn.
const { CARDS, isType } = require('./lib');

const FORTS = ['Modest Fort', 'Ruined Fort', 'Little Fort', 'Ghostly Fort', 'Lavish Fort', 'Vast Fort', 'Great Fort', 'Royal Fort'];
const forts = (all) => all.filter((c) => isType(c, 'fort')).length;
const split = (top, bottom) => ({ pile: [top, bottom], pileCounts: () => ({ [top]: 5, [bottom]: 5 }) });
const perPlayer = (g) => 6 * g.players.length; // VP put on Amphitheater, Chantry, Hot Springs, …
const lmSetup = (name) => (g) => { g.landmarkVP[name] = perPlayer(g); };

// Pick a card name out of a list of names (e.g. from your discard pile). Returns the index, or -1 for "none".
async function pickName(g, p, msg, names, none) {
  const opts = none ? [none, ...names] : names;
  const i = await g.askChoice(p, msg, opts);
  return none ? i - 1 : i;
}
// Look through your discard pile and you may put a copy of `name` from it into your hand.
async function fromDiscard(g, p, name, label) {
  const i = p.discard.lastIndexOf(name);
  if (i < 0 || !(await g.askYesNo(p, `${label}: put a ${name} from your discard pile into your hand?`))) return;
  p.discard.splice(i, 1);
  p.hand.push(name);
  g.log(`${p.name} reveals a ${name} from their discard pile and puts it into their hand.`);
}

module.exports = {
  // ======================= split piles (top card listed first) =======================
  Bivouac: {
    like: 'Encampment', cost: 2, types: ['action'], ...split('Bivouac', 'Booty'),
    text: '+2 Cards\n+2 Actions\nYou may reveal a Gold or Booty from your hand. If you don\'t, set this aside, and return it to the Supply at the start of Clean-up.\n(Pile: 5 Bivouacs on top of 5 Booty.)',
    async play(g, p) {
      g.draw(p, 2); p.actions += 2;
      const show = p.hand.find((c) => c === 'Gold' || c === 'Booty');
      if (show && await g.askYesNo(p, `Bivouac: reveal ${show} to keep Bivouac?`)) { g.log(`${p.name} reveals ${show}.`); return; }
      if (g.removeFromPlay(p, 'Bivouac')) { p.turn.bivouac++; g.log(`${p.name} sets Bivouac aside; it goes back to the Supply at Clean-up.`); }
    },
  },
  Booty: {
    like: 'Plunder', cost: 5, types: ['treasure'], coin: 2, pileOf: 'Bivouac',
    text: '+$2\n+1 VP',
    async play(g, p) { g.addVP(p, 1); },
  },
  Magistrate: {
    like: 'Patrician', cost: 2, types: ['action'], ...split('Magistrate', 'Trading House'),
    text: '+1 Card\n+1 Action\nReveal the top card of your deck. If it costs $5 or more, put it into your hand.\n(Pile: 5 Magistrates on top of 5 Trading Houses.)',
    async play(g, p) {
      g.draw(p, 1); p.actions++;
      const c = g.peek(p);
      if (!c) return;
      g.log(`${p.name} reveals ${c}.`);
      if (g.costOf(c) >= 5) { p.hand.push(p.deck.pop()); g.log(`${p.name} puts ${c} into their hand.`); }
    },
  },
  'Trading House': {
    like: 'Emporium', cost: 5, types: ['action'], pileOf: 'Magistrate',
    text: '+1 Card\n+1 Action\n+$1\nWhen you gain this, if you have at least 5 Action cards in play, +2 VP.',
    async play(g, p) { g.draw(p, 1); p.actions++; g.coin(p, 1); },
    async onGain(g, p) {
      if (p.inPlay.filter((c) => isType(c, 'action')).length >= 5) { g.addVP(p, 2); g.log(`${p.name} takes 2 VP (Trading House).`); }
    },
  },
  Homesteaders: {
    like: 'Settlers', cost: 2, types: ['action'], ...split('Homesteaders', 'Thriving Town'),
    text: '+1 Card\n+1 Action\nLook through your discard pile. You may reveal a Copper from it and put it into your hand.\n(Pile: 5 Homesteaders on top of 5 Thriving Towns.)',
    async play(g, p) { g.draw(p, 1); p.actions++; await fromDiscard(g, p, 'Copper', 'Homesteaders'); },
  },
  'Thriving Town': {
    like: 'Bustling Village', cost: 5, types: ['action'], pileOf: 'Homesteaders',
    text: '+1 Card\n+3 Actions\nLook through your discard pile. You may reveal a Homesteaders from it and put it into your hand.',
    async play(g, p) { g.draw(p, 1); p.actions += 3; await fromDiscard(g, p, 'Homesteaders', 'Thriving Town'); },
  },
  Trebuchet: {
    like: 'Catapult', cost: 3, types: ['action', 'attack'], ...split('Trebuchet', 'Rubble'),
    text: '+$1\nTrash a card from your hand. If it costs $3 or more, each other player gains a Curse. If it\'s a Treasure, each other player discards down to 3 cards in hand.\n(Pile: 5 Trebuchets on top of 5 Rubble.)',
    async play(g, p) {
      g.coin(p, 1);
      const s = await g.askHand(p, { msg: 'Trebuchet: trash a card from your hand.', min: 1, max: 1, label: 'Trash' });
      if (!s.length) return;
      const c = p.hand[s[0]], cost = g.costOf(c);
      g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
      const curse = cost >= 3, treasure = isType(c, 'treasure');
      if (!curse && !treasure) return;
      await g.attack(p, async (o) => {
        if (curse) await g.gain(o, 'Curse');
        if (treasure && o.hand.length > 3) {
          const n = o.hand.length - 3;
          const d = await g.askHand(o, { msg: `${p.name}'s Trebuchet: discard ${n} card(s), down to 3.`, min: n, max: n, label: 'Discard' });
          g.log(`${o.name} discards ${g.discardIdx(o, d).join(', ')}.`);
        }
      });
    },
  },
  Rubble: {
    like: 'Rocks', cost: 4, types: ['treasure'], coin: 1, pileOf: 'Trebuchet',
    text: '+$1\nWhen you gain or trash this, gain a Silver. If it\'s your Buy phase, put the Silver onto your deck; otherwise put it into your hand.',
    async onGain(g, p) { await g.gain(p, 'Silver', g.phase === 'buy' && p === g.cur ? 'deck' : 'hand'); },
    async onTrash(g, p) { await g.gain(p, 'Silver', g.phase === 'buy' && p === g.cur ? 'deck' : 'hand'); },
  },
  'Pit Fighter': {
    like: 'Gladiator', cost: 3, types: ['action'], ...split('Pit Fighter', 'Prize Purse'),
    text: '+$2\nReveal a card from your hand. The player to your left may reveal a copy of it from their hand. If they don\'t, +$1 and trash a Pit Fighter from the Supply.\n(Pile: 5 Pit Fighters on top of 5 Prize Purses.)',
    async play(g, p) {
      g.coin(p, 2);
      const s = await g.askHand(p, { msg: 'Pit Fighter: reveal a card from your hand.', min: 1, max: 1, label: 'Reveal' });
      const c = s.length ? p.hand[s[0]] : null;
      const left = g.others(p)[0];
      if (c) g.log(`${p.name} reveals ${c}.`);
      g.tainted = true;
      if (c && left && left.hand.includes(c) && await g.askYesNo(left, `${p.name}'s Pit Fighter: reveal a ${c} from your hand to stop their +$1?`)) {
        g.log(`${left.name} reveals a ${c}.`);
        return;
      }
      g.coin(p, 1);
      if (g.supply['Pit Fighter'] > 0) { g.supply['Pit Fighter']--; g.trashCards(p, ['Pit Fighter']); g.log(`${p.name} gets +$1 and trashes a Pit Fighter from the Supply.`); }
    },
  },
  'Prize Purse': {
    like: 'Fortune', cost: 8, debt: 8, types: ['treasure'], coin: 0, pileOf: 'Pit Fighter',
    text: '+1 Buy\nWhen you play this, double your $ if you haven\'t yet this turn.\nWhen you gain this, gain a Gold per Pit Fighter you have in play.',
    async play(g, p) {
      p.buys++;
      if (!p.turn.doubled) { p.turn.doubled = true; g.log(`${p.name} doubles their $ to $${p.coins * 2}.`); p.coins *= 2; }
    },
    async onGain(g, p) { for (let n = p.inPlay.filter((c) => c === 'Pit Fighter').length; n > 0; n--) await g.gain(p, 'Gold'); },
  },

  // ======================= Forts (one pile, cheapest on top) =======================
  'Modest Fort': {
    like: 'Humble Castle', cost: 3, types: ['treasure', 'victory', 'fort'], coin: 1, pile: FORTS,
    pileCounts: (n) => (n <= 2 ? Object.fromEntries(FORTS.map((f) => [f, 1]))
      : { 'Modest Fort': 2, 'Ruined Fort': 1, 'Little Fort': 2, 'Ghostly Fort': 1, 'Lavish Fort': 2, 'Vast Fort': 1, 'Great Fort': 1, 'Royal Fort': 2 }),
    vpFn: (all) => forts(all),
    text: '+$1\nWorth 1 VP per Fort you have.\n(The Forts pile: 8 different Forts with 2 players, 12 with more; you can only gain the cheapest one left.)',
  },
  'Ruined Fort': {
    like: 'Crumbling Castle', cost: 4, types: ['victory', 'fort'], vp: 1, pileOf: 'Modest Fort',
    text: '1 VP\nWhen you gain or trash this, +1 VP and gain a Silver.',
    async onGain(g, p) { g.addVP(p, 1); await g.gain(p, 'Silver'); },
    async onTrash(g, p) { g.addVP(p, 1); await g.gain(p, 'Silver'); },
  },
  'Little Fort': {
    like: 'Small Castle', cost: 5, types: ['action', 'victory', 'fort'], vp: 2, pileOf: 'Modest Fort',
    text: 'Trash this or a Fort from your hand. If you do, gain a Fort.\n2 VP',
    async play(g, p) {
      const inHand = p.hand.some((c) => isType(c, 'fort'));
      const self = p.inPlay.includes('Little Fort');
      if (!inHand && !self) return;
      let ok = false;
      const i = inHand && self ? await g.askChoice(p, 'Little Fort: trash what?', ['Trash Little Fort', 'Trash a Fort from your hand']) : self ? 0 : 1;
      if (i === 0) { if (g.removeFromPlay(p, 'Little Fort')) { g.trashCards(p, ['Little Fort']); g.log(`${p.name} trashes Little Fort.`); ok = true; } }
      else {
        const s = await g.askHand(p, { msg: 'Little Fort: trash a Fort from your hand.', min: 1, max: 1, filter: (c) => isType(c, 'fort'), label: 'Trash' });
        if (s.length) { g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`); ok = true; }
      }
      if (ok) { const f = g.topOf('Modest Fort'); if (f) await g.gain(p, f); }
    },
  },
  'Ghostly Fort': {
    like: 'Haunted Castle', cost: 6, types: ['victory', 'fort'], vp: 2, pileOf: 'Modest Fort',
    text: '2 VP\nWhen you gain this during your turn, gain a Gold, and each other player with 5 or more cards in hand puts 2 cards from their hand onto their deck.',
    async onGain(g, p) {
      if (p !== g.cur) return;
      await g.gain(p, 'Gold');
      g.tainted = true;
      for (const o of g.others(p)) {
        if (o.hand.length < 5) continue;
        const s = await g.askHand(o, { msg: `${p.name}'s Ghostly Fort: put 2 cards from your hand onto your deck.`, min: 2, max: 2, label: 'Put on deck' });
        const put = g.removeIdx(o, s);
        await g.putBackInOrder(o, put, 'Ghostly Fort');
        g.log(`${o.name} puts 2 cards onto their deck.`);
      }
    },
  },
  'Lavish Fort': {
    like: 'Opulent Castle', cost: 7, types: ['action', 'victory', 'fort'], vp: 3, pileOf: 'Modest Fort',
    text: 'Discard any number of Victory cards. +$2 per card discarded.\n3 VP',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Lavish Fort: discard any number of Victory cards for +$2 each.', min: 0, max: 99, filter: (c) => isType(c, 'victory'), label: 'Discard' });
      if (!s.length) return;
      g.log(`${p.name} discards ${g.discardIdx(p, s).join(', ')} for +$${2 * s.length}.`);
      g.coin(p, 2 * s.length);
    },
  },
  'Vast Fort': {
    like: 'Sprawling Castle', cost: 8, types: ['victory', 'fort'], vp: 4, pileOf: 'Modest Fort',
    text: '4 VP\nWhen you gain this, gain a Duchy or 3 Estates.',
    async onGain(g, p) {
      const i = await g.askChoice(p, 'Vast Fort: gain a Duchy or 3 Estates?', ['Gain a Duchy', 'Gain 3 Estates']);
      if (i === 0) await g.gain(p, 'Duchy');
      else for (let k = 0; k < 3; k++) await g.gain(p, 'Estate');
    },
  },
  'Great Fort': {
    like: 'Grand Castle', cost: 9, types: ['victory', 'fort'], vp: 5, pileOf: 'Modest Fort',
    text: '5 VP\nWhen you gain this, reveal your hand. +1 VP per Victory card in your hand and/or in play.',
    async onGain(g, p) {
      const n = [...p.hand, ...p.inPlay].filter((c) => isType(c, 'victory')).length;
      g.tainted = true;
      g.log(`${p.name} reveals their hand (${p.hand.join(', ') || 'empty'}) and takes ${n} VP.`);
      g.addVP(p, n);
    },
  },
  'Royal Fort': {
    like: "King's Castle", cost: 10, types: ['victory', 'fort'], pileOf: 'Modest Fort',
    vpFn: (all) => 2 * forts(all),
    text: 'Worth 2 VP per Fort you have.',
  },

  // ======================= $3 =======================
  'Horse Race': {
    like: 'Chariot Race', cost: 3, types: ['action'],
    text: '+1 Action\nReveal the top card of your deck and put it into your hand. The player to your left reveals the top card of their deck. If your card costs more, +$1 and +1 VP.',
    async play(g, p) {
      p.actions++;
      const mine = g.topCard(p);
      if (!mine) return;
      p.hand.push(mine);
      const left = g.others(p)[0];
      const theirs = left ? g.peek(left) : null;
      g.log(`${p.name} reveals ${mine}${left ? `; ${left.name} reveals ${theirs || 'nothing'}` : ''}.`);
      if (!theirs || g.costsMore(mine, theirs)) { g.coin(p, 1); g.addVP(p, 1); g.log(`${p.name} wins the race: +$1 and +1 VP.`); }
    },
  },
  Spellweaver: {
    like: 'Enchantress', cost: 3, types: ['action', 'attack', 'duration'],
    text: 'Until your next turn, the first time each other player plays an Action card on their turn, they get +1 Card and +1 Action instead of following its instructions.\nAt the start of your next turn, +2 Cards.',
    async play(g, p) {
      const hit = await g.attack(p, async () => {});
      g.lingering.push({ kind: 'enchant', owner: p.id, targets: hit.map((o) => o.id) });
    },
    async next(g, p) { g.draw(p, 2); },
  },
  Grange: {
    like: "Farmers' Market", cost: 3, types: ['action', 'gathering'], gathering: true,
    text: '+1 Buy\nIf there are 4 VP or more on the Grange pile, take them and trash this. Otherwise, add 1 VP to the pile, and then +$1 per 1 VP on the pile.',
    async play(g, p) {
      p.buys++;
      if ((g.pileVP.Grange || 0) >= 4) {
        g.takePileVP(p, 'Grange');
        if (g.removeFromPlay(p, 'Grange')) { g.trashCards(p, ['Grange']); g.log(`${p.name} trashes Grange.`); }
        return;
      }
      g.addPileVP('Grange', 1);
      g.coin(p, g.pileVP.Grange);
    },
  },

  // ======================= $4 =======================
  Offering: {
    like: 'Sacrifice', cost: 4, types: ['action'],
    text: 'Trash a card from your hand. If it\'s an…\nAction card: +2 Cards and +2 Actions\nTreasure card: +$2\nVictory card: +2 VP',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Offering: trash a card from your hand.', min: 1, max: 1, label: 'Trash' });
      if (!s.length) return;
      const c = p.hand[s[0]];
      g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
      if (isType(c, 'action')) { g.draw(p, 2); p.actions += 2; }
      if (isType(c, 'treasure')) g.coin(p, 2);
      if (isType(c, 'victory')) g.addVP(p, 2);
    },
  },
  Sanctum: {
    like: 'Temple', cost: 4, types: ['action', 'gathering'], gathering: true,
    text: '+1 VP\nTrash from 1 to 3 differently named cards from your hand. Add 1 VP to the Sanctum pile.\nWhen you gain this, take the VP from the Sanctum pile.',
    async play(g, p) {
      g.addVP(p, 1);
      const s = await g.askHand(p, { msg: 'Sanctum: trash 1 to 3 differently named cards from your hand.', min: 1, max: 3, distinct: true, label: 'Trash' });
      if (s.length) g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
      g.addPileVP('Sanctum', 1);
    },
    async onGain(g, p) { g.takePileVP(p, 'Sanctum'); },
  },
  'Country House': {
    like: 'Villa', cost: 4, types: ['action'], gainTo: 'hand',
    text: '+2 Actions\n+1 Buy\n+$1\nWhen you gain this, put it into your hand, +1 Action, and if it\'s your Buy phase, return to your Action phase.',
    async play(g, p) { p.actions += 2; p.buys++; g.coin(p, 1); },
    async onGain(g, p) {
      if (p !== g.cur) return;
      p.actions++;
      if (g.phase === 'buy') { g.phase = 'action'; p.turn.bought = false; g.log(`${p.name} returns to their Action phase.`); }
    },
  },

  // ======================= $5 =======================
  'Record Room': {
    like: 'Archive', cost: 5, types: ['action', 'duration'],
    text: '+1 Action\nSet aside the top 3 cards of your deck face down (you may look at them). Now and at the start of your next two turns, put one into your hand.',
    async play(g, p) {
      p.actions++;
      const look = [];
      for (let i = 0; i < 3; i++) { const c = g.topCard(p); if (!c) break; look.push(c); }
      if (!look.length) return 'discard';
      const i = await g.askChoice(p, 'Record Room: put one of these into your hand now (the rest wait for your next turns).', look);
      p.hand.push(look.splice(i, 1)[0]);
      if (!look.length) return 'discard';
      p.archive.push(look);
      g.log(`${p.name} sets aside ${look.length} card(s) with Record Room.`);
    },
    async next(g, p) {
      const look = p.archive.shift();
      if (!look || !look.length) return;
      const i = look.length > 1 ? await g.askChoice(p, 'Record Room: put one of your set-aside cards into your hand.', look) : 0;
      p.hand.push(look.splice(i, 1)[0]);
      if (look.length) { p.archive.push(look); p.pendingNext.push('Record Room'); } // stays in play for one more turn
    },
  },
  Bond: {
    like: 'Capital', cost: 5, types: ['treasure'], coin: 6,
    text: '+$6\n+1 Buy\nWhen you discard this from play, take 6 debt, and then pay off as much debt as you can.',
    async play(g, p) { p.buys++; },
    onDiscardFromPlay(g, p) { p.debt += 6; g.log(`${p.name} takes 6 debt (Bond).`); g.payDebt(p); },
  },
  Trinket: {
    like: 'Charm', cost: 5, types: ['treasure'], coin: 0,
    text: 'Choose one: +1 Buy and +$2; or the next time you buy a card this turn, you may also gain a differently named card with the same cost.',
    async play(g, p) {
      const i = await g.askChoice(p, 'Trinket: choose one.', ['+1 Buy and +$2', 'Next time you buy a card this turn, also gain a different card with the same cost']);
      if (i === 0) { p.buys++; g.coin(p, 2); } else p.turn.trinket++;
    },
  },
  Circlet: {
    like: 'Crown', cost: 5, types: ['action', 'treasure'], coin: 0,
    text: 'If it\'s your Action phase, you may play an Action card from your hand twice. If it\'s your Buy phase, you may play a Treasure from your hand twice.',
    async play(g, p) {
      if (g.phase === 'action') { await g.playMultiple(p, 2, 'Circlet'); return; }
      const s = await g.askHand(p, { msg: 'Circlet: choose a Treasure to play twice.', min: 0, max: 1, filter: (c) => isType(c, 'treasure'), label: 'Play twice' });
      if (!s.length) return;
      const [t] = g.removeIdx(p, s);
      p.inPlay.push(t);
      g.log(`${p.name} plays ${t} twice.`);
      for (let k = 0; k < 2; k++) await g.treasureEffect(p, t);
    },
  },
  Agora: {
    like: 'Forum', cost: 5, types: ['action'],
    text: '+3 Cards\n+1 Action\nDiscard 2 cards.\nWhen you buy this, +1 Buy.',
    async play(g, p) {
      g.draw(p, 3); p.actions++;
      const s = await g.askHand(p, { msg: 'Agora: discard 2 cards.', min: 2, max: 2, label: 'Discard' });
      g.discardIdx(p, s);
      if (s.length) g.log(`${p.name} discards ${s.length} card(s).`);
    },
    async onBuy(g, p) { p.buys++; },
  },
  Gardener: {
    like: 'Groundskeeper', cost: 5, types: ['action'],
    text: '+1 Card\n+1 Action\nWhile this is in play, when you gain a Victory card, +1 VP.',
    async play(g, p) { g.draw(p, 1); p.actions++; },
    async onGainInPlay(g, p, name) { if (isType(name, 'victory')) { g.addVP(p, 1); g.log(`${p.name} takes 1 VP (Gardener).`); } },
  },
  Centurion: {
    like: 'Legionary', cost: 5, types: ['action', 'attack'],
    text: '+$3\nYou may reveal a Gold from your hand. If you do, each other player discards down to 2 cards in hand, then draws a card.',
    async play(g, p) {
      g.coin(p, 3);
      if (!p.hand.includes('Gold') || !(await g.askYesNo(p, 'Centurion: reveal a Gold to attack?'))) return;
      g.log(`${p.name} reveals a Gold.`);
      await g.attack(p, async (o) => {
        if (o.hand.length > 2) {
          const n = o.hand.length - 2;
          const s = await g.askHand(o, { msg: `${p.name}'s Centurion: discard ${n} card(s), down to 2.`, min: n, max: n, label: 'Discard' });
          g.log(`${o.name} discards ${g.discardIdx(o, s).join(', ')}.`);
        }
        g.draw(o, 1);
      });
    },
  },
  'Great Hunt': {
    like: 'Wild Hunt', cost: 5, types: ['action', 'gathering'], gathering: true,
    text: 'Choose one: +3 Cards and add 1 VP to the Great Hunt pile; or gain an Estate, and if you do, take the VP from the pile.',
    async play(g, p) {
      const vp = g.pileVP['Great Hunt'] || 0;
      const i = await g.askChoice(p, `Great Hunt: choose one (${vp} VP on the pile).`, ['+3 Cards and add 1 VP to the pile', `Gain an Estate and take the ${vp} VP`]);
      if (i === 0) { g.draw(p, 3); g.addPileVP('Great Hunt', 1); return; }
      if (await g.gain(p, 'Estate')) g.takePileVP(p, 'Great Hunt');
    },
  },

  // ======================= debt costs =======================
  Architect: {
    like: 'Engineer', cost: 0, debt: 4, types: ['action'],
    text: 'Gain a card costing up to $4. You may trash this. If you do, gain a card costing up to $4.',
    async play(g, p) {
      let c = await g.askSupply(p, { msg: 'Architect: gain a card costing up to $4.', maxCost: 4 });
      if (c) await g.gain(p, c);
      if (!p.inPlay.includes('Architect') || !(await g.askYesNo(p, 'Architect: trash it to gain another card costing up to $4?'))) return;
      if (!g.removeFromPlay(p, 'Architect')) return;
      g.trashCards(p, ['Architect']); g.log(`${p.name} trashes Architect.`);
      c = await g.askSupply(p, { msg: 'Architect: gain another card costing up to $4.', maxCost: 4 });
      if (c) await g.gain(p, c);
    },
  },
  'Old Quarter': {
    like: 'City Quarter', cost: 0, debt: 8, types: ['action'],
    text: '+2 Actions\nReveal your hand. +1 Card per Action card revealed.',
    async play(g, p) {
      p.actions += 2;
      const n = p.hand.filter((c) => g.isAction(p, c)).length;
      g.tainted = true;
      g.log(`${p.name} reveals ${n} Action card(s) and draws ${n}.`);
      g.draw(p, n);
    },
  },
  Sovereign: {
    like: 'Overlord', cost: 0, debt: 8, types: ['action'],
    text: 'Play an Action card from the Supply costing up to $5, leaving it there. (Not a Duration, Reserve or Sovereign.)',
    async play(g, p) {
      const c = await g.askSupply(p, { msg: 'Sovereign: choose an Action card from the Supply (up to $5) to play, leaving it there.', maxCost: 5,
        filter: (n) => isType(n, 'action') && !isType(n, 'duration') && !isType(n, 'reserve') && n !== 'Sovereign' });
      if (!c) return;
      g.log(`${p.name}'s Sovereign plays ${c}.`);
      await g.resolve(p, c);
    },
  },
  'Crown Smith': {
    like: 'Royal Blacksmith', cost: 0, debt: 8, types: ['action'],
    text: '+5 Cards\nReveal your hand; discard the Coppers.',
    async play(g, p) {
      g.draw(p, 5);
      const n = p.hand.filter((c) => c === 'Copper').length;
      if (!n) return;
      p.hand = p.hand.filter((c) => c !== 'Copper');
      for (let k = 0; k < n; k++) p.discard.push('Copper');
      g.log(`${p.name} discards ${n} Copper(s).`);
    },
  },

  // ======================= Events =======================
  'Victory Parade': {
    like: 'Triumph', kind: 'event', cost: 0, debt: 5, types: ['event'],
    text: 'Gain an Estate. If you did, +1 VP per card you\'ve gained this turn.',
    async buy(g, p) { if (await g.gain(p, 'Estate')) { g.addVP(p, p.turn.gains); g.log(`${p.name} takes ${p.turn.gains} VP.`); } },
  },
  Reclaim: {
    like: 'Annex', kind: 'event', cost: 0, debt: 8, types: ['event'],
    text: 'Look through your discard pile. Shuffle all but up to 5 cards from it into your deck. Gain a Duchy.',
    async buy(g, p) {
      const keep = [];
      for (let k = 0; k < 5 && p.discard.length; k++) {
        const names = [...new Set(p.discard)];
        const i = await pickName(g, p, `Reclaim: choose a card to leave in your discard pile (${5 - k} left), or Done to shuffle the rest into your deck.`, names, 'Done');
        if (i < 0) break;
        keep.push(p.discard.splice(p.discard.indexOf(names[i]), 1)[0]);
      }
      p.deck = g.shuffleArr([...p.deck, ...p.discard]);
      p.discard = keep;
      g.tainted = true;
      g.log(`${p.name} shuffles their discard pile into their deck${keep.length ? `, keeping ${keep.length} card(s)` : ''}.`);
      await g.gain(p, 'Duchy');
    },
  },
  Endow: {
    like: 'Donate', kind: 'event', cost: 0, debt: 8, types: ['event'],
    text: 'After this turn, put all cards from your deck and discard pile into your hand, trash any number, shuffle your hand into your deck, then draw 5 cards.',
    async buy(g, p) { p.turn.endow = true; },
  },
  Promote: {
    like: 'Advance', kind: 'event', cost: 0, types: ['event'],
    text: 'You may trash an Action card from your hand. If you do, gain an Action card costing up to $6.',
    async buy(g, p) {
      const s = await g.askHand(p, { msg: 'Promote: you may trash an Action card from your hand.', min: 0, max: 1, filter: (c) => isType(c, 'action'), label: 'Trash' });
      if (!s.length) return;
      g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
      const c = await g.askSupply(p, { msg: 'Promote: gain an Action card costing up to $6.', maxCost: 6, filter: (n) => isType(n, 'action') });
      if (c) await g.gain(p, c);
    },
  },
  Dig: {
    like: 'Delve', kind: 'event', cost: 2, types: ['event'],
    text: '+1 Buy\nGain a Silver.',
    async buy(g, p) { p.buys++; await g.gain(p, 'Silver'); },
  },
  Levy: {
    like: 'Tax', kind: 'event', cost: 2, types: ['event'],
    text: 'Add 2 debt to a Supply pile.\nSetup: add 1 debt to each Supply pile. When a player buys a card, they take the debt from its pile.',
    setup(g) { for (const n of g.supplyPiles()) g.pileDebt[n] = 1; },
    async buy(g, p) {
      const c = await g.askSupply(p, { msg: 'Levy: add 2 debt to a Supply pile (whoever buys from it next takes the debt).', maxCost: 99, maxDebt: 99, includeEmpty: true, filter: (n) => !g.groupOf[n] || g.groupOf[n] === n });
      if (!c) return;
      g.pileDebt[c] = (g.pileDebt[c] || 0) + 2;
      g.log(`${p.name} adds 2 debt to the ${c} pile.`);
    },
  },
  Revel: {
    like: 'Banquet', kind: 'event', cost: 3, types: ['event'],
    text: 'Gain 2 Coppers and a non-Victory card costing up to $5.',
    async buy(g, p) {
      await g.gain(p, 'Copper'); await g.gain(p, 'Copper');
      const c = await g.askSupply(p, { msg: 'Revel: gain a non-Victory card costing up to $5.', maxCost: 5, filter: (n) => !isType(n, 'victory') });
      if (c) await g.gain(p, c);
    },
  },
  Rite: {
    like: 'Ritual', kind: 'event', cost: 4, types: ['event'],
    text: 'Gain a Curse. If you do, trash a card from your hand. +1 VP per $1 it cost.',
    async buy(g, p) {
      if (!(await g.gain(p, 'Curse'))) return;
      const s = await g.askHand(p, { msg: 'Rite: trash a card from your hand for +1 VP per $1 it costs.', min: 1, max: 1, label: 'Trash' });
      if (!s.length) return;
      const v = g.costOf(p.hand[s[0]]);
      g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')} and takes ${v} VP.`);
      g.addVP(p, v);
    },
  },
  'Scorched Fields': {
    like: 'Salt the Earth', kind: 'event', cost: 4, types: ['event'],
    text: '+1 VP\nTrash a Victory card from the Supply.',
    async buy(g, p) {
      g.addVP(p, 1);
      const c = await g.askSupply(p, { msg: 'Scorched Fields: trash a Victory card from the Supply.', maxCost: 99, maxDebt: 99, filter: (n) => isType(n, 'victory') });
      if (!c) return;
      g.supply[c]--;
      g.trashCards(p, [c]);
      g.log(`${p.name} trashes a ${c} from the Supply.`);
    },
  },
  Betrothal: {
    like: 'Wedding', kind: 'event', cost: 4, debt: 3, types: ['event'],
    text: '+1 VP\nGain a Gold.',
    async buy(g, p) { g.addVP(p, 1); await g.gain(p, 'Gold'); },
  },
  Bonanza: {
    like: 'Windfall', kind: 'event', cost: 5, types: ['event'],
    text: 'If your deck and discard pile are empty, gain 3 Golds.',
    async buy(g, p) {
      if (p.deck.length || p.discard.length) { g.log('Your deck or discard pile isn\'t empty, so Bonanza does nothing.'); return; }
      for (let k = 0; k < 3; k++) await g.gain(p, 'Gold');
    },
  },
  'War March': {
    like: 'Conquest', kind: 'event', cost: 6, types: ['event'],
    text: 'Gain 2 Silvers. +1 VP per Silver you\'ve gained this turn.',
    async buy(g, p) {
      await g.gain(p, 'Silver'); await g.gain(p, 'Silver');
      const n = p.turn.gained.filter((c) => c === 'Silver').length;
      g.addVP(p, n); g.log(`${p.name} takes ${n} VP.`);
    },
  },
  Subjugate: {
    like: 'Dominate', kind: 'event', cost: 14, types: ['event'],
    text: 'Gain a Province. If you do, +9 VP.',
    async buy(g, p) { if (await g.gain(p, 'Province')) g.addVP(p, 9); },
  },

  // ======================= Landmarks =======================
  Waterworks: {
    like: 'Aqueduct', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When you gain a Treasure, move 1 VP from its pile to this. When you gain a Victory card, take the VP from this.\nSetup: put 8 VP on the Silver and Gold piles.',
    setup(g) { g.pileVP.Silver = 8; g.pileVP.Gold = 8; g.landmarkVP.Waterworks = 0; },
    async onAnyGain(g, p, name) {
      const h = g.head(name);
      if (isType(name, 'treasure') && g.pileVP[h] > 0) { g.pileVP[h]--; g.landmarkVP.Waterworks++; }
      if (isType(name, 'victory')) g.takeLandmarkVP(p, 'Waterworks');
    },
  },
  Amphitheater: {
    like: 'Arena', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'At the start of your Buy phase, you may discard an Action card. If you do, take 2 VP from here.\nSetup: put 6 VP here per player.',
    setup: lmSetup('Amphitheater'),
    async onEnterBuy(g, p) {
      if (!g.landmarkVP.Amphitheater || !p.hand.some((c) => isType(c, 'action'))) return;
      const s = await g.askHand(p, { msg: 'Amphitheater: you may discard an Action card to take 2 VP.', min: 0, max: 1, filter: (c) => isType(c, 'action'), label: 'Discard' });
      if (!s.length) return;
      g.log(`${p.name} discards ${g.discardIdx(p, s).join(', ')}.`);
      g.takeLandmarkVP(p, 'Amphitheater', 2);
    },
  },
  'Brigand Camp': {
    like: 'Bandit Fort', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, −2 VP for each Silver and each Gold you have.',
    score: (n) => -2 * ((n.Silver || 0) + (n.Gold || 0)),
  },
  Chantry: {
    like: 'Basilica', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When you buy a card, if you have $2 or more left, take 2 VP from here.\nSetup: put 6 VP here per player.',
    setup: lmSetup('Chantry'),
    async onAnyBuy(g, p) { if (p.coins >= 2) g.takeLandmarkVP(p, 'Chantry', 2); },
  },
  'Hot Springs': {
    like: 'Baths', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When you end your turn without having gained a card, take 2 VP from here.\nSetup: put 6 VP here per player.',
    setup: lmSetup('Hot Springs'),
    async onEndTurn(g, p) { if (!p.turn.gains) g.takeLandmarkVP(p, 'Hot Springs', 2); },
  },
  'Old Battleground': {
    like: 'Battlefield', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When you gain a Victory card, take 2 VP from here.\nSetup: put 6 VP here per player.',
    setup: lmSetup('Old Battleground'),
    async onAnyGain(g, p, name) { if (isType(name, 'victory')) g.takeLandmarkVP(p, 'Old Battleground', 2); },
  },
  Arcade: {
    like: 'Colonnade', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When you buy an Action card, if you have a copy of it in play, take 2 VP from here.\nSetup: put 6 VP here per player.',
    setup: lmSetup('Arcade'),
    async onAnyBuy(g, p, name) { if (isType(name, 'action') && p.inPlay.includes(name)) g.takeLandmarkVP(p, 'Arcade', 2); },
  },
  'Desecrated Altar': {
    like: 'Defiled Shrine', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When you gain an Action, move 1 VP from its pile to this. When you buy a Curse, take the VP from this.\nSetup: put 2 VP on each non-Gathering Action Supply pile.',
    setup(g) {
      g.landmarkVP['Desecrated Altar'] = 0;
      for (const n of g.supplyPiles()) if (isType(n, 'action') && !CARDS[n].gathering) g.pileVP[n] = (g.pileVP[n] || 0) + 2;
    },
    async onAnyGain(g, p, name) {
      const h = g.head(name);
      if (isType(name, 'action') && g.pileVP[h] > 0) { g.pileVP[h]--; g.landmarkVP['Desecrated Altar']++; }
    },
    async onAnyBuy(g, p, name) { if (name === 'Curse') g.takeLandmarkVP(p, 'Desecrated Altar'); },
  },
  'Penny Well': {
    like: 'Fountain', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, 15 VP if you have at least 10 Coppers.',
    score: (n) => ((n.Copper || 0) >= 10 ? 15 : 0),
  },
  'Treasure Hall': {
    like: 'Keep', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, 5 VP per differently named Treasure you have that you have more copies of than each other player, or are tied for having the most of.',
    score(n, g, p) {
      if (!g || !p) return 0;
      const others = g.others(p).map((o) => g.allCards(o));
      return Object.keys(n).filter((c) => isType(c, 'treasure') && others.every((all) => all.filter((x) => x === c).length <= n[c])).length * 5;
    },
  },
  Maze: {
    like: 'Labyrinth', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When you gain a 2nd card in one of your turns, take 2 VP from here.\nSetup: put 6 VP here per player.',
    setup: lmSetup('Maze'),
    async onAnyGain(g, p) { if (p === g.cur && p.turn.gains === 2) g.takeLandmarkVP(p, 'Maze', 2); },
  },
  'High Pass': {
    like: 'Mountain Pass', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When you are the first player to gain a Province, after that turn, each player bids once, up to 40 debt, ending with you. The high bidder gets +8 VP and takes the debt they bid.',
    async onAnyGain(g, p, name) {
      if (name !== 'Province' || g.highPass) return;
      g.highPass = { by: p.id, done: false };
      g.log(`${p.name} is the first to gain a Province: everyone bids for High Pass after this turn.`);
    },
  },
  Gallery: {
    like: 'Museum', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, 2 VP per differently named card you have.',
    score: (n) => 2 * Object.keys(n).length,
  },
  Monolith: {
    like: 'Obelisk', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, 2 VP per card you have from the chosen pile.\nSetup: choose a random Action Supply pile.',
    setup(g) {
      const piles = g.supplyPiles().filter((n) => isType(n, 'action'));
      g.monolith = piles.length ? piles[g.rand(piles.length)] : null;
      if (g.monolith) g.log(`Monolith: the chosen pile is ${g.monolith}.`);
    },
    score(n, g) {
      if (!g || !g.monolith) return 0;
      return 2 * Object.entries(n).filter(([c]) => g.head(c) === g.monolith).reduce((s, [, k]) => s + k, 0);
    },
  },
  Grove: {
    like: 'Orchard', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, 4 VP per differently named Action card you have 3 or more copies of.',
    score: (n) => 4 * Object.keys(n).filter((c) => isType(c, 'action') && n[c] >= 3).length,
  },
  'Throne Hall': {
    like: 'Palace', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, 3 VP per set you have of Copper, Silver and Gold.',
    score: (n) => 3 * Math.min(n.Copper || 0, n.Silver || 0, n.Gold || 0),
  },
  Barrow: {
    like: 'Tomb', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When you trash a card, +1 VP.',
    async onAnyTrash(g, p) { g.addVP(p, 1); },
  },
  Spire: {
    like: 'Tower', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, 1 VP per non-Victory card you have from an empty Supply pile.',
    score(n, g) {
      if (!g) return 0;
      return Object.entries(n).filter(([c]) => !isType(c, 'victory') && g.pileEmpty(g.head(c))).reduce((s, [, k]) => s + k, 0);
    },
  },
  'Victory Gate': {
    like: 'Triumphal Arch', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, 3 VP per copy you have of your 2nd most common Action card (if it\'s a tie, count either).',
    score(n) {
      const k = Object.entries(n).filter(([c]) => isType(c, 'action')).map(([, v]) => v).sort((a, b) => b - a);
      return 3 * (k[1] || 0);
    },
  },
  Rampart: {
    like: 'Wall', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, −1 VP per card you have after the first 15.',
    score: (n) => -Math.max(0, Object.values(n).reduce((a, b) => a + b, 0) - 15),
  },
  Lair: {
    like: 'Wolf Den', kind: 'landmark', cost: 0, types: ['landmark'],
    text: 'When scoring, −3 VP per card you have exactly one copy of.',
    score: (n) => -3 * Object.values(n).filter((v) => v === 1).length,
  },
};
