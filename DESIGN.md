# BIOPOD Lab design language

The configurator and gallery have three views, switched from the **View** control
(bottom of the configurator's left panel, top right of the gallery). The choice is
saved per browser and shared between open tabs.

| View  | What it is |
|-------|-----------|
| Marsh | The original cream and green look. Unchanged. |
| Field | The field language on a black ground. |
| Paper | The same language on a light ground, for daylight rooms and print. |

Field and Paper follow the Pollutant Field design language (thermal camera,
fluorescence micrograph), adapted to a parametric 3D configurator. The rules below
apply to those two views.

## Concept

A black ground where colour appears only where something is present.

- **Colour is evidence.** In this app the only category with a hue is the selected
  plant's wetland status. The pod, the water and every control are grey.
- **Calm at rest, vivid on contact.** Plants sit at a low glow. Pointing at the scene,
  or dragging any slider, heats them up; they cool over about 400 ms.
- **Changes heat up.** A value that a change moved (submerged %, metrics, slider
  readouts) flashes in the emphasis colour and cools over 1.4 s, so a visitor sees
  what their last move did.
- **Say less.** The plant list shows scientific names only; the common name is in the
  tooltip and in the selected plant rows.

## Colour

Tokens live in `src/theme/tokens.css`. The 3D scene reads them at runtime
(`readTheme()` in `src/theme/theme.js`), so a palette change is a CSS change only.

| Token | Field | Paper | Used for |
|---|---|---|---|
| `--bg` | `#000000` | `#F2F1EC` | Page, panels, canvas |
| `--text` | `#EDEDED` | `#0E0E0E` | Primary text, values |
| `--muted` | `#8C8C8C` | `#5E5E5B` | Labels, inactive controls |
| `--rule` | `#6B6B6B` | `#B3B3AE` | 1px dividers, outlines |
| `--outline` | `#9A9A9A` | `#8A8A86` | Dashed "uncertain" marks |
| `--ind-obl` | `#28FFFE` teal | `#007F86` | Obligate wetland |
| `--ind-facw` | `#3AE09A` green | `#13874F` | Facultative wetland |
| `--ind-fac` | `#FF6B1A` orange | `#C4470A` | Facultative |
| `--hl-ink` / `--hl-bg` | `#F4FF3D` / none | `#0E0E0E` / `#F4FF3D` | Emphasis |

- **Wetland status runs cool to warm.** OBL (wettest) is teal, FACW green, FAC orange:
  an ordered thermal ramp for an ordered category.
- **Colourblind distance checked.** Closest pair under protanopia or deuteranopia:
  Field ΔE 22.1, Paper ΔE 14.9 (target above 10). Recheck if a hue changes.
- **Yellow is never a category.** On Field it is ink. On Paper yellow ink is
  unreadable, so it becomes a highlighter mark behind black text. Always use the
  `--hl-ink` + `--hl-bg` pair, never one alone.
- **One colour system per page.** Salinity zone is shown as text with its ppt value,
  and as water in the scene, never as a hue. Status (online, saving, queued) uses
  fill and dashed outline, never a hue.
- **Six hues is the ceiling.** Three are used. The other three (`--pink`, `--blue`,
  `--violet`) are reserved; if a new category needs colour, it replaces wetland
  status as the page's colour system or uses a second channel (outline, shape).

## Typography

Self-hosted through `@fontsource`, so kiosks work offline.

| Role | Font | Settings | Where |
|---|---|---|---|
| Statement | Newsreader 300 | Sentence case | Titles, values, plant names, notes |
| Label | JetBrains Mono | 10.5px, uppercase, 0.2em | Section heads, buttons, zone |
| Caption | JetBrains Mono | 9.5px, uppercase, 0.12em | Row labels, legend, status, notice |

- Serif is never uppercase; mono is always uppercase.
- Scientific names are serif italic. Numbers that matter are serif, large and light.

## Layout and chrome

- Left panel: serif title, view toggles, then sections split by 1px rules with mono
  heads. View switch and research notice are pinned to the bottom.
- Right panel: serif "Morphology", a ruled 2×2 metric grid, then sections.
- Panels are 264px and never scroll at 1440×900 or 1280×800. The accordion guard
  (`components/accordion.js`) closes the oldest open section when space runs out.
- Canvas: buoyancy readout top left, zone top right, and one bottom row: legend left,
  Share centre, database status right.
- Square corners, 1px borders, no shadows, no blur, no rounded cards. Buttons are
  outlined boxes; the active one is filled with `--fill`.

## Encoding

| Channel | Carries |
|---|---|
| Plant hue | Wetland status (the only hue in the scene) |
| Pod | Grey net or grey solid, 90% opacity: structure |
| Water | A dimming sheet with a thin grid: the waterline, no hue |
| Dashed | Uncertain: queued or local-only status, disabled (automatic) sliders |
| Emphasis | Submerged %, current legend item, selected plant, warnings |

## Interaction

| State | Plants | UI |
|---|---|---|
| Rest | Low glow (emissive 0.22) | Flat, grey |
| Hover canvas, or drag a slider | Glow rises to 0.75, eases back over ~400 ms | Slider thumb turns yellow |
| Value change | | Changed values flash yellow for 1.4 s |

Reduced motion turns off the flash and makes the glow switch instantly. Every control
keeps a visible focus outline. View changes are recorded in the research telemetry as
`view.theme`.

## Honesty

- The legend lists only what the scene can show. Zone and salinity stay as text
  because the water colour does not encode them in these views.
- Automatic values (planter cups in auto mode) are drawn dashed, so they never read
  as a measured or chosen value.
- The research notice stays word for word in every view.

## Implementation

- `src/theme/tokens.css`: every token for all three views. Field and Paper also remap
  the original token names (`--text-primary`, `--border`…) so untouched rules adapt.
- `src/theme/field.css`: the structural rules, all scoped to
  `:root[data-family="field"]`, so Marsh is untouched.
- `src/theme/theme.js`: `setTheme`, `useTheme`, `readTheme`.
- `index.html` sets the theme before first paint, so there is no flash.
- Scene colours (pod, water, plant hues) come from `--scene-*` and `--ind-*` tokens.
- To add a view: add it to `THEMES` in `theme.js`, add its token block to
  `tokens.css`, and allow its id in the `index.html` script.
- Review at 1440×900 and 1280×800 in all three views before merging.
