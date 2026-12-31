#!/usr/bin/env python3
"""BP Master report service. POST /report {year, week} with the signed-in user's Supabase JWT.
The JWT is forwarded to Supabase, so row level security and MFA (aal2) apply exactly as in the app.
Only an administrator can export, and only an APPROVED report.  Env: SUPABASE_URL SUPABASE_ANON_KEY ALLOWED_ORIGIN TEMPLATE PORT
Local test mode (no auth, no Supabase):  python server.py --local ../web/demo-data.json"""
import re, json, os, sys, shutil, tempfile, urllib.request, urllib.error, urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
sys.path.insert(0, os.path.dirname(__file__))
from bpm import pipeline, pqc
import video as vid
import time, uuid, base64

HERE = os.path.dirname(os.path.abspath(__file__))
REG = json.load(open(os.path.join(HERE, '..', 'web', 'modules.json')))
STAGE_DEFS = next(m for m in REG['modules'] if m['key'] == 'pond_flips')['stages']
NEED = ['sr_efficiency', 'sex_reversal_feed', 'hapa_wash_dispatch', 'hapa_stocked', 'workstation_audits', 'bottom_rope_audits', 'day3_recounts', 'biosecurity_audits', 'parasitology_samples', 'ras_water_volume', 'ras_parasite_prevalence', 'stocking_audits',
        'fry_transfers', 'egg_separation_ratings', 'egg_volumetric_jars', 'pond_flips', 'hapa_exchanges', 'pond_prep_scoring', 'broodstock_density', 'dirty_hapas', 'pond_depth']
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


LEDGER_LOCK = threading.Lock()
def admin_token(h):
    """Validate the caller's Supabase JWT and require an active administrator. Returns the token, or None after sending the error."""
    tok = (h.headers.get('Authorization') or '')[7:]
    if not tok: h._err(401, 'sign in required'); return None
    try: me = sb('/auth/v1/user', tok)
    except urllib.error.HTTPError: h._err(401, 'invalid or expired session'); return None
    prof = sb(f"/rest/v1/bpm_profiles?id=eq.{me['id']}&select=role,active", tok)
    if not prof or not prof[0]['active'] or prof[0]['role'] != 'admin': h._err(403, 'administrator only'); return None
    h.uid = me['id']; return tok
def ledger_rows(tok):
    out = []
    while True:
        part = sb(f'/rest/v1/bpm_pqc_ledger?select=*&order=seq.asc', tok, headers={'Range-Unit': 'items', 'Range': f'{len(out)}-{len(out) + 999}'})
        out += part
        if len(part) < 1000: return out
