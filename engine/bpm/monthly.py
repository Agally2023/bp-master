"""Monthly PowerPoint: one editable slide per measure (native column chart by ISO week of the month, month vs previous month, comment),
a summary table, and the month's hygiene photos. Built from the records dated in the month (no weekly report needs to exist)."""
import datetime as dt, os
from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.util import Inches, Pt, Emu

NAVY, GREEN, GREY, RED = RGBColor(0x00, 0x20, 0x60), RGBColor(0x0E, 0x81, 0x2E), RGBColor(0x59, 0x59, 0x59), RGBColor(0xC0, 0x39, 0x2B)
MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
# one entry per slide: (module, title, date field, value(row) -> number or None, how to combine, format, what the measure is, higher is better?)
num = lambda v: None if v is None or v == '' else float(v)
def _surv(r): v = num(r.get('survival')); return v if v is not None and 0 < v <= 1 else None
def _dens(r):
    f, m = num(r.get('female_biomass')), num(r.get('male_biomass'))
    return None if f is None and m is None else ((f or 0) + (m or 0)) / 80
SPECS = [
    ('workstation_audits', 'Workstation audit compliance', 'audit_date', lambda r: num(r.get('score')), 'mean', 'pct', 'Average audit score of the workstation islands audited.', True),
    ('biosecurity_audits', 'Biosecurity audit score', 'audit_date', lambda r: num(r.get('reported_pct')), 'mean', 'pct', 'Average reported biosecurity score across audited areas.', True),
    ('day3_recounts', 'Day-3 survival after stocking', 'recount_date', _surv, 'mean', 'pct', 'Average survival of the hapas recounted on day 3 (values above 100% are treated as data errors and left out).', True),
    ('stocking_audits', 'Stocking audit: mean absolute variance', 'audit_date', lambda r: abs(num(r.get('variance'))) if num(r.get('variance')) is not None else None, 'mean', 'pct', 'Average gap between the counted and the expected number stocked.', False),
    ('bottom_rope_audits', 'Bottom rope checks: non-conformances', 'audit_date', lambda r: num(r.get('non_conformances')), 'sum', 'int', 'Total non-conformances found at hapa bottom rope checks.', False),
    ('hapa_exchanges', 'Hapa exchange compliance', 'scheduled', lambda r: None if r.get('compliant') in (None, '') else (1.0 if str(r['compliant']).lower() == 'yes' else 0.0), 'mean', 'pct', 'Share of scheduled hapa exchanges done on time.', True),
    ('pond_flips', 'Ponds flipped (scheduled)', 'scheduled', lambda r: 1.0, 'sum', 'int', 'Ponds whose flipping was scheduled in the period.', None),
    ('sr_efficiency', 'Sex reversal efficiency (% males)', 'sampling_date', lambda r: num(r.get('pct_males')), 'mean', 'pct', 'Average share of males at sex reversal sampling (target 95%).', True),
    ('broodstock_density', 'Broodstock stocking density (kg/m²)', 'date', _dens, 'mean', 'dec', 'Average biomass per m² of hapa (80 m²); standard 1.5 kg/m².', None),
    ('salt_bath', 'Terminal survival of salt-bathed fingerlings', 'date_treated', lambda r: num(r.get('terminal_survival')), 'mean', 'pct', 'Average terminal survival of hapas given a salt bath.', True),
    ('transfer_to_lake', 'Transfer to lake: survival', 'date_stocked_to_lake', _surv, 'mean', 'pct', 'Average survival of fingerlings at transfer to lake.', True),
    ('hapa_wash_dispatch', 'Hapas washed', 'date', lambda r: num(r.get('washed')), 'sum', 'int', 'Total hapas washed.', None),
    ('fry_transfers', 'Fry transfer: mean temperature variation (°C)', 'date', lambda r: abs(num(r.get('temp_var'))) if num(r.get('temp_var')) is not None else None, 'mean', 'dec', 'Average temperature difference between tray and pond during fry transfers.', False),
    ('parasitology_samples', 'Parasite-positive samples', 'sample_date', lambda r: (num(r.get('infected_samples')) or 0) / num(r.get('samples_collected')) if num(r.get('samples_collected')) else None, 'mean', 'pct', 'Average share of samples that carried parasites.', False),
]

def need():
    return sorted({s[0] for s in SPECS})

def month_range(year, month):
    a = dt.date(year, month, 1); b = dt.date(year + (month == 12), month % 12 + 1, 1)
    pa = (a - dt.timedelta(days=1)).replace(day=1)
    return pa, a, b          # previous month start, month start, next month start

def _fmt(v, f):
    if v is None: return '–'
    return f'{v * 100:.1f}%' if f == 'pct' else f'{v:,.0f}' if f == 'int' else f'{v:,.2f}'

