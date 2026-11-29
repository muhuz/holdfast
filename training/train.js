'use strict';
// Provincial-style trainer: competitive coevolution of buy menus for one kingdom.
//
//   node training/train.js                       # random kingdom
//   node training/train.js --seed 42 --workers 8 # reproducible kingdom, use 8 cores
//   node training/train.js --kingdom "Quack,Boomtown,..." --extras "Pyre"
//   --warm '<genome json>'  start with this strategy among the leaders (e.g. the instant prediction)
//   --out file.json         also write the result JSON here (used by live bots that train during a game)
//
// Each generation: every candidate in the pool (plus the current leaders) plays every leader,
// seats swapped on shared seeds. The top strategies become the next leaders; the pool is refilled
// with mutated copies of the leaders.
//
// Stopping rule (see README): stop once the champion has stopped getting STRONGER — it can't
// significantly beat the champion from a few generations ago — for several checks in a row,
// after a minimum number of generations. A stable-looking menu alone isn't enough.
const os = require('os');
const fs = require('fs');
const path = require('path');
const { Worker } = require('worker_threads');
const { CARDS, KINGDOM, EXTRAS, SETS, normSets } = require('../game');
const { BIG_MONEY, INF } = require('./bot');

// ---------------- options ----------------
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));
const SEED = args.seed != null ? Number(args.seed) : Math.floor(Math.random() * 1e9);
const OPT = {
  pool: Number(args.pool || 60),            // candidates per generation (Provincial used ~100)
  leaders: Number(args.leaders || 5),       // Provincial used 5
  pairs: Number(args.pairs || 20),          // seed pairs per candidate-vs-leader (2 games each)
  minGens: Number(args.minGens || 15),
  maxGens: Number(args.generations || 80),
  lookback: Number(args.lookback || 5),     // compare champion to the one from this many generations ago
  patience: Number(args.patience || 4),     // consecutive "no significant improvement" checks to stop
  improveAt: Number(args.improve || 0.53),  // win rate needed to count as "still improving"
  checkPairs: Number(args.checkPairs || 300),
  workers: Number(args.workers || os.cpus().length),
  sets: normSets((args.sets || 'heartland,gilded,farroads').split(',')), // old ids (base, prosperity, …) still work
};

// Seeded RNG for the trainer itself.
let rs = SEED >>> 0;
const rnd = () => { rs = (rs + 0x6D2B79F5) >>> 0; let r = Math.imul(rs ^ (rs >>> 15), 1 | rs); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
const ri = (n) => Math.floor(rnd() * n);
const pick = (a) => a[ri(a.length)];
const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(2 * Math.PI * rnd());
const shuffled = (a) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = ri(i + 1); [b[i], b[j]] = [b[j], b[i]]; } return b; };

// ---------------- kingdom ----------------
function chooseKingdom() {
  const pool = KINGDOM.filter((k) => OPT.sets.includes(CARDS[k].set));
  const kingdom = args.kingdom ? String(args.kingdom).split(',').map((s) => s.trim()) : shuffled(pool).slice(0, 10);
  const xpool = EXTRAS.filter((k) => OPT.sets.includes(CARDS[k].set));
  const extras = args.extras != null ? String(args.extras).split(',').map((s) => s.trim()).filter(Boolean) : shuffled(xpool).slice(0, Math.min(2, xpool.length));
  // Platinum & Colony if a random kingdom card is from Gilded Halls.
  const platColony = args.platColony || (CARDS[pick(kingdom)].set === 'gilded' ? 'always' : 'never');
  for (const k of [...kingdom, ...extras]) if (!CARDS[k]) throw new Error(`Unknown card: ${k}`);
  return { sets: OPT.sets, kingdom, extras, platColony };
}

// ---------------- genomes ----------------
const sig = (g) => JSON.stringify([g.menu.map((e) => [e.card, e.count]), g.thresholds]);
const clone = (g) => ({ menu: g.menu.map((e) => ({ ...e })), thresholds: { ...g.thresholds } });

function geneCards(setup) {
  const buyable = setup.kingdom.flatMap((k) => CARDS[k].pile || [k]).filter((k) => !CARDS[k].nonSupply); // (every card of a split pile)
  const events = setup.extras.filter((e) => CARDS[e].kind === 'event');
  const money = ['Silver', 'Gold', ...(setup.platColony === 'always' ? ['Platinum'] : [])];
  return { buyable, events, money, all: [...buyable, ...events, ...money] };
}
const randCount = () => pick([1, 1, 1, 2, 2, 3, 4, INF]);

