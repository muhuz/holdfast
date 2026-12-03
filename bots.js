'use strict';
// Computer players for live games.
//
// When a game starts, every bot seat gets a strategy for THIS kingdom, built from the strategy library
// (training/library.jsonl):
//   - One bot, picked at random and kept secret until the game-over screen, plays the best strategy known: the trained champion if this exact kingdom
//     is in the library, otherwise the instant prediction from training/infer.js, sanity-checked in a few
//     hundred quick simulated games.
//   - Every other bot explores. It samples its own buy menu from the model's buy probabilities (a card the
//     model gives 70% is usually in, one it gives 10% occasionally is), jitters copy counts, whether each card
//     ranks above Gold, and when it starts buying Duchies and Estates. No two bots share a menu.
//   - If the kingdom wasn't trained yet, the best bot also trains the real winner in the background while
//     you play (a --quick run of training/train.js, warm-started from its prediction, usually 10-30 s) and
//     switches to it as soon as it's ready. The result is added to the library too. BOT_TRAIN=0 turns this off.
//     Only one game on the server trains at a time (it uses all but one CPU core); if another game's run is
//     going, the best bot simply keeps its instant prediction.
// Bots then play with the same heuristics as in training, one move at a time with a short pause, so humans
// can follow along. Each bot's strategy is revealed on the game-over screen.
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const path = require('path');
const { CARDS, SETS, gameCtx } = require('./game');
const { Bot, nextAction, stateSig, BIG_MONEY, INF } = require('./training/bot');
const infer = require('./training/infer');
const { describe } = require('./training/report');

const DELAY = Number(process.env.BOT_DELAY || 650); // ms between a bot's moves
const TRAIN = process.env.BOT_TRAIN !== '0';
// Same settings as batch.js --quick; override with BOT_TRAIN_ARGS (e.g. "--pool 20 --pairs 6") on slow machines.
const QUICK = process.env.BOT_TRAIN_ARGS ? process.env.BOT_TRAIN_ARGS.split(/\s+/).filter(Boolean)
  : ['--pool', '40', '--pairs', '12', '--generations', '40', '--minGens', '10', '--checkPairs', '200'];
let training = null; // the server's one background training run, if any: { child, game, gen }
const LIB = path.join(__dirname, 'training', 'library.jsonl');
const GBM = path.join(__dirname, 'training', 'gbm_model.json');
const costOf = (c) => CARDS[c].cost + (CARDS[c].debt || 0);
const sig = (g) => JSON.stringify(g.menu) + JSON.stringify(g.thresholds);
const sameSet = (a, b) => a.length === b.length && [...a].sort().join('|') === [...b].sort().join('|');

// The model is refit only when the library file changes (fitting the linear model takes well under a second).
let cache = { key: null };
function getModel() {
  let key = 'none';
  try { key = `${fs.statSync(LIB).mtimeMs}|${fs.existsSync(GBM) ? fs.statSync(GBM).mtimeMs : 0}`; } catch {}
  if (cache.key === key) return cache;
  const lib = infer.loadLibrary(LIB);
  let model = null;
  if (lib.length >= 5) {
    try { model = fs.existsSync(GBM) ? infer.loadGBM(lib, GBM) : infer.train(lib); } catch (e) { console.error('bots: model', e.message); model = infer.train(lib); }
  }
  cache = { key, lib, model };
  return cache;
}

// Build a menu from a list of {card, count, beforeGold}, Provincial-style: [above Gold] → Gold → [the rest].
function layout(chosen, platColony) {
  const byCost = (a, b) => costOf(b.card) - costOf(a.card);
  const before = chosen.filter((s) => s.beforeGold).sort(byCost), after = chosen.filter((s) => !s.beforeGold).sort(byCost);
  const menu = before.map((s) => ({ card: s.card, count: s.count }));
  if (after.length) menu.push({ card: platColony ? 'Platinum' : 'Gold', count: INF });
  menu.push(...after.map((s) => ({ card: s.card, count: s.count })));
  return menu;
}

