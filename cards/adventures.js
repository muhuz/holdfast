'use strict';
// Adventures pack: a 1:1 recreation of the effects of Dominion: Adventures, with Holdfast's own names, wording and art.
// `like` records which card each one plays like.
const { CARDS, isType } = require('./lib');

const treasureInPlay = (p) => p.inPlay.some((c) => isType(c, 'treasure'));
async function flipJourney(g, p) {
  p.journeyUp = !p.journeyUp;
  g.log(`${p.name} turns their Journey token face ${p.journeyUp ? 'up' : 'down'}.`);
  return p.journeyUp;
}
async function charm(g, p) {
  const i = await g.askChoice(p, 'Charm Stone: choose one.', ['+$1', 'Trash a card from your hand', 'Gain a Silver']);
  if (i === 0) g.coin(p, 1);
  else if (i === 1) {
    const s = await g.askHand(p, { msg: 'Charm Stone: trash a card from your hand.', min: 1, max: 1, label: 'Trash' });
    if (s.length) g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
  } else await g.gain(p, 'Silver');
}
async function oubliette(g, p) {
  g.draw(p, 2);
  const s = await g.askHand(p, { msg: 'Oubliette: discard 2 cards.', min: 2, max: 2, label: 'Discard' });
  if (s.length) g.log(`${p.name} discards ${s.length} card(s).`);
  g.discardIdx(p, s);
}

