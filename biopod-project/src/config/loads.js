// ═══════════════════════════════════════════════════════════════
//  FLOATING LOADS · tuning knobs   (rough estimates — tune freely)
// ═══════════════════════════════════════════════════════════════
// Everything the pod carries is added to the floating mass:
//   mycelium body (dry density × water uptake) + growing medium in the cups
//   + one plant cluster per cup.
export const LOAD_CONFIG = {
  // Water-saturated growing medium filling every cup. Coir/peat mixes have a
  // dry bulk density of ~100–150 kg/m³ and hold ~85–90 % water by volume.
  growingMediumDensity: 1050,   // kg/m³, saturated

  // Fresh mass of one plant cluster (shoots + roots) per cup, kg.
  plantMassKg: {
    graminoid: 1.2,
    forb:      0.8,
    shrub:     4.0,
    vine:      0.6,
    aquatic:   0.05,
    default:   0.8,
  },

  // Mycelium composites absorb water over time. At 100 % saturation the body
  // holds this much water per kg of dry material (2.0 = 200 % of dry mass,
  // within the ~100–300 % reported for mycelium–fibre composites).
  myceliumWaterUptake: 2.0,
  defaultSaturation:   0,       // 0–1, starting value of the slider
}
