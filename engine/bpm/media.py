"""Post-processing of the built deck: analysed graphs replace native charts, 4-grid photo slides, excluded slides."""
from __future__ import annotations
import copy
from pathlib import Path
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.oxml.ns import qn
from pptx.dml.color import RGBColor
from PIL import Image

# section -> (text that identifies its slide, chart shape name or None = first chart)
SLIDE_KEY = {'workstation': ('Workstations Compli', None), 'biosecurity': ('Biosecurity and Hygiene', None), 'ras_water': ('RAS Water Volume', None),
             'parasitology': ('Incubation Parasitology', None), 'day3': ('hapas rec', None), 'eggs': ('Egg Stage', 'Chart 22'),
             'bottom_rope': ('Bottom Rope', None), 'hapa_exchange': ('Hapa Exchange', None), 'flipping': ('Pond Flipping Audit', None)}

# Every slide of a report belongs to one section; a section that is not selected must never leave a slide behind.
# A slide is recognised by the start of one of its shapes' text (its title), so template slides and slides added by the engine are treated alike.
SLIDE_OF = {'workstation': ['incubation workstations compli'], 'ws_frequency': ['workstation non-conformances'], 'biosecurity': ['biosecurity and hygiene'], 'ras_water': ['biosecurity: ras water volume', 'ras water volume'],
            'bio_photos': ['biosecurity images'], 'parasitology': ['incubation parasitology'], 'day3': ['day 3  pond recounts', 'day 3 pond recounts', 'day 3 survival'],
            'flipping': ['pond flipping audit'], 'days_late': ['days late summary'], 'flip_photos': ['images of flipped ponds progress'], 'prep_scoring': ['pond preparation'],
            'bottom_rope': ['nursery bottom rope checks', 'broodstock bottom rope checks', 'bottom rope checks', 'bottom rope non-conformance'], 'rope_analysis': ['bottom rope conformance'], 'sinkers': ['bottom rope sinkers'],
            'hapa_exchange': ['pond hapa exchange compliance', 'hapa exchange compliance'], 'brood_density': ['broodstock stocking density'], 'dyke': ['dirty hapas'],
            'sr_efficiency': ['sex reversal (male'], 'sr_feed': ['sex reversal feed'], 'hapa_wash': ['hapas received, washed']}
SHARED_SLIDE = ('stocking', 'transfers', 'eggs')            # one template slide ('Incubation to Pond Transfer Audit') carries all three; it goes only when all three are unselected
def drop_excluded(prs, exclude):
    exclude = set(exclude); gone = 0
    def heads(sl): return [sh.text_frame.text.strip().lower() for sh in sl.shapes if sh.has_text_frame and sh.text_frame.text.strip()]
    for i in range(len(prs.slides) - 1, -1, -1):
        hs = heads(prs.slides[i]); key = None
        for k in sorted(exclude & set(SLIDE_OF), key=lambda k: -max(len(n) for n in SLIDE_OF[k])):
            if any(h.startswith(n) for h in hs for n in SLIDE_OF[k]): key = k; break
        if key is None and set(SHARED_SLIDE) <= exclude and any(h.startswith('incubation to pond transfer audit') for h in hs): key = 'shared'
        if key is not None: _drop(prs, i); gone += 1
    return gone

def _texts(slide):
    return ' '.join(sh.text_frame.text for sh in slide.shapes if sh.has_text_frame)

def find_slide(prs, key):
    needle = SLIDE_KEY[key][0].lower()
    for i, s in enumerate(prs.slides):
        if needle in _texts(s).lower(): return i, s
    return None, None

