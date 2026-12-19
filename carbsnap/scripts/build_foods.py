"""
Builds src/data/tzameret.json from Israel's national nutrition database (Tzameret, Ministry of Health),
published on data.gov.il. Carbohydrates in Tzameret exclude dietary fiber (the Israeli label convention).

Usage: python3 scripts/build_foods.py
Portions are keyed by the table's Code column, foods by smlmitzrach.
Output rows: [code, name_he, name_en, carbs_per_100g, fiber, fat, protein, [[portion_label, grams], ...]]
"""
import json, os, urllib.parse, urllib.request

API = 'https://data.gov.il/api/3/action/datastore_search?'
FOODS = 'c3cb0630-0650-46c1-a068-82d575c094b2'
UNITS = '98fb46fe-e8de-4067-94d2-b0a8ea4269da'
WEIGHTS = '755d28c0-75f7-40e1-9c8c-ecdd106f9b2d'
SKIP_UNITS = {'700', '2000'}  # grams, kilogram
MAX_PORTIONS = 4


def fetch(resource, fields=None):
    rows, off = [], 0
    while True:
        q = {'resource_id': resource, 'limit': 1000, 'offset': off}
        if fields:
            q['fields'] = fields
        r = json.load(urllib.request.urlopen(API + urllib.parse.urlencode(q), timeout=120))['result']
        rows += r['records']
        off += 1000
        if off >= r['total']:
            return rows


def num(v):
    try:
        return round(float(v), 1)
    except (TypeError, ValueError):
        return None


def main():
    foods = fetch(FOODS, 'Code,smlmitzrach,shmmitzrach,english_name,carbohydrates,total_dietary_fiber,total_fat,protein')
    units = {u['smlmida']: ' '.join(u['shmmida'].split()) for u in fetch(UNITS)}
    portions = {}
    for w in fetch(WEIGHTS):
        g = num(w['mishkal'])
        if w['mida'] in SKIP_UNITS or not g or g <= 0 or w['mida'] not in units:
            continue
        portions.setdefault(str(w['mmitzrach']), []).append((units[w['mida']], g, int(w['mida'])))
    out = []
    for f in foods:
        carbs = num(f['carbohydrates'])
        name = ' '.join((f['shmmitzrach'] or '').split())
        # FFQ- rows are food-frequency-questionnaire aggregates, not foods.
        if carbs is None or not name or name.startswith('FFQ'):
            continue
        code = str(f['smlmitzrach'])
        ps = sorted(set(portions.get(str(f['Code']), [])), key=lambda p: p[2])[:MAX_PORTIONS]
        out.append([code, name, (f['english_name'] or '').strip(), carbs, num(f['total_dietary_fiber']),
                    num(f['total_fat']), num(f['protein']), [[l, g] for l, g, _ in ps]])
    out.sort(key=lambda r: r[1])
    dest = os.path.join(os.path.dirname(__file__), '..', 'src', 'data', 'tzameret.json')
    with open(dest, 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(',', ':'))
    print(f'{len(out)} foods, {sum(1 for r in out if r[7])} with portions -> {dest}')


if __name__ == '__main__':
    main()