def _agg(vals, how):
    vals = [v for v in vals if v is not None]
    if not vals: return None
    return sum(vals) if how == 'sum' else sum(vals) / len(vals)

def _date(r, f):
    s = str(r.get(f) or '')[:10]
    try: return dt.date.fromisoformat(s)
    except ValueError: return None

def analyse(T, year, month):
    pa, a, b = month_range(year, month); out = []
    for key, title, df, fn, how, f, about, up in SPECS:
        rows = [(d, fn(r)) for r in T.get(key, []) for d in [_date(r, df)] if d and pa <= d < b]
        cur = [(d, v) for d, v in rows if a <= d < b and v is not None]; prev = [v for d, v in rows if d < a and v is not None]
        by = {}
        for d, v in cur: by.setdefault(d.isocalendar()[1], []).append(v)
        weeks = sorted(by, key=lambda w: min(d for d, _ in cur if d.isocalendar()[1] == w))
        out.append(dict(key=key, title=title, fmt=f, about=about, up=up, n=len(cur), weeks=weeks, series=[_agg(by[w], how) for w in weeks],
                        cur=_agg([v for _, v in cur], how), prev=_agg(prev, how), nprev=len(prev), how=how))
    return out

def _comment(s, label, plabel):
    if not s['n']: return f'No {s["title"].lower()} records dated in {label}.'
    t = f'{label}: {_fmt(s["cur"], s["fmt"])} from {s["n"]} record(s).'
    if s['prev'] is not None:
        d = s['cur'] - s['prev']; ds = f'{abs(d) * 100:.1f} points' if s['fmt'] == 'pct' else _fmt(abs(d), s['fmt'])
        t += f' {plabel}: {_fmt(s["prev"], s["fmt"])}; ' + ('unchanged.' if abs(d) < 1e-9 else f'{"up" if d > 0 else "down"} {ds}' + ('' if s['up'] is None else (' (better).' if (d > 0) == s['up'] else ' (worse, review).')) + ('' if s['up'] is not None else '.'))
    vs = [(v, w) for v, w in zip(s['series'], s['weeks']) if v is not None]
    if len(vs) > 1:
        lo, hi = min(vs), max(vs); t += f' Lowest week {lo[1]} ({_fmt(lo[0], s["fmt"])}), highest week {hi[1]} ({_fmt(hi[0], s["fmt"])}).'
    return t

def _text(slide, x, y, w, h, text, size=14, bold=False, color=GREY, align=PP_ALIGN.LEFT):
    tb = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf = tb.text_frame; tf.word_wrap = True; tf.vertical_anchor = MSO_ANCHOR.TOP
    p = tf.paragraphs[0]; p.alignment = align; r = p.add_run(); r.text = text; r.font.size = Pt(size); r.font.bold = bold; r.font.color.rgb = color; r.font.name = 'Calibri'
    return tb

def _bar(slide, title):
    bar = slide.shapes.add_shape(1, 0, 0, Inches(13.333), Inches(0.12)); bar.fill.solid(); bar.fill.fore_color.rgb = GREEN; bar.line.fill.background()
    _text(slide, 0.6, 0.3, 12.1, 0.7, title, 26, True, NAVY)