function mutate(g, cards) {
  const m = clone(g);
  const n = 1 + Math.floor(Math.abs(gauss()) * 1.5); // Gaussian number of mutations, like Provincial
  for (let k = 0; k < n; k++) {
    const op = pick(['add', 'add', 'remove', 'replace', 'count', 'count', 'swap', 'threshold']);
    if (op === 'add' && m.menu.length < 8) m.menu.splice(ri(m.menu.length + 1), 0, { card: pick(rnd() < 0.8 ? [...cards.buyable, ...cards.events] : cards.money) || 'Silver', count: randCount() });
    else if (op === 'remove' && m.menu.length) m.menu.splice(ri(m.menu.length), 1);
    else if (op === 'replace' && m.menu.length) m.menu[ri(m.menu.length)].card = pick(cards.all);
    else if (op === 'count' && m.menu.length) { const e = m.menu[ri(m.menu.length)]; e.count = rnd() < 0.2 ? INF : Math.max(1, Math.min(6, (e.count === INF ? 4 : e.count) + pick([-1, 1, 1, 2]))); }
    else if (op === 'swap' && m.menu.length > 1) { const i = ri(m.menu.length), j = ri(m.menu.length); [m.menu[i], m.menu[j]] = [m.menu[j], m.menu[i]]; }
    else if (op === 'threshold') { const t = pick(['province', 'duchy', 'estate']); m.thresholds[t] = Math.max(0, Math.min(8, m.thresholds[t] + pick([-1, 1]))); }
  }
  return m;
}
function randomGenome(cards) {
  const menu = [];
  for (let i = 0, n = 1 + ri(3); i < n; i++) menu.push({ card: pick([...cards.buyable, ...cards.events]), count: pick([1, 1, 2, 2, 3]) });
  return { menu, thresholds: { province: 8, duchy: 3 + ri(3), estate: 1 + ri(2) } };
}

// ---------------- parallel evaluation ----------------
class Pool {
  constructor(n) {
    this.workers = [...Array(n)].map(() => new Worker(path.join(__dirname, 'worker.js')));
    this.idle = [...this.workers]; this.queue = []; this.cb = new Map(); this.seq = 0;
    for (const w of this.workers) w.on('message', ({ id, r, error }) => {
      const { resolve, reject } = this.cb.get(id); this.cb.delete(id);
      this.idle.push(w); this.pump();
      error ? reject(new Error(error)) : resolve(r);
    });
  }
  run(job) { return new Promise((resolve, reject) => { const id = ++this.seq; this.cb.set(id, { resolve, reject }); this.queue.push({ ...job, id }); this.pump(); }); }
  pump() { while (this.idle.length && this.queue.length) this.idle.pop().postMessage(this.queue.shift()); }
  close() { for (const w of this.workers) w.terminate(); }
}
const seedsFor = (base, n) => [...Array(n)].map((_, i) => base * 7919 + i);

// ---------------- pretty printing ----------------
const { render, describe, nm } = require('./report');

