'use strict';
// Heartland: the core set.
const { CARDS, isType } = require('./lib');

module.exports = {
  // ---- Base cards ----
  Copper:   { basic: true, cost: 0, types: ['treasure'], coin: 1, text: '+$1' },
  Silver:   { basic: true, cost: 3, types: ['treasure'], coin: 2, text: '+$2' },
  Gold:     { basic: true, cost: 6, types: ['treasure'], coin: 3, text: '+$3' },
  Estate:   { basic: true, cost: 2, types: ['victory'], vp: 1, text: '1 VP' },
  Duchy:    { basic: true, cost: 5, types: ['victory'], vp: 3, text: '3 VP' },
  Province: { basic: true, cost: 8, types: ['victory'], vp: 6, text: '6 VP' },
  Curse:    { basic: true, cost: 0, types: ['curse'], vp: -1, text: '-1 VP' },

  // ---- Kingdom cards ----
  Sifter: {
    cost: 2, types: ['action'], text: '+1 Action\nDiscard any number of cards, then draw that many.',
    async play(g, p) {
      p.actions++;
      const s = await g.askHand(p, { msg: 'Sifter: discard any number of cards, then draw that many.', min: 0, max: 99, label: 'Discard' });
      if (s.length) { g.discardIdx(p, s); g.log(`${p.name} discards ${s.length} card(s) and draws ${s.length}.`); g.draw(p, s.length); }
    },
  },
  Hermitage: {
    cost: 2, types: ['action'], text: 'Trash up to 4 cards from your hand.',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Hermitage: trash up to 4 cards from your hand.', min: 0, max: 4, label: 'Trash' });
      if (s.length) g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
    },
  },
  Palisade: {
    cost: 2, types: ['action', 'reaction'], blocksAttack: true, text: '+2 Cards\nWhen another player plays an Attack, you may reveal this from your hand to block it.',
    async play(g, p) { g.draw(p, 2); },
  },
  Waystation: {
    cost: 3, types: ['action'], text: '+1 Card\n+2 Actions',
    async play(g, p) { g.draw(p, 1); p.actions += 2; },
  },
  'Lumber Camp': {
    cost: 3, types: ['action'], text: '+1 Buy\n+$2',
    async play(g, p) { p.buys++; g.coin(p, 2); },
  },
  Carpenter: {
    cost: 3, types: ['action'], text: 'Gain a card costing up to $4.',
    async play(g, p) {
      const c = await g.askSupply(p, { msg: 'Carpenter: gain a card costing up to $4.', maxCost: 4 });
      if (c) await g.gain(p, c);
    },
  },
  Forge: {
    cost: 4, types: ['action'], text: '+3 Cards',
    async play(g, p) { g.draw(p, 3); },
  },
  Raiders: {
    cost: 4, types: ['action', 'attack'], text: '+$2\nEach other player discards down to 3 cards in hand.',
    async play(g, p) {
      g.coin(p, 2);
      await g.attack(p, async (o) => {
        const n = o.hand.length - 3;
        if (n <= 0) return;
        const s = await g.askHand(o, { msg: `${p.name}'s Raiders: discard ${n} card(s).`, min: n, max: n, label: 'Discard' });
        g.log(`${o.name} discards ${g.discardIdx(o, s).join(', ')}.`);
      });
    },
  },
  Pawnbroker: {
    cost: 4, types: ['action'], text: 'You may trash a Copper from your hand for +$3.',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Pawnbroker: trash a Copper for +$3?', min: 0, max: 1, filter: (c) => c === 'Copper', label: 'Trash' });
      if (s.length) { g.trashIdx(p, s); g.coin(p, 3); g.log(`${p.name} trashes a Copper for +$3.`); }
    },
  },
  Renovate: {
    cost: 4, types: ['action'], text: 'Trash a card from your hand. Gain a card costing up to $2 more than it.',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Renovate: choose a card to trash.', min: 1, max: 1, label: 'Trash' });
      if (!s.length) return;
      const [t] = g.trashIdx(p, s);
      g.log(`${p.name} trashes ${t}.`);
      const c = await g.askSupply(p, { msg: `Renovate: gain a card costing up to $${CARDS[t].cost + 2}.`, maxCost: CARDS[t].cost + 2, maxDebt: CARDS[t].debt || 0 });
      if (c) await g.gain(p, c);
    },
  },
  Encore: {
    cost: 4, types: ['action'], text: 'You may play an Action card from your hand twice.',
    async play(g, p) { await g.playMultiple(p, 2, 'Encore'); },
  },
  'Tax Collector': {
    cost: 4, types: ['action', 'attack'], text: 'Gain a Silver onto your deck. Each other player puts a Victory card from their hand onto their deck (or reveals a hand with none).',
    async play(g, p) {
      await g.gain(p, 'Silver', 'deck');
      await g.attack(p, async (o) => {
        const idx = o.hand.map((c, i) => i).filter((i) => isType(o.hand[i], 'victory'));
        if (!idx.length) { g.log(`${o.name} reveals a hand with no Victory cards.`); return; }
        let pick = [idx[0]];
        if (new Set(idx.map((i) => o.hand[i])).size > 1) {
          pick = await g.askHand(o, { msg: `${p.name}'s Tax Collector: put a Victory card onto your deck.`, min: 1, max: 1, filter: (c) => isType(c, 'victory'), label: 'Put on deck' });
        }
        const [n] = g.removeIdx(o, pick);
        o.deck.push(n);
        g.log(`${o.name} puts ${n} onto their deck.`);
      });
    },
  },
  Orchard: {
    cost: 4, types: ['victory'], text: 'Worth 1 VP for every 10 cards you own (round down).',
  },
  'Trade Fair': {
    cost: 5, types: ['action'], text: '+1 Card\n+1 Action\n+1 Buy\n+$1',
    async play(g, p) { g.draw(p, 1); p.actions++; p.buys++; g.coin(p, 1); },
  },
  Study: {
    cost: 5, types: ['action'], text: '+2 Cards\n+1 Action',
    async play(g, p) { g.draw(p, 2); p.actions++; },
  },
  Carnival: {
    cost: 5, types: ['action'], text: '+2 Actions\n+1 Buy\n+$2',
    async play(g, p) { p.actions += 2; p.buys++; g.coin(p, 2); },
  },
  'Council Hall': {
    cost: 5, types: ['action'], text: '+4 Cards\n+1 Buy\nEach other player draws a card.',
    async play(g, p) { g.draw(p, 4); p.buys++; for (const o of g.others(p)) g.draw(o, 1); },
  },
  Hexer: {
    cost: 5, types: ['action', 'attack'], text: '+2 Cards\nEach other player gains a Curse.',
    async play(g, p) {
      g.draw(p, 2);
      await g.attack(p, async (o) => { await g.gain(o, 'Curse'); });
    },
  },
  Smelter: {
    cost: 5, types: ['action'], text: 'You may trash a Treasure from your hand. Gain a Treasure to your hand costing up to $3 more than it.',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Smelter: trash a Treasure to upgrade it?', min: 0, max: 1, filter: (c) => isType(c, 'treasure'), label: 'Trash' });
      if (!s.length) return;
      const [t] = g.trashIdx(p, s);
      g.log(`${p.name} trashes ${t}.`);
      const c = await g.askSupply(p, { msg: `Smelter: gain a Treasure costing up to $${CARDS[t].cost + 3} to your hand.`, maxCost: CARDS[t].cost + 3, filter: (n) => isType(n, 'treasure') });
      if (c) await g.gain(p, c, 'hand');
    },
  },
  Archive: {
    cost: 5, types: ['action'], text: 'Draw until you have 7 cards in hand.',
    async play(g, p) { while (p.hand.length < 7) { if (!g.draw(p, 1).length) break; } },
  },
  Highwayman: {
    cost: 5, types: ['action', 'attack'], text: 'Gain a Gold. Each other player reveals the top 2 cards of their deck, trashes a revealed Treasure other than Copper, and discards the rest.',
    async play(g, p) {
      await g.gain(p, 'Gold');
      await g.attack(p, async (o) => {
        const rev = [];
        for (let i = 0; i < 2; i++) { const c = g.topCard(o); if (c) rev.push(c); }
        if (!rev.length) return;
        const tr = rev.filter((c) => isType(c, 'treasure') && c !== 'Copper').sort((a, b) => CARDS[a].cost - CARDS[b].cost);
        let msg = `${o.name} reveals ${rev.join(', ')}`;
        if (tr.length) { rev.splice(rev.indexOf(tr[0]), 1); g.trashCards(o, [tr[0]]); msg += ` and trashes ${tr[0]}`; }
        o.discard.push(...rev);
        g.log(msg + '.');
      });
    },
  },
  'Master Craftsman': {
    cost: 6, types: ['action'], text: 'Gain a card to your hand costing up to $5. Put a card from your hand onto your deck.',
    async play(g, p) {
      const c = await g.askSupply(p, { msg: 'Master Craftsman: gain a card costing up to $5 to your hand.', maxCost: 5 });
      if (c) await g.gain(p, c, 'hand');
      if (!p.hand.length) return;
      const s = await g.askHand(p, { msg: 'Master Craftsman: put a card from your hand onto your deck.', min: 1, max: 1, label: 'Put on deck' });
      const [n] = g.removeIdx(p, s);
      p.deck.push(n);
      g.log(`${p.name} puts a card onto their deck.`);
    },
  },
};