def build_month(T, year, month, out, photos=None):
    """T: {module: [row dicts]} covering the previous month and this month. photos: [(local path, caption)]."""
    label, plabel = f'{MONTHS[month - 1]} {year}', MONTHS[(month - 2) % 12]
    prs = Presentation(); prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5); blank = prs.slide_layouts[6]
    res = analyse(T, year, month)
    s = prs.slides.add_slide(blank)
    bg = s.shapes.add_shape(1, 0, 0, prs.slide_width, prs.slide_height); bg.fill.solid(); bg.fill.fore_color.rgb = NAVY; bg.line.fill.background()
    _text(s, 0.9, 2.3, 11.5, 1.2, 'Hatchery Biosecurity & Production Report', 40, True, RGBColor(255, 255, 255))
    _text(s, 0.9, 3.6, 11.5, 0.8, f'Monthly report: {label}', 28, False, RGBColor(0xA9, 0xD9, 0xB5))
    _text(s, 0.9, 4.5, 11.5, 0.6, 'Victory Farms · Hatchery Department', 18, False, RGBColor(255, 255, 255))
    # summary table
    s = prs.slides.add_slide(blank); _bar(s, f'Summary: {label} vs {plabel}')
    rows = [r for r in res if r['n'] or r['prev'] is not None]
    tbl = s.shapes.add_table(len(rows) + 1, 4, Inches(0.6), Inches(1.2), Inches(12.1), Inches(0.38) * (len(rows) + 1)).table
    for j, (hd, wd) in enumerate((('Measure', 5.8), (label, 2.1), (plabel, 2.1), ('Change', 2.1))): tbl.columns[j].width = Inches(wd); tbl.cell(0, j).text = hd
    for i, r in enumerate(rows, 1):
        d = None if r['cur'] is None or r['prev'] is None else r['cur'] - r['prev']
        ch = '–' if d is None else (f'{d * 100:+.1f} pts' if r['fmt'] == 'pct' else f'{d:+,.2f}'.rstrip('0').rstrip('.') if r['fmt'] == 'dec' else f'{d:+,.0f}')
        for j, v in enumerate((r['title'], _fmt(r['cur'], r['fmt']), _fmt(r['prev'], r['fmt']), ch)): tbl.cell(i, j).text = v
    for i in range(len(rows) + 1):
        for j in range(4):
            c = tbl.cell(i, j); c.margin_top = c.margin_bottom = Emu(20000)
            for p in c.text_frame.paragraphs:
                p.alignment = PP_ALIGN.LEFT if j == 0 else PP_ALIGN.RIGHT
                for r_ in p.runs:
                    r_.font.size = Pt(12); r_.font.name = 'Calibri'; r_.font.bold = i == 0; r_.font.color.rgb = RGBColor(255, 255, 255) if i == 0 else GREY
            c.fill.solid(); c.fill.fore_color.rgb = NAVY if i == 0 else (RGBColor(0xF2, 0xF6, 0xFA) if i % 2 == 0 else RGBColor(255, 255, 255))
    # one slide per measure
    for r in res:
        if not r['n']: continue
        s = prs.slides.add_slide(blank); _bar(s, f'{r["title"]} – {label}')
        cd = CategoryChartData(); cd.categories = [f'Week {w}' for w in r['weeks']]; k = 100 if r['fmt'] == 'pct' else 1
        cd.add_series(r['title'], [None if v is None else round(v * k, 2) for v in r['series']])
        ch = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.6), Inches(1.2), Inches(7.6), Inches(5.6), cd).chart
        ch.has_legend = False; ch.has_title = False; pl = ch.plots[0]; pl.gap_width = 60; pl.has_data_labels = True
        dl = pl.data_labels; dl.font.size = Pt(12); dl.font.name = 'Calibri'; dl.number_format = '0.0"%"' if r['fmt'] == 'pct' else ('#,##0' if r['fmt'] == 'int' else '0.00'); dl.number_format_is_linked = False; dl.position = XL_LABEL_POSITION.OUTSIDE_END
        pl.series[0].format.fill.solid(); pl.series[0].format.fill.fore_color.rgb = GREEN
        ch.category_axis.tick_labels.font.size = Pt(12); ch.value_axis.tick_labels.font.size = Pt(11); ch.value_axis.has_major_gridlines = False
        if r['fmt'] == 'pct': ch.value_axis.minimum_scale = 0
        _text(s, 8.5, 1.2, 4.3, 0.5, 'Month at a glance', 16, True, GREEN)
        kp = [(label, _fmt(r['cur'], r['fmt'])), (plabel, _fmt(r['prev'], r['fmt'])), ('Records', f'{r["n"]:,}')]
        for i, (a, b) in enumerate(kp):
            _text(s, 8.5, 1.75 + i * 0.5, 2.4, 0.4, a, 14, False, GREY); _text(s, 10.9, 1.75 + i * 0.5, 1.9, 0.4, b, 14, True, NAVY, PP_ALIGN.RIGHT)
        _text(s, 8.5, 3.45, 4.3, 0.4, 'Comment', 16, True, GREEN)
        _text(s, 8.5, 3.9, 4.3, 2.9, _comment(r, label, plabel) + ' ' + r['about'], 13)
    # photos of the month
    photos = list(photos or [])
    for i in range(0, len(photos), 6):
        s = prs.slides.add_slide(blank); _bar(s, f'Biosecurity images – {label}' + (f' ({i // 6 + 1})' if i else ''))
        for j, (path, cap) in enumerate(photos[i:i + 6]):
            x, y, w, h = 0.6 + (j % 3) * 4.1, 1.2 + (j // 3) * 2.9, 3.9, 2.7
            pic = s.shapes.add_picture(path, Inches(x), Inches(y), Inches(w), Inches(h)); iw, ih = pic.image.size
            if iw / ih > w / h: c = (1 - (w / h) / (iw / ih)) / 2; pic.crop_left = pic.crop_right = c
            else: c = (1 - (iw / ih) / (w / h)) / 2; pic.crop_top = pic.crop_bottom = c
            if cap:
                tb = _text(s, x, y + h - 0.4, w, 0.4, cap, 11, True, RGBColor(0xFF, 0xD7, 0x00), PP_ALIGN.RIGHT)
    prs.save(out)
    return [r['title'] for r in res if not r['n']]