module.exports = {
  // ======================= $2 =======================
  'Lucky Coin': {
    like: 'Coin of the Realm', cost: 2, types: ['treasure', 'reserve'], coin: 1, reserve: 'afterAction',
    text: '+$1\nWhen you play this, put it on your Tavern mat.\nRight after you finish playing an Action card, you may call this, for +2 Actions.',
    callPrompt: 'Call Lucky Coin from your Tavern for +2 Actions?',
    canCall: (g, p) => p.actions === 0 && p.hand.some((c) => g.isAction(p, c)),
    async call(g, p) { p.actions += 2; },
  },
  Squire: {
    like: 'Page', cost: 2, types: ['action', 'traveller'], upgrade: 'Scavenger',
    text: '+1 Card\n+1 Action\nWhen you discard this from play, you may exchange it for a Scavenger.',
    async play(g, p) { g.draw(p, 1); p.actions++; },
  },
  Farmhand: {
    like: 'Peasant', cost: 2, types: ['action', 'traveller'], upgrade: 'Recruit',
    text: '+1 Buy\n+$1\nWhen you discard this from play, you may exchange it for a Recruit.',
    async play(g, p) { p.buys++; g.coin(p, 1); },
  },
  'Rat Catcher': {
    like: 'Ratcatcher', cost: 2, types: ['action', 'reserve'], reserve: 'start',
    text: '+1 Card\n+1 Action\nPut this on your Tavern mat.\nAt the start of your turn, you may call this, to trash a card from your hand.',
    callPrompt: 'Call Rat Catcher to trash a card from your hand?',
    canCall: (g, p) => p.hand.length > 0,
    async play(g, p) { g.draw(p, 1); p.actions++; },
    async call(g, p) {
      const s = await g.askHand(p, { msg: 'Rat Catcher: trash a card from your hand.', min: 1, max: 1, label: 'Trash' });
      if (s.length) g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
    },
  },
  Demolish: {
    like: 'Raze', cost: 2, types: ['action'],
    text: '+1 Action\nTrash this or a card from your hand. Look at a number of cards from the top of your deck equal to the cost in $ of the trashed card. Put one into your hand and discard the rest.',
    async play(g, p) {
      p.actions++;
      let cost;
      const self = p.inPlay.includes('Demolish');
      const i = p.hand.length ? (self ? await g.askChoice(p, 'Demolish: trash what?', ['Trash Demolish', 'Trash a card from your hand']) : 1) : 0;
      if (i === 0) {
        if (!g.removeFromPlay(p, 'Demolish')) return;
        g.trash.push('Demolish'); cost = g.costOf('Demolish');
        g.log(`${p.name} trashes Demolish.`);
      } else {
        const s = await g.askHand(p, { msg: 'Demolish: trash a card from your hand.', min: 1, max: 1, label: 'Trash' });
        if (!s.length) return;
        cost = g.costOf(p.hand[s[0]]);
        g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
      }
      const look = [];
      for (let k = 0; k < cost; k++) { const c = g.topCard(p); if (!c) break; look.push(c); }
      if (!look.length) return;
      const j = await g.askChoice(p, `Demolish: put one of these into your hand (the rest are discarded).`, look);
      p.hand.push(look.splice(j, 1)[0]);
      p.discard.push(...look);
    },
  },

  // ======================= $3 =======================
  'Charm Stone': {
    like: 'Amulet', cost: 3, types: ['action', 'duration'],
    text: 'Now and at the start of your next turn, choose one: +$1; or trash a card from your hand; or gain a Silver.',
    play: charm, next: charm,
  },
  Escort: {
    like: 'Caravan Guard', cost: 3, types: ['action', 'duration', 'reaction'], onAttackPlay: true,
    text: '+1 Card\n+1 Action\nAt the start of your next turn, +$1.\nWhen another player plays an Attack card, you may first play this from your hand. (+1 Action has no effect if it\'s not your turn.)',
    async play(g, p) { g.draw(p, 1); p.actions++; },
    async next(g, p) { g.coin(p, 1); },
  },
  Oubliette: {
    like: 'Dungeon', cost: 3, types: ['action', 'duration'],
    text: '+1 Action\nNow and at the start of your next turn: +2 Cards, then discard 2 cards.',
    async play(g, p) { p.actions++; await oubliette(g, p); },
    next: oubliette,
  },
  Satchel: {
    like: 'Gear', cost: 3, types: ['action', 'duration'],
    text: '+2 Cards\nSet aside up to 2 cards from your hand face down (under this). At the start of your next turn, put them into your hand.',
    async play(g, p) {
      g.draw(p, 2);
      const s = await g.askHand(p, { msg: 'Satchel: set aside up to 2 cards for your next turn.', min: 0, max: 2, label: 'Set aside' });
      if (!s.length) return 'discard';
      p.setAside.push(g.removeIdx(p, s));
      g.log(`${p.name} sets aside ${s.length} card(s).`);
    },
    async next(g, p) { const set = p.setAside.shift() || []; p.hand.push(...set); },
  },
  'Trail Guide': {
    like: 'Guide', cost: 3, types: ['action', 'reserve'], reserve: 'start',
    text: '+1 Card\n+1 Action\nPut this on your Tavern mat.\nAt the start of your turn, you may call this, to discard your hand and draw 5 cards.',
    callPrompt: 'Call Trail Guide to discard your hand and draw 5 cards?',
    async play(g, p) { g.draw(p, 1); p.actions++; },
    async call(g, p) { p.discard.push(...p.hand); p.hand = []; g.draw(p, 5); g.log(`${p.name} discards their hand and draws 5.`); },
  },

  // ======================= $4 =======================
  Mimic: {
    like: 'Duplicate', cost: 4, types: ['action', 'reserve'], reserve: 'gain',
    text: 'Put this on your Tavern mat.\nWhen you gain a card costing up to $6, you may call this, to gain a copy of that card.',
  },
  Jackdaw: {
    like: 'Magpie', cost: 4, types: ['action'],
    text: '+1 Card\n+1 Action\nReveal the top card of your deck. If it\'s a Treasure, put it into your hand. If it\'s an Action or Victory card, gain a Jackdaw.',
    async play(g, p) {
      g.draw(p, 1); p.actions++;
      const c = g.topCard(p);
      if (!c) return;
      g.log(`${p.name} reveals ${c}.`);
      if (isType(c, 'treasure')) { p.hand.push(c); return; }
      p.deck.push(c);
      if (isType(c, 'action') || isType(c, 'victory')) await g.gain(p, 'Jackdaw');
    },
  },
  Courier: {
    like: 'Messenger', cost: 4, types: ['action'],
    text: '+1 Buy\n+$2\nYou may put your deck into your discard pile.\nWhen this is your first buy in a turn, gain a card costing up to $4, and each other player gains a copy of it.',
    async play(g, p) {
      p.buys++; g.coin(p, 2);
      if (p.deck.length && await g.askYesNo(p, 'Courier: put your deck into your discard pile?')) {
        p.discard.push(...p.deck); p.deck = [];
        g.log(`${p.name} puts their deck into their discard pile.`);
      }
    },
    async onBuy(g, p) {
      if (p.turn.cardBuys !== 1) return;
      const c = await g.askSupply(p, { msg: 'Courier: gain a card costing up to $4. Each other player gains a copy.', maxCost: 4 });
      if (!c) return;
      await g.gain(p, c);
      for (const o of g.others(p)) await g.gain(o, c);
    },
  },
  Skinflint: {
    like: 'Miser', cost: 4, types: ['action'],
    text: 'Choose one: Put a Copper from your hand onto your Tavern mat; or +$1 per Copper on your Tavern mat.',
    async play(g, p) {
      const n = p.tavern.filter((c) => c === 'Copper').length;
      const opts = ['Put a Copper from your hand onto your Tavern mat', `+$${n} (Coppers on your Tavern mat)`];
      const i = await g.askChoice(p, 'Skinflint: choose one.', opts);
      if (i === 1) { g.coin(p, n); return; }
      const k = p.hand.indexOf('Copper');
      if (k >= 0) { p.hand.splice(k, 1); p.tavern.push('Copper'); g.log(`${p.name} puts a Copper on their Tavern mat.`); }
    },
  },
  'Harbor Town': {
    like: 'Port', cost: 4, types: ['action'], pileSize: 12,
    text: '+1 Card\n+2 Actions\nWhen you buy this, gain another Harbor Town.',
    async play(g, p) { g.draw(p, 1); p.actions += 2; },
    async onBuy(g, p) { await g.gain(p, 'Harbor Town'); },
  },
  Woodsman: {
    like: 'Ranger', cost: 4, types: ['action'],
    text: '+1 Buy\nTurn your Journey token over (it starts face up). Then if it\'s face up, +5 Cards.',
    async play(g, p) { p.buys++; if (await flipJourney(g, p)) g.draw(p, 5); },
  },
  Transmute: {
    like: 'Transmogrify', cost: 4, types: ['action', 'reserve'], reserve: 'start',
    text: '+1 Action\nPut this on your Tavern mat.\nAt the start of your turn, you may call this, to trash a card from your hand, and gain a card to your hand costing up to $1 more than it.',
    callPrompt: 'Call Transmute to trash a card from your hand and gain a better one to your hand?',
    canCall: (g, p) => p.hand.length > 0,
    async play(g, p) { p.actions++; },
    async call(g, p) {
      const s = await g.askHand(p, { msg: 'Transmute: trash a card from your hand.', min: 1, max: 1, label: 'Trash' });
      if (!s.length) return;
      const cost = g.costOf(p.hand[s[0]]);
      const [t] = g.trashIdx(p, s);
      g.log(`${p.name} trashes ${t}.`);
      const c = await g.askSupply(p, { msg: `Transmute: gain a card to your hand costing up to $${cost + 1}.`, maxCost: cost + 1, maxDebt: CARDS[t].debt || 0 });
      if (c) await g.gain(p, c, 'hand');
    },
  },

  // ======================= $5 =======================
  Tinkerer: {
    like: 'Artificer', cost: 5, types: ['action'],
    text: '+1 Card\n+1 Action\n+$1\nDiscard any number of cards. You may gain a card onto your deck costing exactly $1 per card discarded.',
    async play(g, p) {
      g.draw(p, 1); p.actions++; g.coin(p, 1);
      const s = await g.askHand(p, { msg: 'Tinkerer: discard any number of cards. Then you may gain a card costing exactly that many $.', min: 0, max: 99, label: 'Discard' });
      g.discardIdx(p, s);
      if (s.length) g.log(`${p.name} discards ${s.length} card(s).`);
      const c = await g.askSupply(p, { msg: `Tinkerer: you may gain a card costing exactly $${s.length} onto your deck.`, exactCost: s.length, optional: true });
      if (c) await g.gain(p, c, 'deck');
    },
  },
  'Toll Ogre': {
    like: 'Bridge Troll', cost: 5, types: ['action', 'attack', 'duration'],
    text: 'Each other player takes their −$1 token.\nNow and at the start of your next turn: +1 Buy.\nWhile this is in play, cards cost $1 less on your turns, but not less than $0.',
    async play(g, p) {
      await g.attack(p, async (o) => { o.minusCoin = true; g.log(`${o.name} takes their −$1 token.`); });
      p.buys++;
    },
    async next(g, p) { p.buys++; },
  },
  'Far Shores': {
    like: 'Distant Lands', cost: 5, types: ['action', 'reserve', 'victory'],
    text: 'Put this on your Tavern mat.\nWorth 4 VP if on your Tavern mat at the end of the game (otherwise worth 0 VP).',
  },
  Colossus: {
    like: 'Giant', cost: 5, types: ['action', 'attack'],
    text: 'Turn your Journey token over (it starts face up). If it\'s face down, +$1. If it\'s face up, +$5, and each other player reveals the top card of their deck, trashes it if it costs from $3 to $6, and otherwise discards it and gains a Curse.',
    async play(g, p) {
      if (!(await flipJourney(g, p))) { g.coin(p, 1); return; }
      g.coin(p, 5);
      await g.attack(p, async (o) => {
        const c = g.topCard(o);
        if (!c) return;
        const cost = g.costOf(c);
        if (cost >= 3 && cost <= 6 && !CARDS[c].debt) { g.trash.push(c); g.log(`${o.name} reveals and trashes ${c}.`); }
        else { o.discard.push(c); g.log(`${o.name} reveals and discards ${c}.`); await g.gain(o, 'Curse'); }
      });
    },
  },
  'Eerie Forest': {
    like: 'Haunted Woods', cost: 5, types: ['action', 'attack', 'duration'],
    text: 'Until your next turn, when any other player buys a card, they put their hand onto their deck in any order.\nAt the start of your next turn: +3 Cards.',
    async play(g, p) {
      const hit = await g.attack(p, async () => {});
      g.lingering.push({ kind: 'woods', owner: p.id, targets: hit.map((o) => o.id) });
    },
    async next(g, p) { g.draw(p, 3); },
  },
  'Hidden Valley': {
    like: 'Lost City', cost: 5, types: ['action'],
    text: '+2 Cards\n+2 Actions\nWhen you gain this, each other player draws a card.',
    async play(g, p) { g.draw(p, 2); p.actions += 2; },
    async onGain(g, p) { for (const o of g.others(p)) g.draw(o, 1); g.log('Everyone else draws a card.'); },
  },
  'Cursed Idol': {
    like: 'Relic', cost: 5, types: ['treasure', 'attack'], coin: 2,
    text: '+$2\nWhen you play this, each other player puts their −1 Card token on their deck.',
    async play(g, p) { await g.attack(p, async (o) => { o.minusCard = true; g.log(`${o.name} puts their −1 Card token on their deck.`); }); },
  },
  'Gilded Coach': {
    like: 'Royal Carriage', cost: 5, types: ['action', 'reserve'], reserve: 'afterAction',
    text: '+1 Action\nPut this on your Tavern mat.\nRight after you finish playing an Action card, if it\'s still in play, you may call this, to replay that Action.',
    callPrompt: (info) => `Call Gilded Coach to replay ${info.name}?`,
    canCall: (g, p, info) => !!info && p.inPlay.includes(info.name),
    async play(g, p) { p.actions++; },
    async call(g, p, info) { g.log(`${p.name} replays ${info.name}.`); await g.resolve(p, info.name); },
  },
  Bard: {
    like: 'Storyteller', cost: 5, types: ['action'],
    text: '+1 Action\n+$1\nPlay up to 3 Treasures from your hand. Then pay all of your $ (including the $1 from this), and draw a card per $1 you paid.',
    async play(g, p) {
      p.actions++; g.coin(p, 1);
      const s = await g.askHand(p, { msg: 'Bard: play up to 3 Treasures from your hand.', min: 0, max: 3, filter: (c) => isType(c, 'treasure'), label: 'Play' });
      const played = g.removeIdx(p, s);
      for (const c of played) { p.inPlay.push(c); g.log(`${p.name} plays ${c}.`); await g.treasureEffect(p, c); }
      const paid = p.coins;
      p.coins = 0;
      g.log(`${p.name} pays $${paid} and draws ${paid} card(s).`);
      g.draw(p, paid);
    },
  },
  'Bog Witch': {
    like: 'Swamp Hag', cost: 5, types: ['action', 'attack', 'duration'],
    text: 'Until your next turn, when any other player buys a card, they gain a Curse.\nAt the start of your next turn: +$3.',
    async play(g, p) {
      const hit = await g.attack(p, async () => {});
      g.lingering.push({ kind: 'hag', owner: p.id, targets: hit.map((o) => o.id) });
    },
    async next(g, p) { g.coin(p, 3); },
  },
  'Buried Cache': {
    like: 'Treasure Trove', cost: 5, types: ['treasure'], coin: 2,
    text: '+$2\nWhen you play this, gain a Gold and a Copper.',
    async play(g, p) { await g.gain(p, 'Gold'); await g.gain(p, 'Copper'); },
  },
  Vintner: {
    like: 'Wine Merchant', cost: 5, types: ['action', 'reserve'], reserve: 'endBuy',
    text: '+1 Buy\n+$4\nPut this on your Tavern mat.\nAt the end of your Buy phase, if you have at least $2 unspent, you may discard this from your Tavern mat.',
    async play(g, p) { p.buys++; g.coin(p, 4); },
  },

  // ======================= $6 =======================
  Retainer: {
    like: 'Hireling', cost: 6, types: ['action', 'duration'], permanent: true,
    text: 'At the start of each of your turns for the rest of the game: +1 Card.\n(This stays in play.)',
    async eachTurn(g, p) { g.draw(p, 1); },
  },

  // ============ Traveller upgrades (not in the Supply) ============
  Scavenger: {
    like: 'Treasure Hunter', cost: 3, types: ['action', 'traveller'], nonSupply: true, upgrade: 'Swordsman',
    text: '+1 Action\n+$1\nGain a Silver per card the player to your right gained in their last turn.\nWhen you discard this from play, you may exchange it for a Swordsman.',
    async play(g, p) {
      p.actions++; g.coin(p, 1);
      const r = g.rightOf(p);
      const n = r ? r.lastTurnGains : 0;
      for (let i = 0; i < n; i++) await g.gain(p, 'Silver');
    },
  },
  Swordsman: {
    like: 'Warrior', cost: 4, types: ['action', 'attack', 'traveller'], nonSupply: true, upgrade: 'Paladin',
    text: '+2 Cards\nFor each Traveller you have in play (including this), each other player discards the top card of their deck and trashes it if it costs $3 or $4.\nWhen you discard this from play, you may exchange it for a Paladin.',
    async play(g, p) {
      g.draw(p, 2);
      const n = p.inPlay.filter((c) => isType(c, 'traveller')).length;
      await g.attack(p, async (o) => {
        for (let i = 0; i < n; i++) {
          const c = g.topCard(o);
          if (!c) break;
          const cost = g.costOf(c);
          if ((cost === 3 || cost === 4) && !CARDS[c].debt) { g.trash.push(c); g.log(`${o.name} discards and trashes ${c}.`); }
          else { o.discard.push(c); g.log(`${o.name} discards ${c}.`); }
        }
      });
    },
  },
  Paladin: {
    like: 'Hero', cost: 5, types: ['action', 'traveller'], nonSupply: true, upgrade: 'Legend',
    text: '+$2\nGain a Treasure.\nWhen you discard this from play, you may exchange it for a Legend.',
    async play(g, p) {
      g.coin(p, 2);
      const c = await g.askSupply(p, { msg: 'Paladin: gain a Treasure.', maxCost: 99, filter: (n) => isType(n, 'treasure') });
      if (c) await g.gain(p, c);
    },
  },
  Legend: {
    like: 'Champion', cost: 6, types: ['action', 'duration'], nonSupply: true, permanent: true,
    text: '+1 Action\nFor the rest of the game, when another player plays an Attack, it doesn\'t affect you, and when you play an Action, +1 Action.\n(This stays in play.)',
    async play(g, p) { p.actions++; },
  },
  Recruit: {
    like: 'Soldier', cost: 3, types: ['action', 'attack', 'traveller'], nonSupply: true, upgrade: 'Outlaw',
    text: '+$2\n+$1 per other Attack you have in play.\nEach other player with 4 or more cards in hand discards a card.\nWhen you discard this from play, you may exchange it for an Outlaw.',
    async play(g, p) {
      const others = p.inPlay.filter((c) => isType(c, 'attack')).length - 1;
      g.coin(p, 2 + Math.max(0, others));
      await g.attack(p, async (o) => {
        if (o.hand.length < 4) return;
        const s = await g.askHand(o, { msg: `${p.name}'s Recruit: discard a card.`, min: 1, max: 1, label: 'Discard' });
        g.log(`${o.name} discards ${g.discardIdx(o, s).join(', ')}.`);
      });
    },
  },
  Outlaw: {
    like: 'Fugitive', cost: 4, types: ['action', 'traveller'], nonSupply: true, upgrade: 'Acolyte',
    text: '+2 Cards\n+1 Action\nDiscard a card.\nWhen you discard this from play, you may exchange it for an Acolyte.',
    async play(g, p) {
      g.draw(p, 2); p.actions++;
      const s = await g.askHand(p, { msg: 'Outlaw: discard a card.', min: 1, max: 1, label: 'Discard' });
      g.discardIdx(p, s);
    },
  },
  Acolyte: {
    like: 'Disciple', cost: 5, types: ['action', 'traveller'], nonSupply: true, upgrade: 'Sage',
    text: 'You may play an Action card from your hand twice. Gain a copy of it.\nWhen you discard this from play, you may exchange it for a Sage.',
    async play(g, p) {
      const n = await g.playMultiple(p, 2, 'Acolyte');
      if (n && n !== 'Estate') await g.gain(p, n);
    },
  },
  Sage: {
    like: 'Teacher', cost: 6, types: ['action', 'reserve'], nonSupply: true, reserve: 'start',
    text: 'Put this on your Tavern mat.\nAt the start of your turn, you may call this, to move your +1 Card, +1 Action, +1 Buy, or +$1 token to an Action Supply pile you have no tokens on.',
    callPrompt: 'Call Sage to move one of your bonus tokens?',
    async call(g, p) {
      const kinds = ['card', 'action', 'buy', 'coin'];
      const i = await g.askChoice(p, 'Sage: which token do you want to move?', ['+1 Card', '+1 Action', '+1 Buy', '+$1']);
      const mine = Object.values(p.tokens).filter(Boolean);
      await g.moveToken(p, kinds[i], { filter: (n) => !mine.includes(n) });
    },
  },

  // ======================= Events =======================
  Charity: {
    like: 'Alms', kind: 'event', cost: 0, types: ['event'], oncePerTurn: true,
    text: 'Once per turn: If you have no Treasures in play, gain a card costing up to $4.',
    async buy(g, p) {
      if (treasureInPlay(p)) { g.log('You have Treasures in play, so Charity does nothing.'); return; }
      const c = await g.askSupply(p, { msg: 'Charity: gain a card costing up to $4.', maxCost: 4 });
      if (c) await g.gain(p, c);
    },
  },
  IOU: {
    like: 'Borrow', kind: 'event', cost: 0, types: ['event'], oncePerTurn: true,
    text: 'Once per turn: +1 Buy. If your −1 Card token isn\'t on your deck, put it there and +$1.',
    async buy(g, p) {
      p.buys++;
      if (!p.minusCard) { p.minusCard = true; g.coin(p, 1); g.log(`${p.name} puts their −1 Card token on their deck for +$1.`); }
    },
  },
  Errand: {
    like: 'Quest', kind: 'event', cost: 0, types: ['event'],
    text: 'You may discard an Attack, two Curses, or six cards. If you do, gain a Gold.',
    async buy(g, p) {
      const opts = ['Do nothing'], acts = [];
      if (p.hand.some((c) => isType(c, 'attack'))) { opts.push('Discard an Attack'); acts.push('attack'); }
      if (p.hand.filter((c) => c === 'Curse').length >= 2) { opts.push('Discard two Curses'); acts.push('curses'); }
      if (p.hand.length >= 6) { opts.push('Discard six cards'); acts.push('six'); }
      const i = await g.askChoice(p, 'Errand: discard to gain a Gold?', opts);
      if (i === 0) return;
      const which = acts[i - 1];
      let s;
      if (which === 'attack') s = await g.askHand(p, { msg: 'Errand: discard an Attack.', min: 1, max: 1, filter: (c) => isType(c, 'attack'), label: 'Discard' });
      else if (which === 'curses') s = await g.askHand(p, { msg: 'Errand: discard two Curses.', min: 2, max: 2, filter: (c) => c === 'Curse', label: 'Discard' });
      else s = await g.askHand(p, { msg: 'Errand: discard six cards.', min: 6, max: 6, label: 'Discard' });
      g.log(`${p.name} discards ${g.discardIdx(p, s).join(', ')}.`);
      await g.gain(p, 'Gold');
    },
  },
  Stash: {
    like: 'Save', kind: 'event', cost: 1, types: ['event'], oncePerTurn: true,
    text: 'Once per turn: +1 Buy. Set aside a card from your hand, and put it into your hand at end of turn (after drawing).',
    async buy(g, p) {
      p.buys++;
      const s = await g.askHand(p, { msg: 'Stash: set aside a card to keep for your next hand.', min: 1, max: 1, label: 'Set aside' });
      if (s.length) { p.stash.push(...g.removeIdx(p, s)); g.log(`${p.name} sets aside a card.`); }
    },
  },
  'Scout Ahead': {
    like: 'Scouting Party', kind: 'event', cost: 2, types: ['event'],
    text: '+1 Buy\nLook at the top 5 cards of your deck. Discard 3 of them and put the rest back in any order.',
    async buy(g, p) {
      p.buys++;
      const look = [];
      for (let i = 0; i < 5; i++) { const c = g.topCard(p); if (!c) break; look.push(c); }
      const out = [];
      for (let k = 0; k < 3 && look.length; k++) {
        const i = await g.askChoice(p, `Scout Ahead: choose a card to discard (${3 - k} left).`, look);
        out.push(look.splice(i, 1)[0]);
      }
      p.discard.push(...out);
      g.log(`${p.name} discards ${out.join(', ')}.`);
      await g.putBackInOrder(p, look, 'Scout Ahead');
    },
  },
  'Market Day': {
    like: 'Travelling Fair', kind: 'event', cost: 2, types: ['event'],
    text: '+2 Buys\nWhen you gain a card this turn, you may put it onto your deck.',
    async buy(g, p) { p.buys += 2; p.turn.fair++; },
  },
  Pyre: {
    like: 'Bonfire', kind: 'event', cost: 3, types: ['event'],
    text: 'Trash up to 2 cards you have in play.',
    async buy(g, p) {
      const s = await g.askInPlay(p, { msg: 'Pyre: trash up to 2 cards you have in play (tap them in your play area).', min: 0, max: 2, label: 'Trash' });
      if (s.length) g.log(`${p.name} trashes ${g.trashIdx(p, s, 'inPlay').join(', ')} from play.`);
    },
  },
  'Long Voyage': {
    like: 'Expedition', kind: 'event', cost: 3, types: ['event'],
    text: 'Draw 2 extra cards for your next hand.',
    async buy(g, p) { p.extraDraw += 2; },
  },
  'Toll Road': {
    like: 'Ferry', kind: 'event', cost: 3, types: ['event'],
    text: 'Move your −$2 cost token to an Action Supply pile (cards from that pile cost $2 less on your turns, but not less than $0).',
    async buy(g, p) { await g.moveToken(p, 'cost'); },
  },
  Blueprint: {
    like: 'Plan', kind: 'event', cost: 3, types: ['event'],
    text: 'Move your Trashing token to an Action Supply pile (when you buy a card from that pile, you may trash a card from your hand).',
    async buy(g, p) { await g.moveToken(p, 'trash'); },
  },
  'Second Wind': {
    like: 'Mission', kind: 'event', cost: 4, types: ['event'], oncePerTurn: true,
    text: 'Once per turn: If the previous turn wasn\'t yours, take another turn after this one, in which you can\'t buy cards.',
    async buy(g, p) {
      if (g.prevTurnPlayer === p) { g.log('The previous turn was yours, so Second Wind does nothing.'); return; }
      p.turn.mission = true;
      g.log(`${p.name} will take another turn after this one.`);
    },
  },
  'Grand Tour': {
    like: 'Pilgrimage', kind: 'event', cost: 4, types: ['event'], oncePerTurn: true,
    text: 'Once per turn: Turn your Journey token over (it starts face up); then if it\'s face up, choose up to 3 differently named cards you have in play and gain a copy of each.',
    async buy(g, p) {
      if (!(await flipJourney(g, p))) return;
      const s = await g.askInPlay(p, { msg: 'Grand Tour: choose up to 3 differently named cards in play to gain copies of.', min: 0, max: 3, distinct: true, label: 'Gain copies' });
      for (const c of s.map((i) => p.inPlay[i])) await g.gain(p, c);
    },
  },
  Gala: {
    like: 'Ball', kind: 'event', cost: 5, types: ['event'],
    text: 'Take your −$1 token. Gain 2 cards each costing up to $4.',
    async buy(g, p) {
      p.minusCoin = true; g.log(`${p.name} takes their −$1 token.`);
      for (let i = 0; i < 2; i++) {
        const c = await g.askSupply(p, { msg: `Gala: gain a card costing up to $4 (${i + 1} of 2).`, maxCost: 4 });
        if (c) await g.gain(p, c);
      }
    },
  },
  Ransack: {
    like: 'Raid', kind: 'event', cost: 5, types: ['event'],
    text: 'Gain a Silver per Silver you have in play. Each other player puts their −1 Card token on their deck.',
    async buy(g, p) {
      const n = p.inPlay.filter((c) => c === 'Silver').length;
      for (let i = 0; i < n; i++) await g.gain(p, 'Silver');
      for (const o of g.others(p)) { o.minusCard = true; }
      g.log('Each other player puts their −1 Card token on their deck.');
    },
  },
  'Sea Lane': {
    like: 'Seaway', kind: 'event', cost: 5, types: ['event'],
    text: 'Gain an Action card costing up to $4. Move your +1 Buy token to its pile.',
    async buy(g, p) {
      const c = await g.askSupply(p, { msg: 'Sea Lane: gain an Action card costing up to $4.', maxCost: 4, filter: (n) => isType(n, 'action') });
      if (!c) return;
      await g.gain(p, c);
      p.tokens.buy = c;
      g.log(`${p.name} moves their +1 Buy token to ${c}.`);
    },
  },
  Barter: {
    like: 'Trade', kind: 'event', cost: 5, types: ['event'],
    text: 'Trash up to 2 cards from your hand. Gain a Silver per card you trashed.',
    async buy(g, p) {
      const s = await g.askHand(p, { msg: 'Barter: trash up to 2 cards; gain a Silver for each.', min: 0, max: 2, label: 'Trash' });
      if (s.length) g.log(`${p.name} trashes ${g.trashIdx(p, s).join(', ')}.`);
      for (let i = 0; i < s.length; i++) await g.gain(p, 'Silver');
    },
  },
  'Old Lore': {
    like: 'Lost Arts', kind: 'event', cost: 6, types: ['event'],
    text: 'Move your +1 Action token to an Action Supply pile (when you play a card from that pile, you first get +1 Action).',
    async buy(g, p) { await g.moveToken(p, 'action'); },
  },
  Drill: {
    like: 'Training', kind: 'event', cost: 6, types: ['event'],
    text: 'Move your +$1 token to an Action Supply pile (when you play a card from that pile, you first get +$1).',
    async buy(g, p) { await g.moveToken(p, 'coin'); },
  },
  Bequest: {
    like: 'Inheritance', kind: 'event', cost: 7, types: ['event'], oncePerGame: true,
    text: 'Once per game: Set aside a non-Victory Action card from the Supply costing up to $4. Move your Estate token to it. (During your turns, Estates are also Actions with "Play the card with your Estate token, leaving it there.")',
    async buy(g, p) {
      p.inheritanceUsed = true;
      const c = await g.askSupply(p, { msg: 'Bequest: choose a non-Victory Action costing up to $4 for your Estates to play.', maxCost: 4, filter: (n) => isType(n, 'action') && !isType(n, 'victory') });
      if (!c) return;
      g.supply[c]--;
      g.setAsideFromSupply.push(c);
      p.inherited = c;
      g.log(`${p.name} sets aside ${c}. Their Estates now play it.`);
    },
  },
  Trailblazing: {
    like: 'Pathfinding', kind: 'event', cost: 8, types: ['event'],
    text: 'Move your +1 Card token to an Action Supply pile (when you play a card from that pile, you first get +1 Card).',
    async buy(g, p) { await g.moveToken(p, 'card'); },
  },
};
