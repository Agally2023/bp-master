import os, sys, base64, copy, unittest
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'engine'))
os.environ['PQC_SIGN_SEED'] = base64.b64encode(os.urandom(32)).decode()
os.environ['PQC_KEM_SEED'] = base64.b64encode(os.urandom(64)).decode()
from bpm import pqc

def chain(n=3):
    out, prev = [], pqc.GENESIS
    for i in range(1, n + 1):
        e = pqc.make_entry(i, 'export', f'2026-W{i}', {'sha256': 'ab' * 32, 'n': i}, prev, '2026-12-04T10:00:00Z'); out.append(e); prev = e['entry_hash']
    return out

class T(unittest.TestCase):
    def test_sizes(self):
        i = pqc.public_info(); self.assertEqual(len(pqc.unb64(i['signature']['public_key'])), 1952); self.assertEqual(len(pqc.unb64(i['kem']['public_key'])), 1184)
    def test_seal_roundtrip_and_context(self):
        s = pqc.seal('Feeder Wanjiru – ponds 4/5', 'report-comment'); self.assertTrue(pqc.is_sealed(s)); self.assertNotIn('Wanjiru', s)
        self.assertEqual(pqc.open_sealed(s, 'report-comment'), 'Feeder Wanjiru – ponds 4/5')
        with self.assertRaises(Exception): pqc.open_sealed(s, 'other-field')
    def test_seal_tamper_and_unique(self):
        a, b = pqc.seal('x', 'c'), pqc.seal('x', 'c'); self.assertNotEqual(a, b)
        t = a[:-3] + ('AAA' if a[-3:] != 'AAA' else 'BBB')
        with self.assertRaises(Exception): pqc.open_sealed(t, 'c')
    def test_seal_with_public_only(self):
        pub = pqc.kem_key().public_key().public_bytes_raw(); self.assertEqual(pqc.open_sealed(pqc.seal_with_public('hi', 'c', pub), 'c'), 'hi')
    def test_chain_ok(self): self.assertTrue(pqc.verify_chain(chain())['ok'])
    def test_chain_detects_edit_delete_reorder_forgery(self):
        c = chain(); d = copy.deepcopy(c); d[1]['subject']['n'] = 99; r = pqc.verify_chain(d); self.assertFalse(r['ok']); self.assertEqual(r['first_bad'], 2)
        self.assertFalse(pqc.verify_chain([c[0], c[2]])['ok']); self.assertFalse(pqc.verify_chain([c[1], c[0], c[2]])['ok'])
        d = copy.deepcopy(c); d[2]['subject']['n'] = 7; d[2]['subject_sha256'] = pqc.sha256(pqc.canon(d[2]['subject'])); d[2]['entry_hash'] = pqc.entry_hash(d[2]); self.assertIn('signature', pqc.verify_chain(d)['reason'])
    def test_verify_with_published_key(self):
        pub = pqc.sign_key().public_key().public_bytes_raw(); self.assertTrue(pqc.verify_chain(chain(), pub)['ok'])
if __name__ == '__main__': unittest.main()