def ledger_append(tok, kind, ref, subject):
    """Add one ML-DSA-65 signed entry chained to the previous one. Serialised so two actions cannot claim the same position."""
    import datetime as _dt
    with LEDGER_LOCK:
        last = sb('/rest/v1/bpm_pqc_ledger?select=seq,entry_hash&order=seq.desc&limit=1', tok)
        seq, prev = (last[0]['seq'] + 1, last[0]['entry_hash']) if last else (1, pqc.GENESIS)
        e = pqc.make_entry(seq, kind, ref, subject, prev, _dt.datetime.now(_dt.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ'))
        req = urllib.request.Request(SB + '/rest/v1/bpm_pqc_ledger', method='POST', data=json.dumps(e).encode(), headers={'apikey': KEY, 'Authorization': 'Bearer ' + tok, 'Content-Type': 'application/json', 'Prefer': 'return=minimal'})
        urllib.request.urlopen(req, timeout=60).read(); return e

# ---- narration (text to speech) and MP4 videos: any signed-in active user; these run outside the one-deck-at-a-time lock
_AUTH = {}
def user_token(h):
    """Validate the caller's Supabase JWT and require an active user. Returns (token, user) or None after sending the error."""
    tok = (h.headers.get('Authorization') or '')[7:]
    if not tok: h._err(401, 'sign in required'); return None
    hit = _AUTH.get(tok)
    if hit and time.time() - hit[0] < 120: return tok, hit[1]
    try:
        me = sb('/auth/v1/user', tok); prof = sb(f"/rest/v1/bpm_profiles?id=eq.{me['id']}&select=role,active", tok)
    except urllib.error.HTTPError: h._err(401, 'invalid or expired session'); return None
    if not prof or not prof[0]['active']: h._err(403, 'account not active'); return None
    me['role'] = prof[0]['role']
    if len(_AUTH) > 200: _AUTH.clear()
    _AUTH[tok] = (time.time(), me); return tok, me
JOBS = {}; VIDEO_LOCK = threading.Lock()
def video_job(jid, tok, me, spec):
    j = JOBS[jid]
    with VIDEO_LOCK:          # one video at a time: encoding is heavy on a small instance
        out = os.path.join(tempfile.gettempdir(), f'bpm_{jid}.mp4')
        try:
            j.update(state='running', message='Starting')
            def prog(i, n, msg): j.update(done=i, total=n, message=msg)
            info = vid.make_video(spec['slides'], out, spec.get('voice'), spec.get('rate', 1.0), prog)
            j.update(message='Saving the video')
            path = spec['path']
            if LOCAL is None:
                size = os.path.getsize(out)
                with open(out, 'rb') as f:
                    req = urllib.request.Request(SB + '/storage/v1/object/bpm-report-videos/' + urllib.parse.quote(path), method='POST', data=f, headers={'apikey': KEY, 'Authorization': 'Bearer ' + tok, 'Content-Type': 'video/mp4', 'Content-Length': str(size), 'x-upsert': 'true'})
                    try: urllib.request.urlopen(req, timeout=300).read()
                    except urllib.error.HTTPError as e: raise RuntimeError(f'the video was made but could not be saved ({e.code}): ' + e.read().decode('utf8', 'replace')[:200])
            j.update(state='done', message='Ready', path=path, **info)
        except Exception as e:
            import traceback; traceback.print_exc(file=sys.stderr); j.update(state='error', message=f'{type(e).__name__}: {e}'[:300])
        finally:
            try: os.remove(out)
            except OSError: pass

# ---- rate limiting: stops a flood of requests (each one costs a call to the database to check the sign-in)
_RATE = {}; _RATE_LOCK = threading.Lock()
def rate_ok(h, kind, limit, window=60):
    """Sliding window per client address. The rightmost X-Forwarded-For entry is the one Render's proxy added, so a caller cannot fake it."""
    xf = (h.headers.get('X-Forwarded-For') or '').split(',')
    ip = (xf[-1].strip() if xf and xf[-1].strip() else h.client_address[0]); now = time.time(); key = (ip, kind)
    with _RATE_LOCK:
        if len(_RATE) > 5000: _RATE.clear()
        hits = [t for t in _RATE.get(key, []) if now - t < window]
        if len(hits) >= limit: _RATE[key] = hits; return False
        hits.append(now); _RATE[key] = hits; return True
def body_len(h, cap):
    """Content-Length as a safe integer: rejects missing, negative, malformed or oversize bodies (a negative length would make the read wait for the connection to close)."""
    try: n = int(h.headers.get('Content-Length', 0))
    except ValueError: h._err(400, 'bad request'); return None
    if n < 0: h._err(400, 'bad request'); return None
    if n > cap: h._err(413, 'too large'); return None
    return n

class H(BaseHTTPRequestHandler):
    def _cors(self):
        # ALLOWED_ORIGIN may list several addresses separated by commas (e.g. the workers.dev address and a custom domain)
        o = self.headers.get('Origin', ''); allowed = [x.strip().rstrip('/') for x in ORIGIN.split(',') if x.strip()]
        if allowed: self.send_header('Access-Control-Allow-Origin', o if o.rstrip('/') in allowed else allowed[0]); self.send_header('Vary', 'Origin')
        self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type'); self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
    def _err(self, code, msg):
        b = json.dumps({'error': msg}).encode(); self.send_response(code); self._cors(); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)
    def do_OPTIONS(self): self.send_response(204); self._cors(); self.end_headers()
    def do_GET(self):
        if not rate_ok(self, 'get', 240): return self._err(429, 'too many requests, wait a minute')
        if self.path.split('?')[0] == '/video/status':
            u = user_token(self) if LOCAL is None else (None, {'id': 'local'})
            if not u: return
            jid = urllib.parse.parse_qs(urllib.parse.urlparse(self.path).query).get('id', [''])[0]; j = JOBS.get(jid)
            if not j or j.get('uid') != u[1]['id']: return self._err(404, 'unknown video job (the service may have restarted)')
            return self._json({k: v for k, v in j.items() if k != 'uid'})
        if self.path.split('?')[0] == '/pqc/keys':
            b = json.dumps(pqc.public_info()).encode(); self.send_response(200); self._cors(); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.end_headers(); return self.wfile.write(b)
        b = b'ok'; self.send_response(200); self._cors(); self.send_header('Content-Length', '2'); self.end_headers(); self.wfile.write(b)
    def _ai_comment(self):
        """Rewrite a report comment with an NVIDIA NIM language model.  Needs NVIDIA_API_KEY (Render env); NVIDIA_MODEL optional.
        The model only sees the section title, the auto-drafted comment and the numbers the page sends - never keys or other tables."""
        key = os.environ.get('NVIDIA_API_KEY')
        if not key: return self._err(503, 'AI is not switched on: add NVIDIA_API_KEY to the report service on Render')
        n = body_len(self, 20000)
        if n is None: return
        u = user_token(self) if LOCAL is None else (None, {'id': 'local'})
        if not u: return
        try: b = json.loads(self.rfile.read(n) or '{}')
        except ValueError: return self._err(400, 'bad request')
        title, text, facts = str(b.get('title', ''))[:120], str(b.get('text', ''))[:3000], str(b.get('facts', ''))[:6000]
        if not text.strip(): return self._err(400, 'nothing to improve')
        sysmsg = ('You edit weekly hatchery report comments for Victory Farms (tilapia hatchery, Kenya). Rewrite the draft as 2 to 5 short bullet lines, plain English, '
                  'one idea per line. Use ONLY facts and numbers present in the draft or the data given; never invent numbers, causes or actions. '
                  'Keep any line that says [Add comment] unchanged. Keep pond and week numbers exactly. Output the bullets only, one per line, no markdown symbols.')
        req = urllib.request.Request('https://integrate.api.nvidia.com/v1/chat/completions', method='POST', headers={'Authorization': 'Bearer ' + key, 'Content-Type': 'application/json'},
            data=json.dumps({'model': os.environ.get('NVIDIA_MODEL', 'meta/llama-3.3-70b-instruct'), 'temperature': 0.2, 'max_tokens': 500,
                             'messages': [{'role': 'system', 'content': sysmsg}, {'role': 'user', 'content': f'Section: {title}\n\nDraft comment:\n{text}\n\nData:\n{facts}'}]}).encode())
        try:
            with urllib.request.urlopen(req, timeout=40) as r: out = json.loads(r.read())['choices'][0]['message']['content'].strip()
        except Exception as e: return self._err(502, f'AI service failed: {type(e).__name__}'[:200])
        return self._json({'text': out})
    def _speak(self):
        n = body_len(self, 20000)
        if n is None: return
        u = user_token(self) if LOCAL is None else (None, {'id': 'local'})
        if not u: return
        try: b = json.loads(self.rfile.read(n) or '{}'); path = vid.tts(b.get('text'), b.get('voice'), float(b.get('rate', 1)))
        except vid.Unavailable as e: return self._err(503, str(e))
        except ValueError as e: return self._err(400, str(e))
        except Exception as e: return self._err(500, f'speech failed: {type(e).__name__}: {e}'[:300])
        data = open(path, 'rb').read(); os.remove(path)
        self.send_response(200); self._cors(); self.send_header('Content-Type', 'audio/mpeg'); self.send_header('Content-Length', str(len(data))); self.send_header('Cache-Control', 'private, max-age=86400'); self.end_headers(); self.wfile.write(data)
    def _video_start(self):
        n = body_len(self, 45_000_000)
        if n is None: return
        u = user_token(self) if LOCAL is None else (None, {'id': 'local', 'role': 'admin'})
        if not u: return
        if u[1]['role'] not in ('admin', 'reviewer', 'auditor'): return self._err(403, 'your role cannot make videos')
        try:
            b = json.loads(self.rfile.read(n) or '{}'); y, w = int(b['year']), int(b['week'])
            if not (2020 <= y <= 2100 and 1 <= w <= 53) or not isinstance(b.get('slides'), list) or not 1 <= len(b['slides']) <= 60: return self._err(400, 'bad request')
            dec = lambda x: base64.b64decode(x.split(',', 1)[-1]) if x else None
            slides = []
            for s in b['slides']:
                vc = dec(s.get('audio')); slides.append({'base': dec(s['base']), 'full': dec(s.get('full')), 'lead': str(s.get('lead') or '')[:400], 'body': [str(x)[:500] for x in (s.get('body') or [])][:40], 'voice_comment': (vc, '.' + re.sub(r'\W', '', str(s.get('audio_ext') or 'webm'))[:5]) if vc else None})
        except (KeyError, TypeError, ValueError): return self._err(400, 'bad request')
        if any(JOBS[k]['state'] in ('queued', 'running') and JOBS[k].get('uid') == u[1]['id'] for k in JOBS): return self._err(409, 'a video is already being made; wait for it to finish')
        for k in [k for k, v in JOBS.items() if time.time() - v['at'] > 7200]: JOBS.pop(k, None)
        jid = uuid.uuid4().hex[:12]; JOBS[jid] = {'state': 'queued', 'message': 'Waiting', 'done': 0, 'total': len(slides), 'at': time.time(), 'uid': u[1]['id']}
        threading.Thread(target=video_job, args=(jid, u[0], u[1], {'slides': slides, 'voice': b.get('voice'), 'rate': float(b.get('rate', 1)), 'path': f'week-{y}-{w:02d}.mp4'}), daemon=True).start()
        return self._json({'id': jid})
    def do_POST(self):
        op = self.path.split('?')[0]
        if not rate_ok(self, 'post', 40): return self._err(429, 'too many requests, wait a minute')
        if op == '/ai/comment': return self._ai_comment()
        if op in ('/tts', '/video/start'):
            try: return self._speak() if op == '/tts' else self._video_start()
            except Exception as e: import traceback; traceback.print_exc(file=sys.stderr); return self._err(500, f'{type(e).__name__}: {e}'[:300])
        with BUILD_LOCK:          # queue builds instead of running them in parallel
            try: self._post()
            finally: gc.collect()
    def _monthly(self, body):
        """Monthly deck: the same Victory Farms weekly template and slides, calculated per month (iso_week = month number)."""
        quarter = 'quarter' in body; annual = bool(body.get('annual')) and not quarter
        try: year, month = int(body['year']), int(body['quarter'] if quarter else body['month'])
        except (KeyError, TypeError, ValueError): return self._err(400, 'year and month (or quarter) are required')
        if not (2020 <= year <= 2100 and 1 <= month <= (4 if quarter else 12)): return self._err(400, 'bad quarter' if quarter else 'bad month')
        import datetime as _dt
        tmp = tempfile.mkdtemp(prefix='bpm_'); out = os.path.join(tmp, 'monthly.pptx'); src = None
        m0 = 3 * month - 2 if quarter else month; m1 = m0 + (2 if quarter else 0)
        a = _dt.date(year, 1 if annual else m0, 1); b = _dt.date(year + (m1 == 12), m1 % 12 + 1, 1); dfield = {m['key']: m.get('dateField') for m in REG['modules']}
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
        pipeline.build_week(T, year, month, out, TEMPLATE, STAGE_DEFS, {}, [], [], photo_src=src, stat_specs=[], month=True, quarter=quarter, annual=annual)
        data = open(out, 'rb').read(); shutil.rmtree(tmp, ignore_errors=True)
        self.send_response(200); self._cors(); self.send_header('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'); self.send_header('Content-Length', str(len(data))); self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Report-Warnings', ' | '.join(pipeline.WARNINGS).encode('ascii', 'replace').decode()[:900]); self.send_header('Access-Control-Expose-Headers', 'X-Report-Warnings'); self.end_headers(); self.wfile.write(data)
    def _json(self, o, code=200):
        b = json.dumps(o).encode(); self.send_response(code); self._cors(); self.send_header('Content-Type', 'application/json'); self.send_header('Content-Length', str(len(b))); self.send_header('Cache-Control', 'no-store'); self.end_headers(); self.wfile.write(b)
    def _pqc(self, body):
        """/pqc/ledger (append), /pqc/verify, /pqc/seal, /pqc/open: administrator only, MFA and row level security still apply to every database call."""
        tok = admin_token(self)
        if not tok: return
        try:
            op = self.path.split('?')[0]
            if op == '/pqc/ledger':
                if body.get('kind') not in ('import', 'approval', 'export'): return self._err(400, 'bad kind')
                e = ledger_append(tok, body['kind'], body.get('ref', ''), body.get('subject') or {}); return self._json({'seq': e['seq'], 'entry_hash': e['entry_hash']})
            if op == '/pqc/verify':
                rows = ledger_rows(tok)
                for r in rows: r['seq'] = int(r['seq'])
                v = pqc.verify_chain(rows); v['total'] = len(rows); v['key_id'] = pqc.public_info().get('signature', {}).get('key_id'); return self._json(v)
            if op in ('/pqc/seal', '/pqc/open'):
                items, ctx = body.get('items'), str(body.get('ctx', ''))
                if not isinstance(items, list) or len(items) > 200 or not ctx: return self._err(400, 'items and ctx are required')
                f = (lambda t: t if (not t or pqc.is_sealed(t)) else pqc.seal(t, ctx)) if op == '/pqc/seal' else (lambda t: pqc.open_sealed(t, ctx) if pqc.is_sealed(t) else t)
                return self._json({'items': [f(t) for t in items]})
            return self._err(404, 'unknown')
        except pqc.NotConfigured as e: return self._err(503, str(e))
        except urllib.error.HTTPError as e: return self._err(502, f'database refused the ledger write ({e.code})')
        except ValueError as e: return self._err(400, str(e))
    def _post(self):
        try:
            n = body_len(self, MAX_BODY)
            if n is None: return
            body = json.loads(self.rfile.read(n) or '{}')
            if self.path.startswith('/pqc/'): return self._pqc(body)
            if 'month' in body or 'quarter' in body: return self._monthly(body)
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
                            if s.get('comment') and pqc.is_sealed(s['comment']): s['comment'] = pqc.open_sealed(s['comment'], 'report-comment')
                            if s.get('comment'): sp['lines'] = [l.strip() for l in s['comment'].split('\n') if l.strip()] + [l for l in sp.get('lines', []) if str(l).startswith('Results:')]
                            stat_specs.append(sp)
                        continue
                    if s['include'] is False: exclude.append(s['section_key'])
                    elif s['comment']: overrides[s['section_key']] = pqc.open_sealed(s['comment'], 'report-comment') if pqc.is_sealed(s['comment']) else s['comment']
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
            if LOCAL is None:      # every exported deck is fingerprinted and ML-DSA-65 signed into the ledger; if keys are not set yet the export still works
                try: e = ledger_append(tok, 'export', f'{year}-W{week:02d}', {'file': f'VF_BP_Week_{week}.pptx', 'sha256': pqc.sha256(data), 'bytes': len(data), 'by': me['id']}); self.send_header('X-PQC-Seq', str(e['seq'])); self.send_header('X-PQC-Hash', e['entry_hash'])
                except Exception as ex: print('ledger not written', repr(ex), file=sys.stderr)
            self.send_header('Access-Control-Expose-Headers', 'X-Report-Warnings, X-PQC-Seq, X-PQC-Hash')
            self.send_header('Content-Type', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'); self.send_header('Content-Length', str(len(data))); self.send_header('Cache-Control', 'no-store'); self.send_header('X-Report-Warnings', ' | '.join(pipeline.WARNINGS).encode('ascii', 'replace').decode()[:900]); self.end_headers(); self.wfile.write(data)
        except json.JSONDecodeError: self._err(400, 'bad request')
        except Exception as e:      # a build problem is a server error, never "bad request": log the full traceback and say what failed
            import traceback; traceback.print_exc(file=sys.stderr); self._err(500, f'report build failed: {type(e).__name__}: {e}'[:300])

if __name__ == '__main__':
    if '--local' in sys.argv:
        LOCAL = json.load(open(sys.argv[sys.argv.index('--local') + 1]))
    elif not (SB and KEY): sys.exit('Set SUPABASE_URL and SUPABASE_ANON_KEY')
    ThreadingHTTPServer(('0.0.0.0', int(os.environ.get('PORT', 8787))), H).serve_forever()
