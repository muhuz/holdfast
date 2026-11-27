'use strict';
// Registers every card set. To add a set, create a file like riches.js and list it here.
const lib = require('./lib');

const SETS = [
  { id: 'base', name: 'Base', desc: 'The core game.', cards: require('./base') },
  { id: 'prosperity', name: 'Prosperity (2nd ed.)', desc: 'Every Prosperity 2nd-edition card, renamed: Platinum and Colony, VP tokens, Treasures with abilities and cost reducers.', cards: require('./prosperity') },
  { id: 'seaside', name: 'Seaside (2nd ed.)', desc: 'Every Seaside 2nd-edition card, renamed: Duration cards that work on your next turn, the Reef Hamlet and Atoll mats, and an extra-turn card.', cards: require('./seaside') },
  { id: 'adventures', name: 'Adventures', desc: 'Every Adventures card, renamed: Travellers that upgrade, Duration and Reserve cards (Tavern mat), 20 Events, and tokens you place on Supply piles.', cards: require('./adventures') },
];

for (const s of SETS) {
  for (const [name, def] of Object.entries(s.cards)) {
    if (lib.CARDS[name]) throw new Error(`Duplicate card name: ${name}`);
    def.set = s.id;
    lib.CARDS[name] = def;
  }
}

const isKingdom = (n) => !lib.CARDS[n].basic && !lib.CARDS[n].kind && !lib.CARDS[n].nonSupply;
const isExtra = (n) => !!lib.CARDS[n].kind;
const byCost = (a, b) => lib.CARDS[a].cost + (lib.CARDS[a].debt || 0) - (lib.CARDS[b].cost + (lib.CARDS[b].debt || 0)) || a.localeCompare(b);

const SET_INFO = SETS.map((s) => ({
  id: s.id, name: s.name, desc: s.desc,
  kingdom: Object.keys(s.cards).filter(isKingdom).sort(byCost),
  extras: Object.keys(s.cards).filter(isExtra).sort(byCost),
  basics: Object.keys(s.cards).filter((n) => s.cards[n].basic),
}));

module.exports = { CARDS: lib.CARDS, isType: lib.isType, SETS: SET_INFO, isKingdom, isExtra, byCost };
