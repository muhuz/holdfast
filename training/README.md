# Holdfast AI training (Provincial-style)

This folder trains a Dominion bot the way Matthew Fisher's **Provincial** AI does. It evolves a simple, readable buy strategy for one kingdom by having strategies play hundreds of thousands of games against each other.

## Run it

```
node training/train.js                         # random kingdom (Heartland + Gilded Halls + Far Roads)
node training/train.js --seed 42               # the same random kingdom every time
node training/train.js --workers 8             # use 8 CPU cores (default: all cores)
node training/train.js --kingdom "Quack,Boomtown,Mob,Hawker,Squire,Escort,Satchel,Hexer,Forge,Study" --extras "Pyre"
node training/train.js --sets gilded,farroads
node training/train.js --sets ironcrown         # Iron Crown kingdoms (split piles: the menu can name either half)
```

Each run prints progress per generation and saves:

- `training/results/<date>-seed<N>.md`: a readable report (kingdom, winning buy menu, leaderboard, training history)
- `training/results/<date>-seed<N>.json`: the same data, including the winning **genome**
- `training/results/latest.md`: a copy of the most recent report

To regenerate a report from its JSON, run `node training/report.js training/results/<file>.json`.

## Strategy library

Every training run automatically records its **kingdom and winning strategy** in the strategy library:

- `training/library.jsonl`: one JSON record per kingdom (the kingdom, Events/Landmarks, Platinum/Colony, winning genome, runners-up, win rate vs Big Money, and training stats). It's append-only.
- `training/library.md`: the same as a readable list, regenerated automatically.

To fill the library with many kingdoms, run:

```
node training/batch.js --count 50            # 50 random kingdoms, full settings
node training/batch.js --count 200 --quick   # faster runs (about 1 minute each on 2 cores)
```

You can stop the batch with Ctrl+C at any time; finished kingdoms are already saved. To add an older result, run `node training/library.js add training/results/<file>.json`.

## What a strategy is

A strategy is a **buy menu** plus **victory thresholds**, exactly like Provincial:

```json
{"menu":[{"card":"Gold","count":6},{"card":"Cursed Idol","count":4},{"card":"Oubliette","count":2}],
 "thresholds":{"province":8,"duchy":4,"estate":2}}
```

- **Victory cards first:** buy a Province if ≤ `province` Provinces (or Colonies) remain, a Duchy if ≤ `duchy` remain, and an Estate if ≤ `estate` remain. A value of 8 means always; 0 means never. Colony is always bought when affordable.
- **Then the menu:** buy the leftmost entry you can afford and still want. "up to N" means until you own N copies; Events count purchases instead. A count of 99 means "whenever affordable".
- **Then Big Money:** Platinum (if in the game), Gold, Silver.

Everything else (which Action to play, what to trash or discard, the choices inside cards) is a fixed heuristic in `bot.js`, as in Provincial.

## Instant strategies for any kingdom (`infer.js`)

Once the library has a few dozen kingdoms, you can get a strategy for a new kingdom in well under a second, without training:

```
node training/infer.js --kingdom "Quack,Boomtown,Mob,Hawker,Squire,Escort,Satchel,Bard,Foundry,Study" --extras "Pyre"
node training/infer.js --random            # a random kingdom
node training/infer.js --random --check    # also sanity-check a few variants (~0.5 s of games)
```

How it works:

1. **Examples.** Each card available in each library kingdom is one example. The labels are: did the winning strategies buy it (the share of the top 5, with the champion counted double), how many copies the champion bought, and whether it ranks above Gold.
2. **Features.** Each example is described by:
   - the card itself: cost, +Cards, +Actions, +Buy, +$, terminal/village/cantrip, attack, trashing, gaining, cursing, VP, throne, tokens;
   - the rest of the kingdom: is there a village, +Buy, a trasher, a curser, terminal draw, Platinum/Colony;
   - a few interactions, such as terminal draw × village;
   - the card's own identity, so cards seen often learn their own value. Identity is regularized more strongly.
3. **Models.** Three small regularized models: logistic regression for "buy it?", linear regression for "how many?", and logistic regression for "above Gold?".
4. **Menu.** The predicted menu is the cards above Gold, then Gold (or Platinum), then the cards bought only when Gold is out of reach. Simple rules keep it sane: at most 3 terminal copies without a village (6 with one), at most 4 entries, events bought once, and "unlimited" only for cards costing more than $4. Victory thresholds are the library's median.
5. **`--check`** (optional). Tries about 8 variants of the guess (looser or stricter selection, each card dropped in turn), plays each against Big Money and the guess for a few hundred games, and keeps the best. It's a guard against a bad guess, not training.

Only results from the current bot version are used once there are at least 15 of them. Older results are a little biased (a v1 bug made the bot top-deck its best card).

### How good is it? (`evaluate.js`)

`node training/evaluate.js [--check]` runs leave-one-out: for each library kingdom, it fits on all the others, predicts, and plays the prediction against that kingdom's trained champion and against Big Money.

