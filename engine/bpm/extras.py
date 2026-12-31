"""Extra report slides (same analyses as the web dashboard): sinkers, workstation frequency/personnel, SR efficiency, SR feed audit, hapa wash/dispatch.
Each function takes plain row dicts and returns a slide spec for media.add_spec_slide, or None when there is nothing to show."""
from __future__ import annotations
import re
from . import period as _P
from collections import defaultdict

GREEN, GOLD, RED, CYAN, PURPLE = '0E812E', 'CB8306', 'D7263D', '00BDF0', '9B59D0'
SINKER_STD = {'nursery': 4, 'broodstock': 10}
REASONS = [('Lunch break', r'lunch'), ('Breakfast / tea break', r'breakfast|tea'), ('Stocking / transfer duties', r'stock|transfer'), ('Recount / sampling', r'recount|sampl'),
           ('Meeting', r'meeting|briefing'), ('Sump / maintenance', r'sump|repair|maint'), ('Leave / sickness', r'sick|leave|off duty|absent'), ('Washroom', r'wash ?room|toilet|restroom')]
def _mean(v): v = [x for x in (v or []) if x is not None]; return sum(v) / len(v) if v else None
def _f(x):
    try: return float(x)
    except (TypeError, ValueError): return None
def _weeks(rows, year, week, cap=52):
    ws = [r['iso_week'] for r in rows if r.get('iso_year') == year and r.get('iso_week') and r['iso_week'] <= week]
    if not ws: return []
    return list(range(max(min(ws), week - cap + 1), week + 1))
def _last(vals):
    for i in range(len(vals) - 1, -1, -1):
        if vals[i] is not None: return i
    return -1

def sinkers(rows, year, week):
    rows = [r for r in rows if r.get('iso_year') == year and r.get('sinkers') is not None and r.get('iso_week') and r['iso_week'] <= week]
    weeks = _weeks(rows, year, week)
    if not weeks: return None
    ser, lines = [], []
    for k, name, col in (('nursery', 'Nursery (PNS), 4 sinkers', GOLD), ('broodstock', 'Broodstock (BS), 10 sinkers', GREEN)):
        by = defaultdict(list)
        for r in rows:
            if str(r.get('unit_type')).lower() == k: by[r['iso_week']].append(min(1.0, (_f(r['sinkers']) or 0) / SINKER_STD[k]))
        vals = [_mean(by.get(w)) for w in weeks]; ser.append((name, vals, col)); i = _last(vals)
        lines.append(f"{k.capitalize()}: {vals[i]:.1%} of the {SINKER_STD[k]}-sinker standard in week {weeks[i]}." if i >= 0 else f'{k.capitalize()}: no sinker counts recorded this year.')
    return dict(title='Bottom Rope Sinkers (% of standard)', anchor='bottom rope', charts=[dict(kind='line', cats=[str(w) for w in weeks], series=ser + [('Standard (100%)', [1.0] * len(weeks), RED)], fmt='0%', y='Sinkers (% of standard)', x='Week', h=0.5)], tables=[], lines=lines)

