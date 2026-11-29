'use strict';
// Infer a strategy for ANY kingdom instantly, by learning from the strategy library (no simulation).
//
//   node training/infer.js --kingdom "Quack,Boomtown,Mob,Hawker,Squire,Escort,Satchel,Hexer,Forge,Study" --extras "Pyre"
//   node training/infer.js --random             # predict for a random kingdom
//   add --check to try a few variants of the guess in ~1 s of games and keep the best (a sanity guard)
//
// How it works. For every kingdom in the library, each available card becomes one training example:
//   - include:    did the winning strategies buy this card? (soft label: share of the top-5 leaders that did)
//   - count:      how many copies the champion wanted
//   - beforeGold: was it ranked above Gold (bought even when Gold was affordable)?
// Each example is described by the card's own features (cost, +Cards, +Actions, +Buy, +$, attack, trashing,
// cursing…), the rest of the kingdom (is there a village? +Buy? a curser?), a few interactions (terminal
// draw × village…), and the card's identity (so cards seen often can learn their own value).
// Small regularized logistic/linear models are fitted on those examples; to predict, every available card
// is scored and the likely buys are assembled into a buy menu around Gold, like Provincial's menus.
const fs = require('fs');
const path = require('path');
const { CARDS, isType, KINGDOM, EXTRAS, SETS } = require('../game');
const { BOT_VERSION } = require('./bot');

const INF = 99;
const text = (n) => CARDS[n].text || '';
const num = (re, n) => { const m = re.exec(text(n)); return m ? Number(m[1]) : 0; };

// ---------------- features ----------------
function cardInfo(c) {
  const d = CARDS[c];
  const actions = num(/\+(\d+) Actions?/, c), cards = /Draw until/.test(text(c)) ? 3 : num(/\+(\d+) Cards?/, c);
  const action = isType(c, 'action');
  return {
    cost: (d.cost + (d.debt || 0)) / 8, action: +action, treasure: +isType(c, 'treasure'), victory: +isType(c, 'victory'),
    attack: +isType(c, 'attack'), reaction: +isType(c, 'reaction'), duration: +isType(c, 'duration'), reserve: +isType(c, 'reserve'),
    event: +(d.kind === 'event'), traveller: +!!d.upgrade,
    cards: cards / 4, actions: actions / 2, village: +(actions >= 2), cantrip: +(actions === 1 && cards >= 1),
    terminal: +(action && actions === 0), terminalDraw: +(action && actions === 0 && cards >= 2),
    buy: +/\+\d+ Buys?/.test(text(c)), coins: Math.min(num(/\+\$(\d+)/, c), 6) / 4,
    trasher: +/[Tt]rash (a|up to|any|1|this or)/.test(text(c)), gainer: +/[Gg]ain (a|an|2|a copy)/.test(text(c)),
    curser: +/gains? a Curse/.test(text(c)), vp: +/VP token|VP if|Worth/.test(text(c)), throne: +/twice|three times/.test(text(c)),
    token: +/token/.test(text(c)), free: +!!d.startOfTurn,
  };
}
function context(kingdom, extras, platColony) {
  const all = [...kingdom, ...extras].map(cardInfo);
  const any = (k) => +all.some((f) => f[k]);
  return {
    k_village: any('village'), k_buy: any('buy'), k_trasher: any('trasher'), k_curser: any('curser'),
    k_attack: any('attack'), k_draw: any('terminalDraw'), k_throne: any('throne'), k_token: any('token'), k_plat: +!!platColony,
  };
}
function features(c, kingdom, extras, platColony) {
  const f = cardInfo(c), k = context(kingdom.filter((x) => x !== c), extras.filter((x) => x !== c), platColony);
  const x = { bias: 1, ...f, ...k,
    'terminal×village': f.terminal * k.k_village, 'drawTerminal×village': f.terminalDraw * k.k_village,
    'village×draw': f.village * k.k_draw, 'trasher×curser': f.trasher * k.k_curser,
    'token×free': f.free * k.k_token, 'buy×plat': f.buy * k.k_plat, 'cost×plat': f.cost * k.k_plat,
  };
  x['id:' + c] = 1; // the card's own identity (regularized more strongly)
  return x;
}

