import json
import csv
import os
from config import SITE_NAME

TRY_CSV_PATH = "data/raw/try_traits.csv"

# Correct TRY trait IDs verified against trait catalogue
TRY_TRAIT_IDS = {
    "6":    "root_rooting_depth_m",
    "7":    "mycorrhiza_type",
    "14":   "leaf_nitrogen_mg_g",
    "15":   "leaf_phosphorus_mg_g",
    "42":   "growth_form",
    "343":  "raunkiaer_life_form",
    "575":  "us_wetland_indicator",
    "1038": "heavy_metal_tolerance",
    "1430": "am_mycorrhizal_colonisation_pct",
    "1777": "fine_root_depth_m",
    "3106": "plant_height_vegetative_m",
    "3107": "plant_height_generative_m",
    "3115": "specific_leaf_area_mm2_mg",
}

# Zone assignment from wetland indicator
WETLAND_TO_ZONE = {
    "OBL":  "freshwater_or_brackish",
    "FACW": "freshwater_or_brackish",
    "FAC":  "all_zones",
    "FACU": "upland_exclude",
    "UPL":  "upland_exclude",
}


def load_try_csv(path: str) -> list:
    if not os.path.exists(path):
        print(f"  ✗ TRY CSV not found at {path}")
        print("  Drop your TRY CSV here when email arrives")
        return []
    rows = []
    try:
        with open(path, encoding="utf-8", errors="ignore") as f:
            reader = csv.DictReader(f, delimiter="\t")
            for row in reader:
                rows.append(row)
        print(f"  ✓ Loaded {len(rows)} rows from TRY CSV")
        return rows
    except Exception as e:
        print(f"  ✗ Error: {e}")
        return []


def extract_traits(rows: list) -> dict:
    """
    Extract and average trait values per species.
    TRY format: one row per observation per trait.
    """
    species_traits = {}

    for row in rows:
        species  = row.get("AccSpeciesName", "").strip()
        trait_id = row.get("TraitID", "").strip()
        val_str  = row.get("StdValue", "").strip()
        orig_val = row.get("OrigValueStr", "").strip()

        if not species or not trait_id:
            continue

        trait_name = TRY_TRAIT_IDS.get(trait_id)
        if not trait_name:
            continue

        # Use StdValue if numeric, else OrigValueStr for categorical
        value = None
        try:
            value = float(val_str) if val_str else None
        except ValueError:
            value = orig_val if orig_val else None

        if value is None:
            continue

        if species not in species_traits:
            species_traits[species] = {}
        if trait_name not in species_traits[species]:
            species_traits[species][trait_name] = []
        species_traits[species][trait_name].append(value)

    # Average numeric, take mode for categorical
    averaged = {}
    for species, traits in species_traits.items():
        averaged[species] = {}
        for trait, values in traits.items():
            numeric = [v for v in values if isinstance(v, float)]
            categorical = [v for v in values
                          if isinstance(v, str)]
            if numeric:
                averaged[species][trait] = round(
                    sum(numeric) / len(numeric), 4
                )
            elif categorical:
                # Take most common value
                averaged[species][trait] = max(
                    set(categorical),
                    key=categorical.count
                )

    return averaged


def assign_biopod_zones(species_traits: dict) -> dict:
    """
    Assign Biopod zone from US Wetland Indicator (trait 575).
    This replaces the pending_try_assignment placeholder.
    """
    assignments = {}

    for species, traits in species_traits.items():
        indicator = traits.get("us_wetland_indicator", "unknown")
        zone      = WETLAND_TO_ZONE.get(indicator, "unknown")

        # Heavy metal tolerance interpretation
        hm_tolerance = traits.get("heavy_metal_tolerance")
        hm_note = None
        if hm_tolerance:
            hm_note = (
                "tolerant — suitable for contaminated urban "
                "fringe marsh sites like Charles River"
                if str(hm_tolerance).lower()
                in ["high", "tolerant", "yes", "1"]
                else "low tolerance — avoid contaminated sites"
            )

        # Mycorrhiza type for SPUN cross-reference
        myc_type = traits.get("mycorrhiza_type")

        assignments[species] = {
            "scientific_name":        species,
            "zone":                   zone,
            "us_wetland_indicator":   indicator,
            "growth_form":            traits.get("growth_form"),
            "raunkiaer_life_form":    traits.get(
                "raunkiaer_life_form"
            ),
            "root_depth_m":           traits.get(
                "root_rooting_depth_m"
            ),
            "fine_root_depth_m":      traits.get("fine_root_depth_m"),
            "plant_height_m":         traits.get(
                "plant_height_vegetative_m"
            ),
            "leaf_nitrogen_mg_g":     traits.get("leaf_nitrogen_mg_g"),
            "leaf_phosphorus_mg_g":   traits.get(
                "leaf_phosphorus_mg_g"
            ),
            "specific_leaf_area":     traits.get(
                "specific_leaf_area_mm2_mg"
            ),
            "mycorrhiza_type":        myc_type,
            "am_colonisation_pct":    traits.get(
                "am_mycorrhizal_colonisation_pct"
            ),
            "heavy_metal_tolerance":  hm_tolerance,
            "heavy_metal_note":       hm_note,
            "source":                 "TRY Plant Trait Database",
            "source_type":            "database",
            "confidence":             0.88,
            "confidence_reason": (
                "TRY aggregates peer-reviewed trait "
                "measurements — values averaged across "
                "multiple studies"
            ),
            "biopod_use": (
                "zone_assignment + species_filtering + "
                "geometry_parameterisation + "
                "substrate_design"
            )
        }

    return assignments


