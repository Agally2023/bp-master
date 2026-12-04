"""Post-quantum cryptography for BP Master (NIST FIPS 203 / FIPS 204).

* ML-DSA-65  (FIPS 204)  signs the append-only audit ledger: exported reports, import batches and report approvals.
* ML-KEM-768 (FIPS 203)  + HKDF-SHA256 + AES-256-GCM seals sensitive fields (worker names, report comments) at rest.
  The symmetric part is AES-256 (still 128-bit strong against Grover) and every hash is SHA-256.

Private keys are 32 / 64 byte seeds held ONLY in the report service's environment (Render secrets PQC_SIGN_SEED, PQC_KEM_SEED, base64).
Public keys are published at GET /pqc/keys and in engine/pqc_public.json, so anyone can verify signatures or encrypt to the vault.
"""
import base64, hashlib, json, os
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import mldsa, mlkem
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

SIGN_ALG, KEM_ALG = 'ML-DSA-65', 'ML-KEM-768'
SEAL_PREFIX, LEDGER_CTX = 'pqc1', b'bpm-ledger-v1'
KEM_CT = 1088          # ML-KEM-768 ciphertext bytes
b64 = lambda b: base64.urlsafe_b64encode(b).decode().rstrip('=')
unb64 = lambda s: base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))
sha256 = lambda b: hashlib.sha256(b if isinstance(b, bytes) else b.encode()).hexdigest()
def canon(o): return json.dumps(o, sort_keys=True, separators=(',', ':'), ensure_ascii=False, default=str).encode()

class NotConfigured(Exception): pass

def _seed(name, n):
    v = os.environ.get(name, '').strip()
    if not v: raise NotConfigured(f'{name} is not set on the report service')
    s = unb64(v)
    if len(s) != n: raise NotConfigured(f'{name} must be {n} bytes (base64)')
    return s
def sign_key(): return mldsa.MLDSA65PrivateKey.from_seed_bytes(_seed('PQC_SIGN_SEED', 32))
def kem_key(): return mlkem.MLKEM768PrivateKey.from_seed_bytes(_seed('PQC_KEM_SEED', 64))
def key_id(pub_raw): return sha256(pub_raw)[:8]
def public_info():
    out = {'standard': 'NIST FIPS 203 + FIPS 204', 'configured': True}
    try:
        sp, kp = sign_key().public_key().public_bytes_raw(), kem_key().public_key().public_bytes_raw()
        out.update(signature=dict(alg=SIGN_ALG, key_id=key_id(sp), public_key=b64(sp)), kem=dict(alg=KEM_ALG, key_id=key_id(kp), public_key=b64(kp)))
    except NotConfigured as e: out.update(configured=False, error=str(e))
    return out

# ---- sealing (ML-KEM-768 + AES-256-GCM) -------------------------------------------------------------------------------------------------
def _dek(shared, ctx): return HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=b'bpm-seal-v1|' + ctx.encode()).derive(shared)
def seal_with_public(plain, ctx, kem_public_raw):
    """Encrypt text to the vault's public key. Needs no secret, so the sandbox, a script or a backup job can seal data too."""
    ss, ct = mlkem.MLKEM768PublicKey.from_public_bytes(kem_public_raw).encapsulate()
    nonce = os.urandom(12); body = AESGCM(_dek(ss, ctx)).encrypt(nonce, plain if isinstance(plain, bytes) else plain.encode(), ctx.encode())
    return f'{SEAL_PREFIX}.{key_id(kem_public_raw)}:' + b64(ct + nonce + body)
def seal(plain, ctx): return seal_with_public(plain, ctx, kem_key().public_key().public_bytes_raw())
def is_sealed(v): return isinstance(v, str) and v.startswith(SEAL_PREFIX + '.')
def open_sealed(env, ctx, as_bytes=False):
    if not is_sealed(env): raise ValueError('not a sealed value')
    k = kem_key(); head, data = env.split(':', 1); raw = unb64(data)
    if head.split('.', 1)[1] != key_id(k.public_key().public_bytes_raw()): raise ValueError('sealed with a different key (rotated?)')
    ct, nonce, body = raw[:KEM_CT], raw[KEM_CT:KEM_CT + 12], raw[KEM_CT + 12:]
    out = AESGCM(_dek(k.decapsulate(ct), ctx)).decrypt(nonce, body, ctx.encode())
    return out if as_bytes else out.decode()

# ---- signed, hash-chained ledger (ML-DSA-65) --------------------------------------------------------------------------------------------
GENESIS = '0' * 64
def entry_hash(e):
    """Hash of everything that is signed: position, what happened, what it covers and the previous entry's hash."""
    return sha256(canon({k: e[k] for k in ('seq', 'kind', 'ref', 'subject', 'subject_sha256', 'prev_hash', 'alg', 'key_id', 'at')}))
def make_entry(seq, kind, ref, subject, prev_hash, at):
    k = sign_key(); e = dict(seq=seq, kind=kind, ref=str(ref), subject=subject, subject_sha256=sha256(canon(subject)), prev_hash=prev_hash,
                             alg=SIGN_ALG, key_id=key_id(k.public_key().public_bytes_raw()), at=at)
    e['entry_hash'] = entry_hash(e); e['signature'] = b64(k.sign(e['entry_hash'].encode(), LEDGER_CTX)); return e
def verify_chain(entries, public_raw=None):
    """entries oldest first. Returns dict(ok, checked, first_bad, reason). Detects edits, deletions, re-ordering and forged entries."""
    pub = mldsa.MLDSA65PublicKey.from_public_bytes(public_raw) if public_raw else sign_key().public_key()
    prev, seq = GENESIS, 0
    for e in entries:
        seq += 1
        if e['seq'] != seq: return dict(ok=False, checked=seq - 1, first_bad=e['seq'], reason='missing or reordered entry')
        if e['prev_hash'] != prev: return dict(ok=False, checked=seq - 1, first_bad=e['seq'], reason='chain broken (previous entry changed or removed)')
        if sha256(canon(e['subject'])) != e['subject_sha256']: return dict(ok=False, checked=seq - 1, first_bad=e['seq'], reason='recorded details were changed')
        if entry_hash(e) != e['entry_hash']: return dict(ok=False, checked=seq - 1, first_bad=e['seq'], reason='entry was changed')
        try: pub.verify(unb64(e['signature']), e['entry_hash'].encode(), LEDGER_CTX)
        except Exception: return dict(ok=False, checked=seq - 1, first_bad=e['seq'], reason='signature does not verify (not signed by the BP Master key)')
        prev = e['entry_hash']
    return dict(ok=True, checked=seq, first_bad=None, reason='')
