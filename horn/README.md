# Horn locator prototype

Detects a car horn and shows which direction it came from. A first experiment, not for use while driving.

- `index.html`: the page (Hebrew). Serve the folder, e.g. `python3 -m http.server`, and open it on localhost.
- `horn-core.js`: features, detector, four-microphone direction finder and its simulator.
- `extract.js`, `train.py`: rebuild `model.json` from ESC-50 (folds run in parallel; `train.py DIR 1..5` gives held-out scores, `0` the final model).
- `test-direction.js`: direction error in simulation.

Held-out results at threshold 0.7: 38 of 40 horn clips found, 34 false alarms in 1,959 other clips. The threshold
was picked on these same scores, so expect somewhat worse in the field. Direction is tested only in simulation:
within 22.5 degrees for 83% (10 dB noise ratio, medium echo) and 66% (strong echo). Car-body shadowing is not modelled.

`model.json` was trained on [ESC-50](https://github.com/karolpiczak/ESC-50) (CC BY-NC 3.0): non-commercial use only.
