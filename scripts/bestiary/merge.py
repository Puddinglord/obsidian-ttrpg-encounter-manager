#!/usr/bin/env python3
"""Merge the transcriptions in raw/ into src/systems/nimble/data/bestiary.json.

Run from the repo root:  python3 -I scripts/bestiary/merge.py

Sources, in order of priority when two books print the same name:
- raw/mm-v02-*.json        Monsters & More v0.2 (the latest draft; see EXTRACTION-BRIEF.md)
- raw/gmg-3.0.json         GM Guide 3.0
- raw/supplements.json     official Nimble supplements (adventures, adversary packs) for monsters no book reprints
- raw/mm-v01-cut.json      Monsters & More v0.1 monsters that v0.2 dropped and no other book prints

Policy:
- Same book + same name + same level: exact reprints are dropped. For GM Guide
  variants the bestiary-section entry (PDF pages 15-19) wins; otherwise the first.
- Same book + same name, different levels: each becomes "Name (lvl X)".
- The same name in two books: the higher-priority book keeps the plain name; the other
  becomes "Name (GM Guide)" / "Name (<book>)", or is dropped if identical.
- Monsters & More v0.2 prints Defense as a number. It's kept as `defense`, and `armor`
  is derived from it (10 = M, 20 = H) for everything that still reads armor letters.
- Ids never change: raw/v01-names.json is the bestiary as it shipped before v0.2. An
  entry that matches one there (by its v0.1 name, or by book, name and level) keeps that
  id, and the old name becomes an alias so `nimble:Old Name` references still resolve.
"""
import glob, json, os, re

ROOT = os.path.dirname(os.path.abspath(__file__))
RAW = os.path.join(ROOT, 'raw')
OUT = os.path.join(ROOT, '..', '..', 'src', 'systems', 'nimble', 'data', 'bestiary.json')
KEEP = ['name', 'aliases', 'book', 'bookTitle', 'page', 'group', 'habitat', 'levelText', 'level', 'size', 'kind', 'tactic', 'role',
        'armor', 'defense', 'hp', 'hpPerHero', 'hpText', 'speed', 'fly', 'swim', 'climb', 'burrow', 'leap', 'movementText', 'saves',
        'resist', 'vuln', 'immune', 'minionDie', 'traits', 'groupTraits', 'actionsIntro', 'actions', 'bloodied', 'lastStand',
        'flavor', 'tactics']
PRIORITY = {'M&M': 0, 'GMG': 1, 'Supplement': 2, 'M&M v0.1': 3}
SUFFIX = {'GMG': 'GM Guide', 'M&M v0.1': 'v0.1'}
# v0.1 names folded into another v0.2 monster (not a rename the transcribers could mark on one entry).
EXTRA_ALIASES = {'Noble': 'Commoner/Noble'}


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def tidy(v):
    """Straight quotes, and "(2x)" as the books write it, "(2×)"."""
    if isinstance(v, str):
        v = v.replace('’', "'").replace('‘', "'").replace('“', '"').replace('”', '"')
        return re.sub(r'\((\d+)x\)', r'(\1×)', v)
    if isinstance(v, list):
        return [tidy(x) for x in v]
    if isinstance(v, dict):
        return {k: tidy(x) for k, x in v.items()}
    return v


def sig(e):
    t = lambda xs: [((x.get('name') or '').strip().lower(), re.sub(r'\W+', '', (x.get('text') or '').lower())) for x in (xs or [])]
    return json.dumps([e.get('levelText'), e.get('hp'), e.get('hpPerHero'), e.get('armor'), e.get('defense'), e.get('speed'),
                       (e.get('saves') or '').replace(' ', ''), t(e.get('traits')), t(e.get('actions'))])


def armor_of(e):
    d = e.get('defense')
    if e['book'] == 'M&M':
        if d == 10: return 'M'
        if d == 20: return 'H'
        return 'none'
    return e.get('armor') if e.get('armor') in ('none', 'M', 'H') else ('M' if d == 10 else 'H' if d == 20 else 'none')


def clean(e):
    out = {k: e.get(k) for k in KEEP}
    out['armor'] = armor_of(e)
    if not isinstance(out.get('defense'), (int, float)) or out['defense'] <= 0 or e['book'] != 'M&M':
        out['defense'] = None  # only Monsters & More v0.2 prints Defense; 0 is the default
    for k in ('resist', 'vuln', 'immune', 'traits', 'groupTraits', 'actions', 'aliases'):
        out[k] = [x for x in (out.get(k) or []) if x]
    for k, v in list(out.items()):
        if v in (None, '', [], {}):
            del out[k]
    if out.get('role') not in ('regular', 'minion', 'legendary', 'solo'):
        out['role'] = 'regular'
    return out


def load(pattern, book=None):
    out = []
    for f in sorted(glob.glob(os.path.join(RAW, pattern))):
        for e in json.load(open(f)):
            if book: e['book'] = book
            out.append(tidy(e))
    return out


