'use strict';
// Poker-style turn timer for live games.
//
// Every time the game is waiting on a human, that player gets a fresh allowance (default 60 s): for their own
// turn, or for a single choice they have to make on someone else's turn (an Attack, a Reaction…). Time past the
// allowance comes out of their personal time bank (default 15 min for the whole game), which never refills.
// When the allowance and the bank are both used up, the game moves on for them: a pending choice gets the
// default answer, and on their own turn the turn ends (no further plays or buys). After that, each turn they
// get just the allowance. Bots are never timed. The host sets both numbers (or turns the timer off) in the lobby.
const DEFAULTS = { on: true, turnSec: 60, bankMin: 15 };

function attachClock(game) {
  if (!game.options.timer) game.options.timer = { ...DEFAULTS };
  let c = { gen: null, who: null, key: null, since: 0 };
  let timer = null;

  const opts = () => game.options.timer || DEFAULTS;
  const waitingOn = () => {
    if (game.state !== 'playing' || !opts().on || game.ready) return null; // no clock during reading time
    const off = game.players.find((q) => q !== game.cur && q.prompt && !q.bot); // a choice on someone else's turn
    if (off) return { p: off, key: `prompt:${off.prompt.id}` };
    const p = game.cur;
    return p && !p.bot ? { p, key: `turn:${p.id}:${p.turns}` } : null;
  };
  const charge = (now) => {
    const p = c.who && game.players.find((q) => q.id === c.who);
    if (!p) return;
    let t = now - c.since;
    const fromTurn = Math.min(t, p.turnLeftMs); p.turnLeftMs -= fromTurn; t -= fromTurn;
    p.bankMs = Math.max(0, p.bankMs - t);
    c.since = now;
  };
  const publish = () => {
    game.clockInfo = opts().on && game.state === 'playing' ? { who: c.who, since: c.since, turnMs: opts().turnSec * 1000, paused: !!game.paused } : null;
  };

  function update() {
    const now = Date.now();
    if (game.state !== 'playing') { c = { gen: game.gen, who: null, key: null, since: now }; publish(); clearTimeout(timer); return; }
    if (c.gen !== game.gen) { // a new game: everyone starts with a full bank
      c = { gen: game.gen, who: null, key: null, since: now };
      for (const p of game.players) { p.bankMs = opts().bankMin * 60000; p.turnLeftMs = opts().turnSec * 1000; p.timeWarned = null; }
    }
    charge(now);
    if (game.paused) { c.who = null; publish(); clearTimeout(timer); return; } // frozen; the same turn resumes afterwards
    const w = waitingOn();
    if (!w) { c.who = null; c.key = null; publish(); clearTimeout(timer); return; }
    if (w.key !== c.key) w.p.turnLeftMs = opts().turnSec * 1000; // a new turn or a new off-turn choice: fresh allowance
    if (w.key !== c.key || c.who !== w.p.id) { c.key = w.key; c.who = w.p.id; c.since = now; }
    publish();
    clearTimeout(timer);
    const p = w.p, left = p.turnLeftMs + p.bankMs;
    if (left <= 0) return expire(p);
    // wake up when the allowance runs out (to note it in the log) and when everything runs out
    const next = p.turnLeftMs > 0 ? p.turnLeftMs : left;
    timer = setTimeout(update, next + 15);
    if (p.turnLeftMs <= 0 && p.timeWarned !== c.key && p.bankMs > 0) {
      p.timeWarned = c.key;
      game.log(`⏳ ${p.name} is using their time bank (${fmt(p.bankMs)} left).`);
    }
  }

  function expire(p) {
    if (p.timeOutKey !== c.key) { p.timeOutKey = c.key; game.log(`⏰ ${p.name} is out of time${p === game.cur ? ' — their turn ends' : ''}.`); }
    setImmediate(async () => {
      if (game.disposed || game.state !== 'playing' || game.paused) return;
      if (p.prompt) { const pr = p.prompt; game.respond(p, pr.id, game.fallbackAnswer(p, pr)); }
      else if (p === game.cur && !game.busy) await game.act(p, { type: 'endTurn' });
      update();
    });
  }

  game.clockCharge = () => { if (game.state === 'playing' && !game.paused) charge(Date.now()); };
  game.listeners.add(update);
  // The room is being deleted: no more wake-ups.
  const dispose = () => { clearTimeout(timer); timer = null; game.listeners.delete(update); };
  return { update, dispose };
}

const fmt = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

module.exports = { attachClock, DEFAULTS };