function explore(model, kingdom, extras, platColony, rand) {
  let scored;
  if (model) scored = infer.predict(model, kingdom, extras, platColony).scored;
  else {
    // No library yet: every card is a coin flip.
    scored = [...kingdom.flatMap((k) => CARDS[k].pile || [k]).filter((k) => !CARDS[k].nonSupply), ...extras.filter((e) => CARDS[e].kind === 'event')]
      .map((c) => ({ card: c, p: 0.3, count: 2, beforeGold: rand() < 0.4, terminal: false }));
  }
  const chosen = [];
  let terminals = 0;
  for (const s of scored) {
    const keep = rand() < 0.08 + 0.85 * s.p; // flattened probabilities: more exploration of unlikely cards
    if (!keep || chosen.length >= 5) continue;
    const isEvent = CARDS[s.card].kind === 'event';
    let count = isEvent ? 1 + (rand() < 0.3 ? 1 : 0) : s.count === INF ? (rand() < 0.5 ? INF : 3 + Math.floor(rand() * 3)) : Math.max(1, s.count + Math.floor(rand() * 3) - 1);
    if (s.terminal) { count = Math.min(count, Math.max(1, 4 - terminals)); terminals += count; }
    chosen.push({ card: s.card, count, beforeGold: rand() < 0.25 ? !s.beforeGold : s.beforeGold });
  }
  const t = model ? model.thresholds : BIG_MONEY.thresholds;
  const jitter = (v, lo, hi) => Math.max(lo, Math.min(hi, v + Math.floor(rand() * 3) - 1));
  const duchy = jitter(t.duchy, 1, 7);
  return { menu: layout(chosen, platColony), thresholds: { province: t.province, duchy, estate: jitter(Math.min(t.estate, duchy), 0, duchy) } };
}

async function assignStrategies(game) {
  const bots = game.players.filter((p) => p.bot);
  if (!bots.length) return;
  const { lib, model } = getModel();
  const kingdom = game.kingdom, extras = game.extras, platColony = game.supply.Colony !== undefined;
  const rand = Math.random;
  const used = new Set();
  game.bestBotId = bots[Math.floor(rand() * bots.length)].id; // secret until the game ends
  for (const p of bots) {
    let genome, note;
    if (game.botStyle(p) === 'best') {
      const exact = (lib || []).filter((r) => sameSet(r.kingdom, kingdom) && sameSet(r.extras, extras) && !!r.platColony === platColony)
        .sort((a, b) => b.winRateVsBigMoney - a.winRateVsBigMoney)[0];
      if (exact) { genome = exact.champion.genome || exact.champion; note = 'the trained champion for this exact kingdom'; }
      else if (model) {
        genome = (await infer.refine(model, kingdom, extras, platColony)).genome;
        note = `predicted from ${model.n} trained kingdoms (${model.kind === 'gbm' ? 'gradient-boosted' : 'linear'} model)`;
      } else { genome = BIG_MONEY; note = 'Big Money (the library is still empty)'; }
      if (!exact && TRAIN) p.pendingTraining = genome;
    } else {
      for (let tries = 0; tries < 40; tries++) { genome = explore(model, kingdom, extras, platColony, rand); if (!used.has(sig(genome))) break; }
      note = 'exploring a sampled variation';
    }
    used.add(sig(genome));
    p.policy = new Bot(genome);
    const d = describe(genome);
    p.botStrategy = `${d.menu}. ${d.victory}. (${note})`;
  }
  const best = bots.find((p) => game.botStyle(p) === 'best');
  const ex = bots.filter((p) => p !== best).map((p) => p.name);
  game.log(bots.length > 1
    ? `🤖 One of the ${bots.length} bots plays the library's best strategy for this kingdom; the others explore variations. Which is which is revealed at the end.`
    : `🤖 ${best.name} plays the library's best strategy for this kingdom. It's revealed at the end.`);
  if (best.pendingTraining) { trainInBackground(game, best, best.pendingTraining); delete best.pendingTraining; }
}