def _fit(path, box):
    l, t, w, h = box; iw, ih = Image.open(path).size; sc = min(w / iw, h / ih)
    nw, nh = int(iw * sc), int(ih * sc); return Emu(l + (w - nw) // 2), Emu(t + (h - nh) // 2), Emu(nw), Emu(nh)

def replace_chart_with_picture(slide, path, name=None):
    charts = [sh for sh in slide.shapes if sh.has_chart and (name is None or sh.name == name)]
    if not charts: return False
    ch = charts[0]; box = (ch.left, ch.top, ch.width, ch.height); ch._element.getparent().remove(ch._element)
    l, t, w, h = _fit(path, box); slide.shapes.add_picture(path, l, t, w, h); return True

def move_slide(prs, old, new):
    lst = prs.slides._sldIdLst; el = list(lst)[old]; lst.remove(el); lst.insert(new, el)

GRID_MAX = 12
def grid_dims(n):
    """(columns, rows) of the photo grid for n photos."""
    return (2, 2) if n <= 4 else (3, 2) if n <= 6 else (3, 3) if n <= 9 else (4, 3)

def photo_slide(prs, after_idx, title, photos, layout_from):
    layout = prs.slides[layout_from].slide_layout; s = prs.slides.add_slide(layout); W_, H_ = int(prs.slide_width), int(prs.slide_height)
    top_ph = s.shapes.title if s.shapes.title is not None else next((ph for ph in s.placeholders if ph.top is not None and ph.top < Emu(914400) and ph.has_text_frame and ph.width > Emu(int(W_ * 0.5))), None)
    if top_ph is not None: top_ph.text_frame.text = title               # the layout's own title box, exactly where the sample report has it
    else:
        tb = s.shapes.add_textbox(Emu(int(W_ * 0.5 / 13.333)), Emu(int(H_ * 0.17 / 7.5)), Emu(int(W_ * 12.33 / 13.333)), Emu(int(H_ * 0.47 / 7.5)))
        r = tb.text_frame.paragraphs[0].add_run(); r.text = title; r.font.size = Pt(24); r.font.bold = True; r.font.color.rgb = RGBColor(0x0E, 0x81, 0x2E)
    # remove empty placeholders except the title/number/footer
    for ph in list(s.placeholders):
        if ph.placeholder_format.type is not None and ph.has_text_frame and not ph.text_frame.text.strip() and ph != top_ph and ph.placeholder_format.idx not in (12, 13, 11, 10):
            ph._element.getparent().remove(ph._element)
    # 2x2 grid laid out like the Week 46 sample report (Biosecurity Images / Images of Flipped Ponds Progress): four equal cells of 5.25 x 2.6 in,
    # columns at x 0.95 and 6.44 in, rows at y 0.70 and 3.55 in. Every photo fills its cell (cropped, never stretched or shrunk), the caption sits bottom-right on the picture.
    inch = lambda v, ref: Emu(int(ref * v / (13.333 if ref == W_ else 7.5)))
    n = min(len(photos), GRID_MAX)
    cols, rows = grid_dims(n)                                   # up to 4 photos: the 2x2 grid of the sample report; more photos are gridded on the same slide
    X0, Y0, GX, GY, TW, TH = 0.95, 0.70, 0.24, 0.25, 10.74, 5.45            # same area as the 2x2 grid (0.95-11.69 in, 0.70-6.15 in)
    cwi, chi = (TW - GX * (cols - 1)) / cols, (TH - GY * (rows - 1)) / rows
    cw, chh = inch(cwi, W_), inch(chi, H_)
    for i, (path, cap) in enumerate(photos[:n]):
        col, row = i % cols, i // cols
        x, y = inch(X0 + col * (cwi + GX), W_), inch(Y0 + row * (chi + GY), H_)
        pic = s.shapes.add_picture(path, x, y, cw, chh)
        iw, ih = pic.image.size; want = cw / chh; have = iw / ih                   # cover-crop to the cell
        if have > want: c = (1 - want / have) / 2; pic.crop_left = pic.crop_right = c
        else: c = (1 - have / want) / 2; pic.crop_top = pic.crop_bottom = c
        if cap:                                         # details (area/pond, status, date) in the bottom-right corner of the picture
            pt = 14 if n <= 4 else (11 if n <= 9 else 9); bw = min(int(cw), int(len(cap) * pt * 7000 + 160000)); bh = int(H_ * 0.075) if len(cap) * pt * 7000 > cw * 0.9 else int(H_ * 0.045)
            tb = s.shapes.add_textbox(Emu(x + cw - bw), Emu(y + chh - bh), Emu(bw), Emu(bh)); tf = tb.text_frame; tf.word_wrap = True
            tf.margin_left = tf.margin_right = Emu(54000); tf.margin_top = tf.margin_bottom = Emu(18000); tf.vertical_anchor = MSO_ANCHOR.BOTTOM
            p = tf.paragraphs[0]; p.alignment = PP_ALIGN.RIGHT
            r = p.add_run(); r.text = cap; r.font.size = Pt(pt); r.font.bold = True; r.font.color.rgb = RGBColor(0xFF, 0xD7, 0x00)
            rPr = r._r.get_or_add_rPr(); ef = rPr.makeelement(qn('a:effectLst'), {}); sh = ef.makeelement(qn('a:outerShdw'), {'blurRad': '38100', 'dist': '12700', 'dir': '2700000', 'algn': 'tl', 'rotWithShape': '0'})
            c = sh.makeelement(qn('a:srgbClr'), {'val': '000000'}); c.append(c.makeelement(qn('a:alpha'), {'val': '85000'})); sh.append(c); ef.append(sh); rPr.insert(1 if rPr.find(qn('a:solidFill')) is not None else 0, ef)
            ln = rPr.makeelement(qn('a:ln'), {'w': '9525'}); sf = ln.makeelement(qn('a:solidFill'), {}); sf.append(sf.makeelement(qn('a:srgbClr'), {'val': '000000'})); ln.append(sf); rPr.insert(0, ln)   # thin dark outline   # soft shadow keeps the gold readable without a box
    move_slide(prs, len(prs.slides) - 1, after_idx + 1)

LOGO = Path(__file__).resolve().parent.parent / 'templates' / 'vf_logo.png'
ICON = Path(__file__).resolve().parent.parent / 'templates' / 'vf_icon.png'

def add_table_logos(prs):
    """Victory Farms V icon at the top right corner of slides that hold a table (not on every slide)."""
    if not ICON.exists(): return
    side = int(prs.slide_width * 0.058)
    for i, s in enumerate(prs.slides):
        if i == 0 or not any(getattr(sh, 'has_table', False) and sh.has_table for sh in s.shapes): continue
        x = prs.slide_width - side - int(prs.slide_width * 0.015); y = int(prs.slide_height * 0.015)
        for sh in s.shapes:                              # keep titles clear of the icon (the text wraps instead)
            if sh.has_text_frame and sh.top is not None and sh.top < y + side and sh.left + sh.width > x - int(prs.slide_width * 0.01) and sh.left < x:
                sh.width = Emu(x - int(prs.slide_width * 0.01) - sh.left); sh.text_frame.word_wrap = True
        pic = s.shapes.add_picture(str(ICON), Emu(x), Emu(y), Emu(side), Emu(side)); pic.name = 'VF Logo (table)'

def add_prep_slide(out, rows, month, anchor='flip', note=None):
    """Native "Pond Preparation Scoring" table slide, placed after the pond-flipping slides. rows: dicts from bpm_pond_prep_scoring."""
    from . import deck
    if not rows: return
    prs = Presentation(out)
    last = max((i for i, s in enumerate(prs.slides) if anchor in _texts(s).lower()), default=None)
    if last is None: return
    layout = prs.slides[last].slide_layout; s = prs.slides.add_slide(layout)
    if s.shapes.title is not None: s.shapes.title.text = 'Pond Preparation Scoring'
    else:
        tb = s.shapes.add_textbox(Emu(int(prs.slide_width * 0.04)), Emu(int(prs.slide_height * 0.03)), Emu(int(prs.slide_width * 0.8)), Emu(int(prs.slide_height * 0.09)))
        r = tb.text_frame.paragraphs[0].add_run(); r.text = 'Pond Preparation Scoring'; r.font.size = Pt(28); r.font.bold = True; r.font.color.rgb = RGBColor(0x0E, 0x81, 0x2E)
    for ph in list(s.placeholders):
        if ph.has_text_frame and not ph.text_frame.text.strip() and ph != s.shapes.title and ph.placeholder_format.idx not in (12, 13, 11, 10):
            ph._element.getparent().remove(ph._element)
    pct = lambda v: '-' if v is None or v != v else f'{float(v) * 100:.1f}%'
    d8 = lambda v: '-' if not v else '/'.join(str(v)[:10].split('-')[::-1])
    rows = sorted(rows, key=lambda r: (r.get('overall_score') is None, r.get('overall_score') or 0))[:14]
    body = [[r['pond'], d8(r.get('flipping_date')), d8(r.get('stocking_date')), pct(r.get('prep_score')), pct(r.get('wq_score')), pct(r.get('post_score')), pct(r.get('overall_score')),
             '-' if r.get('rating') is None else f"{float(r['rating']):g}", r.get('action_points') or '-'] for r in rows]
    W, H = prs.slide_width, prs.slide_height
    anchor_box = type('A', (), dict(left=Emu(int(W * 0.04)), top=Emu(int(H * 0.15)), width=Emu(int(W * 0.92))))()
    def fill(r, c, v):
        if c in (3, 4, 5, 6) and v != '-':
            x = float(v[:-1]); return deck.GOOD if x >= 91 else deck.AVG if x >= 75 else deck.POOR
    deck.table(s, anchor_box, ['Pond', 'Flipped', 'Stocked', 'Preparation (%)', 'Water quality (%)', 'Post-stocking (%)', 'Overall (%)', 'Rating (0-5)', 'Action points'], body,
               [8, 10, 10, 10, 10, 10, 9, 8, 25], deck.BLUE_DARK, font=9, fill_fn=fill)
    note = s.shapes.add_textbox(Emu(int(W * 0.04)), Emu(int(H * 0.88)), Emu(int(W * 0.92)), Emu(int(H * 0.06)))
    note.text_frame.word_wrap = True; r = note.text_frame.paragraphs[0].add_run()
    r.text = note or f'Ponds flipped in {month}, lowest overall score first. Overall = average of preparation (stage KPIs met / 5) and post-stocking results.'; r.font.size = Pt(10); r.font.color.rgb = RGBColor(0x26, 0x26, 0x26)
    move_slide(prs, len(prs.slides) - 1, last + 1); prs.save(out)

def anchor_index(out, anchor):
    prs = Presentation(out); anchor = (anchor or '').lower()
    return max((i for i, s in enumerate(prs.slides) if anchor and anchor in _texts(s).lower()), default=max(0, len(prs.slides) - 2))   # no anchor slide: before the closing slide

def add_spec_slides(out, specs, anchor=None):
    """Several slides of one analysis, in order, one after the other behind the anchor slide."""
    base = anchor_index(out, anchor or specs[0].get('anchor'))
    for k, sp in enumerate(specs): add_spec_slide(out, sp, anchor=anchor, after=base + k)

def add_spec_slide(out, spec, anchor=None, after=None):
    """Generic native slide from a spec (bpm.extras): up to two charts across the top, tables under them, comment lines at the bottom."""
    from pptx.chart.data import CategoryChartData
    from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
    from . import deck
    prs = Presentation(out); anchor = (anchor or spec.get('anchor') or '').lower()
    last = max((i for i, s in enumerate(prs.slides) if anchor and anchor in _texts(s).lower()), default=max(0, len(prs.slides) - 2))   # no anchor slide in this deck: go before the closing (green logo) slide, with a content slide's layout
    if after is not None: last = after
    s = prs.slides.add_slide(prs.slides[last].slide_layout); title = spec['title']
    if s.shapes.title is not None: s.shapes.title.text = title
    else:
        tb = s.shapes.add_textbox(Emu(int(prs.slide_width * 0.04)), Emu(int(prs.slide_height * 0.03)), Emu(int(prs.slide_width * 0.8)), Emu(int(prs.slide_height * 0.09)))
        r = tb.text_frame.paragraphs[0].add_run(); r.text = title; r.font.size = Pt(26); r.font.bold = True; r.font.color.rgb = RGBColor(0x0E, 0x81, 0x2E)
    for ph in list(s.placeholders):
        if ph.has_text_frame and not ph.text_frame.text.strip() and ph != s.shapes.title and ph.placeholder_format.idx not in (12, 13, 11, 10):
            ph._element.getparent().remove(ph._element)
    W, H = prs.slide_width, prs.slide_height; y = 0.13; charts = spec.get('charts') or []
    rgb = lambda h: RGBColor(int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16))
    hl = spec.get('hl')
    if hl:      # highlight tile like the dashboard's: tinted card, coloured left edge, big coloured lines, small label under them
        from pptx.enum.shapes import MSO_SHAPE
        tw, th = 0.34, 0.20
        card = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(int(W * 0.04)), Emu(int(H * y)), Emu(int(W * tw)), Emu(int(H * th))); card.fill.solid(); card.fill.fore_color.rgb = rgb(hl['fill']); card.line.color.rgb = rgb(hl['edge']); card.line.width = Pt(1.25); card.shadow.inherit = False
        bar = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(int(W * 0.04)), Emu(int(H * y)), Emu(int(W * 0.007)), Emu(int(H * th))); bar.fill.solid(); bar.fill.fore_color.rgb = rgb(hl['edge']); bar.line.fill.background(); bar.shadow.inherit = False
        tb = s.shapes.add_textbox(Emu(int(W * 0.058)), Emu(int(H * (y + 0.008))), Emu(int(W * (tw - 0.03))), Emu(int(H * (th - 0.016)))); tf = tb.text_frame; tf.word_wrap = True
        for k, (big, rest, col) in enumerate(hl['lines']):
            pp = tf.paragraphs[0] if k == 0 else tf.add_paragraph(); r1 = pp.add_run(); r1.text = big; r1.font.size = Pt(30); r1.font.bold = True; r1.font.name = 'Calibri'; r1.font.color.rgb = rgb(col)
            r2 = pp.add_run(); r2.text = ' – ' + rest; r2.font.size = Pt(16); r2.font.bold = True; r2.font.name = 'Calibri'; r2.font.color.rgb = rgb(col)
        pp = tf.add_paragraph(); r3 = pp.add_run(); r3.text = hl['label']; r3.font.size = Pt(11); r3.font.name = 'Calibri'; r3.font.color.rgb = rgb('595959')
        y += th + 0.02
    for k, c in enumerate(charts):
        cd = CategoryChartData(); cd.categories = c['cats']
        for nm, vals, col in c['series']: cd.add_series(nm, [None if v is None else float(v) for v in vals])
        if c['kind'] == 'barline': cd.add_series(c['line'][0], c['line'][1])
        n = len(charts); w = 0.94 / n; x = 0.03 + k * (0.94 / n) + (0.01 if n > 1 else 0)
        ch = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED if c['kind'] in ('bar', 'barline') else XL_CHART_TYPE.LINE_MARKERS, Emu(int(W * x)), Emu(int(H * y)), Emu(int(W * (w - (0.02 if n > 1 else 0)))), Emu(int(H * c.get('h', 0.34))), cd).chart
        ch.has_title = False; ch.has_legend = len(c['series']) > 1; ch.font.size = Pt(10)
        if ch.has_legend: ch.legend.position = XL_LEGEND_POSITION.BOTTOM; ch.legend.include_in_layout = False
        va = ch.value_axis; va.tick_labels.number_format = c['fmt']; va.tick_labels.number_format_is_linked = False; va.has_major_gridlines = True
        va.minimum_scale = c.get('min', 0)
        if c.get('max') is not None: va.maximum_scale = c['max']
        va.has_title = True; va.axis_title.text_frame.text = c['y']; ch.category_axis.has_title = True; ch.category_axis.axis_title.text_frame.text = c['x']
        if c['kind'] == 'barline':      # move the lser series into a line plot on the same axes (expected days)
            from lxml import etree
            bar = ch._chartSpace.chart.plotArea.find(qn('c:barChart')); sers = bar.findall(qn('c:ser')); lser = sers[-1]; bar.remove(lser)
            lc = etree.Element(qn('c:lineChart')); etree.SubElement(lc, qn('c:grouping')).set('val', 'standard'); etree.SubElement(lc, qn('c:varyColors')).set('val', '0'); lc.append(lser); etree.SubElement(lser, qn('c:smooth')).set('val', '0')
            for tag in ('c:invertIfNegative',):
                for e in lser.findall(qn(tag)): lser.remove(e)
            mk = etree.SubElement(lc, qn('c:marker')); mk.set('val', '1')
            for ax in bar.findall(qn('c:axId')): etree.SubElement(lc, qn('c:axId')).set('val', ax.get('val'))
            bar.addnext(lc)
            sp = etree.fromstring('<c:spPr xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:ln w="31750"><a:solidFill><a:srgbClr val="%s"/></a:solidFill></a:ln></c:spPr>' % c['line'][2])
            old_sp = lser.find(qn('c:spPr'))
            if old_sp is not None: lser.remove(old_sp)
            lser.find(qn('c:tx')).addnext(sp)
            if c.get('smooth'):      # smooth curve (no kinks, no point markers), like the dashboard's normal curve
                for e in lser.findall(qn('c:smooth')): lser.remove(e)
                for e in lser.findall(qn('c:marker')): lser.remove(e)
                mk_ = etree.Element(qn('c:marker')); etree.SubElement(mk_, qn('c:symbol')).set('val', 'none'); sp.addnext(mk_)
                etree.SubElement(lser, qn('c:smooth')).set('val', '1')
        for se, (nm, vals, col) in zip(ch.plots[0].series, c['series']):
            if c['kind'] in ('bar', 'barline'): se.format.fill.solid(); se.format.fill.fore_color.rgb = rgb(col)
            else:
                se.format.line.color.rgb = rgb(col); se.format.line.width = Pt(2.25); se.smooth = False; se.marker.format.fill.solid(); se.marker.format.fill.fore_color.rgb = rgb(col)
        if c.get('point_colors'):          # bars coloured by band, like the dashboard chart
            se0 = ch.plots[0].series[0]
            for i_, col_ in enumerate(c['point_colors']):
                pt_ = se0.points[i_]; pt_.format.fill.solid(); pt_.format.fill.fore_color.rgb = rgb(col_); pt_.format.line.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
        if c.get('labels'):
            from pptx.enum.chart import XL_LABEL_POSITION
            se0 = ch.plots[0].series[0]
            for i_, lab_ in enumerate(c['labels']):
                if not lab_: continue
                dl_ = se0.points[i_].data_label; dl_.text_frame.text = lab_; dl_.position = XL_LABEL_POSITION.OUTSIDE_END
                for r_ in dl_.text_frame.paragraphs[0].runs: r_.font.size = Pt(11); r_.font.bold = True; r_.font.color.rgb = RGBColor(0x22, 0x22, 0x22)
        if c['kind'] == 'line' and len(ch.plots[0].series) > 1 and c['series'][-1][0].lower().startswith(('standard', 'target')): ch.plots[0].series[-1].marker.style = None
        if c['kind'] == 'line':
            from lxml import etree
            pa = ch._chartSpace.chart; d = pa.find(qn('c:dispBlanksAs'))
            if d is None: d = etree.SubElement(pa, qn('c:dispBlanksAs'))
            d.set('val', 'span')
    if charts: y += max(c.get('h', 0.34) for c in charts) + 0.02
    for t in spec.get('tables') or []:
        if not t['rows']: continue
        if t.get('excel'):      # Excel look: light-blue title bar, navy header, blue day counts, dark-red delays, tinted rows
            tb = s.shapes.add_textbox(Emu(int(W * 0.04)), Emu(int(H * y)), Emu(int(W * 0.5)), Emu(int(H * 0.05))); tb.fill.solid(); tb.fill.fore_color.rgb = rgb('D9E2F3')
            r_ = tb.text_frame.paragraphs[0].add_run(); r_.text = t.get('bar', ''); r_.font.bold = True; r_.font.size = Pt(14); r_.font.name = 'Calibri'; r_.font.color.rgb = RGBColor(0, 0, 0); y += 0.055
        font = 11 if t.get('excel') else (9 if len(t['rows']) <= 8 else 8); box = type('A', (), dict(left=Emu(int(W * 0.04)), top=Emu(int(H * y)), width=Emu(int(W * 0.92))))()
        kw = dict(fill_fn=lambda r, c, v: RGBColor(0xFF, 0x00, 0x00) if c >= 2 and v != '-' and v > 0 else None, color_fn=lambda r, c, v: RGBColor(0xFF, 0xFF, 0xFF) if c >= 2 and v != '-' and v > 0 else None) if t.get('red_positive') else {}
        if t.get('excel'):
            fl_, co_, rf_ = t.get('fills', {}), t.get('colors', {}), t.get('row_fill', {})
            kw = dict(fill_fn=lambda r, c, v: rgb(fl_[(r, c)]) if (r, c) in fl_ else (rgb(rf_[r]) if r in rf_ else (RGBColor(0xFF, 0xFF, 0xFF) if c == 0 else None)),
                      color_fn=lambda r, c, v: rgb(co_[(r, c)]) if (r, c) in co_ else (RGBColor(0x1F, 0x2D, 0xE0) if c > 0 and v != '' else None))
        if t.get('cells'):         # per-cell colours [[row, col, fillhex, texthex], ...] (band-coloured pond table)
            cm_ = {(r_, c_): (f_, k_) for r_, c_, f_, k_ in t['cells']}
            kw = dict(fill_fn=lambda r, c, v: rgb(cm_[(r, c)][0]) if (r, c) in cm_ and cm_[(r, c)][0] else None, color_fn=lambda r, c, v: rgb(cm_[(r, c)][1]) if (r, c) in cm_ and cm_[(r, c)][1] else None)
        deck.table(s, box, t['head'], t['rows'], t['widths'], deck.BLUE_DARK, font=font, **kw); y += 0.047 * (len(t['rows']) + 1) * (1.2 if t.get('excel') else 1) + 0.02
    if spec.get('key'):        # colour key under the chart: [(text, hex), ...]
        kb = s.shapes.add_textbox(Emu(int(W * 0.04)), Emu(int(H * (y - 0.01))), Emu(int(W * 0.92)), Emu(int(H * 0.04))); pk = kb.text_frame.paragraphs[0]
        for txt_, col_ in spec['key']:
            r_ = pk.add_run(); r_.text = '■ '; r_.font.size = Pt(12); r_.font.color.rgb = rgb(col_); r2_ = pk.add_run(); r2_.text = txt_ + '     '; r2_.font.size = Pt(11); r2_.font.name = 'Calibri'; r2_.font.color.rgb = RGBColor(0x26, 0x26, 0x26)
        y += 0.045
    if spec.get('act'):        # corrective-action box like the dashboard's (pale red, red left edge)
        from pptx.enum.shapes import MSO_SHAPE
        ab = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(int(W * 0.04)), Emu(int(H * y)), Emu(int(W * 0.92)), Emu(int(H * 0.06))); ab.fill.solid(); ab.fill.fore_color.rgb = rgb('FFF3F3'); ab.line.fill.background(); ab.shadow.inherit = False
        eb = s.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(int(W * 0.04)), Emu(int(H * y)), Emu(int(W * 0.005)), Emu(int(H * 0.06))); eb.fill.solid(); eb.fill.fore_color.rgb = rgb('D7263D'); eb.line.fill.background(); eb.shadow.inherit = False
        tf_ = ab.text_frame; tf_.word_wrap = True; tf_.margin_left = Emu(int(W * 0.015)); tf_.vertical_anchor = MSO_ANCHOR.MIDDLE; pa_ = tf_.paragraphs[0]; pa_.alignment = PP_ALIGN.LEFT
        r_ = pa_.add_run(); r_.text = 'Corrective action: '; r_.font.bold = True; r_.font.size = Pt(14); r_.font.name = 'Calibri'; r_.font.color.rgb = rgb('7A1F1F')
        r2_ = pa_.add_run(); r2_.text = spec['act']; r2_.font.size = Pt(14); r2_.font.name = 'Calibri'; r2_.font.color.rgb = rgb('7A1F1F')
        y += 0.075
    lines = [l for l in spec.get('lines') or [] if l]
    if lines:
        box = s.shapes.add_textbox(Emu(int(W * 0.04)), Emu(int(H * min(y, 0.86))), Emu(int(W * 0.92)), Emu(int(H * 0.1))); tf = box.text_frame; tf.word_wrap = True
        for i, l in enumerate(lines):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph(); r = p.add_run(); r.text = l; r.font.size = Pt(12); r.font.name = 'Calibri'; r.font.color.rgb = RGBColor(0x26, 0x26, 0x26)
    move_slide(prs, len(prs.slides) - 1, last + 1); prs.save(out)