def ws_frequency(rows, year, week):
    rows = [dict(r, unit=re.sub(r'\s+', '', str(r.get('ras') or '?')).upper()) for r in rows if r.get('iso_year') == year and r.get('iso_week') and r['iso_week'] <= week]
    if not rows: return None
    weeks = _weeks(rows, year, week); units = sorted({r['unit'] for r in rows})
    stats = []
    for u in units:
        d = [r for r in rows if r['unit'] == u]; bad = [r for r in d if (_f(r.get('score')) if _f(r.get('score')) is not None else 1) < 1]
        bw = defaultdict(int); aw = set()
        for r in d: aw.add(r['iso_week'])
        for r in bad: bw[r['iso_week']] += 1
        stats.append(dict(unit=u, audits=len(d), nc=len(bad), rate=len(bad) / len(d), wnc=len(bw), wa=len(aw), series=[bw.get(w, 0) if w in aw else None for w in weeks]))
    stats.sort(key=lambda s: -s['nc']); total_nc = sum(s['nc'] for s in stats)
    bad = [r for r in rows if (_f(r.get('score')) if _f(r.get('score')) is not None else 1) < 1]
    def cls(r):
        t = str(r.get('reason') or '').strip().lower()
        if not t: return 'Not stated'
        return next((n for n, rx in REASONS if re.search(rx, t)), 'Other')
    def nm(r):
        t = re.sub(r'\s+', ' ', str(r.get('employee_responsible') or '').strip())
        return 'Not specified' if not t or re.fullmatch(r'(?i)n/?a|not specified|none', t) else t[:1].upper() + t[1:]
    ppl = defaultdict(lambda: defaultdict(int))
    for r in bad: ppl[nm(r)][cls(r)] += 1
    prow = sorted(((p, sum(c.values()), c) for p, c in ppl.items()), key=lambda x: -x[1])
    fmt = lambda c: ', '.join(f'{k} ({v})' for k, v in sorted(c.items(), key=lambda x: -x[1])[:4])
    palette = [RED, GOLD, GREEN, CYAN, PURPLE]
    tables = [dict(head=['Incubation', 'Audits', 'Non-conforming', '% non-conforming', 'Weeks with a non-conformance'], rows=[[s['unit'], s['audits'], s['nc'], f"{s['rate']:.1%}", f"{s['wnc']} of {s['wa']}"] for s in stats], widths=[14, 10, 14, 14, 22]),
              dict(head=['Personnel', 'Non-conformances', '% of all', 'Reasons (count)'], rows=[[p, n, f'{n / total_nc:.1%}' if total_nc else '', fmt(c)] for p, n, c in prow[:8]], widths=[18, 14, 10, 50])]
    return dict(title='Workstation Non-Conformances: Frequency by Incubation and Personnel', anchor='workstation', charts=[dict(kind='line', cats=[str(w) for w in weeks], series=[(s['unit'], s['series'], palette[i % 5]) for i, s in enumerate(stats)], fmt='0', y='Non-conforming audits per week', x='Week', h=0.34)],
                tables=tables, lines=[f'{total_nc} of {len(rows)} audits this year were non-conforming.' + (f" Most: {stats[0]['unit']} ({stats[0]['nc']})." if stats else '') + (f' Personnel most often responsible: {prow[0][0]} ({prow[0][1]}).' if prow else '')])

def _iso_in(rows, year, week): return [r for r in rows if r.get('iso_year') == year and r.get('iso_week') == week]

def sr_efficiency(rows, year, week):
    rows = [r for r in rows if r.get('iso_year') == year and r.get('pct_males') is not None and r['iso_week'] <= week]
    if not rows: return None
    weeks = _weeks(rows, year, week); by = defaultdict(list)
    for r in rows: by[r['iso_week']].append(r)
    vals = [None if w not in by else sum(_f(x['males']) or 0 for x in by[w]) / max(1, sum(_f(x['samples']) or 0 for x in by[w])) for w in weeks]
    cur = by.get(week, []); last_i = _last(vals)
    tab = [[r.get('cage_no'), r.get('batch_code'), r.get('doc'), r.get('abw_g'), r.get('samples'), r.get('females'), f"{_f(r['pct_males']):.1%}"] for r in sorted(cur, key=lambda r: _f(r['pct_males']))[:10]]
    ln = [f'{_P.wk(weeks[last_i])}: {vals[last_i]:.1%} males across {len(by[weeks[last_i]])} cages sampled (target ≥ 95%).' if last_i >= 0 else '']
    low = [r for r in rows if _f(r['pct_males']) < 0.95]
    ln.append(f'{len(low)} of {len(rows)} samples this year were below 95% males.')
    return dict(title='Sex Reversal (Male Conversion) Efficiency', anchor='bottom rope', charts=[dict(kind='line', cats=[str(w) for w in weeks], series=[('% males', vals, GREEN), ('Target (95%)', [0.95] * len(weeks), RED)], fmt='0%', y='Males (% of sample)', x='Week', h=0.34, min=0.5, max=1)],
                tables=[dict(head=['Cage', 'Batch', 'DOC', 'ABW (g)', 'Samples', 'Females', '% males'], rows=tab, widths=[12, 20, 8, 10, 10, 10, 10])] if tab else [], lines=ln)

