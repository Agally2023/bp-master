-- Compliance rates that come with the weekly files (VF KPI Pull): fractions 0-1. Audit compliance in the KPIs is the average of the rates a week has.
alter table bpm_weekly_report
  add column if not exists comp_ras1 numeric,
  add column if not exists comp_ras2 numeric,
  add column if not exists comp_sex_ratio numeric,
  add column if not exists comp_density numeric,
  add column if not exists comp_pns numeric,
  add column if not exists comp_bs numeric;
