import { superformula } from "../geometry/pod"

// ── Export helpers ────────────────────────────────────────────
export function exportOBJ(geometry, filename) {
  const pos = geometry.attributes.position
  const idx = geometry.index
  let obj = "# Biopod export\n"
  for (let i = 0; i < pos.count; i++) {
    obj += `v ${pos.getX(i).toFixed(4)} ${pos.getY(i).toFixed(4)} ${pos.getZ(i).toFixed(4)}\n`
  }
  if (idx) {
    for (let i = 0; i < idx.count; i += 3) {
      obj += `f ${idx.getX(i)+1} ${idx.getX(i+1)+1} ${idx.getX(i+2)+1}\n`
    }
  }
  download(obj, filename, "text/plain")
}

export function exportSVGNet(params, half, filename) {
  // Unfold icosahedron-style net — generate cross-shaped flat layout
  // Each face projected as equilateral triangle in a net pattern
  const size = Math.max(half.xy * params.stretchX, half.z * params.stretchY) * 120
  const h = size * Math.sqrt(3) / 2
  // Simple cross net — 4 faces vertical + 3 on sides
  const faces = [
    [0, -h*2, size, -h*2, size/2, -h],      // top
    [0, -h,   size, -h,   size/2,  0],       // row 2 left
    [size, -h, size*2, -h, size*1.5, 0],     // row 2 right
    [0,  0,   size,  0,   size/2,  h],       // row 3
    [0,  h,   size,  h,   size/2,  h*2],     // bottom
  ]
  const margin = size
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size*4+margin*2}" height="${h*5+margin*2}">\n`
  svg += `<rect width="100%" height="100%" fill="white"/>\n`
  svg += `<g transform="translate(${margin + size}, ${margin + h*2.5})">\n`
  faces.forEach((f, i) => {
    svg += `<polygon points="${f[0]},${f[1]} ${f[2]},${f[3]} ${f[4]},${f[5]}" fill="none" stroke="#1B4A1B" stroke-width="1" stroke-dasharray="${i===0?'none':'5,3'}"/>\n`
  })
  // Add fold lines and labels
  svg += `<text x="${size/2}" y="${-h*1.5}" text-anchor="middle" font-size="12" fill="#6B8B2A">Biopod net · fold along dashed lines</text>\n`
  svg += `<text x="${size/2}" y="${h*2.8}" text-anchor="middle" font-size="10" fill="#888">scale 1:${Math.round(1/half.xy*10)/10} · laser cut</text>\n`
  svg += `</g></svg>`
  download(svg, filename, "image/svg+xml")
}

export function exportGCode(params, half, filename) {
  const r = half.xy * params.stretchX * 100 // mm (stub: see follow-ups)
  const h = half.z * params.stretchY * 100
  let gc = `; Biopod G-code stub\n`
  gc += `; Superformula m=${params.m} n1=${params.n1} n2=${params.n2} n3=${params.n3}\n`
  gc += `; Radius: ${r.toFixed(1)}mm Height: ${h.toFixed(1)}mm\n`
  gc += `G21 ; mm units\nG90 ; absolute positioning\nG28 ; home\n`
  gc += `M104 S200 ; set extruder temp\nM109 S200 ; wait for temp\n`
  gc += `G1 Z5 F300\nG1 X0 Y0 F3000\n`
  // Generate perimeter passes at multiple Z heights
  const layers = 20
  for (let l = 0; l < layers; l++) {
    const z = (l / layers) * h
    gc += `; Layer ${l+1}\n`
    for (let a = 0; a <= 360; a += 10) {
      const theta = (a * Math.PI) / 180
      const phi   = (l / layers - 0.5) * Math.PI
      const v = superformula(theta, phi, params.m, params.n1, params.n2, params.n3)
      const x = v.x * r * params.stretchX
      const y = v.y * r * params.stretchX
      gc += `G1 X${x.toFixed(2)} Y${y.toFixed(2)} Z${z.toFixed(2)} F1200 E${(l*360+a)*0.01}\n`
    }
  }
  gc += `M104 S0 ; cool down\nM84 ; motors off\n`
  download(gc, filename, "text/plain")
}

function download(content, filename, type) {
  const blob = new Blob([content], { type })
  const url  = URL.createObjectURL(blob)
  const a    = document.createElement("a")
  a.href = url; a.download = filename; a.click()
  URL.revokeObjectURL(url)
}
