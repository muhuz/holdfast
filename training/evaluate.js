'use strict';
// How good are the instant predictions? Leave-one-out over the library: for each trained kingdom, fit the
// predictor on all the OTHER kingdoms, predict a strategy for this one, and play it (seat-swapped, 2×pairs games)
//   - against the trained champion for this kingdom (50% = as good as minutes of training), and
//   - against Big Money.
// Baseline: plain Big Money against the same champion.
//
//   node training/evaluate.js [--pairs 150] [--library file.jsonl] [--check]   (--check: evaluate infer.js --check)
//   node training/evaluate.js --scores loo_gbm.json    # evaluate held-out scores from gbm.py loo instead of the linear model
const fs = require('fs');
const { train, predict, refine, loadLibrary, exportExamples, thresholdsOf } = require('./infer');
const { match } = require('./match');
const { BIG_MONEY } = require('./bot');
const { describe } = require('./report');

const argv = process.argv.slice(2);
const get = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const PAIRS = Number(get('pairs', 150));

(async () => {
  const lib = loadLibrary(get('library'));
  if (lib.length < 6) { console.log(`Need at least 6 trained kingdoms; the library has ${lib.length}.`); return; }
  const seeds = [...Array(PAIRS)].map((_, i) => 5000 + i);
  const rows = [];
  const table = get('scores') ? JSON.parse(fs.readFileSync(get('scores'), 'utf8')) : null;
  let ll = 0, nll = 0;
  for (let i = 0; i < lib.length; i++) {
    const r = lib[i];
    const others = lib.filter((_, j) => j !== i);
    let model;
    if (table) {
      if (!table[r.id]) { console.log(`no held-out scores for ${r.id}; rerun gbm.py loo`); continue; }
      model = { thresholds: thresholdsOf(others), score: (k, x, c) => table[r.id][c][k] };
    } else model = train(others);
    // label-level accuracy: cross-entropy of the held-out "would a winning strategy buy it?" predictions
    for (const e of exportExamples([r])) {
      const p = Math.min(1 - 1e-6, Math.max(1e-6, model.score('include', e.x, e.card)));
      ll -= e.include * Math.log(p) + (1 - e.include) * Math.log(1 - p); nll++;
    }
    const genome = argv.includes('--check') ? (await refine(model, r.kingdom, r.extras, r.platColony)).genome : predict(model, r.kingdom, r.extras, r.platColony).genome;
    const setup = { sets: r.sets, kingdom: r.kingdom, extras: r.extras, platColony: r.platColony ? 'always' : 'never' };
    const vsChamp = await match(setup, genome, r.champion.genome || r.champion, seeds);
    const vsBM = await match(setup, genome, BIG_MONEY, seeds);
    const bmVsChamp = await match(setup, BIG_MONEY, r.champion.genome || r.champion, seeds);
    rows.push({ id: r.id, pred: vsChamp.rate, predBM: vsBM.rate, bm: bmVsChamp.rate, menu: describe(genome).menu });
    console.log(`${String(i + 1).padStart(3)}/${lib.length}  predicted vs champion ${(vsChamp.rate * 100).toFixed(0).padStart(3)}% | vs Big Money ${(vsBM.rate * 100).toFixed(0).padStart(3)}% | (Big Money vs champion ${(bmVsChamp.rate * 100).toFixed(0)}%)`);
    if (argv.includes('--verbose')) console.log(`        ${describe(genome).menu}`);
  }
  const avg = (k) => rows.reduce((s, r) => s + r[k], 0) / rows.length;
  const pct = (x) => (x * 100).toFixed(1) + '%';
  console.log(`\nOver ${rows.length} kingdoms (leave-one-out, ${table ? 'scores from ' + get('scores') : 'linear model'}):`);
  console.log(`  Held-out "buy it?" log-loss:            ${(ll / nll).toFixed(4)}`);
  console.log(`  Predicted strategy vs trained champion: ${pct(avg('pred'))}   (Big Money vs champion: ${pct(avg('bm'))}; 50% = matches training)`);
  console.log(`  Predicted strategy vs Big Money:        ${pct(avg('predBM'))}`);
  if (get('out')) fs.writeFileSync(get('out'), JSON.stringify(rows));
  console.log(`  Kingdoms where the prediction beats Big Money: ${rows.filter((r) => r.predBM > 0.5).length}/${rows.length}`);
})();