def add_brood_slide(out, bd, lines, anchor='hapa exchange'):
    """Native slide: broodstock sex ratio (% of the 3:1 standard) and stocking density (% of target) by week, with the comment underneath."""
    from pptx.chart.data import CategoryChartData
    from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
    prs = Presentation(out)
    last = max((i for i, s in enumerate(prs.slides) if anchor in _texts(s).lower()), default=max(0, len(prs.slides) - 2))
    s = prs.slides.add_slide(prs.slides[last].slide_layout)
    title = 'Broodstock Stocking Density and Sex Ratio'
    if s.shapes.title is not None: s.shapes.title.text = title
    else:
        tb = s.shapes.add_textbox(Emu(int(prs.slide_width * 0.04)), Emu(int(prs.slide_height * 0.03)), Emu(int(prs.slide_width * 0.8)), Emu(int(prs.slide_height * 0.09)))
        r = tb.text_frame.paragraphs[0].add_run(); r.text = title; r.font.size = Pt(28); r.font.bold = True; r.font.color.rgb = RGBColor(0x0E, 0x81, 0x2E)
    for ph in list(s.placeholders):
        if ph.has_text_frame and not ph.text_frame.text.strip() and ph != s.shapes.title and ph.placeholder_format.idx not in (12, 13, 11, 10):
            ph._element.getparent().remove(ph._element)
    W, H = prs.slide_width, prs.slide_height; cats = [f'{w}' for w in bd['weeks']]
    def chart(x, name, vals, color, tname, ytitle):
        cd = CategoryChartData(); cd.categories = cats; cd.add_series(name, vals); cd.add_series(tname, [1.0] * len(cats))
        gf = s.shapes.add_chart(XL_CHART_TYPE.LINE_MARKERS, Emu(x), Emu(int(H * 0.15)), Emu(int(W * 0.45)), Emu(int(H * 0.50)), cd); ch = gf.chart
        ch.has_legend = True; ch.legend.position = XL_LEGEND_POSITION.BOTTOM; ch.legend.include_in_layout = False
        va = ch.value_axis; va.minimum_scale = 0; va.tick_labels.number_format = '0%'; va.tick_labels.number_format_is_linked = False; va.has_major_gridlines = True
        va.has_title = True; va.axis_title.text_frame.text = ytitle; ch.category_axis.has_title = True; ch.category_axis.axis_title.text_frame.text = 'Week'
        for se, col in zip(ch.plots[0].series, (color, RGBColor(0xC0, 0x39, 0x2B))):
            se.format.line.color.rgb = col; se.format.line.width = Pt(2.25); se.smooth = False
            se.marker.format.fill.solid(); se.marker.format.fill.fore_color.rgb = col
        ch.plots[0].series[1].marker.style = None
        ch.has_title = False
    sr = [None if v is None else v / 3.0 for v in bd['ratio']]; de = [None if v is None else v / bd['target_density'] for v in bd['density']]
    chart(int(W * 0.03), 'Sex ratio (% of 3:1)', sr, RGBColor(0x0E, 0x81, 0x2E), 'Standard (3:1 = 100%)', 'Sex ratio (% of standard)')
    chart(int(W * 0.52), 'Stocking density (% of target)', de, RGBColor(0xCB, 0x83, 0x06), f"Target ({bd['target_density']:g} kg/m2 = 100%)", 'Stocking density (% of target)')
    box = s.shapes.add_textbox(Emu(int(W * 0.04)), Emu(int(H * 0.69)), Emu(int(W * 0.92)), Emu(int(H * 0.2))); tf = box.text_frame; tf.word_wrap = True
    for i, l in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph(); r = p.add_run(); r.text = l; r.font.size = Pt(12); r.font.name = 'Calibri'; r.font.color.rgb = RGBColor(0x26, 0x26, 0x26)
    move_slide(prs, len(prs.slides) - 1, last + 1); prs.save(out)