def dyke(rows, year, week):
    """Dirty hapas: hours each pond's hapas stayed on the dyke between hapa exchange and collection (maximum 24 h). Period = collection week."""
    rows = [r for r in rows if r.get('iso_year') == year and r.get('iso_week') and r['iso_week'] <= week and _f(r.get('hours_on_dyke')) is not None and r.get('collection_at')]
    if not rows: return None
    def rec(r): return dict(pond=r.get('pond') or '', n=int(_f(r.get('hapas')) or 0), ex=str(r.get('exchange_at') or ''), co=str(r.get('collection_at') or ''), h=_f(r['hours_on_dyke']), t=_f(r.get('target_hours')) or 24, why=(r.get('comments') or '').strip(), wk=r['iso_week'])
    recs = sorted((rec(r) for r in rows), key=lambda r: (r['co'], r['pond'])); cur = [r for r in recs if r['wk'] == week]
    tgt = (cur or recs)[0]['t']
    def avg(l): n = sum(r['n'] for r in l); return sum(r['h'] * r['n'] for r in l) / n if n else None
    weeks = _weeks(rows, year, week); by = defaultdict(list)
    for r in recs: by[r['wk']].append(r)
    trend = [avg(by[w]) if w in by else None for w in weeks]
    dm = lambda x: f"{x[8:10]}/{x[5:7]} {x[11:16]}"
    late = sorted((r for r in cur if r['h'] > r['t']), key=lambda r: -r['h'])
    charts = []
    if cur: charts.append(dict(kind='line', cats=[r['pond'] for r in cur], series=[('Hours on dyke', [r['h'] for r in cur], GREEN), (f'Maximum ({tgt:g} h)', [tgt] * len(cur), RED)], fmt='0', y='Hours on the dyke before collection', x='Pond (in order of collection)', h=0.34, min=0))
    charts.append(dict(kind='barline', cats=[str(w) for w in weeks], series=[('Average hours on dyke', trend, GREEN)], line=(f'Maximum ({tgt:g} h)', [tgt] * len(weeks), RED), fmt='0', y='Average hours on the dyke', x='Week', h=0.34, min=0))
    ln, tiles = [], []
    if cur:
        hap = sum(r['n'] for r in cur); ok = sum(r['n'] for r in cur if r['h'] <= r['t'])
        tiles = [dict(head=[f'Collected within {tgt:g} h', 'Average hours on dyke', 'Longest stay', f'Ponds over {tgt:g} h'],
                      rows=[[f'{ok / hap:.1%} ({ok} of {hap} hapas)', f"{avg(cur):.1f} h", f"{max(r['h'] for r in cur):.1f} h", f"{len(late)} of {len(cur)} collected"]], widths=[30, 24, 20, 26])]
        ln.append(f"{ok} of {hap} hapas ({ok / hap:.0%}) were collected within {tgt:g} hours of exchange this week; average {avg(cur):.1f} h, longest {max(r['h'] for r in cur):.1f} h ({len(late)} of {len(cur)} ponds over the maximum).")
        why = defaultdict(list)
        for r in late: why[r['why'] or 'No reason recorded'].append(r)
        if why: ln.append('Reasons: ' + '; '.join(f'{k} ({len(v)} pond{"s" if len(v) > 1 else ""})' for k, v in sorted(why.items(), key=lambda x: -len(x[1]))) + '.')
    else: ln.append('No dirty hapas were collected this week.')
    ln.append('[Add comment]')
    first = dict(title='Dirty Hapas: Hours on the Dyke Before Collection', anchor='hapa exchange', charts=charts, tables=tiles, lines=ln)
    if not late: return first
    tab = [[r['pond'], r['n'], dm(r['ex']), dm(r['co']), f"{r['h']:.1f}", f"{r['h'] - r['t']:.1f}", (r['why'] or '-')[:58]] for r in late[:12]]
    rs = [[k, len(v), sum(r['n'] for r in v), f"{sum(r['h'] - r['t'] for r in v) / len(v):.1f}"] for k, v in sorted(why.items(), key=lambda x: -len(x[1]))]
    second = dict(title=f'Dirty Hapas: Ponds Over the {tgt:g}-Hour Maximum', anchor='hapa exchange', charts=[],
                  tables=[dict(head=['Pond', 'Hapas', 'Exchanged', 'Collected', 'Hours', 'Over by (h)', 'Reason'], rows=tab, widths=[9, 8, 12, 12, 9, 11, 39]),
                          dict(head=[f'Reason for staying over {tgt:g} h', 'Ponds', 'Hapas', 'Average over (h)'], rows=rs[:6], widths=[52, 14, 14, 20])],
                  lines=[f'{len(late)} of {len(cur)} ponds collected this week stayed longer than {tgt:g} hours' + (f' (first {len(tab)} shown, longest first).' if len(late) > len(tab) else ' (longest first).')])
    return [first, second]