def update_gbif_with_try(assignments: dict) -> list:
    """
    Merge TRY data into existing GBIF species records.
    Fills all null placeholders.
    """
    try:
        with open("data/output/gbif_species.json") as f:
            gbif = json.load(f)
        plants = gbif.get("plants", [])
    except Exception as e:
        print(f"  ✗ Could not load GBIF: {e}")
        return []

    filled = 0
    for plant in plants:
        name   = plant["scientific_name"]
        traits = assignments.get(name)

        if traits:
            plant.update({
                "zone": traits["zone"],
                "us_wetland_indicator": traits[
                    "us_wetland_indicator"
                ],
                "root_depth_mm": (
                    (traits["root_depth_m"] or 0) * 1000
                    if traits["root_depth_m"] else None
                ),
                "growth_form":          traits["growth_form"],
                "raunkiaer_life_form":  traits["raunkiaer_life_form"],
                "leaf_nitrogen_mg_g":   traits["leaf_nitrogen_mg_g"],
                "leaf_phosphorus_mg_g": traits["leaf_phosphorus_mg_g"],
                "mycorrhiza_type":      traits["mycorrhiza_type"],
                "am_colonisation_pct":  traits["am_colonisation_pct"],
                "heavy_metal_tolerance": traits[
                    "heavy_metal_tolerance"
                ],
                "heavy_metal_note":     traits["heavy_metal_note"],
                "try_data_filled":      True
            })
            filled += 1
        else:
            plant["try_data_filled"] = False

    print(f"  ✓ TRY data filled for {filled}/{len(plants)} species")
    return plants


def save_to_file(data: dict, filename: str):
    path = f"data/output/{filename}"
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    print(f"\n✓ Saved to {path}")


# ── RUN ──────────────────────────────────────────────────────

print("=" * 60)
print(f"TRY AGENT — {SITE_NAME}")
print("Plant Trait Database processor")
print("=" * 60)

print("\nLoading TRY CSV...")
rows = load_try_csv(TRY_CSV_PATH)

if not rows:
    print("\nTRY CSV not yet available.")
    print("Submit request with these trait IDs:")
    print("  6, 7, 14, 15, 42, 343, 575, 1038, 1430, 1777, 3106, 3107, 3115")
    print("\nAnd these species IDs:")
    print("  41658, 55399, 45737, 47451, 49038, 51215,")
    print("  10677, 31479, 16700, 3639, 45956")
    exit()

print("\nExtracting traits per species...")
species_traits = extract_traits(rows)
print(f"  ✓ {len(species_traits)} species with data")

print("\nAssigning Biopod zones...")
assignments = assign_biopod_zones(species_traits)

# Count zones
zone_counts = {}
for sp in assignments.values():
    z = sp["zone"]
    zone_counts[z] = zone_counts.get(z, 0) + 1

print("\nUpdating GBIF species records...")
enriched = update_gbif_with_try(assignments)

output = {
    "dataset":         "TRY Plant Trait Database",
    "site_name":       SITE_NAME,
    "version":         "1.0",
    "date_collected":  "2026-03-21",
    "traits_requested": list(TRY_TRAIT_IDS.values()),
    "species_count":   len(assignments),
    "zone_breakdown":  zone_counts,
    "species_traits":  assignments,
    "enriched_plants": enriched,
    "next_steps": [
        "Run merge_agent.py to update biopod_master.json",
        "Use us_wetland_indicator to filter species in UI",
        "Use mycorrhiza_type to cross-reference SPUN data",
        "Use heavy_metal_tolerance for Charles River site"
    ]
}

print("\n" + "=" * 60)
print("SUMMARY")
print("=" * 60)
print(f"  Species with TRY data : {len(assignments)}")
for zone, count in zone_counts.items():
    print(f"  {zone:30} : {count} species")

save_to_file(output, "try_traits.json")
print("\nNext: run merge_agent.py")