def add_rope_slide(out, gn, gb, fails, lines, anchor='bottom rope'):
    """Native slide: bottom rope conformance (% hapas passed) as two lines (Nursery, Broodstock), and which pond-hapa failed which audit metric."""
    from pptx.chart.data import CategoryChartData
    from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION
    from . import deck
    prs = Presentation(out)
    idx = [i for i, s in enumerate(prs.slides) if anchor in _texts(s).lower()]; last = max(idx) if idx else len(prs.slides) - 1
    s = prs.slides.add_slide(prs.slides[last].slide_layout); title = 'Bottom Rope Conformance and Failure Analysis'
    if s.shapes.title is not None: s.shapes.title.text = title
    else:
        tb = s.shapes.add_textbox(Emu(int(prs.slide_width * 0.04)), Emu(int(prs.slide_height * 0.03)), Emu(int(prs.slide_width * 0.8)), Emu(int(prs.slide_height * 0.09)))
        r = tb.text_frame.paragraphs[0].add_run(); r.text = title; r.font.size = Pt(28); r.font.bold = True; r.font.color.rgb = RGBColor(0x0E, 0x81, 0x2E)
    for ph in list(s.placeholders):
        if ph.has_text_frame and not ph.text_frame.text.strip() and ph != s.shapes.title and ph.placeholder_format.idx not in (12, 13, 11, 10):
            ph._element.getparent().remove(ph._element)
    W, H = prs.slide_width, prs.slide_height
    weeks = sorted(set(gn.index) | set(gb.index)); cd = CategoryChartData(); cd.categories = [f'{w}' for w in weeks]
    for nm, g in (('Nursery', gn), ('Broodstock', gb)): cd.add_series(nm, [None if w not in g.index else float(1 - g.loc[w, 'nc_pct']) for w in weeks])
    ch = s.shapes.add_chart(XL_CHART_TYPE.LINE_MARKERS, Emu(int(W * 0.03)), Emu(int(H * 0.15)), Emu(int(W * 0.45)), Emu(int(H * 0.52)), cd).chart
    ch.has_legend = True; ch.legend.position = XL_LEGEND_POSITION.BOTTOM; ch.legend.include_in_layout = False; ch.has_title = False
    va = ch.value_axis; va.minimum_scale = 0; va.maximum_scale = 1; va.tick_labels.number_format = '0%'; va.tick_labels.number_format_is_linked = False
    va.has_title = True; va.axis_title.text_frame.text = 'Hapas conforming (%)'; ch.category_axis.has_title = True; ch.category_axis.axis_title.text_frame.text = 'Week'
    for se, col in zip(ch.plots[0].series, (RGBColor(0xCB, 0x83, 0x06), RGBColor(0x0E, 0x81, 0x2E))):
        se.format.line.color.rgb = col; se.format.line.width = Pt(2.25); se.smooth = False; se.marker.format.fill.solid(); se.marker.format.fill.fore_color.rgb = col
    rows = [[u, p, h, m] for u, lst in fails for p, h, m in lst[:7]]
    more = sum(max(0, len(lst) - 7) for u, lst in fails)
    anchor_box = type('A', (), dict(left=Emu(int(W * 0.50)), top=Emu(int(H * 0.15)), width=Emu(int(W * 0.47))))()
    if rows: deck.table(s, anchor_box, ['Unit', 'Pond', 'Hapa', 'Failed audit metrics (ropes)'], rows, [16, 12, 10, 62], deck.BLUE_DARK, font=9)
    box = s.shapes.add_textbox(Emu(int(W * 0.04)), Emu(int(H * 0.70)), Emu(int(W * 0.92)), Emu(int(H * 0.2))); tf = box.text_frame; tf.word_wrap = True
    for i, l in enumerate(lines + ([f'(+{more} more failed hapas not shown)'] if more else [])):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph(); r = p.add_run(); r.text = l; r.font.size = Pt(12); r.font.name = 'Calibri'; r.font.color.rgb = RGBColor(0x26, 0x26, 0x26)
    move_slide(prs, len(prs.slides) - 1, last + 1); prs.save(out)

