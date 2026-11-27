'use strict';
// Renders a training result (.json) as Markdown.  CLI: node training/report.js training/results/<file>.json
const fs = require('fs');
const path = require('path');
const { CARDS } = require('../game');
const { INF } = require('./bot');

const nm = (c) => (CARDS[c] && CARDS[c].like ? `${c} (${CARDS[c].like})` : c);
function describe(g) {
  const parts = g.menu.map((e) => (e.count >= INF ? `${nm(e.card)} whenever affordable` : `${e.count}× ${nm(e.card)}`));
  const t = g.thresholds;
  const left = (n) => (n >= 8 ? 'always' : n <= 0 ? 'never' : `when ≤${n} Provinces left`);
  const vp = [`Province ${t.province >= 8 ? 'always ($8+)' : left(t.province)}`, `Duchy ${left(t.duchy)}`, `Estate ${left(t.estate)}`].join('; ');
  return { menu: [...parts, 'then Big Money (Platinum/Gold/Silver)'].join(' → '), victory: vp };
}
const pct = (x) => `${(x * 100).toFixed(1)}%`;

function render(r) {
  const { setup, champion: c } = r;
  const d = describe(c.genome);
  const L = [];
  L.push(`# Holdfast training result (seed ${r.seed})`, '');
  L.push(`**Kingdom:** ${setup.kingdom.map(nm).join(', ')}  `);
  if (setup.extras.length) L.push(`**Events/Landmarks:** ${setup.extras.map(nm).join(', ')}  `);
  L.push(`**Platinum & Colony:** ${setup.platColony === 'always' ? 'yes' : 'no'}`, '');
  L.push('## Winning strategy', '');
  L.push(`**Buy menu** (buy the leftmost entry you can afford that you still want):`, '');
  c.genome.menu.forEach((e, i) => L.push(`${i + 1}. ${e.count >= INF ? `${nm(e.card)}: whenever affordable` : `${nm(e.card)}: up to ${e.count}`}`));
  L.push(`${c.genome.menu.length + 1}. Otherwise Big Money: Platinum, Gold, Silver`, '');
  L.push(`**Victory cards** (checked before the menu): ${d.victory}`, '');
  L.push(`**Win rate vs Big Money:** ${pct(c.winRateVsBigMoney)} (95% CI ${pct(c.ci95[0])}–${pct(c.ci95[1])}, ${(r.verifyGames || 5000).toLocaleString()} games, avg ${c.avgTurns.toFixed(1)} turns)`, '');
  L.push('Raw genome:', '', '```json', JSON.stringify(c.genome), '```', '');
  L.push('## Top strategies (leaders)', '');
  r.leaders.forEach((l, i) => L.push(`${i + 1}. ${describe(l.genome).menu}  `, `   _${describe(l.genome).victory}_`));
  L.push('', 'Head-to-head win rates (row vs column, 1,000 games each):', '');
  L.push(`| | ${r.leaders.map((_, i) => `#${i + 1}`).join(' | ')} |`, `|---|${r.leaders.map(() => '---').join('|')}|`);
  r.leaderMatrix.forEach((row, i) => L.push(`| #${i + 1} | ${row.map(pct).join(' | ')} |`));
  L.push('', '## Training', '');
  L.push(`${r.generations} generations, ${r.gamesPlayed.toLocaleString()} games, ${r.seconds} s.`, '', `**Stopped because:** ${r.stopReason}.`, '');
  L.push('| Gen | Champion vs Big Money | vs champion 5 gens earlier | Champion menu |', '|---|---|---|---|');
  r.history.forEach((h) => L.push(`| ${h.gen} | ${pct(h.vsBigMoney)} | ${h.vsPast == null ? '—' : pct(h.vsPast)} | ${h.menu} |`));
  return L.join('\n') + '\n';
}

module.exports = { render, describe, nm };

if (require.main === module) {
  const file = process.argv[2];
  const r = JSON.parse(fs.readFileSync(file, 'utf8'));
  const md = render(r);
  fs.writeFileSync(file.replace(/\.json$/, '.md'), md);
  fs.writeFileSync(path.join(path.dirname(file), 'latest.md'), md);
  console.log(`Wrote ${file.replace(/\.json$/, '.md')}`);
}