With 29 kingdoms (Nov 2026):

| | vs trained champion | vs Big Money | beats Big Money |
|---|---|---|---|
| Big Money (baseline) | 12% | 50% | — |
| Prediction | 25% | 78% | 23/29 |
| Prediction + `--check` | 28% | 80% | 26/29 |

Using 7, then 14, then 28 kingdoms of data, win rate vs Big Money went 71% → 77% → 78%. So more library data helps, with diminishing returns. The card-identity features keep improving as each card is seen in more kingdoms.

### Gradient-boosted alternative (`gbm.py`)

The same examples and labels can be fitted with gradient-boosted trees instead (scikit-learn's HistGradientBoosting: depth-3 trees, 150 rounds, learning rate 0.05). Python does the fitting. The trees are exported as JSON and evaluated in JavaScript, so the game and bots stay dependency-free.

```
pip3 install scikit-learn
node training/infer.js --export /tmp/examples.json
python3 training/gbm.py fit /tmp/examples.json training/gbm_model.json
node training/infer.js --model gbm --random --check

# compare against the linear model, leave-one-kingdom-out:
python3 training/gbm.py loo /tmp/examples.json /tmp/loo_gbm.json
node training/evaluate.js --scores /tmp/loo_gbm.json
node training/evaluate.js
```

With 118 kingdoms (Nov 2026, after removing the 22 results from the buggy v1 bot and 3 champions that lost to Big Money; 150 seat-swapped pairs per matchup):

| | held-out "buy it?" log-loss | vs trained champion | vs Big Money | beats Big Money |
|---|---|---|---|---|
| Always predict the average | 0.621 | — | — | — |
| Big Money | — | 7.7% | 50% | — |
| Linear | 0.553 | 18.1% | 77.3% | 101/118 |
| Gradient-boosted | 0.496 | 21.4% | 78.9% | 108/118 |

Paired by kingdom, the trees gain +3.3 points against the champion (± 0.8 standard error) and +1.6 against Big Money (± 0.8). At 42 kingdoms the game results were too noisy to call; at 118 the trees are clearly better. Win rates against the champion are lower than in earlier tables because champions trained with the Big Money anchor are stronger (Big Money now wins only 7.7% against them). The fitted `gbm_model.json` doesn't update itself, so refit it after big batches.

## How training works (`train.js`)

1. **Start:** 5 leaders (Big Money plus 4 random strategies) and a pool of 60 random candidates.
2. **Evaluate:** every candidate (and every leader) plays every leader, plus Big Money as a fixed anchor, for 40 games each. Without the anchor the pool could drift into strategies that only beat each other; one run's champion lost 78% of its games to plain Big Money. The two strategies swap seats on the same shuffles ("common random numbers"), which removes most of the luck from comparisons.
3. **Select:** the 5 best by average win rate become the new leaders.
4. **Mutate:** a new pool is made of mutated copies of the leaders, plus 10% fresh random strategies for diversity. A mutation adds, removes, replaces or swaps a menu entry, changes a count, or nudges a victory threshold. Each copy gets a Gaussian-distributed number of mutations.
5. **Repeat.**

## When to stop

A buy menu that has stopped changing is a hint, but not the right test. Menus keep changing cosmetically (a count in an entry that never triggers, or two equivalent orderings), and an unchanged menu could just mean the search got stuck. Instead, the trainer measures **strength**:

- **Each generation:** the current champion plays the champion from 5 generations earlier for 600 games (300 seed pairs).
- **Still improving:** it wins **≥ 53%** of those games, which is more than random noise at that sample size.
- **Plateau:** it doesn't reach 53%. After **4 plateau generations in a row** (and at least 15 generations total), training stops.
- **Safety cap:** 80 generations.

At the end, the champion's strength is verified over 5,000 games against Big Money with a 95% confidence interval, and the top 5 leaders play a 1,000-game round robin. Leaders that are all close to 50% against each other confirm the population has converged.

You can tune the rule with `--minGens`, `--lookback`, `--patience`, `--improve 0.53`, `--checkPairs`, `--generations`, `--pool` and `--pairs`.

## Files

- `bot.js`: the bot (buy menu, thresholds and play heuristics) and the game driver
- `match.js`: plays two strategies against each other with seat swapping
- `worker.js`: worker thread used to run games in parallel
- `train.js`: the coevolution trainer
- `report.js`: Markdown report rendering
- `library.js`: the strategy library
- `batch.js`: trains many random kingdoms in a row
- `infer.js`: instant strategy prediction from the library
- `evaluate.js`: leave-one-out accuracy of the predictions
- `gbm.py`: gradient-boosted version of the predictor (Python fit, JSON trees evaluated by `infer.js --model gbm`)
- `gbm_model.json`: the fitted trees

Speed is roughly 1,500 games per second per CPU core. Every match, including the per-generation checks and the final 5,000-game verification, is split into chunks of 10 seed pairs (`--chunk 10`), so all worker threads stay busy.
