"""Baut data/pool.json: beliebte Filme & Serien aus Wikidata (ohne Schlüssel).
Ausführen:  python tools/build_pool.py
"""
import json, sys, time, subprocess, pathlib

EP = 'https://query.wikidata.org/sparql'
UA = 'FilmSwipe/1.0 (private hobby app)'
FILM = 'wd:Q11424 wd:Q202866 wd:Q29168811'
TV = 'wd:Q5398426 wd:Q581714 wd:Q63952888 wd:Q1259759 wd:Q526877'

def q(sparql, tries=3):
    # curl statt urllib: funktioniert auch, wenn Pythons Zertifikate fehlen
    for i in range(tries):
        try:
            r = subprocess.run(['curl', '-s', '-m', '90', '-A', UA, '-H', 'Accept: application/sparql-results+json',
                                '--data-urlencode', 'query@-', EP], input=sparql.encode(), capture_output=True, timeout=100)
            return json.loads(r.stdout)['results']['bindings']
        except Exception as e:
            print('  retry', i + 1, str(e)[:80], file=sys.stderr); time.sleep(5)
    return []

def top_ids(classes, prop, y0, y1, n, minsl):
    s = f'''SELECT ?item (MAX(?sl0) AS ?sl) WHERE {{
      VALUES ?cls {{{classes}}} ?item wdt:P31 ?cls; wdt:{prop} ?d; wikibase:sitelinks ?sl0.
      FILTER(?sl0 > {minsl} && ?d >= "{y0}-01-01T00:00:00Z"^^xsd:dateTime && ?d < "{y1}-01-01T00:00:00Z"^^xsd:dateTime)
    }} GROUP BY ?item ORDER BY DESC(?sl) LIMIT {n}'''
    return [b['item']['value'].rsplit('/', 1)[1] for b in q(s)]

HYD = '''SELECT ?item (MAX(?sl0) AS ?sl) (SAMPLE(?tl) AS ?t) (SAMPLE(?ol) AS ?o) (SAMPLE(?ml) AS ?m) (MIN(?yr) AS ?y)
 (GROUP_CONCAT(DISTINCT ?gl;separator="|") AS ?g) (SAMPLE(?ew) AS ?en) (SAMPLE(?dw) AS ?de)
 (SAMPLE(?ser) AS ?s) (SAMPLE(?snl) AS ?sn) (SAMPLE(?snm) AS ?snx) (SAMPLE(?ord) AS ?n) (MAX(?tv0) AS ?tv) WHERE {
 VALUES ?item { %s }
 ?item wikibase:sitelinks ?sl0.
 OPTIONAL { ?item rdfs:label ?tl FILTER(LANG(?tl)="de") }
 OPTIONAL { ?item rdfs:label ?ol FILTER(LANG(?ol)="en") }
 OPTIONAL { ?item rdfs:label ?ml FILTER(LANG(?ml)="mul") }
 OPTIONAL { ?item wdt:P577|wdt:P580 ?d BIND(YEAR(?d) AS ?yr) }
 OPTIONAL { ?item wdt:P136 ?gn. ?gn rdfs:label ?gl FILTER(LANG(?gl)="en") }
 OPTIONAL { ?ea schema:about ?item; schema:isPartOf <https://en.wikipedia.org/>; schema:name ?ew }
 OPTIONAL { ?da schema:about ?item; schema:isPartOf <https://de.wikipedia.org/>; schema:name ?dw }
 OPTIONAL { ?item p:P179 ?ss. ?ss ps:P179 ?ser. OPTIONAL { ?ss pq:P1545 ?ord } OPTIONAL { ?ser rdfs:label ?snl FILTER(LANG(?snl)="de") } OPTIONAL { ?ser rdfs:label ?snm FILTER(LANG(?snm)="mul") } }
 BIND(IF(EXISTS { VALUES ?tc { %s } ?item wdt:P31 ?tc }, 1, 0) AS ?tv0)
} GROUP BY ?item'''

def hydrate(ids):
    out = []
    for i in range(0, len(ids), 80):
        chunk = ids[i:i + 80]
        rows = q(HYD % (' '.join('wd:' + x for x in chunk), TV))
        for b in rows:
            v = {k: b[k]['value'] for k in b}
            t = v.get('t') or v.get('m') or v.get('o')
            if not t or not v.get('y'):
                continue
            rec = {'id': 'wd:' + v['item'].rsplit('/', 1)[1], 'k': 'tv' if v.get('tv') == '1' else 'movie',
                   't': t, 'o': v.get('o') or v.get('m') or t, 'y': int(v['y']), 'pop': int(v['sl']),
                   'ge': [g for g in v.get('g', '').split('|') if g][:5]}
            if v.get('en'): rec['w'] = v['en']
            if v.get('de'): rec['dw'] = v['de']
            if v.get('s'):
                rec['f'] = 'wd:' + v['s'].rsplit('/', 1)[1]
                if v.get('sn') or v.get('snx'): rec['fname'] = v.get('sn') or v['snx']
                try: rec['n'] = int(float(v['n']))
                except (KeyError, ValueError): pass
            out.append(rec)
        print(f'  hydrated {min(i + 80, len(ids))}/{len(ids)}')
    return out

def main():
    ids = []
    film_chunks = [(1930, 1980, 120, 40), (1980, 1990, 120, 40), (1990, 2000, 160, 35), (2000, 2005, 140, 35),
                   (2005, 2010, 140, 35), (2010, 2014, 150, 30), (2014, 2018, 150, 30), (2018, 2021, 150, 25),
                   (2021, 2023, 150, 20), (2023, 2025, 150, 15), (2025, 2027, 120, 8)]
    tv_chunks = [(1960, 2000, 80, 30), (2000, 2010, 100, 25), (2010, 2016, 120, 20), (2016, 2020, 120, 18),
                 (2020, 2023, 120, 15), (2023, 2027, 120, 8)]
    for y0, y1, n, m in film_chunks:
        r = top_ids(FILM, 'P577', y0, y1, n, m); print('film', y0, y1, len(r)); ids += r
    for y0, y1, n, m in tv_chunks:
        r = top_ids(TV, 'P580', y0, y1, n, m); print('tv', y0, y1, len(r)); ids += r
    ids = list(dict.fromkeys(ids))
    items = hydrate(ids)
    items.sort(key=lambda x: -x['pop'])
    p = pathlib.Path(__file__).resolve().parent.parent / 'data' / 'pool.js'
    p.parent.mkdir(exist_ok=True)
    p.write_text('// automatisch gebaut von tools/build_pool.py\nwindow.POOL_DATA = [\n' + ',\n'.join(json.dumps(x, ensure_ascii=False) for x in items) + '\n];\n', encoding='utf-8')
    print('wrote', len(items), 'items to', p)

if __name__ == '__main__':
    main()
