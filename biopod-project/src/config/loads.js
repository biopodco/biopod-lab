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

  // Fresh mass of one plant plug (shoots + roots) per cup, kg — sized for the
  // 4–8 cm cups of the standard module.
  plantMassKg: {
    graminoid: 0.15,
    forb:      0.10,
    shrub:     0.30,
    vine:      0.08,
    aquatic:   0.01,
    default:   0.10,
  },

  // Water held per kg of dry mycelium at 100 % saturation (0.3 = 30 % of dry
  // mass). PLACEHOLDER until measured: our pods grow a chitinous outer skin
  // that keeps them very buoyant and limits water uptake, so this is far
  // below the ~100–300 % reported for skinless mycelium–fibre composites.
  myceliumWaterUptake: 0.3,
  defaultSaturation:   0,       // 0–1, starting value of the slider
}
