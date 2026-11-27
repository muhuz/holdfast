'use strict';
// The strategy library: one record per training run (kingdom + winning strategy), so results accumulate
// across runs and can later be used to infer strategies for new kingdoms without simulating.
//
//   training/library.jsonl   one JSON record per line (the source of truth; append-only)
//   training/library.md      human-readable table, regenerated from the .jsonl
//
// CLI:
//   node training/library.js                      # rebuild library.md
//   node training/library.js add <result.json>    # add an existing training result
const fs = require('fs');
const path = require('path');
const { describe, nm } = require('./report');

const JSONL = path.join(__dirname, 'library.jsonl');
const MD = path.join(__dirname, 'library.md');

function load() {
  if (!fs.existsSync(JSONL)) return [];
  return fs.readFileSync(JSONL, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
}

// Builds a library record from a full training result (as saved by train.js).
function recordFrom(result, file) {
  return {
    id: `${result.date.slice(0, 10)}-seed${result.seed}`,
    botVersion: result.botVersion || 1,
    date: result.date,
    seed: result.seed,
    sets: result.setup.sets,
    kingdom: [...result.setup.kingdom].sort(),
    extras: [...result.setup.extras].sort(),
    platColony: result.setup.platColony === 'always',
    champion: result.champion.genome,
    winRateVsBigMoney: result.champion.winRateVsBigMoney,
    ci95: result.champion.ci95,
    avgTurns: result.champion.avgTurns,
    runnersUp: result.leaders.slice(1).map((l) => l.genome),
    generations: result.generations,
    games: result.gamesPlayed,
    stopReason: result.stopReason,
    options: { pool: result.options.pool, pairs: result.options.pairs },
    resultFile: file ? path.relative(__dirname, file) : null,
  };
}

function add(record) {
  const all = load();
  if (all.some((r) => r.id === record.id)) return false; // already recorded
  fs.appendFileSync(JSONL, JSON.stringify(record) + '\n');
  writeMarkdown();
  return true;
}

function writeMarkdown() {
  const all = load();
  const pct = (x) => `${(x * 100).toFixed(1)}%`;
  const L = [
    '# Holdfast strategy library', '',
    `${all.length} trained kingdom${all.length === 1 ? '' : 's'}. Each entry is the winning buy strategy found by \`train.js\` for that kingdom.`,
    'Card names show the Dominion card each plays like in parentheses.', '',
  ];
  all.forEach((r, i) => {
    const d = describe(r.champion);
    L.push(`## ${i + 1}. ${r.id}`, '');
    L.push(`**Kingdom:** ${r.kingdom.map(nm).join(', ')}  `);
    if (r.extras.length) L.push(`**Events/Landmarks:** ${r.extras.map(nm).join(', ')}  `);
    L.push(`**Platinum & Colony:** ${r.platColony ? 'yes' : 'no'}`, '');
    L.push(`**Winning buy menu:** ${d.menu}  `);
    L.push(`**Victory cards:** ${d.victory}  `);
    L.push(`**vs Big Money:** ${pct(r.winRateVsBigMoney)} (95% CI ${pct(r.ci95[0])}–${pct(r.ci95[1])}) · ${r.generations} generations · ${r.games.toLocaleString()} games`, '');
  });
  fs.writeFileSync(MD, L.join('\n') + '\n');
}

module.exports = { load, add, recordFrom, writeMarkdown, JSONL, MD };

if (require.main === module) {
  const [cmd, file] = process.argv.slice(2);
  if (cmd === 'add' && file) {
    const r = JSON.parse(fs.readFileSync(file, 'utf8'));
    console.log(add(recordFrom(r, path.resolve(file))) ? `Added ${file} to the library.` : 'Already in the library.');
  } else {
    writeMarkdown();
    console.log(`Rebuilt ${path.relative(process.cwd(), MD)} (${load().length} entries).`);
  }
}
