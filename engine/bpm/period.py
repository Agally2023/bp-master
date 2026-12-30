"""Monthly mode: the weekly deck is built unchanged, but every row's iso_week holds the month number (same trick as the app's Monthly view), so each
'week' on a chart axis is a month. This module only carries the wording."""
import re, calendar
MODE = {'month': False, 'quarter': False, 'annual': False}   # quarter: the yearly deck (month stays True so every month code path also serves it; iso_week = quarter 1-4)
def wl(n):      # axis label
    n = int(n)
    if MODE['quarter'] and 1 <= n <= 4: return f'Q{n}'
    return calendar.month_abbr[n] if MODE['month'] and 1 <= n <= 12 else str(n)
def wk(n):      # in a sentence
    n = int(n)
    if MODE['quarter'] and 1 <= n <= 4: return f'Q{n}'
    return calendar.month_name[n] if MODE['month'] and 1 <= n <= 12 else f'Week {n}'
def monthify_text(prs, month=None, year=None):
    """Final pass: remaining 'this week' / 'Week 11' wording in the deck reads as a month."""
    def fix(t):
        if MODE['quarter']:
            t = re.sub(r'\bthis week\b', 'this quarter', t); t = re.sub(r'\blast week\b', 'last quarter', t); t = re.sub(r'\bweekly\b', 'quarterly', t)
            t = re.sub(r'(?i)\b(?:week|wk)\s+([1-4])\b', lambda m: 'Q' + m.group(1), t)
            return re.sub(r'(?i)\b(?:Wk|Week)\s+\d{1,2}\b', 'the quarter', t)
        _tm = 'the latest month' if MODE['annual'] else 'this month'
        t = re.sub(r'\bthis week\b', _tm, t); t = re.sub(r'\blast week\b', 'last month', t); t = re.sub(r'\bweekly\b', 'monthly', t)
        t = re.sub(r'(?i)\bweek\s+(\d{1,2})\b', lambda m: calendar.month_name[int(m.group(1))] if 1 <= int(m.group(1)) <= 12 else m.group(0), t)
        return re.sub(r'\bWk\s+(\d{1,2})\b', lambda m: calendar.month_abbr[int(m.group(1))] if 1 <= int(m.group(1)) <= 12 else m.group(0), t)
    def walk(shapes):
        for sh in shapes:
            if sh.shape_type == 6: walk(sh.shapes)
            if sh.has_text_frame:
                for p in sh.text_frame.paragraphs:
                    for r in p.runs:
                        n = fix(r.text)
                        if n != r.text: r.text = n
            if getattr(sh, 'has_table', False) and sh.has_table:
                for row in sh.table.rows:
                    for c in row.cells:
                        for p in c.text_frame.paragraphs:
                            for r in p.runs:
                                n = fix(r.text)
                                if n != r.text: r.text = n
    for s in prs.slides: walk(s.shapes)

    # cover: "Week 46 Report" -> "November 2026 Report" (the number may be split over several runs)
    if month and prs.slides:
        for sh in prs.slides[0].shapes:
            if sh.has_text_frame:
                for p in sh.text_frame.paragraphs:
                    if re.search(r'Week\s*\d+', ''.join(r.text for r in p.runs)) and p.runs:
                        p.runs[0].text = (f'Year {year} Report' if MODE['annual'] else f'Q{month} {year} Report' if MODE['quarter'] else f'{calendar.month_name[month]} {year} Report')
                        for r in p.runs[1:]: r.text = ''
    # charts: month names on the x axis, axis title 'Month'
    C = '{http://schemas.openxmlformats.org/drawingml/2006/chart}'
    def charts(shapes):
        for sh in shapes:
            if sh.shape_type == 6: yield from charts(sh.shapes)
            elif getattr(sh, 'has_chart', False) and sh.has_chart: yield sh.chart
    for s_ in prs.slides:
        for ch in charts(s_.shapes):
            try:
                ca = ch.category_axis
                if ca.has_title and 'week' in ca.axis_title.text_frame.text.lower():
                    for p in ca.axis_title.text_frame.paragraphs:
                        for r in p.runs: r.text = re.sub(r'(?i)iso week|week', 'Quarter' if MODE['quarter'] else 'Month', r.text)
            except Exception: pass
            for cat in ch._chartSpace.iter(C + 'cat'):
                ref = cat[0] if len(cat) else None
                if ref is None: continue
                cache = ref.find(C + 'numCache') if ref.tag == C + 'numRef' else ref.find(C + 'strCache')
                if cache is None: continue
                pts = cache.findall(C + 'pt'); vals = [(p.find(C + 'v').text or '').strip() for p in pts]
                if not vals or not all(re.fullmatch(r'W?\d{1,2}(\.0)?', v) for v in vals): continue
                for p, v in zip(pts, vals):
                    n = int(float(v.lstrip('W')))
                    if MODE['quarter']:
                        if 1 <= n <= 4: p.find(C + 'v').text = f'Q{n}'
                    elif 1 <= n <= 12: p.find(C + 'v').text = calendar.month_abbr[n]
                if ref.tag == C + 'numRef':
                    ref.tag = C + 'strRef'; cache.tag = C + 'strCache'
                    fc = cache.find(C + 'formatCode')
                    if fc is not None: cache.remove(fc)
                    for p in pts:
                        if 'formatCode' in p.attrib: del p.attrib['formatCode']
