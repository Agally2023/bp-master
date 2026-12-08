// Monthly targets for 2026, copied from the "Monthly targets" sheet of VF KPI Pull (pieces and kg), plus the rate targets (hatch, pond survival, nursery survival).
// eggs = kg of eggs; ponds = stock to ponds, pcs; lake = stock to lake nursery, pcs; prod = stock to production, pcs. Blank in the workbook = not set.
export const PCS = {
  '2026-01': { eggs: 536.578, ponds: 37728058, lake: 25886888, juv: 5871356, p1: 5871356, prod: 3796994 },
  '2026-02': { eggs: 590, ponds: 44556070, lake: 34326079, p1: 7405644, prod: 6080518 },
  '2026-03': { eggs: 600, ponds: 20227200, lake: 24000000, p1: 7405644, prod: 6080518 },
  '2026-04': { eggs: 570, ponds: 26438052, lake: 24000000, p1: 7405644, prod: 6080518 },
  '2026-05': { eggs: 610, ponds: 26438052, lake: 24000000, p1: 7405644, prod: 6080518 },
  '2026-06': { eggs: 600, ponds: 30211199, lake: 24000000, p1: 7405644, prod: 6080518 },
  '2026-07': { eggs: 630, ponds: 31250720, lake: 23438040, juv: 5664728, prod: 5664728 },
  '2026-08': { eggs: 600, ponds: 31250720, lake: 23438040, juv: 5664728, prod: 5664728 },
  '2026-09': { eggs: 610, ponds: 40629742, lake: 26003035, prod: 6692792 },
  '2026-10': { eggs: 600, ponds: 51870904, lake: 35272215, prod: 6908856 },
  '2026-11': { eggs: 620, ponds: 27827937, lake: 17413435, prod: 7513966 },
};
const R = (hatch, pond, nursery) => ({ hatch, pond, nursery, juv: 0.42, p1: 0.9 });
export const RATE = Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['2026-' + String(i + 1).padStart(2, '0'), R(0.75, 0.8, i ? 0.27 : 0.38)]).concat([['2026-11', R(0.725, 0.7, 0.27)]]));
export const CONST = { 'Egg yield (g/m²)': 1.7, 'Nursery FCR': 1.3, 'Nursery GPD': 0.07, 'Juvenile FCR': 1.3, 'Juvenile GPD': 0.5, 'P1 survival': 0.9, 'P1 FCR': 1.0, 'P1 GPD': 0.8, 'Production survival': 0.8, 'Production FCR': 1.5, 'Production GPD': 2.25 };
export const TNAME = { eggs: 'Eggs (kg)', ponds: 'Stock to ponds (pcs)', lake: 'Stock to lake nursery (pcs)', hatch: 'Hatch rate', pond: 'Pond survival', nursery: 'Nursery survival', prod: 'Stock to production (pcs)' };
// Which targets each SOP helps achieve, and the quantitative reason (the lever).
export const SOP_TARGETS = {
  fry_transfer: [['lake', 'Fry that arrive in good condition (oxygen, temperature, handling) survive to be counted at the lake. Every point of survival lost at transfer is lost from this target.'], ['pond', 'Transfer shock is the first cause of loss after stocking; the audit limits it.']],
  pond_flipping: [['ponds', 'Ponds must be ready on the planned date to receive the fry that the stock-to-ponds target needs. A late pond delays or squeezes the stocking.'], ['lake', 'A well-prepared pond carries fry through to the lake with better survival.']],
  biosecurity: [['hatch', 'Clean incubation prevents disease and egg loss, which protects the hatch rate.'], ['eggs', 'Healthy broodstock and eggs keep the egg harvest on target.']],
  parasite: [['hatch', 'Parasites on eggs and fry lower the hatch rate; early treatment keeps it at target.'], ['pond', 'Fry that leave the incubation area free of parasites start the pond with fewer losses.']],
  egg_do: [['eggs', 'Eggs collected quickly and with enough oxygen stay viable, so the kilograms collected become usable eggs.'], ['hatch', 'Egg viability at collection sets the ceiling for the hatch rate.']],
  fertilized_eggs: [['hatch', 'Measures the fertilization share and the volume of eggs per jar, the direct inputs of the hatch rate.'], ['ponds', 'Hatch rate × eggs in = fry available for stock to ponds.']],
  fry_quality: [['pond', 'Only fry that pass the stocking checks go into ponds, protecting day-3 and pond survival.'], ['lake', 'Correct counts mean the pieces stocked are the pieces the lake target is built on.']],
  sex_reversal: [['nursery', 'Fish that fail sex reversal cannot be sold as male-dominant, so they reduce the usable nursery output.'], ['prod', 'Properly reversed fish feed the stock to production target.']],
  turbidity: [['pond', 'Water quality in the nursery pond affects survival.']],
};
