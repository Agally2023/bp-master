"""Narration audio and MP4 videos for approved weekly reports.
tts()          one sentence or paragraph -> MP3 (Microsoft neural voices through the edge-tts package; espeak-ng only as an emergency fallback).
make_video()   slides (two pictures each: the slide without and with its comment box) + narration or the author's voice comment -> one MP4 (H.264 + AAC):
               slow zoom on every slide, the commentary wipes in after the title is spoken, fade between slides."""
import base64, os, subprocess, shutil, tempfile, asyncio, re, json

FPS, W, H = 12, 1280, 720
DEFAULT_VOICE = os.environ.get('TTS_VOICE', 'en-GB-SoniaNeural')
VOICES = {'en-GB-SoniaNeural', 'en-GB-RyanNeural', 'en-GB-LibbyNeural', 'en-US-JennyNeural', 'en-US-AriaNeural', 'en-US-GuyNeural', 'en-KE-AsiliaNeural', 'en-KE-ChilembaNeural', 'en-ZA-LeahNeural', 'en-ZA-LukeNeural'}

class Unavailable(Exception): pass

def run(cmd, **kw):
    p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, **kw)
    if p.returncode: raise RuntimeError((p.stderr or b'').decode('utf8', 'replace')[-600:])
    return p

def duration(path):
    p = run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', path])
    return float(p.stdout.decode().strip() or 0)

def tts(text, voice=None, rate=1.0, out=None):
    """Spoken audio for `text`. Returns the path of an MP3 (out) or raises Unavailable."""
    text = re.sub(r'\s+', ' ', str(text or '')).strip()[:4500]
    if not text: raise ValueError('nothing to say')
    voice = voice if voice in VOICES else DEFAULT_VOICE
    out = out or tempfile.mktemp(suffix='.mp3')
    pct = max(-40, min(60, int(round((float(rate) - 1) * 100))))
    try:
        import edge_tts
        async def go(): await edge_tts.Communicate(text, voice, rate=f'{pct:+d}%').save(out)
        asyncio.run(asyncio.wait_for(go(), 45))
        if os.path.getsize(out) > 500:
            head = open(out, 'rb').read(3)
            if head[:3] == b'ID3' or (head[0] == 0xFF and head[1] & 0xE0 == 0xE0): return out
            fixed = out + '.fix.mp3'; run(['ffmpeg', '-y', '-i', out, '-codec:a', 'libmp3lame', '-q:a', '4', fixed]); os.replace(fixed, out); return out   # whatever the voice service sent, hand back a real MP3
    except ImportError: pass
    except Exception as e: print('edge-tts failed:', repr(e)[:200])
    if shutil.which('espeak-ng'):       # robotic, but the video still has a voice if the online voices cannot be reached
        wav = out + '.wav'
        run(['espeak-ng', '-v', 'en-gb', '-s', str(int(165 * float(rate))), '-w', wav, text]); run(['ffmpeg', '-y', '-i', wav, '-codec:a', 'libmp3lame', '-q:a', '4', out]); os.remove(wav); return out
    raise Unavailable('no speech engine available on the server')

def to_wav(b, ext, out):
    src = out + '.in' + (ext or '.webm'); open(src, 'wb').write(b)
    run(['ffmpeg', '-y', '-i', src, '-ac', '1', '-ar', '44100', '-af', 'silenceremove=start_periods=1:start_threshold=-50dB', out]); os.remove(src); return out

def clip(base, full, audio_lead, audio_body, out, total_pad=0.9):
    """One slide: `base` (no comment box) shows while the title is spoken, then the commentary wipes in over `full` while the rest is spoken."""
    dl = duration(audio_lead) if audio_lead else 1.0
    db = duration(audio_body) if audio_body else 0.0
    xf = 0.8; t1 = dl + 0.4 + xf; total = dl + 0.4 + db + total_pad
    n1, n2 = int(t1 * FPS) + 1, int(max(total - (t1 - xf), xf + .5) * FPS) + 1
    zp = lambda z0, n: f"zoompan=z='{z0}+0.00025*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={n}:s={W}x{H}:fps={FPS}"
    off = t1 - xf
    fc = (f"[0:v]scale={W}:{H},{zp('1.0', n1)},format=yuv420p[a];[1:v]scale={W}:{H},{zp('1.0', n2)},format=yuv420p[b];"
          f"[a][b]xfade=transition=wipeleft:duration={xf}:offset={off:.2f},fade=t=in:st=0:d=0.4,fade=t=out:st={total - 0.45:.2f}:d=0.45[v]")
    ins = ['-i', base, '-i', full]; aud = [(audio_lead, 150), (audio_body, int((dl + 0.4) * 1000))]; aud = [(p, d) for p, d in aud if p]
    if aud:
        for p, _ in aud: ins += ['-i', p]
        for k, (_, d) in enumerate(aud): fc += f";[{2 + k}:a]adelay={d}|{d}[a{k}]"
        fc += (";[a0][a1]amix=inputs=2:duration=longest:normalize=0[aa]" if len(aud) == 2 else ";[a0]anull[aa]"); amap = ['-map', '[aa]']
    else:
        ins += ['-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=mono']; amap = ['-map', '2:a']
    run(['ffmpeg', '-y', '-threads', '1', *ins, '-filter_complex', fc, '-map', '[v]', *amap, '-t', f'{total:.2f}', '-r', str(FPS),
         '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '27', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '112k', '-ar', '44100', '-ac', '2', '-movflags', '+faststart', out])
    return total

def make_video(slides, out, voice=None, rate=1.0, progress=lambda i, n, msg: None):
    """slides: [{base: jpeg bytes, full: jpeg bytes, lead: str, body: [str], voice_comment: (bytes, ext)|None}]"""
    tmp = tempfile.mkdtemp(prefix='bpm_vid_'); clips = []; n = len(slides); warn = []
    try:
        for i, s in enumerate(slides):
            progress(i, n, f'Slide {i + 1} of {n}')
            bp, fp = os.path.join(tmp, f'b{i}.jpg'), os.path.join(tmp, f'f{i}.jpg'); open(bp, 'wb').write(s['base']); open(fp, 'wb').write(s.get('full') or s['base'])
            lead = body = None
            try:
                if s.get('lead'): lead = tts(s['lead'], voice, rate, os.path.join(tmp, f'l{i}.mp3'))
                if s.get('voice_comment'): body = to_wav(s['voice_comment'][0], s['voice_comment'][1], os.path.join(tmp, f'v{i}.wav'))
                elif s.get('body'): body = tts(' '.join(s['body']), voice, rate, os.path.join(tmp, f'c{i}.mp3'))
            except Unavailable as e:
                if not warn: warn.append(str(e))
            except Exception as e:
                print('slide audio failed', i, repr(e)[:200]); warn.append('some narration could not be made')
            c = os.path.join(tmp, f'clip{i}.mp4'); clip(bp, fp, lead, body, c); clips.append(c)
            for p in (bp, fp, lead, body):
                try: p and os.remove(p)
                except OSError: pass
        progress(n, n, 'Joining the slides')
        lst = os.path.join(tmp, 'list.txt'); open(lst, 'w').write(''.join(f"file '{c}'\n" for c in clips))
        run(['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', lst, '-c', 'copy', '-movflags', '+faststart', out])
        return {'seconds': round(duration(out), 1), 'bytes': os.path.getsize(out), 'warnings': sorted(set(warn))}
    finally: shutil.rmtree(tmp, ignore_errors=True)
