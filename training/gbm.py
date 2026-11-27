#!/usr/bin/env python3
"""Gradient-boosted trees for strategy inference (alternative to the linear models in infer.js).

The examples come from JS (same features and labels as the linear model):
    node training/infer.js --export /tmp/examples.json

Then:
    python3 training/gbm.py fit /tmp/examples.json training/gbm_model.json   # model infer.js can load (--model gbm)
    python3 training/gbm.py loo /tmp/examples.json /tmp/loo_gbm.json          # leave-one-kingdom-out scores for evaluate.js

The model is scikit-learn's HistGradientBoosting (pip install scikit-learn). The trees are exported as plain
JSON arrays so the game-side code stays dependency-free and evaluates them in JavaScript.
"""
import json
import sys

import numpy as np
from sklearn.ensemble import HistGradientBoostingClassifier, HistGradientBoostingRegressor

# Small data (hundreds of rows): shallow trees, strong shrinkage, big leaves.
PARAMS = dict(max_iter=150, learning_rate=0.05, max_depth=3, min_samples_leaf=10, l2_regularization=1.0, early_stopping=False)
KINDS = ('include', 'count', 'beforeGold')


def load(path):
    rows = json.load(open(path))
    feats = sorted({f for r in rows for f in r['x']})
    idx = {f: i for i, f in enumerate(feats)}
    X = np.zeros((len(rows), len(feats)))
    for i, r in enumerate(rows):
        for f, v in r['x'].items():
            X[i, idx[f]] = v
    return rows, feats, X


def fit_kind(kind, rows, X, mask):
    """Fit one model on the rows selected by mask. Returns a fitted estimator or None."""
    sel = [i for i in np.where(mask)[0] if rows[i][kind] is not None]
    if len(sel) < 10:
        return None
    y = np.array([rows[i][kind] for i in sel], dtype=float)
    Xs = X[sel]
    if kind == 'count':
        return HistGradientBoostingRegressor(**PARAMS).fit(Xs, y)
    # Soft labels (e.g. 0.6 = 3 of 5 leaders bought it): duplicate each row as a positive with weight y
    # and a negative with weight 1-y, which is exactly the cross-entropy with soft targets.
    Xd = np.vstack([Xs, Xs])
    yd = np.r_[np.ones(len(y)), np.zeros(len(y))]
    wd = np.r_[y, 1 - y]
    keep = wd > 0
    if len(set(yd[keep])) < 2:  # all one class: constant model
        return ('const', float(y.mean()))
    return HistGradientBoostingClassifier(**PARAMS).fit(Xd[keep], yd[keep], sample_weight=wd[keep])


def predict_kind(est, kind, X):
    if est is None:
        return np.full(len(X), 0.5 if kind != 'count' else 2 / 6)
    if isinstance(est, tuple):
        return np.full(len(X), est[1])
    return est.predict(X) if kind == 'count' else est.predict_proba(X)[:, 1]


def export(est, kind):
    if est is None or isinstance(est, tuple):
        p = 0.5 if est is None else est[1]
        logistic = kind != 'count'
        base = float(np.log(p / (1 - p))) if logistic and 0 < p < 1 else float(p)
        return dict(logistic=logistic, baseline=base, trees=[])
    trees = []
    for (pred,) in est._predictors:
        n = pred.nodes
        trees.append(dict(
            feature=n['feature_idx'].tolist(), threshold=[float(t) for t in n['num_threshold']],
            left=n['left'].tolist(), right=n['right'].tolist(), leaf=[bool(b) for b in n['is_leaf']],
            value=[float(v) for v in n['value']]))
    return dict(logistic=kind != 'count', baseline=float(np.ravel(est._baseline_prediction)[0]), trees=trees)


def js_eval(m, x):
    """Same evaluation infer.js does, used to check the export."""
    z = m['baseline']
    for t in m['trees']:
        i = 0
        while not t['leaf'][i]:
            i = t['left'][i] if x[t['feature'][i]] <= t['threshold'][i] else t['right'][i]
        z += t['value'][i]
    return 1 / (1 + np.exp(-z)) if m['logistic'] else z


def cmd_fit(src, dst):
    rows, feats, X = load(src)
    mask = np.ones(len(rows), dtype=bool)
    models = {}
    for k in KINDS:
        est = fit_kind(k, rows, X, mask)
        models[k] = export(est, k)
        # verify the exported trees reproduce sklearn's predictions
        ref = predict_kind(est, k, X[:50])
        mine = np.array([js_eval(models[k], X[i]) for i in range(min(50, len(X)))])
        assert np.allclose(ref, mine, atol=1e-6), f'export mismatch for {k}'
    n = len({r['kingdom'] for r in rows})
    json.dump(dict(n=n, features=feats, models=models, params=PARAMS), open(dst, 'w'))
    print(f'Fitted on {len(rows)} card examples from {n} kingdoms; {sum(len(m["trees"]) for m in models.values())} trees -> {dst}')


def cmd_loo(src, dst):
    rows, feats, X = load(src)
    kingdoms = sorted({r['kingdom'] for r in rows})
    out = {}
    for kid in kingdoms:
        test = np.array([r['kingdom'] == kid for r in rows])
        preds = {k: predict_kind(fit_kind(k, rows, X, ~test), k, X[test]) for k in KINDS}
        test_rows = [r for r in rows if r['kingdom'] == kid]
        out[kid] = {r['card']: {k: float(preds[k][j]) for k in KINDS} for j, r in enumerate(test_rows)}
        print(f'\r{len(out)}/{len(kingdoms)} kingdoms', end='', file=sys.stderr)
    print(file=sys.stderr)
    json.dump(out, open(dst, 'w'))
    # quick label-level comparison: cross-entropy of the held-out "include" predictions
    y = np.array([r['include'] for r in rows])
    p = np.clip(np.array([out[r['kingdom']][r['card']]['include'] for r in rows]), 1e-6, 1 - 1e-6)
    print(f'Held-out include log-loss: {-(y * np.log(p) + (1 - y) * np.log(1 - p)).mean():.4f} -> {dst}')


if __name__ == '__main__':
    if len(sys.argv) != 4 or sys.argv[1] not in ('fit', 'loo'):
        print(__doc__)
        sys.exit(1)
    {'fit': cmd_fit, 'loo': cmd_loo}[sys.argv[1]](sys.argv[2], sys.argv[3])
