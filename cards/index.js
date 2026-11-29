'use strict';
// Registers every card set. To add a set, create a file like heartland.js and list it here.
const lib = require('./lib');

const SETS = [
  { id: 'heartland', name: 'Heartland', desc: 'The core set.', cards: require('./heartland') },
  { id: 'gilded', name: 'Gilded Halls', desc: 'Wealth and big money: Platinum and Colony, VP tokens, Treasures with abilities and cost reducers.', cards: require('./gilded') },
  { id: 'tidewater', name: 'Tidewater', desc: 'Life at sea: Duration cards that work on your next turn, the Reef Hamlet and Atoll mats, and an extra-turn card.', cards: require('./tidewater') },
  { id: 'farroads', name: 'Far Roads', desc: 'Journeys and quests: Travellers that upgrade, Duration and Reserve cards (Tavern mat), 20 Events, and tokens you place on Supply piles.', cards: require('./farroads') },
  { id: 'ironcrown', name: 'Iron Crown', desc: 'Empire building: debt, split piles and the Forts pile, VP tokens on piles, 13 Events and 21 Landmarks that change how you score.', cards: require('./ironcrown') },
];
// Older set ids (saved strategy libraries, scripts, --sets flags) still work and map to the current ones.
const SET_ALIASES = { base: 'heartland', prosperity: 'gilded', seaside: 'tidewater', adventures: 'farroads', empires: 'ironcrown' };
const normSets = (ids) => [...new Set((ids || []).map((id) => SET_ALIASES[String(id).trim()] || String(id).trim()).filter(Boolean))];

for (const s of SETS) {
  for (const [name, def] of Object.entries(s.cards)) {
    if (lib.CARDS[name]) throw new Error(`Duplicate card name: ${name}`);
    def.set = s.id;
    lib.CARDS[name] = def;
  }
}

// Cards in a split pile (or the Forts pile) other than the top one aren't kingdom choices of their own.
const isKingdom = (n) => !lib.CARDS[n].basic && !lib.CARDS[n].kind && !lib.CARDS[n].nonSupply && !lib.CARDS[n].pileOf;
const isExtra = (n) => !!lib.CARDS[n].kind;
const byCost = (a, b) => lib.CARDS[a].cost + (lib.CARDS[a].debt || 0) - (lib.CARDS[b].cost + (lib.CARDS[b].debt || 0)) || a.localeCompare(b);

const SET_INFO = SETS.map((s) => ({
  id: s.id, name: s.name, desc: s.desc,
  kingdom: Object.keys(s.cards).filter(isKingdom).sort(byCost),
  extras: Object.keys(s.cards).filter(isExtra).sort(byCost),
  basics: Object.keys(s.cards).filter((n) => s.cards[n].basic),
}));

module.exports = { CARDS: lib.CARDS, isType: lib.isType, SETS: SET_INFO, isKingdom, isExtra, byCost, normSets, SET_ALIASES };