def no_red_bars(prs):
    """No bar/column series may be red: recolour any explicitly red series fill to teal."""
    from pptx.enum.dml import MSO_FILL
    from pptx.dml.color import RGBColor
    for s in prs.slides:
        for sh in s.shapes:
            if not sh.has_chart or not any(k in str(sh.chart.chart_type) for k in ('COLUMN', 'BAR')): continue
            for pl in sh.chart.plots:
                for se in pl.series:
                    try:
                        f = se.format.fill
                        if f.type == MSO_FILL.SOLID and f.fore_color.type == 1:
                            r, g, b = f.fore_color.rgb[0], f.fore_color.rgb[1], f.fore_color.rgb[2]
                            if r > 170 and g < 90 and b < 90: f.fore_color.rgb = RGBColor(0x14, 0xA3, 0xA3)
                    except Exception:
                        pass

def restyle_tables(prs):
    """Victory Farms Excel template look for every table: navy (002060) header with bold white text,
    no grid, total row with a thin top rule, numbers right-aligned, entered values blue (0000FF), calculated columns black."""
    import re
    from lxml import etree
    A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
    NAVY, WHITE, BLUE = RGBColor(0x00, 0x20, 0x60), RGBColor(0xFF, 0xFF, 0xFF), RGBColor(0x00, 0x00, 0xFF)
    num = re.compile(r'[\(\-–]?\s*[\d.,]+\s*(%|x)?\)?$'); date = re.compile(r'\d{1,2}/\d{1,2}/\d{2,4}$')
    calc = re.compile(r'%|score|total|average|avg|rate|compliance|survival|overall|rating|variance|diff', re.I)
    def line(tag, on):
        ln = etree.Element(f'{{{A}}}{tag}')
        if on:
            ln.set('w', '9525'); sf = etree.SubElement(ln, f'{{{A}}}solidFill'); etree.SubElement(sf, f'{{{A}}}srgbClr').set('val', '000000')
        else:
            ln.set('w', '0'); etree.SubElement(ln, f'{{{A}}}noFill')
        return ln
    def borders(cell, top, bottom):
        tcPr = cell._tc.get_or_add_tcPr()
        for t in ('lnL', 'lnR', 'lnT', 'lnB'):
            for e in tcPr.findall(f'{{{A}}}{t}'): tcPr.remove(e)
        for i, (t, on) in enumerate((('lnL', 0), ('lnR', 0), ('lnT', top), ('lnB', bottom))): tcPr.insert(i, line(t, on))
    for s in prs.slides:
        for sh in s.shapes:
            if not (getattr(sh, 'has_table', False) and sh.has_table): continue
            tbl = sh.table; nr = len(tbl.rows); sid = tbl._tbl.tblPr.find(f'{{{A}}}tableStyleId')
            if sid is not None: sid.text = '{2D5ABB26-0587-4C30-8999-92F81FD0307C}'      # No Style, No Grid
            heads = [tbl.cell(0, c).text for c in range(len(tbl.columns))]
            for c, h in enumerate(heads):
                ce = tbl.cell(0, c); ce.fill.solid(); ce.fill.fore_color.rgb = NAVY; borders(ce, False, False)       # template banner row: navy, bold white
                for p in ce.text_frame.paragraphs:
                    for r in p.runs: r.font.bold = True; r.font.color.rgb = RGBColor(0xFF, 0xFF, 0xFF)
            for r in range(1, nr):
                total = tbl.cell(r, 0).text.strip().lower() in ('total', 'overall')
                for c in range(len(tbl.columns)):
                    ce = tbl.cell(r, c); borders(ce, total, False); txt = ce.text.strip()
                    filled = ce.fill.type == 1 and ce.fill.fore_color.type == 1 and str(ce.fill.fore_color.rgb) not in ('DDEBF7', 'FFFFFF')
                    for p in ce.text_frame.paragraphs:
                        if num.match(txt): p.alignment = PP_ALIGN.RIGHT
                        for run in p.runs:
                            if total: run.font.bold = False; run.font.color.rgb = RGBColor(0, 0, 0)
                            elif filled: pass
                            elif (num.match(txt) and not calc.search(heads[c])) or date.match(txt): run.font.color.rgb = BLUE
                            else: run.font.color.rgb = RGBColor(0, 0, 0)
                    if total and not filled: ce.fill.background()

