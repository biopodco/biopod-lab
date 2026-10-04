// Display names for design parameters. Only what visitors and admins read:
// the design keys (m, n1, n2, n3, stretchX …) stay as they are in saved data.
export const PARAM_LABELS = {
  m:          "Symmetry",
  n1:         "Inflation",
  n2:         "Surface complexity",
  n3:         "Lateral texture",
  stretchX:   "Horizontal stretch",
  stretchY:   "Vertical stretch",
  flatTop:    "Flat top",
  flatBottom: "Flat bottom",
}

const PATH_LABELS = {
  "planter.manual": "Planter override",
  "planter.count":  "Cup count",
  "planter.radius": "Cup radius",
  "planter.depth":  "Cup depth",
  salinity:         "Salinity",
  myceliumIdx:      "Mycelium",
  saturation:       "Mycelium saturation",
}

// "morph.n2" → "Surface complexity"; unknown paths are shown as they are.
export function controlLabel(path) {
  if (path?.startsWith("morph.")) return PARAM_LABELS[path.slice(6)] ?? path
  return PATH_LABELS[path] ?? path
}
