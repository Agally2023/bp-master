// Weekly report data (hatch rate, egg efficiency, eggs, pieces stocked to ponds and to the lake) with their targets.
// Source: the weekly_report table (Data Entry > Weekly Production Report, or an import of the "Weekly report data, PPT" sheet). Until it has rows the built-in copy of weeks 34 to 48 is used.
import { S } from './state.js?v=202612170357';
import { WEEKLY } from './weekly-data.js?v=202612170357';
const n = v => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
// Compliance rates that come with the weekly files (VF KPI Pull): incubation workstation RAS1 and RAS2, sex ratio, density, PNS and BS. Audit compliance for a week is the
// average of the rates the week has, as a percentage (100% = full compliance); a week with none has comp = null.
export const COMP_FIELDS = [['comp_ras1', 'Incubation workstation RAS1'], ['comp_ras2', 'Incubation workstation RAS2'], ['comp_sex_ratio', 'Sex ratio'], ['comp_density', 'Density'], ['comp_pns', 'PNS'], ['comp_bs', 'BS']];
const compOf = r => { const parts = COMP_FIELDS.map(([f, l]) => [l, n(r[f])]).filter(x => x[1] != null && x[1] >= 0).map(([l, v]) => [l, v <= 1.5 ? v * 100 : v]); return { comp: parts.length ? parts.reduce((s, x) => s + x[1], 0) / parts.length : null, compParts: parts }; };
export function weekly() {
  const rows = S.data?.weekly_report || [];
  if (!rows.length) return WEEKLY.map(w => ({ ...w, pond: null, pondT: null, surv: null, survT: null, lake: null, lakeT: null }));
  return rows.map(r => ({ week: n(r.iso_week), end: String(r.week_end).slice(0, 10), yield: n(r.egg_yield), yieldT: 1.7, kg: n(r.egg_kg), kgT: n(r.egg_kg_target), hatch: n(r.hatch_rate) > 0 ? n(r.hatch_rate) : null, hatchT: n(r.hatch_target),
    ...compOf(r), pond: n(r.stocked_ponds), pondT: n(r.stocked_ponds_target), surv: n(r.fingerling_survival), survT: n(r.fingerling_survival_target), lake: n(r.stock_lake), lakeT: n(r.stock_lake_target) })).sort((a, b) => a.end.localeCompare(b.end));
}
// weeks whose Thursday (ISO rule) falls in [s, e]
export const weeksIn = (s, e) => weekly().filter(w => { const th = new Date(Date.parse(w.end) - 3 * 864e5).toISOString().slice(0, 10); return th >= s && th <= e; });