// ---------------- main ----------------
(async () => {
  const setup = chooseKingdom();
  const cards = geneCards(setup);
  const pool = new Pool(OPT.workers);
  const t0 = Date.now();
  let gamesPlayed = 0;
  // Plays A vs B on `pairs` seed pairs. Big matches are split into small chunks so every worker
  // shares the load (same seeds either way, so results are identical to playing them in one job).
  const CHUNK = Number(args.chunk || 10);
  const vs = async (A, B, base, pairs) => {
    const seeds = seedsFor(base, pairs), jobs = [];
    for (let i = 0; i < seeds.length; i += CHUNK) jobs.push(pool.run({ setup, A, B, seeds: seeds.slice(i, i + CHUNK) }));
    const parts = await Promise.all(jobs);
    const r = parts.reduce((t, x) => ({ score: t.score + x.score, games: t.games + x.games, turns: t.turns + x.avgTurns * x.games }), { score: 0, games: 0, turns: 0 });
    gamesPlayed += r.games;
    return { score: r.score, games: r.games, rate: r.score / r.games, avgTurns: r.turns / r.games };
  };

  console.log(`Holdfast trainer · seed ${SEED} · ${OPT.workers} workers`);
  console.log(`Kingdom: ${setup.kingdom.map(nm).join(', ')}`);
  if (setup.extras.length) console.log(`Events/Landmarks: ${setup.extras.map(nm).join(', ')}`);
  console.log(`Platinum & Colony: ${setup.platColony === 'always' ? 'yes' : 'no'}\n`);

  let leaders = [clone(BIG_MONEY), ...[...Array(OPT.leaders - 1)].map(() => randomGenome(cards))];
  if (args.warm && args.warm !== true) leaders[1] = JSON.parse(args.warm); // warm start from a predicted strategy
  let candidates = [...Array(OPT.pool)].map(() => randomGenome(cards));
  const history = [];
  let plateau = 0, gen = 0, stopReason = `reached the ${OPT.maxGens}-generation cap`;

  for (gen = 1; gen <= OPT.maxGens; gen++) {
    // Evaluate everyone (pool + leaders) against the current leaders on shared seeds.
    const everyone = [...leaders, ...candidates];
    const uniq = []; const seen = new Set();
    for (const g of everyone) { const s = sig(g); if (!seen.has(s)) { seen.add(s); uniq.push(g); } }
    // Big Money stays in the opponent set as a fixed anchor: without it the pool can drift into strategies
    // that only beat each other (one run's champion lost 78% to plain Big Money).
    const opponents = leaders.some((L) => sig(L) === sig(BIG_MONEY)) ? leaders : [...leaders, BIG_MONEY];
    const scores = await Promise.all(uniq.map(async (g) => {
      const rs = await Promise.all(opponents.map((L, li) => vs(g, L, gen * 100 + li, OPT.pairs)));
      return { g, score: rs.reduce((s, r) => s + r.rate, 0) / rs.length };
    }));
    scores.sort((a, b) => b.score - a.score);
    leaders = scores.slice(0, OPT.leaders).map((s) => s.g);
    const champ = leaders[0];

    // Progress checks: vs Big Money, and vs the champion from `lookback` generations ago.
    const bm = await vs(champ, BIG_MONEY, 900000 + gen, OPT.checkPairs);
    const past = history.length >= OPT.lookback ? history[history.length - OPT.lookback].champ : null;
    const imp = past ? await vs(champ, past, 800000 + gen, OPT.checkPairs) : null;
    history.push({ gen, champ: clone(champ), score: scores[0].score, vsBigMoney: bm.rate, vsPast: imp ? imp.rate : null, sig: sig(champ) });

    if (gen >= OPT.minGens && imp) plateau = imp.rate < OPT.improveAt ? plateau + 1 : 0;
    const d = describe(champ);
    console.log(`gen ${String(gen).padStart(2)} | vs leaders ${(scores[0].score * 100).toFixed(1)}% | vs Big Money ${(bm.rate * 100).toFixed(1)}%` +
      `${imp ? ` | vs gen ${gen - OPT.lookback} champ ${(imp.rate * 100).toFixed(1)}%` : ''}${plateau ? ` | plateau ${plateau}/${OPT.patience}` : ''}`);
    if (!args.quiet) console.log(`         ${d.menu}`);

    if (plateau >= OPT.patience) { stopReason = `no significant improvement for ${OPT.patience} checks in a row (champion couldn't beat the one from ${OPT.lookback} generations earlier by ${Math.round(OPT.improveAt * 100)}%+)`; break; }

    // Next pool: mutated copies of the leaders (plus a few fresh random strategies for diversity).
    candidates = [...Array(OPT.pool)].map((_, i) => (i < OPT.pool * 0.1 ? randomGenome(cards) : mutate(pick(leaders), cards)));
  }
  gen = Math.min(gen, OPT.maxGens);

  // ---------------- final verification ----------------
  const champ = leaders[0];
  const finalBM = await vs(champ, BIG_MONEY, 1234567, 2500); // 5,000 games
  const se = Math.sqrt(finalBM.rate * (1 - finalBM.rate) / finalBM.games);
  const matrix = await Promise.all(leaders.map((a, i) => Promise.all(leaders.map(async (b, j) => (i === j ? 0.5 : (await vs(a, b, 7000000 + i * 10 + j, 500)).rate)))));
  const secs = (Date.now() - t0) / 1000;
  pool.close();

  const d = describe(champ);
  const result = {
    seed: SEED, date: new Date().toISOString(), botVersion: require('./bot').BOT_VERSION, setup, options: OPT, generations: gen, stopReason,
    gamesPlayed, seconds: Math.round(secs), verifyGames: finalBM.games,
    champion: { genome: champ, menu: d.menu, victory: d.victory, winRateVsBigMoney: finalBM.rate, ci95: [finalBM.rate - 1.96 * se, finalBM.rate + 1.96 * se], avgTurns: finalBM.avgTurns },
    leaders: leaders.map((g) => ({ genome: g, ...describe(g) })), leaderMatrix: matrix,
    history: history.map((h) => ({ gen: h.gen, score: h.score, vsBigMoney: h.vsBigMoney, vsPast: h.vsPast, menu: describe(h.champ).menu })),
  };

  const dir = path.join(__dirname, 'results');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-');
  const base = path.join(dir, `${stamp}-seed${SEED}`);
  fs.writeFileSync(base + '.json', JSON.stringify(result, null, 2));
  if (args.out && args.out !== true) fs.writeFileSync(args.out, JSON.stringify(result));
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const md = render(result);
  fs.writeFileSync(base + '.md', md);
  fs.writeFileSync(path.join(dir, 'latest.md'), md);
  // Record the kingdom and its winning strategy in the strategy library.
  const library = require('./library');
  library.add(library.recordFrom(result, base + '.json'));

  console.log(`\nStopped after ${gen} generations: ${stopReason}.`);
  console.log(`WINNER: ${d.menu}`);
  console.log(`        ${d.victory}`);
  console.log(`        ${pct(finalBM.rate)} vs Big Money (95% CI ${pct(result.champion.ci95[0])}–${pct(result.champion.ci95[1])})`);
  console.log(`Saved ${path.relative(process.cwd(), base)}.md / .json (${gamesPlayed.toLocaleString()} games in ${Math.round(secs)} s)`);
  console.log(`Added to the strategy library: training/library.md (${require('./library').load().length} kingdoms so far)`);
})().catch((e) => { console.error(e); process.exit(1); });
