'use strict';
// Prosperity pack: a 1:1 recreation of the effects of Dominion: Prosperity (2nd edition, 2022),
// with Holdfast's own names, wording and art. `like` records which card each one plays like.
const { CARDS, isType } = require('./lib');

const treasures = (p) => p.inPlay.filter((c) => isType(c, 'treasure')).length;

module.exports = {
  Platinum: { basic: true, cost: 9, types: ['treasure'], coin: 5, text: '+$5', like: 'Platinum' },
  Colony: { basic: true, cost: 11, types: ['victory'], vp: 10, text: '10 VP', like: 'Colony' },

  Hammerstone: {
    like: 'Anvil', cost: 3, types: ['treasure'], coin: 1,
    text: '+$1\nYou may discard a Treasure to gain a card costing up to $4.',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Hammerstone: discard a Treasure to gain a card costing up to $4?', min: 0, max: 1, filter: (c) => isType(c, 'treasure'), label: 'Discard' });
      if (!s.length) return;
      g.log(`${p.name} discards ${g.discardIdx(p, s).join(', ')}.`);
      const c = await g.askSupply(p, { msg: 'Hammerstone: gain a card costing up to $4.', maxCost: 4 });
      if (c) await g.gain(p, c);
    },
  },
  Treasury: {
    like: 'Bank', cost: 7, types: ['treasure'], coin: 0,
    text: 'When you play this, +$1 per Treasure you have in play (counting this).',
    async play(g, p) { g.coin(p, treasures(p)); },
  },
  Almoner: {
    like: 'Bishop', cost: 4, types: ['action'],
    text: '+$1\n+1 VP token\nTrash a card from your hand. +1 VP token per $2 it costs (round down). Each other player may trash a card from their hand.',
    async play(g, p) {
      g.coin(p, 1); g.addVP(p, 1);
      const s = await g.askHand(p, { msg: 'Almoner: trash a card from your hand.', min: 1, max: 1, label: 'Trash' });
      if (s.length) {
        const cost = g.costOf(p.hand[s[0]]);
        const [t] = g.trashIdx(p, s);
        g.addVP(p, Math.floor(cost / 2));
        g.log(`${p.name} trashes ${t} for ${Math.floor(cost / 2)} VP.`);
      }
      for (const o of g.others(p)) {
        const t = await g.askHand(o, { msg: `${p.name}'s Almoner: you may trash a card from your hand.`, min: 0, max: 1, label: 'Trash' });
        if (t.length) g.log(`${o.name} trashes ${g.trashIdx(o, t).join(', ')}.`);
      }
    },
  },
  Quack: {
    like: 'Charlatan', cost: 5, types: ['action', 'attack'],
    text: '+$3\nEach other player gains a Curse.\nIn games using this, Curse is also a Treasure worth $1.',
    async play(g, p) {
      g.coin(p, 3);
      await g.attack(p, async (o) => { await g.gain(o, 'Curse'); });
    },
  },
  Boomtown: {
    like: 'City', cost: 5, types: ['action'],
    text: '+1 Card\n+2 Actions\nIf there are one or more empty Supply piles, +1 Card. If there are two or more, +1 Buy and +$1.',
    async play(g, p) {
      const empty = g.emptyPiles();
      g.draw(p, empty >= 1 ? 2 : 1); p.actions += 2;
      if (empty >= 2) { p.buys++; g.coin(p, 1); }
    },
  },
  Bailiff: {
    like: 'Clerk', cost: 4, types: ['action', 'reaction', 'attack'], startOfTurn: true,
    text: '+$2\nEach other player with 5 or more cards in hand puts one of them onto their deck.\nAt the start of your turn, you may play this from your hand (it doesn\'t use an Action).',
    async play(g, p) {
      g.coin(p, 2);
      await g.attack(p, async (o) => {
        if (o.hand.length < 5) return;
        const s = await g.askHand(o, { msg: `${p.name}'s Bailiff: put a card from your hand onto your deck.`, min: 1, max: 1, label: 'Put on deck' });
        const [c] = g.removeIdx(o, s);
        o.deck.push(c);
        g.log(`${o.name} puts a card onto their deck.`);
      });
    },
  },
  'Tithe Box': {
    like: 'Collection', cost: 5, types: ['treasure'], coin: 2,
    text: '+$2\n+1 Buy\nThis turn, when you gain an Action card, +1 VP token.',
    async play(g, p) { p.buys++; p.turn.collection++; },
  },
  'Scrying Orb': {
    like: 'Crystal Ball', cost: 5, types: ['treasure'], coin: 1,
    text: '+$1\nLook at the top card of your deck. You may trash it, discard it, or, if it\'s an Action or Treasure, play it.',
    async play(g, p) {
      const c = g.topCard(p);
      if (!c) return;
      const opts = ['Leave it on top', `Trash ${c}`, `Discard ${c}`];
      if (isType(c, 'action') || isType(c, 'treasure')) opts.push(`Play ${c}`);
      const i = await g.askChoice(p, `Scrying Orb: the top card of your deck is ${c}.`, opts);
      if (i === 0) p.deck.push(c);
      else if (i === 1) { g.trash.push(c); g.log(`${p.name} trashes ${c} from their deck.`); }
      else if (i === 2) { p.discard.push(c); g.log(`${p.name} discards ${c} from their deck.`); }
      else { p.inPlay.push(c); g.log(`${p.name} plays ${c} from their deck.`); await g.playFromAnywhere(p, c); }
    },
  },
  Expansion: {
    like: 'Expand', cost: 7, types: ['action'],
    text: 'Trash a card from your hand. Gain a card costing up to $3 more than it.',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Expansion: choose a card to trash.', min: 1, max: 1, label: 'Trash' });
      if (!s.length) return;
      const cost = g.costOf(p.hand[s[0]]);
      const [t] = g.trashIdx(p, s);
      g.log(`${p.name} trashes ${t}.`);
      const c = await g.askSupply(p, { msg: `Expansion: gain a card costing up to $${cost + 3}.`, maxCost: cost + 3, maxDebt: CARDS[t].debt || 0 });
      if (c) await g.gain(p, c);
    },
  },
  Foundry: {
    like: 'Forge', cost: 7, types: ['action'],
    text: 'Trash any number of cards from your hand. Gain a card costing exactly the total $ cost of the trashed cards.',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Foundry: trash any number of cards. You\'ll gain a card costing exactly their total.', min: 0, max: 99, label: 'Trash' });
      const total = s.reduce((t, i) => t + g.costOf(p.hand[i]), 0);
      if (s.length) g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')} (total $${total}).`);
      const c = await g.askSupply(p, { msg: `Foundry: gain a card costing exactly $${total}.`, exactCost: total });
      if (c) await g.gain(p, c);
      else g.log(`There's no card costing exactly $${total} to gain.`);
    },
  },
  'Bazaar Row': {
    like: 'Grand Market', cost: 6, types: ['action'],
    text: '+1 Card\n+1 Action\n+1 Buy\n+$2\nYou can\'t buy this if you have any Coppers in play.',
    canBuy: (g, p) => !p.inPlay.includes('Copper'),
    async play(g, p) { g.draw(p, 1); p.actions++; p.buys++; g.coin(p, 2); },
  },
  Stockpile: {
    like: 'Hoard', cost: 6, types: ['treasure'], coin: 2,
    text: '+$2\nThis turn, when you gain a Victory card, if you bought it, gain a Gold.',
    async play(g, p) { p.turn.hoard++; },
  },
  Speculation: {
    like: 'Investment', cost: 4, types: ['treasure'], coin: 0,
    text: 'Trash a card from your hand. Choose one: +$1; or trash this to reveal your hand for +1 VP token per differently named Treasure there.',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Speculation: trash a card from your hand.', min: 1, max: 1, label: 'Trash' });
      if (s.length) g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
      const kinds = new Set(p.hand.filter((c) => isType(c, 'treasure'))).size;
      const i = await g.askChoice(p, 'Speculation: choose one.', ['+$1', `Trash Speculation for +${kinds} VP (differently named Treasures in hand)`]);
      if (i === 0) { g.coin(p, 1); return; }
      const k = p.inPlay.lastIndexOf('Speculation');
      if (k >= 0) { p.inPlay.splice(k, 1); g.trash.push('Speculation'); }
      g.addVP(p, kinds);
      g.log(`${p.name} trashes Speculation and reveals their hand for ${kinds} VP.`);
    },
  },
  'Grand Encore': {
    like: "King's Court", cost: 7, types: ['action'],
    text: 'You may play an Action card from your hand three times.',
    async play(g, p) { await g.playMultiple(p, 3, 'Grand Encore'); },
  },
  Tycoon: {
    like: 'Magnate', cost: 5, types: ['action'],
    text: 'Reveal your hand. +1 Card per Treasure in it.',
    async play(g, p) {
      const n = p.hand.filter((c) => isType(c, 'treasure')).length;
      g.log(`${p.name} reveals ${n} Treasure(s).`);
      g.draw(p, n);
    },
  },
  'Coin Press': {
    like: 'Mint', cost: 5, types: ['action'],
    text: 'You may reveal a Treasure from your hand. Gain a copy of it.\nWhen you gain this, trash all non-Duration Treasures you have in play.',
    async play(g, p) {
      const s = await g.askHand(p, { msg: 'Coin Press: reveal a Treasure to gain a copy of it?', min: 0, max: 1, filter: (c) => isType(c, 'treasure') && c !== 'Curse', label: 'Reveal' });
      if (s.length) await g.gain(p, p.hand[s[0]]);
    },
    async onGain(g, p) {
      const out = p.inPlay.filter((c) => isType(c, 'treasure') && !isType(c, 'duration'));
      if (!out.length) return;
      p.inPlay = p.inPlay.filter((c) => !(isType(c, 'treasure') && !isType(c, 'duration')));
      g.trash.push(...out);
      g.log(`${p.name} trashes ${out.join(', ')} from play.`);
    },
  },
  Ledger: {
    like: 'Monument', cost: 4, types: ['action'], text: '+$2\n+1 VP token',
    async play(g, p) { g.coin(p, 2); g.addVP(p, 1); },
  },
  Hawker: {
    like: 'Peddler', cost: 8, types: ['action'],
    text: '+1 Card\n+1 Action\n+$1\nDuring your Buy phase, this costs $2 less per Action card you have in play.',
    async play(g, p) { g.draw(p, 1); p.actions++; g.coin(p, 1); },
  },
  'Stone Pit': {
    like: 'Quarry', cost: 4, types: ['treasure'], coin: 1,
    text: '+$1\nThis turn, Action cards cost $2 less.',
    async play(g, p) { p.turn.quarry++; },
  },
  Mob: {
    like: 'Rabble', cost: 5, types: ['action', 'attack'],
    text: '+3 Cards\nEach other player reveals the top 3 cards of their deck, discards the Actions and Treasures, and puts the rest back in any order they choose.',
    async play(g, p) {
      g.draw(p, 3);
      await g.attack(p, async (o) => {
        const rev = [];
        for (let i = 0; i < 3; i++) { const c = g.topCard(o); if (c) rev.push(c); }
        if (!rev.length) return;
        const out = [], keep = [];
        for (const c of rev) (isType(c, 'action') || isType(c, 'treasure') ? out : keep).push(c);
        o.discard.push(...out);
        g.log(`${o.name} reveals ${rev.join(', ')}${out.length ? ` and discards ${out.join(', ')}` : ''}.`);
        await g.putBackInOrder(o, keep, 'Mob');
      });
    },
  },
  Diadem: {
    like: 'Tiara', cost: 4, types: ['treasure'], coin: 0,
    text: '+1 Buy\nThis turn, when you gain a card, you may put it onto your deck.\nYou may play a Treasure from your hand twice.',
    async play(g, p) {
      p.buys++; p.turn.tiara++;
      const s = await g.askHand(p, { msg: 'Diadem: play a Treasure from your hand twice?', min: 0, max: 1, filter: (c) => isType(c, 'treasure'), label: 'Play twice' });
      if (!s.length) return;
      const [c] = g.removeIdx(p, s);
      p.inPlay.push(c);
      g.log(`${p.name} plays ${c} twice.`);
      await g.treasureEffect(p, c);
      await g.treasureEffect(p, c);
    },
  },
  Strongroom: {
    like: 'Vault', cost: 5, types: ['action'],
    text: '+2 Cards\nDiscard any number of cards for +$1 each.\nEach other player may discard 2 cards, to draw a card.',
    async play(g, p) {
      g.draw(p, 2);
      const s = await g.askHand(p, { msg: 'Strongroom: discard any number of cards for +$1 each.', min: 0, max: 99, label: 'Discard' });
      if (s.length) { g.discardIdx(p, s); g.coin(p, s.length); g.log(`${p.name} discards ${s.length} card(s) for +$${s.length}.`); }
      for (const o of g.others(p)) {
        if (!o.hand.length) continue;
        const t = await g.askHand(o, { msg: `${p.name}'s Strongroom: you may discard 2 cards to draw a card.`, min: 0, max: 2, label: 'Discard' });
        if (!t.length) continue;
        g.discardIdx(o, t);
        g.log(`${o.name} discards ${t.length} card(s)${t.length === 2 ? ' and draws a card' : ''}.`);
        if (t.length === 2) g.draw(o, 1);
      }
    },
  },
  'Plunder Chest': {
    like: 'War Chest', cost: 5, types: ['treasure'], coin: 0,
    text: 'The player to your left names a card. Gain a card costing up to $5 that hasn\'t been named for Plunder Chests this turn.',
    async play(g, p) {
      const left = g.others(p)[0];
      if (left) {
        const named = await g.askSupply(left, { msg: `${p.name}'s Plunder Chest: name a card they can't gain with it.`, maxCost: 99, maxDebt: 99, includeEmpty: true });
        if (named) { p.turn.named.push(named); g.log(`${left.name} names ${named}.`); }
      }
      const c = await g.askSupply(p, { msg: 'Plunder Chest: gain a card costing up to $5.', maxCost: 5, filter: (n) => !p.turn.named.includes(n) });
      if (c) await g.gain(p, c);
    },
  },
  'Beacon Tower': {
    like: 'Watchtower', cost: 3, types: ['action', 'reaction'], onGainReaction: true,
    text: 'Draw until you have 6 cards in hand.\nWhen you gain a card, you may reveal this from your hand, to either trash that card or put it onto your deck.',
    async play(g, p) { while (p.hand.length < 6) { if (!g.draw(p, 1).length) break; } },
  },
  'Mill Village': {
    like: "Worker's Village", cost: 4, types: ['action'], text: '+1 Card\n+2 Actions\n+1 Buy',
    async play(g, p) { g.draw(p, 1); p.actions += 2; p.buys++; },
  },
};