entries = []
entries += [e for e in load('mm-v02-*.json') if e.get('pdfPage') != 3]  # PDF p3 is "Reading a Stat Block": a reprint of the Bugbear Chieftain
entries += load('gmg-3.0.json')
entries += load('supplements.json', 'Supplement')
entries += load('mm-v01-cut.json', 'M&M v0.1')
for e in entries:
    e['name'] = e['name'].strip()
    e['_raw'] = e['name']
    # Traps printed "lvl 1/hero" or "lvl 1 (per hero)": one such trap counts as a level 1 monster per hero.
    m = re.match(r'^(\d+)\s*(?:/\s*hero|\(per hero\))$', str(e.get('levelText') or ''), re.I)
    if m:
        e['levelText'], e['level'] = m.group(1), int(m.group(1))
        e['kind'] = f"{e.get('kind') or 'Hazard'} (per hero)"

# 1. same book, same name, same level
by_key, order, dropped = {}, [], []
for e in entries:
    k = (e['book'], e['name'].lower(), str(e.get('levelText') or ''))
    if k not in by_key:
        by_key[k] = e; order.append(k); continue
    cur = by_key[k]
    if e['book'] == 'GMG' and 15 <= (e.get('pdfPage') or 0) <= 19 and not (15 <= (cur.get('pdfPage') or 0) <= 19):
        by_key[k] = e
        dropped.append((cur['name'], cur['book'], cur.get('pdfPage'), 'replaced by bestiary entry'))
    else:
        dropped.append((e['name'], e['book'], e.get('pdfPage'), 'reprint' if sig(e) == sig(cur) else 'variant layout'))
kept = [by_key[k] for k in order]

# 2. same book, same name, different levels
groups = {}
for e in kept:
    groups.setdefault((e['book'], e['name'].lower()), []).append(e)
for group in groups.values():
    if len(group) > 1:
        for e in group:
            e['name'] = f"{e['name']} (lvl {e.get('levelText') or 'minion'})"

# 3. across books: the higher-priority book keeps the plain name
final, owner = [], {}
for e in sorted(kept, key=lambda x: PRIORITY[x['book']]):
    key = e['name'].lower()
    first = owner.get(key)
    if first is None:
        owner[key] = e; final.append(e); continue
    if sig(e) == sig(first):
        dropped.append((e['name'], e['book'], e.get('pdfPage'), f"identical to {first['book']}"))
        continue
    e['name'] = f"{e['name']} ({SUFFIX.get(e['book']) or e.get('bookTitle') or e['book']})"
    owner[e['name'].lower()] = e
    final.append(e)

# 4. ids and aliases from the bestiary as it shipped before v0.2
before = json.load(open(os.path.join(RAW, 'v01-names.json')))
unclaimed = list(before)


def claim(pred, level):
    cands = [o for o in unclaimed if pred(o)]
    if len(cands) > 1:
        same = [o for o in cands if o['levelText'] == str(level or '')]
        cands = same or cands
    if len(cands) == 1:
        o = cands[0]
        unclaimed.remove(o)
        return o
    if cands:
        print('  ambiguous v0.1 match for', pred.__doc__, [o['name'] for o in cands])
    return None


def matcher(book, raw):
    def pred(o):
        return o['book'] == book and o['rawName'].lower() == raw.lower()
    pred.__doc__ = f'{book}:{raw}'
    return pred


matched = {}
for e in final:  # renames first, so a new monster can't take a renamed one's old id
    if e['book'] == 'M&M' and e.get('v01Name') and e['v01Name'].lower() != e['_raw'].lower():
        matched[id(e)] = claim(matcher('M&M', e['v01Name']), e.get('levelText'))
for e in final:
    if id(e) in matched:
        continue
    book = 'M&M' if e['book'] in ('M&M', 'M&M v0.1') else e['book']
    raw = e.get('v01Name') or e['_raw'] if e['book'] == 'M&M' else e['_raw']
    matched[id(e)] = claim(matcher(book, raw), e.get('levelText'))

ids, result = {o['id'] for o in unclaimed}, []
by_name = {}
for e in sorted(final, key=lambda x: (x['name'].lower(), PRIORITY[x['book']])):
    o = matched.get(id(e))
    if o:
        i = o['id']
        if o['name'].lower() != e['name'].lower():
            e['aliases'] = [o['name']]
    else:
        i = slug(e['name'])
        while i in ids:
            i += '-b'
    ids.add(i)
    c = clean(e)
    result.append({'id': i, **c})
    by_name[c['name']] = result[-1]

for old, new in EXTRA_ALIASES.items():
    o = next((x for x in unclaimed if x['name'] == old), None)
    if o and new in by_name:
        by_name[new].setdefault('aliases', []).append(old)
        unclaimed.remove(o)

# An alias never shadows a real name.
names = {r['name'].lower() for r in result}
for r in result:
    if 'aliases' in r:
        r['aliases'] = [a for a in r['aliases'] if a.lower() not in names] or None
        if not r['aliases']:
            del r['aliases']

json.dump(result, open(OUT, 'w'), ensure_ascii=False, separators=(',', ':'))
print(f'{len(entries)} transcribed, {len(dropped)} dropped, {len(result)} written to {os.path.relpath(OUT)}')
for d in dropped:
    print('  dropped:', *d)
for o in unclaimed:
    print('  no longer bundled:', o['name'], f"({o['book']})")