function stopTraining() {
  if (!training) return;
  training.stopped = true;
  try { training.child.kill(); } catch {}
  training = null;
}
// Train this game's kingdom in a separate process (so the game stays responsive) and hand the winner to bot p.
function trainInBackground(game, p, warm) {
  if (game.disposed) return;
  // A run whose game has moved on (a new game in the same room, an abort, a deleted room) is no use to anyone.
  if (training && (training.game === game || training.game.disposed || training.game.gen !== training.gen)) stopTraining();
  if (training) {
    game.log('🤖 Another table on this server is training its bots right now, so the best bot keeps its predicted strategy.');
    return;
  }
  const out = path.join(os.tmpdir(), `holdfast-live-${process.pid}-${Date.now()}.json`);
  const gen = game.gen, started = Date.now();
  const args = [path.join(__dirname, 'training', 'train.js'), '--quiet', ...QUICK,
    '--kingdom', game.kingdom.join(','), '--extras', game.extras.join(',') || ',', '--sets', game.options.sets.join(','),
    '--platColony', game.supply.Colony !== undefined ? 'always' : 'never', '--warm', JSON.stringify(warm), '--out', out,
    '--workers', String(Math.max(1, os.cpus().length - 1))]; // leave a core for the game server
  const child = spawn(process.execPath, args, { stdio: 'ignore' });
  const run = training = { child, game, gen };
  const who = game.players.filter((q) => q.bot).length > 1 ? 'The best bot' : p.name;
  game.log(`🤖 ${who} is studying this kingdom in the background and will switch strategies when it's done.`);
  child.on('exit', (code) => gameCtx.run(game, () => {
    if (training === run) training = null;
    let result = null;
    try { result = JSON.parse(fs.readFileSync(out, 'utf8')); fs.unlinkSync(out); } catch {}
    if (run.stopped) return; // we stopped it on purpose
    if (!result || code !== 0) { console.error(`bots: background training failed (exit ${code})`); return; }
    cache.key = null; // the library has a new kingdom: refit next time
    if (game.disposed || game.gen !== gen || game.state !== 'playing' || !game.players.includes(p)) return; // that game is over
    const secs = Math.round((Date.now() - started) / 1000);
    p.policy.g = result.champion.genome;
    const d = describe(result.champion.genome);
    p.botStrategy = `${d.menu}. ${d.victory}. (trained during this game: ${result.gamesPlayed.toLocaleString()} games in ${secs} s, ` +
      `${Math.round(result.champion.winRateVsBigMoney * 100)}% vs Big Money; switched on turn ${p.turns}. Opening strategy: ${p.botStrategy.replace(/\. \(.*\)$/, '')})`;
    game.log(`🤖 ${who} finished studying the kingdom (${secs} s) and switches to its trained strategy.`);
  }));
}

// Drive bot seats: whenever it's a bot's turn and nothing is waiting on a human, make its next move.
// The host kicked a player mid-game: a bot plays their seat, using the instant prediction for this kingdom.
function takeOverSeat(game, p) {
  const { model } = getModel();
  const platColony = game.supply.Colony !== undefined;
  const genome = model ? infer.predict(model, game.kingdom, game.extras, platColony).genome : BIG_MONEY;
  p.policy = new Bot(genome);
  const d = describe(genome);
  p.botStrategy = `${d.menu}. ${d.victory}. (bot took over after the player was removed)`;
}

function attachBots(game) {
  game.onStart = assignStrategies;
  game.onBotTakeover = (p) => takeOverSeat(game, p);
  let timer = null, lastSig = '', stuck = 0;
  const step = async () => {
    timer = null;
    const p = game.cur;
    if (game.disposed || game.state !== 'playing' || !p || !p.bot || !p.policy || game.busy || game.paused || game.ready) return;
    let a = nextAction(game, p);
    const s = stateSig(game, p);
    stuck = s === lastSig ? stuck + 1 : 0;
    lastSig = s;
    if (stuck > 3) a = { type: 'endTurn' }; // never loop on a refused move
    try { await game.act(p, a); } catch (e) { console.error('bot move failed', e); }
    schedule();
  };
  const schedule = () => {
    if (timer || game.state !== 'playing') return;
    const p = game.cur;
    if (p && p.bot && !game.busy && !game.ready && !game.paused) timer = setTimeout(step, a_delay(game));
  };
  const a_delay = (g) => (g.phase === 'buy' && g.cur.turn && g.cur.turn.bought ? DELAY / 2 : DELAY);
  game.listeners.add(schedule);
  // The room is being deleted: stop moving its bots and stop its training run, if it has the server's one.
  return () => {
    clearTimeout(timer); timer = null;
    game.listeners.delete(schedule);
    if (training && training.game === game) stopTraining();
  };
}

module.exports = { attachBots, assignStrategies, explore };