def pond_depth(rows, year, week):
    """Pond depth audit, drawn like the dashboard card: Green = 1.4 m standard, Blue = 1.3 m (low urgency), Red = below 1.3 m (top up now).
    Slide 1: highlight tile + bars coloured by band + normal curve + corrective action; slide 2: pond table coloured by band; slide 3: ponds at standard depth by week."""
    import math
    rows = [r for r in rows if r.get('iso_year') == year and r.get('iso_week') and r['iso_week'] <= week]
    if not rows: return None
    BAND_HEX = {'Green': '0B8A2E', 'Blue': '1769E0', 'Red': 'E0102B'}
    band_of = lambda d: 'Green' if round(d, 2) >= 1.4 else 'Blue' if round(d, 2) >= 1.3 else 'Red'
    nom = {'Green': 1.4, 'Blue': 1.3, 'Red': 1.2}
    def pondset(wk_rows):
        last = {}
        for r in sorted(wk_rows, key=lambda r: (str(r.get('audit_date')), str(r.get('audit_time') or ''))): last[r.get('pond')] = r
        out = []
        for pond, r in sorted(last.items(), key=lambda x: [int(t) if t.isdigit() else t for t in re.split(r'(\d+)', str(x[0]))]):
            g = _f(r.get('gauge_reading')); rec = next((b for b in nom if b.lower() == str(r.get('water_band') or '').strip().lower()), None)
            band = band_of(g) if g is not None else rec
            if not band: continue
            urg = (r.get('top_up') or '').strip() or {'Green': 'No top-up needed', 'Blue': 'Low', 'Red': 'High'}[band]
            out.append(dict(pond=pond, g=g, band=band, d=g if g is not None else nom[band], urg=urg))
        return out
    wk = max(r['iso_week'] for r in rows); P = pondset([r for r in rows if r['iso_week'] == wk]); n = len(P)
    if not n: return None
    cnt = {b: sum(1 for p in P if p['band'] == b) for b in nom}; gs = [p['g'] for p in P if p['g'] is not None]
    sd = max(0.05, math.sqrt(sum((v - 1.4) ** 2 for v in gs) / len(gs)) if gs else 0.05)
    cdf = lambda x: 0.5 * (1 + math.erf((x - 1.4) / (sd * math.sqrt(2))))
    cs = [1.0, 1.1, 1.2, 1.3, 1.4, 1.5, 1.6]; lab = ['1.0 or less', '1.1', '1.2', '1.3', '1.4', '1.5', '1.6 or more']
    k_of = lambda p: min(6, max(0, round((p['d'] - 1.0) * 10)))
    num = [sum(1 for p in P if k_of(p) == i) for i in range(7)]; obs = [100.0 * v / n for v in num]
    exp = [100.0 * ((1 if i == 6 else cdf(c + 0.05)) - (0 if i == 0 else cdf(c - 0.05))) for i, c in enumerate(cs)]
    low = [p['pond'] for p in P if p['band'] != 'Green']; green = [p['pond'] for p in P if p['band'] == 'Green']; red = cnt['Red'] > 0
    ln = [f"{cnt['Green'] / n:.0%} - 1.4 m ({', '.join(green) or 'none'})", f"{len(low) / n:.0%} - below 1.4 m" + (f" ({', '.join(low)})" if low else ''), '[Add comment]']
    ch = [dict(kind='barline', cats=lab, series=[('Ponds at this depth (%)', obs, '0B8A2E')], line=('Normal curve about 1.4 m (%)', exp, '222222'), fmt='0"%"', y='% of ponds', x='Water depth (m)', h=0.32, min=0, smooth=True,
               point_colors=[BAND_HEX[band_of(c)] for c in cs], labels=[f'{o:.0f}% ({v})' if v else '' for o, v in zip(obs, num)])]
    below = n - cnt['Green']
    hl = dict(fill='FDE6E9' if red else 'E4EFFB' if below else 'E6F6EA', edge='D7263D' if red else '2F7FD1' if below else '0E812E', label='Pond depth',
              lines=[(f"{cnt['Green'] / n:.0%}", '1.4 m', '0E812E'), (f'{below / n:.0%}', 'below 1.4 m', 'C0182B' if red else '1D5FA8')])
    first = dict(title='Pond Depth Audit: Water Level Bands', anchor='hapa exchange', charts=ch, hl=hl, tables=[], lines=ln,
                 key=[('1.4 m', BAND_HEX['Green']), ('1.3 m', BAND_HEX['Blue']), ('Below 1.3 m', BAND_HEX['Red']), ('Normal curve', '222222')],
                 act=(f"top up {', '.join(low)} to 1.4 m" + (' (red: urgent).' if red else '.')) if low else None)
    FILL = {'Green': 'C6EFCE', 'Blue': 'BDD7EE', 'Red': 'FFC7CE'}
    shown = P[:14]
    cells = [[i, c, FILL[p['band']], '000000'] for i, p in enumerate(shown, 1) for c in (2, 3)]
    second = dict(title='Pond Depth by Pond', anchor='hapa exchange', charts=[], lines=[f'{len(P)} ponds audited in week {wk}' + (f' (first {len(shown)} shown).' if len(P) > len(shown) else '.')],
                  tables=[dict(head=['Pond', 'Gauge reading (m)', 'Band', 'Top-up urgency'], rows=[[p['pond'], 'No gauge' if p['g'] is None else f"{p['g']:.1f}", p['band'], p['urg']] for p in shown], widths=[16, 24, 20, 40], cells=cells)])
    specs = [first, second]
    weeks = [w for w in range(max(1, week - 5), week + 1)]
    tr = []
    for w in weeks:
        sset = pondset([r for r in rows if r['iso_week'] == w]); tr.append(100.0 * sum(1 for p in sset if p['band'] == 'Green') / len(sset) if sset else None)
    if sum(v is not None for v in tr) > 1:
        specs.append(dict(title='Ponds at Standard Depth, by Week', anchor='hapa exchange', charts=[dict(kind='line', cats=[str(w) for w in weeks], series=[('Ponds at standard depth (green) (%)', tr, '0B8A2E')], fmt='0"%"', y='Ponds at standard depth (%)', x='Week', h=0.45, min=0, max=100)], tables=[],
                          lines=['Share of audited ponds that are at the 1.4 m standard, week by week.']))
    return specs

