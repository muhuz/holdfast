'use strict';
// Seaside pack: a 1:1 recreation of the effects of Dominion: Seaside (2nd edition), with Holdfast's own names,
// wording and art. `like` records which card each one plays like.
const { isType } = require('./lib');

const rightOf = (g, p) => { const n = g.players.length, i = g.players.indexOf(p); return g.players[(i - 1 + n) % n]; };
async function discardN(g, p, n, label) {
  const k = Math.min(n, p.hand.length);
  if (!k) return;
  const s = await g.askHand(p, { msg: `${label}: discard ${k} card${k > 1 ? 's' : ''}.`, min: k, max: k, label: 'Discard' });
  g.discardIdx(p, s);
  g.log(`${p.name} discards ${s.length} card(s).`);
}

module.exports = {
  // ======================= $2 =======================
  'Hold Chest': {
    like: 'Haven', cost: 2, types: ['action', 'duration'],
    text: '+1 Card\n+1 Action\nSet aside a card from your hand face down (under this). At the start of your next turn, put it into your hand.',
    async play(g, p) {
      g.draw(p, 1); p.actions++;
      if (!p.hand.length) return 'discard';
      const s = await g.askHand(p, { msg: 'Hold Chest: set aside a card for your next turn.', min: 1, max: 1, label: 'Set aside' });
      p.setAside.push(g.removeIdx(p, s));
      g.log(`${p.name} sets aside a card.`);
    },
    async next(g, p) { p.hand.push(...(p.setAside.shift() || [])); },
  },
  'Signal Fire': {
    like: 'Lighthouse', cost: 2, types: ['action', 'duration'],
    text: '+1 Action\n+$1\nAt the start of your next turn: +$1.\nUntil then, when another player plays an Attack card, it doesn\'t affect you.',
    async play(g, p) { p.actions++; g.coin(p, 1); },
    async next(g, p) { g.coin(p, 1); },
  },
  'Reef Hamlet': {
    like: 'Native Village', cost: 2, types: ['action'],
    text: '+2 Actions\nChoose one: put the top card of your deck face down on your Reef Hamlet mat (you may look at those cards at any time); or put all the cards from your mat into your hand.',
    async play(g, p) {
      p.actions += 2;
      const i = await g.askChoice(p, 'Reef Hamlet: choose one.', ['Put the top card of your deck on your mat', `Put the ${p.nativeMat.length} card(s) from your mat into your hand`]);
      if (i === 0) {
        const c = g.topCard(p);
        if (c) { p.nativeMat.push(c); g.log(`${p.name} puts the top card of their deck on their Reef Hamlet mat.`); }
      } else {
        g.log(`${p.name} takes ${p.nativeMat.length} card(s) from their Reef Hamlet mat.`);
        p.hand.push(...p.nativeMat); p.nativeMat = [];
      }
    },
  },

  // ======================= $3 =======================
  Sextant: {
    like: 'Astrolabe', cost: 3, types: ['treasure', 'duration'], coin: 1,
    text: 'Now and at the start of your next turn:\n+$1\n+1 Buy',
    async play(g, p) { p.buys++; },
    async next(g, p) { g.coin(p, 1); p.buys++; },
  },
  'Fishing Cove': {
    like: 'Fishing Village', cost: 3, types: ['action', 'duration'],
    text: '+2 Actions\n+$1\nAt the start of your next turn: +1 Action and +$1.',
    async play(g, p) { p.actions += 2; g.coin(p, 1); },
    async next(g, p) { p.actions++; g.coin(p, 1); },
  },
  'Watch Post': {
    like: 'Lookout', cost: 3, types: ['action'],
    text: '+1 Action\nLook at the top 3 cards of your deck. Trash one of them. Discard one of them. Put the other one back on top of your deck.',
    async play(g, p) {
      p.actions++;
      const look = [];
      for (let i = 0; i < 3; i++) { const c = g.topCard(p); if (c) look.push(c); }
      if (!look.length) return;
      const t = await g.askChoice(p, 'Watch Post: trash one of these.', look);
      const [trashed] = look.splice(t, 1);
      g.trash.push(trashed); g.log(`${p.name} trashes ${trashed}.`);
      if (!look.length) return;
      const d = await g.askChoice(p, 'Watch Post: discard one of these.', look);
      const [disc] = look.splice(d, 1);
      p.discard.push(disc); g.log(`${p.name} discards ${disc}.`);
      if (look.length) p.deck.push(look[0]);
    },
  },
  Parrot: {
    like: 'Monkey', cost: 3, types: ['action', 'duration'],
    text: 'Until your next turn, when the player to your right gains a card, +1 Card.\nAt the start of your next turn, +1 Card.',
    async play() {},
    async next(g, p) { g.draw(p, 1); },
  },
  Portolan: {
    like: 'Sea Chart', cost: 3, types: ['action'],
    text: '+1 Card\n+1 Action\nReveal the top card of your deck. If you have a copy of it in play, put it into your hand.',
    async play(g, p) {
      g.draw(p, 1); p.actions++;
      const c = g.topCard(p);
      if (!c) return;
      if (p.inPlay.includes(c)) { p.hand.push(c); g.log(`${p.name} reveals ${c} and puts it into their hand.`); }
      else { p.deck.push(c); g.log(`${p.name} reveals ${c} and leaves it on their deck.`); }
    },
  },
  Bootleggers: {
    like: 'Smugglers', cost: 3, types: ['action'],
    text: 'Gain a copy of a card costing up to $6 that the player to your right gained on their last turn.',
    async play(g, p) {
      const r = rightOf(g, p);
      const opts = r === p ? [] : [...new Set(r.lastGained)];
      const pick = await g.askSupply(p, { msg: `Bootleggers: gain a copy of a card ${r.name} gained on their last turn.`, maxCost: 6, filter: (n) => opts.includes(n) });
      if (pick) await g.gain(p, pick);
      else g.log(`${p.name} has nothing to gain with Bootleggers.`);
    },
  },
  Dockshed: {
    like: 'Warehouse', cost: 3, types: ['action'],
    text: '+3 Cards\n+1 Action\nDiscard 3 cards.',
    async play(g, p) { g.draw(p, 3); p.actions++; await discardN(g, p, 3, 'Dockshed'); },
  },

  // ======================= $4 =======================
  'Harbor Chain': {
    like: 'Blockade', cost: 4, types: ['action', 'duration', 'attack'],
    text: 'Gain a card costing up to $4, setting it aside. At the start of your next turn, put it into your hand.\nWhile it\'s set aside, when another player gains a copy of it on their turn, they gain a Curse.',
    async play(g, p) {
      const pick = await g.askSupply(p, { msg: 'Harbor Chain: gain a card costing up to $4 (set aside until your next turn).', maxCost: 4 });
      if (!pick) return 'discard';
      const before = p.setAside.length;
      await g.gain(p, pick, 'setAside');
      if (p.setAside.length === before) return 'discard'; // it went somewhere else (e.g. trashed by Beacon Tower)
      const hit = await g.attack(p, async () => {});
      g.lingering.push({ kind: 'blockade', owner: p.id, targets: hit.map((o) => o.id), card: pick });
    },
    async next(g, p) { p.hand.push(...(p.setAside.shift() || [])); },
  },
  'Supply Barge': {
    like: 'Caravan', cost: 4, types: ['action', 'duration'],
    text: '+1 Card\n+1 Action\nAt the start of your next turn, +1 Card.',
    async play(g, p) { g.draw(p, 1); p.actions++; },
    async next(g, p) { g.draw(p, 1); },
  },
  Pickpocket: {
    like: 'Cutpurse', cost: 4, types: ['action', 'attack'],
    text: '+$2\nEach other player discards a Copper (or reveals a hand with no Copper).',
    async play(g, p) {
      g.coin(p, 2);
      await g.attack(p, async (o) => {
        const i = o.hand.indexOf('Copper');
        if (i >= 0) { o.hand.splice(i, 1); o.discard.push('Copper'); g.log(`${o.name} discards a Copper.`); }
        else g.log(`${o.name} reveals a hand with no Copper: ${o.hand.join(', ') || '(empty)'}.`);
      });
    },
  },
  Atoll: {
    like: 'Island', cost: 4, types: ['action', 'victory'], vp: 2,
    text: 'Put this and a card from your hand onto your Atoll mat.\n2 VP',
    async play(g, p) {
      if (g.removeFromPlay(p, 'Atoll')) { p.islandMat.push('Atoll'); }
      if (!p.hand.length) { g.log(`${p.name} puts Atoll on their Atoll mat.`); return; }
      const s = await g.askHand(p, { msg: 'Atoll: put a card from your hand onto your Atoll mat.', min: 1, max: 1, label: 'Set aside' });
      const [c] = g.removeIdx(p, s);
      p.islandMat.push(c);
      g.log(`${p.name} puts Atoll and ${c} on their Atoll mat.`);
    },
  },
  Deckhand: {
    like: 'Sailor', cost: 4, types: ['action', 'duration'],
    text: '+1 Action\nOnce this turn, when you gain a Duration card, you may play it.\nAt the start of your next turn, +$2 and you may trash a card from your hand.',
    async play(g, p) { p.actions++; if (p === g.cur) p.turn.sailor++; },
    async next(g, p) {
      g.coin(p, 2);
      const s = await g.askHand(p, { msg: 'Deckhand: you may trash a card from your hand.', min: 0, max: 1, label: 'Trash' });
      if (s.length) g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
    },
  },
  Wrecker: {
    like: 'Salvager', cost: 4, types: ['action'],
    text: '+1 Buy\nTrash a card from your hand. +$ equal to its cost.',
    async play(g, p) {
      p.buys++;
      if (!p.hand.length) return;
      const s = await g.askHand(p, { msg: 'Wrecker: trash a card from your hand (+$ equal to its cost).', min: 1, max: 1, label: 'Trash' });
      const [c] = g.trashIdx(p, s);
      const v = g.costOf(c, p);
      g.log(`${p.name} trashes ${c} for +$${v}.`);
      g.coin(p, v);
    },
  },
  'Rock Pools': {
    like: 'Tide Pools', cost: 4, types: ['action', 'duration'],
    text: '+3 Cards\n+1 Action\nAt the start of your next turn, discard 2 cards.',
    async play(g, p) { g.draw(p, 3); p.actions++; },
    async next(g, p) { await discardN(g, p, 2, 'Rock Pools'); },
  },
  'Torn Map': {
    like: 'Treasure Map', cost: 4, types: ['action'],
    text: 'Trash this and a Torn Map from your hand. If you trashed two Torn Maps, gain 4 Golds onto your deck.',
    async play(g, p) {
      let n = 0;
      if (g.removeFromPlay(p, 'Torn Map')) { g.trash.push('Torn Map'); n++; }
      const i = p.hand.indexOf('Torn Map');
      if (i >= 0) { p.hand.splice(i, 1); g.trash.push('Torn Map'); n++; }
      g.log(`${p.name} trashes ${n} Torn Map(s).`);
      if (n === 2) for (let k = 0; k < 4; k++) await g.gain(p, 'Gold', 'deck');
    },
  },

  // ======================= $5 =======================
  Souk: {
    like: 'Bazaar', cost: 5, types: ['action'],
    text: '+1 Card\n+2 Actions\n+$1',
    async play(g, p) { g.draw(p, 1); p.actions += 2; g.coin(p, 1); },
  },
  Privateer: {
    like: 'Corsair', cost: 5, types: ['action', 'duration', 'attack'],
    text: '+$2\nAt the start of your next turn, +1 Card.\nUntil then, each other player trashes the first Silver or Gold they play each turn.',
    async play(g, p) {
      g.coin(p, 2);
      const hit = await g.attack(p, async () => {});
      g.lingering.push({ kind: 'corsair', owner: p.id, targets: hit.map((o) => o.id) });
    },
    async next(g, p) { g.draw(p, 1); },
  },
  'Trade Cog': {
    like: 'Merchant Ship', cost: 5, types: ['action', 'duration'],
    text: 'Now and at the start of your next turn: +$2.',
    async play(g, p) { g.coin(p, 2); },
    async next(g, p) { g.coin(p, 2); },
  },
  'Far Station': {
    like: 'Outpost', cost: 5, types: ['action', 'duration'],
    text: 'If this is the first time you played a Far Station this turn, and the previous turn wasn\'t yours, then take an extra turn after this one, and you only draw 3 cards for your next hand.',
    async play(g, p) {
      const first = !p.turn.outpostPlayed;
      p.turn.outpostPlayed = true;
      if (!first || p !== g.cur || g.prevTurnPlayer === p) { g.log('Far Station does nothing.'); return 'discard'; }
      p.turn.outpost = true;
      g.log(`${p.name} will take an extra turn after this one (with a 3-card hand).`);
    },
    async next() {},
  },
  Buccaneer: {
    like: 'Pirate', cost: 5, types: ['action', 'duration', 'reaction'],
    text: 'At the start of your next turn, gain a Treasure costing up to $6 to your hand.\nWhen any player gains a Treasure, you may play this from your hand.',
    async play() {},
    async next(g, p) {
      const pick = await g.askSupply(p, { msg: 'Buccaneer: gain a Treasure costing up to $6 to your hand.', maxCost: 6, filter: (n) => isType(n, 'treasure') });
      if (pick) await g.gain(p, pick, 'hand');
    },
  },
  'Storm Witch': {
    like: 'Sea Witch', cost: 5, types: ['action', 'duration', 'attack'],
    text: '+2 Cards\nEach other player gains a Curse.\nAt the start of your next turn, +2 Cards, then discard 2 cards.',
    async play(g, p) { g.draw(p, 2); await g.attack(p, async (o) => { await g.gain(o, 'Curse'); }); },
    async next(g, p) { g.draw(p, 2); await discardN(g, p, 2, 'Storm Witch'); },
  },
  Strategist: {
    like: 'Tactician', cost: 5, types: ['action', 'duration'],
    text: 'If you have at least one card in hand: discard your hand, and at the start of your next turn, +5 Cards, +1 Action, and +1 Buy.',
    async play(g, p) {
      if (!p.hand.length) return 'discard';
      g.log(`${p.name} discards their hand (${p.hand.length} cards).`);
      p.discard.push(...p.hand); p.hand = [];
    },
    async next(g, p) { g.draw(p, 5); p.actions++; p.buys++; },
  },
  'Pay Chest': {
    like: 'Treasury', cost: 5, types: ['action'],
    text: '+1 Card\n+1 Action\n+$1\nAt the end of your Buy phase this turn, if you didn\'t gain a Victory card in it, you may put this onto your deck.',
    async play(g, p) { g.draw(p, 1); p.actions++; g.coin(p, 1); },
  },
  Quay: {
    like: 'Wharf', cost: 5, types: ['action', 'duration'],
    text: 'Now and at the start of your next turn: +2 Cards and +1 Buy.',
    async play(g, p) { g.draw(p, 2); p.buys++; },
    async next(g, p) { g.draw(p, 2); p.buys++; },
  },
};