def _drop(prs, idx):
    lst = prs.slides._sldIdLst; sid = list(lst)[idx]; prs.part.drop_rel(sid.rId); lst.remove(sid)

RECENT_WEEKS = 6
def recent_weeks(prs):
    """Charts whose x axis is the week show only the latest 6 weeks (neat, readable), and the axis reads 'Week', never 'Week'.
    Month reports are left alone (their axis is months)."""
    from . import period as _P
    import re
    from pptx.chart.data import CategoryChartData
    C = '{http://schemas.openxmlformats.org/drawingml/2006/chart}'
    def charts(shapes):
        for sh in shapes:
            if sh.shape_type == 6: yield from charts(sh.shapes)
            elif getattr(sh, 'has_chart', False) and sh.has_chart: yield sh.chart
    for sl in prs.slides:
        for ch in charts(sl.shapes):
            try:
                ca = ch.category_axis
                if not (ca.has_title and 'week' in ca.axis_title.text_frame.text.lower()): continue
                if not _P.MODE['month']:
                    for p_ in ca.axis_title.text_frame.paragraphs:
                        for r in p_.runs: r.text = re.sub(r'(?i)iso\s*week', 'Week', r.text)
                    cats = [str(c) for c in ch.plots[0].categories]
                    if len(cats) <= RECENT_WEEKS or not all(re.fullmatch(r'W?\s?\d{1,2}(\.0)?', c.strip()) for c in cats): continue
                    cut = len(cats) - RECENT_WEEKS
                    try:
                        fmt = 'General'
                        for fc in ch._chartSpace.iter(C + 'formatCode'): fmt = fc.text or 'General'; break
                        cd = CategoryChartData(number_format=fmt); cd.categories = cats[cut:]
                        for pl in ch.plots:
                            for se in pl.series: cd.add_series(se.name, list(se.values)[cut:])
                        ch.replace_data(cd)
                    except Exception:      # fall back to trimming the stored points directly
                        for ser in ch._chartSpace.iter(C + 'ser'):
                            for tag in ('cat', 'val'):
                                for node in ser.findall(C + tag):
                                    for cache in [x for x in node.iter() if x.tag in (C + 'strCache', C + 'numCache')]:
                                        for pt in cache.findall(C + 'pt'):
                                            i = int(pt.get('idx'))
                                            if i < cut: cache.remove(pt)
                                            else: pt.set('idx', str(i - cut))
                                        pc = cache.find(C + 'ptCount')
                                        if pc is not None: pc.set('val', str(RECENT_WEEKS))
            except Exception:
                pass