// ---------------- small models (L2-regularized, full-batch gradient descent) ----------------
function fit(rows, { logistic, l2 = 0.01, l2id = 0.3, epochs = 400, lr = 0.3 }) {
  const w = {};
  for (let ep = 0; ep < epochs; ep++) {
    const grad = {};
    for (const { x, y, wt = 1 } of rows) {
      let z = 0; for (const k in x) z += (w[k] || 0) * x[k];
      const p = logistic ? 1 / (1 + Math.exp(-z)) : z;
      const e = (p - y) * wt;
      for (const k in x) grad[k] = (grad[k] || 0) + e * x[k];
    }
    const n = rows.length || 1;
    for (const k in grad) {
      const reg = k === 'bias' ? 0 : k.startsWith('id:') ? l2id : l2;
      w[k] = (w[k] || 0) - lr * (grad[k] / n + reg * (w[k] || 0));
    }
  }
  return w;
}
const score = (w, x, logistic) => { let z = 0; for (const k in x) z += (w[k] || 0) * x[k]; return logistic ? 1 / (1 + Math.exp(-z)) : z; };

// ---------------- training data from the library ----------------
const LIB = path.join(__dirname, 'library.jsonl');
function loadLibrary(file = LIB, minVersion = BOT_VERSION) {
  if (!fs.existsSync(file)) return [];
  const all = fs.readFileSync(file, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
  const good = all.filter((r) => (r.botVersion || 1) >= minVersion);
  return good.length >= 15 ? good : all; // too few new-bot results yet: use everything
}
const totalCount = (menu, c) => menu.filter((e) => e.card === c).reduce((s, e) => Math.min(INF, s + e.count), 0);
function examples(lib) {
  const inc = [], cnt = [], bg = [];
  for (const r of lib) {
    const avail = [...r.kingdom.flatMap((k) => CARDS[k].pile || [k]).filter((k) => !CARDS[k].nonSupply), ...r.extras.filter((e) => CARDS[e].kind === 'event')];
    const strategies = [r.champion, ...(r.runnersUp || [])];
    const weights = strategies.map((_, i) => (i === 0 ? 2 : 1));
    const wsum = weights.reduce((a, b) => a + b, 0);
    for (const c of avail) {
      const x = features(c, r.kingdom, r.extras, r.platColony);
      const y = strategies.reduce((s, g, i) => s + weights[i] * (totalCount(g.menu, c) > 0 ? 1 : 0), 0) / wsum;
      inc.push({ x, y });
      const n = totalCount(r.champion.menu, c);
      if (n > 0) {
        cnt.push({ x, y: Math.min(n, 6) / 6 });
        const gi = r.champion.menu.findIndex((e) => e.card === 'Gold' || e.card === 'Platinum');
        const ci = r.champion.menu.findIndex((e) => e.card === c);
        bg.push({ x, y: gi < 0 || ci < gi ? 1 : 0 });
      }
    }
  }
  return { inc, cnt, bg };
}
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

const thresholdsOf = (lib) => ({
  province: median(lib.map((r) => r.champion.thresholds.province)),
  duchy: median(lib.map((r) => r.champion.thresholds.duchy)),
  estate: median(lib.map((r) => r.champion.thresholds.estate)),
});
// A model is { score(kind, x, card), thresholds }, kind = 'include' | 'count' | 'beforeGold'.
// include/beforeGold return probabilities; count returns copies/6.
function train(lib) {
  const { inc, cnt, bg } = examples(lib);
  const w = { include: fit(inc, { logistic: true }), count: fit(cnt, { logistic: false, lr: 0.2 }), beforeGold: fit(bg, { logistic: true }) };
  return { kind: 'linear', n: lib.length, w, thresholds: thresholdsOf(lib), score: (k, x) => score(w[k], x, k !== 'count') };
}

// ---------------- gradient-boosted trees (trained in Python by gbm.py, evaluated here) ----------------
const GBM_FILE = path.join(__dirname, 'gbm_model.json');
function treeValue(t, v) { let i = 0; while (!t.leaf[i]) i = v[t.feature[i]] <= t.threshold[i] ? t.left[i] : t.right[i]; return t.value[i]; }
function gbmScorer(m) {
  const idx = Object.fromEntries(m.features.map((f, i) => [f, i]));
  return (k, x) => {
    const sub = m.models[k], v = new Float64Array(m.features.length);
    for (const f in x) if (f in idx) v[idx[f]] = x[f];
    let z = sub.baseline; for (const t of sub.trees) z += treeValue(t, v);
    return sub.logistic ? 1 / (1 + Math.exp(-z)) : z;
  };
}
function loadGBM(lib, file = GBM_FILE) {
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { kind: 'gbm', n: m.n, thresholds: thresholdsOf(lib), score: gbmScorer(m) };
}
// Training rows for gbm.py: one per (kingdom, available card), with the kingdom id so Python can hold kingdoms out.
function exportExamples(lib) {
  const out = [];
  for (const r of lib) {
    const one = examples([r]);
    const byX = (rows) => new Map(rows.map((e) => [e.x, e.y]));
    const cnt = byX(one.cnt), bg = byX(one.bg);
    for (const e of one.inc) {
      const card = Object.keys(e.x).find((k) => k.startsWith('id:')).slice(3);
      out.push({ kingdom: r.id, card, x: e.x, include: e.y, count: cnt.has(e.x) ? cnt.get(e.x) : null, beforeGold: bg.has(e.x) ? bg.get(e.x) : null });
    }
  }
  return out;
}

// ---------------- prediction ----------------
// Knobs (defaults found with evaluate.js). The learned scores decide WHICH cards; a few structural rules that
// a small library can't learn reliably keep the menu sane: a terminal budget (too many terminal Actions
// without villages collide), events bought sparingly, and "unlimited" only for strong cards.
const DEFAULTS = { threshold: 0.45, maxEntries: 4, terminalBudget: 3, villageBudget: 6 };
function predict(model, kingdom, extras = [], platColony = false, opts = {}) {
  const { threshold, maxEntries, terminalBudget, villageBudget } = { ...DEFAULTS, ...opts };
  const avail = [...kingdom.flatMap((k) => CARDS[k].pile || [k]).filter((k) => !CARDS[k].nonSupply), ...extras.filter((e) => CARDS[e].kind === 'event')];
  const scored = avail.map((c) => {
    const x = features(c, kingdom, extras, platColony);
    const p = model.score('include', x, c);
    const raw = model.score('count', x, c) * 6;
    const isEvent = CARDS[c].kind === 'event', cheap = CARDS[c].cost + (CARDS[c].debt || 0) <= 4;
    const count = isEvent ? 1 : raw >= 4.5 && !cheap ? INF : Math.max(1, Math.min(4, Math.round(raw)));
    const bgp = model.score('beforeGold', x, c);
    return { card: c, p, count, beforeGold: isEvent ? bgp >= 0.7 : bgp >= 0.5, terminal: !!x.terminal };
  }).sort((a, b) => b.p - a.p);
  const hasVillage = kingdom.some((k) => cardInfo(k).village);
  let budget = hasVillage ? villageBudget : terminalBudget;
  const chosen = [];
  for (const s of scored) {
    if (s.p < threshold || chosen.length >= maxEntries) break;
    if (s.terminal) {
      if (budget <= 0) continue;
      s.count = Math.min(s.count === INF ? budget : s.count, budget);
      budget -= s.count;
    }
    chosen.push(s);
  }
  const byCost = (a, b) => CARDS[b.card].cost + (CARDS[b.card].debt || 0) - CARDS[a.card].cost - (CARDS[a.card].debt || 0) || b.p - a.p;
  const before = chosen.filter((s) => s.beforeGold).sort(byCost), after = chosen.filter((s) => !s.beforeGold).sort(byCost);
  const menu = [...before.map((s) => ({ card: s.card, count: s.count }))];
  if (after.length) menu.push({ card: platColony ? 'Platinum' : 'Gold', count: INF }); // cards below go only to hands that can't afford Gold
  menu.push(...after.map((s) => ({ card: s.card, count: s.count })));
  return { genome: { menu, thresholds: { ...model.thresholds } }, scored };
}

// Optional ~1-second sanity pass: build a handful of variants of the prediction (stricter/looser card
// selection, each chosen card dropped in turn), play each against Big Money and against the base prediction
// on a few hundred games, and keep the best. Not training — just a guard against a bad guess.
async function refine(model, kingdom, extras = [], platColony = false, { pairs = 40 } = {}) {
  const { match } = require('./match');
  const { BIG_MONEY } = require('./bot');
  const setup = { sets: SETS.map((s) => s.id), kingdom, extras, platColony: platColony ? 'always' : 'never' };
  const base = predict(model, kingdom, extras, platColony).genome;
  const variants = [base];
  for (const o of [{ threshold: 0.35 }, { threshold: 0.55 }, { maxEntries: 2 }, { maxEntries: 6, threshold: 0.35 }, { terminalBudget: 2 }, { terminalBudget: 4 }])
    variants.push(predict(model, kingdom, extras, platColony, o).genome);
  for (let i = 0; i < base.menu.length; i++) if (!['Gold', 'Platinum'].includes(base.menu[i].card))
    variants.push({ ...base, menu: base.menu.filter((_, j) => j !== i) });
  variants.push(BIG_MONEY);
  const seen = new Set(), uniq = variants.filter((g) => { const k = JSON.stringify(g.menu); return !seen.has(k) && seen.add(k); });
  const seeds = [...Array(pairs)].map((_, i) => 777 + i);
  const scored = [];
  for (const g of uniq) {
    const a = await match(setup, g, BIG_MONEY, seeds), b = await match(setup, g, base, seeds);
    scored.push({ g, score: (a.rate + b.rate) / 2, vsBM: a.rate });
  }
  scored.sort((x, y) => y.score - x.score);
  return { genome: scored[0].g, vsBigMoney: scored[0].vsBM, tried: uniq.length, games: uniq.length * pairs * 4 };
}

module.exports = { train, loadGBM, gbmScorer, exportExamples, predict, refine, loadLibrary, features, cardInfo, thresholdsOf, DEFAULTS };

// ---------------- CLI ----------------
if (require.main === module) (async () => {
  const argv = process.argv.slice(2);
  const get = (k) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : null; };
  const lib = loadLibrary(get('library') || LIB);
  if (get('export')) { fs.writeFileSync(get('export'), JSON.stringify(exportExamples(lib))); console.log(`Wrote ${get('export')}`); return; }
  if (lib.length < 5) { console.log(`The library has only ${lib.length} kingdoms; train more first (node training/batch.js --count 50 --quick).`); process.exit(1); }
  let kingdom, extras, plat;
  if (argv.includes('--random') || !get('kingdom')) {
    const sh = (a) => [...a].sort(() => Math.random() - 0.5);
    kingdom = sh(KINGDOM).slice(0, 10); extras = sh(EXTRAS).slice(0, 2); plat = Math.random() < 0.3;
  } else {
    kingdom = get('kingdom').split(',').map((s) => s.trim()); extras = (get('extras') || '').split(',').map((s) => s.trim()).filter(Boolean); plat = argv.includes('--platinum');
  }
  const t0 = process.hrtime.bigint();
  const model = get('model') === 'gbm' ? loadGBM(lib, get('gbm') || GBM_FILE) : train(lib);
  const t1 = process.hrtime.bigint();
  let { genome, scored } = predict(model, kingdom, extras, plat);
  let note = '';
  if (argv.includes('--check')) {
    const r = await refine(model, kingdom, extras, plat);
    note = `\nChecked ${r.tried} variants in ${r.games} games; picked one that beats Big Money ${(r.vsBigMoney * 100).toFixed(0)}% of the time.`;
    genome = r.genome;
  }
  const t2 = process.hrtime.bigint();
  const { describe, nm } = require('./report');
  const d = describe(genome);
  console.log(`${model.kind === 'gbm' ? 'Gradient-boosted model' : 'Linear model'}, learned from ${model.n} trained kingdoms (load/fit ${(Number(t1 - t0) / 1e6).toFixed(0)} ms, ${argv.includes('--check') ? 'predict + check' : 'predict'} ${(Number(t2 - t1) / 1e6).toFixed(1)} ms)\n`);
  console.log(`Kingdom: ${kingdom.map(nm).join(', ')}${extras.length ? `\nEvents/Landmarks: ${extras.map(nm).join(', ')}` : ''}\n`);
  console.log(`Predicted buy menu: ${d.menu}\nVictory cards: ${d.victory}${note}\n`);
  console.log('Card scores (chance a winning strategy buys it):');
  for (const s of scored) console.log(`  ${(s.p * 100).toFixed(0).padStart(3)}%  ${nm(s.card)}`);
  console.log(`\nGenome: ${JSON.stringify(genome)}`);
})();
