#!/usr/bin/env python3
"""BP Master report service. POST /report {year, week} with the signed-in user's Supabase JWT.
The JWT is forwarded to Supabase, so row level security and MFA (aal2) apply exactly as in the app.
Only an administrator can export, and only an APPROVED report.  Env: SUPABASE_URL SUPABASE_ANON_KEY ALLOWED_ORIGIN TEMPLATE PORT
Local test mode (no auth, no Supabase):  python server.py --local ../web/demo-data.json"""
import json, os, sys, shutil, tempfile, urllib.request, urllib.error, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, os.path.dirname(__file__))
from bpm import pipeline

HERE = os.path.dirname(os.path.abspath(__file__))
REG = json.load(open(os.path.join(HERE, '..', 'web', 'modules.json')))
STAGE_DEFS = next(m for m in REG['modules'] if m['key'] == 'pond_flips')['stages']
NEED = ['sr_efficiency', 'sex_reversal_feed', 'hapa_wash_dispatch', 'hapa_stocked', 'workstation_audits', 'bottom_rope_audits', 'day3_recounts', 'biosecurity_audits', 'parasitology_samples', 'ras_water_volume', 'ras_parasite_prevalence', 'stocking_audits',
        'fry_transfers', 'egg_separation_ratings', 'egg_volumetric_jars', 'pond_flips', 'hapa_exchanges', 'pond_prep_scoring', 'broodstock_density', 'dirty_hapas']
SB, KEY = os.environ.get('SUPABASE_URL', '').rstrip('/'), os.environ.get('SUPABASE_ANON_KEY', '')
ORIGIN = os.environ.get('ALLOWED_ORIGIN', '')
TEMPLATE = os.environ.get('TEMPLATE', os.path.join(HERE, '..', 'templates', 'VF_BP_Weekly_Template.pptx'))
LOCAL = None
MAX_BODY = 4096

def sb(path, token, method='GET', raw=False, headers=None):
    req = urllib.request.Request(SB + path, method=method, headers={'apikey': KEY, 'Authorization': 'Bearer ' + token, **(headers or {})})
    with urllib.request.urlopen(req, timeout=60) as r:
        b = r.read(); return b if raw else json.loads(b or 'null')

import threading, gc
BUILD_LOCK = threading.Lock()      # one deck at a time: parallel builds (impatient re-clicks) are what exhausted the 512 MB instance

def shrink(path, edge=1600):
    """Phone photos are 4-12 MB each; a deck with 40 of them blew the memory limit. Cap the long edge so the slide still looks sharp (cells are about 5 in wide)."""
    try:
        from PIL import Image, ImageOps
        ext = os.path.splitext(path)[1].lower()
        with Image.open(path) as im:
            if ext in ('.jpg', '.jpeg'): im.draft('RGB', (edge, edge))    # JPEG decodes at reduced size: low memory
            im = ImageOps.exif_transpose(im)
            if max(im.size) <= edge and os.path.getsize(path) < 1_500_000: return path
            im.thumbnail((edge, edge))
            if ext in ('.jpg', '.jpeg'): im.convert('RGB').save(path, 'JPEG', quality=82, optimize=True)
            else: im.save(path)
    except Exception as e: print('shrink failed', path, repr(e), file=sys.stderr)
    return path

def load_table(t, token, year):
    out, f = [], 0
    while True:
        part = sb(f'/rest/v1/bpm_{t}?select=*&iso_year=eq.{year}', token, headers={'Range-Unit': 'items', 'Range': f'{f}-{f + 999}'})
        out += part; f += 1000
        if len(part) < 1000: return out

