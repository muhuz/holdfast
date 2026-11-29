'use strict';
// Plays genome A against genome B on a fixed kingdom, seats swapped on the same seeds (common random numbers).
const { Game, normSets } = require('../game');
const { Bot, playGame } = require('./bot');

async function playOne(setup, genomes, seed) {
  const g = new Game({ training: true, seed });
  g.options.sets = normSets(setup.sets); g.options.platColony = setup.platColony;
  g.kingdom = [...setup.kingdom]; g.extras = [...(setup.extras || [])];
  const ps = genomes.map((_, i) => g.addPlayer('P' + i));
  ps.forEach((p, i) => { p.policy = new Bot(genomes[i]); });
  await g.startGame();
  const res = await playGame(g);
  const byName = Object.fromEntries(res.map((r) => [r.name, r]));
  return ps.map((p) => byName[p.name]);
}

// Returns A's score (wins + 0.5*ties) out of 2*pairs games.
async function match(setup, A, B, seeds) {
  let score = 0, games = 0, turns = 0;
  for (const s of seeds) {
    for (const flip of [false, true]) {
      const [ra, rb] = flip ? (await playOne(setup, [B, A], s)).reverse() : await playOne(setup, [A, B], s);
      score += ra.winner && rb.winner ? 0.5 : ra.winner ? 1 : 0;
      games++; turns += ra.turns;
    }
  }
  return { score, games, rate: score / games, avgTurns: turns / games };
}
module.exports = { match, playOne };
