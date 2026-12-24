"""python train.py <feature dir> <held-out fold 1-5, or 0 to train the final model>"""
import csv, json, sys, warnings
import numpy as np
from sklearn.neural_network import MLPClassifier
warnings.filterwarnings("ignore")
d, hold = sys.argv[1], int(sys.argv[2])
X = np.concatenate([np.fromfile(f"{d}/feats{k}.f32", "<f4").reshape(-1, 160) for k in range(1, 6)])
M = [r for k in range(1, 6) for r in csv.reader(open(f"{d}/meta{k}.csv"))]
clip = np.array([int(r[0]) for r in M]); fold = np.array([int(r[1]) for r in M])
cat = np.array([r[2] for r in M]); db = np.array([float(r[4]) for r in M])
horn = cat == "car_horn"
loud = np.zeros(len(M), bool)                      # quiet parts of horn clips are not horns
for c in np.unique(clip[horn]):
    i = clip == c; loud[i] = db[i] > db[i].max() - 12
use = (~horn | loud) & (fold != hold)
mean, std = X[use].mean(0), X[use].std(0) + 1e-6
Z = (X - mean) / std
pos, neg = np.where(use & horn)[0], np.where(use & ~horn)[0]
nets, logit = [], 0
for seed in range(4):
    rng = np.random.default_rng(seed)
    idx = np.concatenate([rng.choice(pos, len(neg) // 5), neg])
    m = MLPClassifier((24,), alpha=3.0, batch_size=512, max_iter=6, random_state=seed).fit(Z[idx], horn[idx])
    (w1, w2), (b1, b2) = m.coefs_, m.intercepts_
    nets.append(dict(w1=w1.T, b1=b1, w2=w2[:, 0], b2=b2[0]))
    logit = logit + np.maximum(Z @ w1 + b1, 0) @ w2[:, 0] + b2[0]
if hold:
    p = 1 / (1 + np.exp(-logit / len(nets)))
    for c in np.unique(clip[fold == hold]):
        i = clip == c; q = np.sort(p[i])
        print(c, cat[i][0], round(float(q[-1]), 4), sep=",")
else:
    r = lambda a, n=4: np.round(np.asarray(a, float), n).tolist()
    json.dump(dict(mean=r(mean), std=r(std), nets=[{k: r(v) for k, v in n.items()} for n in nets]),
              open("model.json", "w"), separators=(",", ":"))
