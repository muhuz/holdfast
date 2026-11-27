'use strict';
// Trains many random kingdoms back to back, adding each winner to the strategy library.
//
//   node training/batch.js --count 50              # 50 random kingdoms (full settings)
//   node training/batch.js --count 200 --quick     # faster, slightly noisier runs
//   node training/batch.js --count 20 --workers 8 --sets prosperity,adventures
//
// Any other flags are passed through to train.js. Safe to stop with Ctrl+C: finished kingdoms are already saved.
const { spawnSync } = require('child_process');
const path = require('path');
const crypto = require('crypto');
const library = require('./library');

const argv = process.argv.slice(2);
const get = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const count = Number(get('count', 10));
const quick = argv.includes('--quick');
const pass = [];
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--count') { i++; continue; }
  if (argv[i] === '--quick' || argv[i] === '--seed') { if (argv[i] === '--seed') i++; continue; }
  pass.push(argv[i]);
}
const quickArgs = quick ? ['--pool', '40', '--pairs', '12', '--generations', '40', '--minGens', '10', '--checkPairs', '200'] : [];

const t0 = Date.now();
for (let n = 1; n <= count; n++) {
  const seed = crypto.randomInt(1e9);
  console.log(`\n=== Kingdom ${n}/${count} (seed ${seed}) ===`);
  const r = spawnSync(process.execPath, [path.join(__dirname, 'train.js'), '--seed', String(seed), '--quiet', ...quickArgs, ...pass], { stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8' });
  const out = r.stdout || '';
  const keep = out.split('\n').filter((l) => /^(Kingdom|Events|Platinum|Stopped|WINNER|        )/.test(l));
  console.log(keep.join('\n'));
  if (r.status !== 0) console.log(`(run failed with code ${r.status}; continuing)`);
  const mins = (Date.now() - t0) / 60000;
  console.log(`--- ${n} done in ${mins.toFixed(1)} min · library now has ${library.load().length} kingdoms`);
}