def finish(out, week, images, exclude):
    prs = Presentation(out); by = {}
    for im in images: by.setdefault((im['section_key'], im['kind']), []).append(im)
    for key in SLIDE_KEY:                                   # analysed graph replaces the native chart
        for im in by.get((key, 'analysed_graph'), []):
            _, s = find_slide(prs, key)
            if s is not None: replace_chart_with_picture(s, im['path'], SLIDE_KEY[key][1])
    for key, title, anchor in (('flip_photos', 'Images of Flipped Ponds Progress', ('flipping', 'hapa_exchange', 'bottom_rope')), ('bio_photos', 'Biosecurity Images', ('ras_water', 'biosecurity', 'workstation'))):
        try:
            ph = sorted(by.get((key, 'photo'), []), key=lambda x: x['slot'])
            ti = next((i for i, s in enumerate(prs.slides) if _texts(s).strip().lower().startswith(title.lower())), None)   # the template's own picture slide holds last week's photos
            pos = ti
            if pos is None:                                                    # place after the first anchor slide that exists; never skip the photos silently
                for a in anchor:
                    ai = find_slide(prs, a)[0]
                    if ai is not None: pos = ai + 1; break
                if pos is None and ph: pos = len(prs.slides)
            if pos is not None and ph and key not in exclude:
                chunks = [ph[k:k + GRID_MAX] for k in range(0, len(ph), GRID_MAX)]   # every photo of the section is gridded on the slide (up to 12 per slide, then a continuation slide)
                for n, c in enumerate(chunks):
                    photo_slide(prs, pos - 1 + n, title if n == 0 else f'{title} ({n + 1})', [(p['path'], p.get('caption') or '') for p in c], pos if ti is not None else pos - 1)
                if ti is not None: _drop(prs, ti + len(chunks))
            elif ti is not None: _drop(prs, ti)                              # no photos for this week: never show last week's pictures
        except Exception as e:
            from .pipeline import warn; warn('Picture grid ' + title, e)
    try: drop_excluded(prs, exclude)                       # unselected sections lose every slide they own
    except Exception as e:
        from .pipeline import warn; warn('Excluded slides', e)
    from .pipeline import warn      # cosmetic passes must never stop the report from being produced
    for name, fn in (('Table styling', restyle_tables), ('Logos', add_table_logos), ('Chart colours', no_red_bars), ('Recent weeks on charts', recent_weeks)):
        try: fn(prs)
        except Exception as e: warn(name, e)
    try: from . import deck as _deck; _deck.apply_typography(prs); _deck.apply_dashboard_look(prs)
    except Exception as e: warn('Typography', e)
    prs.save(out)
