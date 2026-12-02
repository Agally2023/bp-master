#!/usr/bin/env python3
"""Adds the Hapa Stocked (installed) module: the 'Hapa Stocked' tab of the VF Hapa Exchange Compliance Data File.
Writes web/modules.json and supabase/migrations/0017_hapa_stocked.bpm.sql. Safe to re-run."""
import json, os, sys
sys.path.insert(0, os.path.dirname(__file__))
from add_modules import F, D, ISO, sql, ROOT
M = dict(key='hapa_stocked', label='Hapas Installed (Hapa Stocked)', group='Nursery', dateField='actual_date',
  fields=[F('stocking_date', 'Stocking date', 'date', True), F('pond', 'Pond', 'text', True, pond=True), F('to_install', 'Number of hapas to install', 'int'), F('hapa_size', 'Hapa size'),
          F('actual_date', 'Actual date installed', 'date'), F('stocked_incubation', 'Hapas stocked by incubation', 'int'), F('stocked_pond_fry', 'Hapas stocked by pond fry', 'int'),
          F('number_installed', 'Number installed', 'int'), F('days_delayed', 'Days delayed', 'num'), F('difference', 'Difference installed vs planned', 'num'), F('comments', 'Comments'),
          F('rejected', 'Rejected hapas', 'int'), *ISO],
  derive=[dict(fn='isoweek', date='actual_date')],
  imports=[dict(sheet='Hapa Stocked', header='Stoking Date', exact=True, map={'stocking_date': 'stoking date', 'pond': 'pond', 'to_install': 'number of hapas to install', 'hapa_size': 'hapa size',
           'actual_date': 'actual date installed', 'stocked_incubation': 'hapas stocked by incubation', 'stocked_pond_fry': 'hapas stocked by pond fry', 'number_installed': 'number installed',
           'days_delayed': 'days delayed', 'difference': 'difference between hapa installed', 'comments': 'comments', 'rejected': 'rejected hapas'})])
if __name__ == '__main__':
    p = os.path.join(ROOT, 'web', 'modules.json'); reg = json.load(open(p))
    reg['modules'] = [m for m in reg['modules'] if m['key'] != M['key']] + [M]
    json.dump(reg, open(p, 'w'), indent=1, ensure_ascii=False)
    open(os.path.join(ROOT, 'supabase', 'migrations', '0017_hapa_stocked.bpm.sql'), 'w').write('-- New module: hapas installed (Hapa Stocked tab of the hapa exchange file)\n' + sql(M))
    print('ok')