class H(BaseHTTPRequestHandler):
    def _cors(self):
        # ALLOWED_ORIGIN may list several addresses separated by commas (e.g. the workers.dev address and a custom domain)
        o = self.headers.get('Origin', ''); allowed = [x.strip().rstrip('/') for x in ORIGIN.split(',') if x.strip()]
        if allowed: self.send_header('Access-Control-Allow-Origin', o if o.rstrip('/') in allowed else allowed[0]); self.send_header('Vary', 'Origin')
        self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type'); self.send_header('Access-Control-Allow-Methods', 'POST, OPTIONS')
    def _err(self, code, msg):
        b = json.dumps({'error': msg}).encode(); self.send_response(code); self._cors(); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self): self.send_response(204); self._cors(); self.end_headers()
    def do_GET(self):
        b = b'ok'; self.send_response(200); self._cors(); self.send_header('Content-Length', '2'); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        with BUILD_LOCK:          # queue builds instead of running them in parallel
            try: self._post()
            finally: gc.collect()
    def _monthly(self, body):
        """Monthly deck: the same Victory Farms weekly template and slides, calculated per month (iso_week = month number)."""
        try: year, month = int(body['year']), int(body['month'])
        except (KeyError, TypeError, ValueError): return self._err(400, 'year and month are required')
        if not (2020 <= year <= 2100 and 1 <= month <= 12): return self._err(400, 'bad month')
        import datetime as _dt
        tmp = tempfile.mkdtemp(prefix='bpm_'); out = os.path.join(tmp, 'monthly.pptx'); src = None
        a = _dt.date(year, month, 1); b = _dt.date(year + (month == 12), month % 12 + 1, 1); dfield = {m['key']: m.get('dateField') for m in REG['modules']}
        if LOCAL is not None: T = LOCAL
        else:
            tok = (self.headers.get('Authorization') or '')[7:]
            if not tok: return self._err(401, 'sign in required')
            try: me = sb('/auth/v1/user', tok)
            except urllib.error.HTTPError: return self._err(401, 'invalid or expired session')
            prof = sb(f"/rest/v1/bpm_profiles?id=eq.{me['id']}&select=role,active", tok)
            if not prof or not prof[0]['active'] or prof[0]['role'] != 'admin': return self._err(403, 'administrator only')
            T = {}
            for t in NEED:       # the year so far, by each record's own date (the charts run across the months)
                f, rows = dfield.get(t), []
                while True:
                    part = sb(f'/rest/v1/bpm_{t}?select=*&{f}=gte.{year}-01-01&{f}=lt.{b}', tok, headers={'Range-Unit': 'items', 'Range': f'{len(rows)}-{len(rows) + 999}'})
                    rows += part
                    if len(part) < 1000: break
                T[t] = rows
            def get(q):
                try: return sb(q, tok)
                except Exception as e: print('photo query failed', repr(e), file=sys.stderr); return []
            def fetch(bucket, path):
                try:
                    p = os.path.join(tmp, 'auto_' + str(abs(hash(bucket + path))) + os.path.splitext(path)[1])
                    open(p, 'wb').write(sb(f'/storage/v1/object/authenticated/{bucket}/' + urllib.parse.quote(path), tok, raw=True)); return shrink(p)
                except Exception as e: print('photo download failed', repr(e), file=sys.stderr); return None
            last = b - _dt.timedelta(days=1)
            src = dict(bio=get(f'/rest/v1/bio_photos?select=id,log_date,location,item,file_path&log_date=gte.{a}&log_date=lte.{last}&order=log_date.desc,id.desc'),
                       hygiene=get(f'/rest/v1/bpm_hygiene_photos?select=area,item,status,photo_date,storage_path&photo_date=gte.{a}&photo_date=lte.{last}&order=photo_date.asc,created_at.asc&limit=24'),
                       pond=get('/rest/v1/bpm_pond_photos?select=pond,stage,photo_date,storage_path&order=photo_date.desc,created_at.desc&limit=500'), fetch=fetch)
        pipeline.build_week(T, year, month, out, TEMPLATE, STAGE_DEFS, {}, [], [], photo_src=src, stat_specs=[], month=True)
        data = open(out, 'rb').read(); shutil.rmtree(tmp, ignore_errors=True)
        self.send_response(200); self._cors(); self.send_header('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'); self.send_header('Content-Length', str(len(data))); self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Report-Warnings', ' | '.join(pipeline.WARNINGS).encode('ascii', 'replace').decode()[:900]); self.send_header('Access-Control-Expose-Headers', 'X-Report-Warnings'); self.end_headers(); self.wfile.write(data)
    def _post(self):
        try:
            n = int(self.headers.get('Content-Length', 0))
            if n > MAX_BODY: return self._err(413, 'too large')
            body = json.loads(self.rfile.read(n) or '{}')
            if 'month' in body: return self._monthly(body)
            try: year, week = int(body['year']), int(body['week'])
            except (KeyError, TypeError, ValueError): return self._err(400, 'year and week are required')
            if not (2020 <= year <= 2100 and 1 <= week <= 53): return self._err(400, 'bad week')
            tmp = tempfile.mkdtemp(prefix='bpm_'); out = os.path.join(tmp, f'VF_BP_Week_{week}.pptx'); images, overrides, exclude, stat_specs = [], {}, [], []
            if LOCAL is not None:
                T = LOCAL
            else:
                tok = (self.headers.get('Authorization') or '')[7:]
                if not tok: return self._err(401, 'sign in required')
                try: me = sb('/auth/v1/user', tok)
                except urllib.error.HTTPError: return self._err(401, 'invalid or expired session')
                prof = sb(f"/rest/v1/bpm_profiles?id=eq.{me['id']}&select=role,active", tok)
                if not prof or not prof[0]['active'] or prof[0]['role'] != 'admin': return self._err(403, 'administrator only')
                rep = sb(f'/rest/v1/bpm_reports?iso_year=eq.{year}&iso_week=eq.{week}&select=id,status', tok)
                if not rep: return self._err(404, 'no report for that week')
                if rep[0]['status'] not in ('approved', 'exported'): return self._err(409, 'report is not approved')
                T = {t: load_table(t, tok, year) for t in NEED}
                for s in sb(f"/rest/v1/bpm_report_sections?report_id=eq.{rep[0]['id']}&select=section_key,comment,include,payload", tok):
                    if str(s['section_key']).startswith('stat_'):      # analyses ticked on the Statistics tab: one extra slide each
                        if s['include'] is not False and isinstance(s.get('payload'), dict):
                            sp = dict(s['payload'])
                            if s.get('comment'): sp['lines'] = [l.strip() for l in s['comment'].split('\n') if l.strip()] + [l for l in sp.get('lines', []) if str(l).startswith('Results:')]
                            stat_specs.append(sp)
                        continue
                    if s['include'] is False: exclude.append(s['section_key'])
                    elif s['comment']: overrides[s['section_key']] = s['comment']
                for im in sb(f"/rest/v1/bpm_report_images?report_id=eq.{rep[0]['id']}&select=section_key,slot,kind,storage_path,caption", tok):
                    p = os.path.join(tmp, f"img_{im['section_key']}_{im['slot']}_{im['kind']}" + os.path.splitext(im['storage_path'])[1])
                    open(p, 'wb').write(sb('/storage/v1/object/authenticated/bpm-report-images/' + urllib.parse.quote(im['storage_path']), tok, raw=True)); shrink(p); images.append({**im, 'path': p})
            src = None
            if LOCAL is None:       # picture grids fill themselves from the Biosecurity dashboard's photos and the pond photos
                import datetime as _dt
                mon = _dt.date.fromisocalendar(year, week, 1); sun = mon + _dt.timedelta(days=6)
                def get(q):
                    try: return sb(q, tok)
                    except Exception as e: print('photo query failed', repr(e), file=sys.stderr); return []
                def fetch(bucket, path):
                    try:
                        p = os.path.join(tmp, 'auto_' + str(abs(hash(bucket + path))) + os.path.splitext(path)[1])
                        open(p, 'wb').write(sb(f'/storage/v1/object/authenticated/{bucket}/' + urllib.parse.quote(path), tok, raw=True)); return shrink(p)
                    except Exception as e: print('photo download failed', repr(e), file=sys.stderr); return None
                src = dict(bio=get(f'/rest/v1/bio_photos?select=id,log_date,location,item,file_path&log_date=gte.{mon}&log_date=lte.{sun}&order=log_date.desc,id.desc'),
                           hygiene=get(f'/rest/v1/bpm_hygiene_photos?select=area,item,status,photo_date,storage_path&photo_date=gte.{mon}&photo_date=lte.{sun}&order=photo_date.asc,created_at.asc'),
                           pond=get('/rest/v1/bpm_pond_photos?select=pond,stage,photo_date,storage_path&order=photo_date.desc,created_at.desc&limit=500'), fetch=fetch)
            pipeline.build_week(T, year, week, out, TEMPLATE, STAGE_DEFS, overrides, images, exclude, photo_src=src, stat_specs=stat_specs)
            data = open(out, 'rb').read(); shutil.rmtree(tmp, ignore_errors=True); self.send_response(200); self._cors()
            self.send_header('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'); self.send_header('Content-Length', str(len(data))); self.send_header('Cache-Control', 'no-store'); self.send_header('X-Report-Warnings', ' | '.join(pipeline.WARNINGS).encode('ascii', 'replace').decode()[:900]); self.send_header('Access-Control-Expose-Headers', 'X-Report-Warnings'); self.end_headers(); self.wfile.write(data)
        except json.JSONDecodeError: self._err(400, 'bad request')
        except Exception as e:      # a build problem is a server error, never "bad request": log the full traceback and say what failed
            import traceback; traceback.print_exc(file=sys.stderr); self._err(500, f'report build failed: {type(e).__name__}: {e}'[:300])

if __name__ == '__main__':
    if '--local' in sys.argv:
        LOCAL = json.load(open(sys.argv[sys.argv.index('--local') + 1]))
    elif not (SB and KEY): sys.exit('Set SUPABASE_URL and SUPABASE_ANON_KEY')
    ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', 8787))), H).serve_forever()