def sr_feed(rows, year, week):
    rows = [r for r in rows if r.get('iso_year') == year and r['iso_week'] <= week]
    if not rows: return None
    weeks = _weeks(rows, year, week); by = defaultdict(list)
    for r in rows: by[r['iso_week']].append(r)
    prep = [sum(_f(x.get('feed_prepared_kg')) or 0 for x in by[w]) if w in by else None for w in weeks]
    horm = [sum(_f(x.get('hormone_qty')) or 0 for x in by[w]) if w in by else None for w in weeks]
    tab = [[str(r.get('date'))[:10], r.get('feed_type'), r.get('feed_prepared_kg'), r.get('hormone_qty'), r.get('hygiene'), r.get('feed_quality'), r.get('sop_followed')] for r in sorted(rows, key=lambda r: str(r.get('date')), reverse=True)[:8]]
    sop = [r for r in rows if str(r.get('sop_followed') or '').strip().lower().startswith('n')]
    return dict(title='Sex Reversal Feed Audit', anchor='bottom rope', charts=[dict(kind='bar', cats=[str(w) for w in weeks], series=[('Feed prepared (kg)', prep, GREEN)], fmt='0', y='Feed prepared (kg)', x='Week', h=0.3), dict(kind='bar', cats=[str(w) for w in weeks], series=[('Hormone used (kg)', horm, GOLD)], fmt='0.0', y='Hormone used (kg)', x='Week', h=0.3)],
                tables=[dict(head=['Date', 'Feed type', 'Prepared (kg)', 'Hormone (kg)', 'Hygiene', 'Feed quality', 'SOP followed'], rows=tab, widths=[12, 30, 12, 12, 10, 12, 12])],
                lines=[f'{len(rows)} feed preparations audited this year; SOP not followed in {len(sop)}.'])

SECOND_FILL = re.compile(r'2nd\s*fill', re.I)
def _iso(d):
    import datetime as dt
    if isinstance(d, str): d = dt.date.fromisoformat(d[:10])
    elif hasattr(d, 'date') and not isinstance(d, dt.date): d = d.date()
    elif isinstance(d, dt.datetime): d = d.date()
    c = d.isocalendar(); return c[0], c[1]
def canon_size(v):
    m = re.match(r'\s*(\d+)\s*(?:s\b|m²|m2|m\^2)', str(v or ''), re.I)
    return f'{m.group(1)}s / {m.group(1)} m²' if m else (re.sub(r'\s+hapas?$', '', str(v or '').strip(), flags=re.I) or '?')
def flip_installs_80(flips, stage_defs, density, year, week):
    """80 m2 (broodstock) hapas installed per ISO week: the day the 2nd fill begins is the day the hapas are set, so each flipped broodstock pond
    contributes its hapa count in the week of scheduled + days of the stages before the 2nd fill. Returns {week: hapas}."""
    import datetime as dt
    defs = (stage_defs or {}).get('broodstock') or []
    names = [d['name'] for d in defs]; k = next((n for n, d in enumerate(names) if SECOND_FILL.search(d)), None)
    if k is None: return {}
    per = defaultdict(set)
    for r in density or []:
        if r.get('pond') and r.get('hapa_no') not in (None, ''): per[str(r['pond']).strip().upper()].add(str(r['hapa_no']).strip().upper())
    counts = sorted(len(v) for v in per.values()); typical = counts[len(counts) // 2] if counts else 0
    out = defaultdict(int)
    for r in flips or []:
        if r.get('kind') != 'broodstock' or not r.get('scheduled'): continue
        sd = r.get('stage_days') or {}; base = r['scheduled']
        base = dt.date.fromisoformat(base[:10]) if isinstance(base, str) else (base.date() if isinstance(base, dt.datetime) else base)
        days = 0
        for n in names[:k + 1]:
            d = _f(sd.get(n)); days += d if d is not None else (_f(defs[names.index(n)].get('expected')) or 0)
        # the 2nd fill begins when the stages before it are complete
        days -= (_f(sd.get(names[k])) if _f(sd.get(names[k])) is not None else (_f(defs[k].get('expected')) or 0))
        y, w = _iso(base + dt.timedelta(days=int(days)))
        n_h = len(per.get(str(r['pond']).strip().upper(), ())) or typical
        if y == year and w <= week and n_h: out[w] += n_h
    return dict(out)

def hapa_wash(rows, year, week, exchanges=None, stocked=None, flips=None, stage_defs=None, density=None):
    """Hapas washed / dispatched (VF Nets file), exchanged (Nursery + Broodstock Exchange tabs), installed (Hapa Stocked tab for the non-80 m2 sizes + 80 m2 from the flipping file)."""
    inyr = lambda L: [r for r in (L or []) if r.get('iso_year') == year and r.get('iso_week') and r['iso_week'] <= week]
    def _rekey(r):                                    # exchanges count in the week of the actual exchange date (the stored week follows the planned date)
        try: y_, w_ = _iso(r['actual_date'])
        except Exception: return None
        return dict(r, iso_year=y_, iso_week=w_)
    exchanges = [x for x in (_rekey(r) for r in (exchanges or []) if r.get('actual_date')) if x]
    rows, exchanges, stocked = inyr(rows), inyr(exchanges), inyr(stocked)
    inst80 = flip_installs_80(flips, stage_defs, density, year, week)
    if not (rows or exchanges or stocked or inst80): return None
    weeks = _weeks(rows + exchanges + stocked + [dict(iso_year=year, iso_week=w) for w in inst80], year, week)
    def by_week(L, k):
        o = defaultdict(float)
        for r in L:
            v = _f(r.get(k))
            if v is not None: o[r['iso_week']] += v
        return o
    wash, disp = by_week(rows, 'washed'), by_week(rows, 'dispatched')
    exch = by_week([r for r in exchanges if _f(r.get('exchanged'))], 'exchanged')
    is80 = lambda r: canon_size(r.get('hapa_size')).startswith('80s')
    ins = by_week([r for r in stocked if not is80(r)], 'number_installed')
    for w, v in inst80.items(): ins[w] += v
    ser = lambda o, has: [o.get(w, 0) if (o.get(w) or has) else None for w in weeks]
    size = defaultdict(lambda: defaultdict(float))
    for r in rows:
        for k in ('washed', 'dispatched'): size[canon_size(r.get('hapa_size'))][k] += _f(r.get(k)) or 0
    for r in stocked:
        if not is80(r): size[canon_size(r.get('hapa_size'))]['installed'] += _f(r.get('number_installed')) or 0
    size['80s / 80 m²']['installed'] += sum(inst80.values())
    tab = [[s_, int(v['washed']), int(v['dispatched']), int(v['installed'])] for s_, v in sorted(size.items(), key=lambda x: -(x[1]['washed'] + x[1]['installed'])) if v['washed'] or v['dispatched'] or v['installed']]
    T = lambda o: int(sum(o.values()))
    amt = by_week(rows, 'cost'); unp = by_week([r for r in rows if (_f(r.get('washed')) or 0) > 0 and r.get('rate_per_hapa') is None], 'washed')
    exN = by_week([r for r in exchanges if r.get('kind') == 'nursery' and _f(r.get('exchanged'))], 'exchanged'); exB = by_week([r for r in exchanges if r.get('kind') == 'broodstock' and _f(r.get('exchanged'))], 'exchanged')
    i20 = by_week([r for r in stocked if not is80(r)], 'number_installed')
    g = lambda m, w_: m.get(w_, 0)
    firsts = [min(w_ for w_ in weeks if g(exN, w_) + g(exB, w_)) if any(g(exN, w_) + g(exB, w_) for w_ in weeks) else 999, min(w_ for w_ in weeks if g(i20, w_) + g(inst80, w_)) if any(g(i20, w_) + g(inst80, w_) for w_ in weeks) else 999]
    start = max(firsts)
    rec = {w_: dict(d=g(disp, w_), ex=g(exN, w_) + g(exB, w_), exN=g(exN, w_), exB=g(exB, w_), i20=g(i20, w_), i80=g(inst80, w_), washed=g(wash, w_), amt=g(amt, w_), unp=g(unp, w_)) for w_ in weeks}
    f = lambda n: f'{round(n):,}'
    lines = []; c = rec.get(week); pv = rec.get(week - 1)
    if c and (c['d'] or c['ex'] or c['i20'] or c['i80'] or c['washed']):
        ins_ = c['i20'] + c['i80']; acc = c['ex'] + ins_
        if week < start or not c['d']: lines.append(f"Week {week}: {f(c['d'])} hapas dispatched. The dispatched = exchanged + installed check starts once exchange and installation records exist.")
        else:
            gap = c['d'] - acc; r = abs(gap) / c['d']
            verdict = 'within the 10% tolerance' if r <= .10 else 'outside the 10% tolerance, check the records' if r <= .20 else 'more than 20% apart, investigate the records'
            lines.append(f"Week {week}: {f(c['d'])} hapas dispatched; {f(c['ex'])} exchanged ({f(c['exN'])} nursery, {f(c['exB'])} broodstock) and {f(ins_)} installed ({f(c['i20'])} of 20 m², {f(c['i80'])} of 80 m²) = {f(acc)} accounted for. Dispatched is {f(abs(gap))} {'above' if gap >= 0 else 'below'} exchanged + installed ({r*100:.1f}%), {verdict}.")
            last = [w_ for w_ in weeks if start <= w_ <= week][-4:]
            D_ = sum(rec[w_]['d'] for w_ in last); A_ = sum(rec[w_]['ex'] + rec[w_]['i20'] + rec[w_]['i80'] for w_ in last)
            if len(last) > 1 and D_: lines.append(f'Over the last {len(last)} weeks {f(A_)} of {f(D_)} dispatched hapas are accounted for ({A_ / D_ * 100:.1f}%).')
        if pv and pv['d']: lines.append(f"Dispatched unchanged on the previous week ({f(pv['d'])})." if c['d'] == pv['d'] else f"Dispatched {'up' if c['d'] > pv['d'] else 'down'} {f(abs(c['d'] - pv['d']))} on the previous week ({f(pv['d'])}).")
        if c['washed'] or c['amt']:
            bys = defaultdict(lambda: [0.0, 0.0, 0.0])
            for r_ in [x for x in rows if x['iso_week'] == week]:
                o = bys[canon_size(r_.get('hapa_size'))]; o[2] += _f(r_.get('cost')) or 0
                if r_.get('rate_per_hapa') is not None: o[1] += _f(r_.get('washed')) or 0
            top = '; '.join(f'{k} {f(v[1])} × {f(v[2] / v[1])} = {f(v[2])}' for k, v in sorted(bys.items(), key=lambda x: -x[1][2])[:3] if v[2] and v[1])
            priced = c['washed'] - c['unp']
            lines.append(f"Payment, week {week}: {f(c['washed'])} hapas washed, amount paid {f(c['amt'])} (washed × rate for each size)" + (f", average {c['amt'] / priced:.1f} per hapa" if priced > 0 else '') + '.' + (f' By size: {top}.' if top else ''))
            if pv and pv['amt']: lines.append(f"Amount paid unchanged on the previous week ({f(pv['amt'])})." if c['amt'] == pv['amt'] else f"Amount paid {'up' if c['amt'] > pv['amt'] else 'down'} {f(abs(c['amt'] - pv['amt']))} ({abs(c['amt'] - pv['amt']) / pv['amt'] * 100:.0f}%) on the previous week ({f(pv['amt'])}).")
            if c['unp']: lines.append(f"{f(c['unp'])} hapas washed this week have no rate and are not in the amount paid.")
    else: lines.append('No hapa wash, dispatch, installation or exchange records for this week.')
    tab2 = [[str(w_), f(rec[w_]['d']), f(rec[w_]['ex']), f(rec[w_]['i20'] + rec[w_]['i80']), ('' if w_ < start or not rec[w_]['d'] else f"{int(round(rec[w_]['d'] - rec[w_]['ex'] - rec[w_]['i20'] - rec[w_]['i80'])):+,}"), f(rec[w_]['washed']), f(rec[w_]['amt'])] for w_ in weeks[-12:]]
    return dict(title='Hapas Washed, Dispatched, Installed and Exchanged', anchor='bottom rope',
                charts=[dict(kind='bar', cats=[str(w_) for w_ in weeks], series=[('Washed', [wash.get(w_) for w_ in weeks], GREEN), ('Dispatched', [disp.get(w_) for w_ in weeks], GOLD),
                        ('Installed', [ins.get(w_) for w_ in weeks], PURPLE), ('Exchanged', [exch.get(w_) for w_ in weeks], CYAN)], fmt='0', y='Hapas (no.)', x='Week', h=0.34)],
                tables=[dict(head=['Week', 'Dispatched', 'Exchanged', 'Installed', 'Gap', 'Washed', 'Amount paid'], rows=tab2, widths=[10, 14, 14, 14, 10, 12, 16])],
                lines=lines)

def days_late(piv, exp, label, since, until):
    """Stage x pond table of days taken (the Excel 'Ponds - In days' layout) for every pond whose flip started in the latest 3 weeks, nursery and broodstock apart.
    A day count above the expected days is shaded dark red; the Drying Period row is tinted green; 0 days shows 0, a stage not reached yet is blank. 10 ponds per slide."""
    if piv is None or piv.shape[1] == 0: return []
    stages = list(piv.index); fmt = lambda x: x.strftime('%d %b'); out = []; ponds_all = list(piv.columns); groups = [ponds_all[i:i + 10] for i in range(0, len(ponds_all), 10)]
    ndelayed = sum(1 for p in ponds_all if any(v == v and v is not None and exp.get(st) is not None and v > exp[st] for st, v in piv[p].items()))
    for gi, ponds in enumerate(groups):
        rows, fills, colors = [], {}, {}
        for ri, st in enumerate(stages, 1):
            row = [st]
            for ci, p in enumerate(ponds, 1):
                v = piv.loc[st, p]
                if v != v or v is None: row.append(''); continue
                row.append(int(v))
                if exp.get(st) is not None and v > exp[st]: fills[(ri, ci)] = 'C00000'; colors[(ri, ci)] = 'FFFFFF'
            rows.append(row)
        green = {ri: 'E2F0D9' for ri, st in enumerate(stages, 1) if 'drying' in st.lower()}
        suffix = f' ({gi + 1}/{len(groups)})' if len(groups) > 1 else ''
        out.append(dict(title=f'Pond Flipping: {label} Ponds - In days{suffix}', anchor='pond flipping',
                tables=[dict(bar=f'{label} Ponds - In days', head=['Stage'] + [str(p) for p in ponds], rows=rows, widths=[26] + [8] * len(ponds), excel=True, fills=fills, colors=colors, row_fill=green)],
                lines=[f'{label}: {len(ponds_all)} pond(s) whose flip started {fmt(since)} to {fmt(until)} (latest 3 weeks), {ndelayed} with at least one stage above its expected days (shaded dark red).']))
    return out
