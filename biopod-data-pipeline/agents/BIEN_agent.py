import httpx
import json
import time
from config import SITE_NAME, SITE_LAT, SITE_LON

# BIEN = Botanical Information and Ecology Network
# Covers all plant species in the Americas
# Free REST API — no key needed
# Perfect for Cambridge MA species

BIEN_BASE = "https://bienapi.xyz"

# Your 19 GBIF species — we'll get traits for these
# Pull from gbif_species.json automatically
def load_gbif_species() -> list:
    try:
        with open("data/output/gbif_species.json") as f:
            data = json.load(f)
        plants = data.get("plants", [])
        names = [p["scientific_name"] for p in plants]
        print(f"  ✓ Loaded {len(names)} species from GBIF")
        return names
    except Exception as e:
        print(f"  ✗ Could not load GBIF species: {e}")
        return []


def query_bien_traits(species_name: str) -> dict:
    """
    Query BIEN for trait data for one species.
    Returns raw trait records.
    """
    url = f"{BIEN_BASE}/traits/species"
    params = {"species": species_name}

    try:
        response = httpx.get(url, params=params, timeout=30)
        if response.status_code == 200:
            return response.json()
        return {}
    except Exception:
        return {}


def query_bien_occurrence(species_name: str) -> dict:
    """
    Query BIEN for occurrence records — confirms
    species actually present in northeastern USA
    """
    url = f"{BIEN_BASE}/occurrence/species"
    params = {
        "species":    species_name,
        "cultivated": "false",
        "new.world":  "true"
    }
    try:
        response = httpx.get(url, params=params, timeout=30)
        if response.status_code == 200:
            return response.json()
        return {}
    except Exception:
        return {}


def extract_biopod_traits(
    raw_traits: dict,
    species_name: str
) -> dict:
    """
    Extract only the trait fields relevant to Biopod design
    from BIEN's raw response.
    """

    # BIEN returns a list of trait records
    records = raw_traits if isinstance(raw_traits, list) else []

    # Organise by trait name
    trait_map = {}
    for record in records:
        trait = record.get("trait_name", "")
        value = record.get("trait_value")
        unit  = record.get("unit", "")
        if trait and value:
            trait_map[trait] = {
                "value": value,
                "unit":  unit
            }

    # Extract specific traits for Biopod
    def get_val(key):
        return trait_map.get(key, {}).get("value")

    def get_unit(key):
        return trait_map.get(key, {}).get("unit", "")

    return {
        "scientific_name": species_name,

        # Water tolerance traits
        "whole_plant_water_use_efficiency": get_val(
            "whole plant water use efficiency"
        ),
        "leaf_water_content":  get_val("leaf water content"),

        # Structural traits
        "plant_height_m":      get_val("plant height"),
        "stem_dry_mass_g":     get_val("stem dry mass"),
        "root_mass_fraction":  get_val("root mass fraction"),

        # Nutrient traits
        "leaf_nitrogen_pct":   get_val(
            "leaf nitrogen content per leaf dry mass"
        ),
        "leaf_phosphorus_pct": get_val(
            "leaf phosphorus content per leaf dry mass"
        ),

        # Growth
        "growth_form":         get_val("growth form"),
        "woodiness":           get_val("woodiness"),

        "traits_found":        len(trait_map),
        "source":              "BIEN API v1",
        "source_type":         "database",
        "confidence":          0.88,
        "confidence_reason": (
            "BIEN is the primary botanical database "
            "for the Americas, peer-reviewed records"
        ),
        "biopod_use": "species_trait_selection"
    }


def enrich_gbif_species(
    gbif_plants: list,
    bien_traits: dict
) -> list:
    """
    Merge BIEN trait data into GBIF species records.
    Updates the null placeholder fields.
    """
    enriched = []
    for plant in gbif_plants:
        name = plant["scientific_name"]
        traits = bien_traits.get(name, {})

        # Update plant record with BIEN data
        updated = plant.copy()

        # Fill growth form if available
        if traits.get("growth_form"):
            updated["growth_form"] = traits["growth_form"]

        # Fill height as proxy for root depth estimate
        if traits.get("plant_height_m"):
            updated["plant_height_m"] = traits["plant_height_m"]

        # Add nitrogen data
        if traits.get("leaf_nitrogen_pct"):
            updated["leaf_nitrogen_pct"] = (
                traits["leaf_nitrogen_pct"]
            )

        # Add root mass fraction
        if traits.get("root_mass_fraction"):
            updated["root_mass_fraction"] = (
                traits["root_mass_fraction"]
            )

        # Add traits found count
        updated["bien_traits_found"] = traits.get(
            "traits_found", 0
        )

        enriched.append(updated)

    return enriched


def save_to_file(data: dict, filename: str):
    path = f"data/output/{filename}"
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    print(f"\n✓ Saved to {path}")


# ── RUN ──────────────────────────────────────────────────────

print("=" * 60)
print(f"BIEN AGENT — {SITE_NAME}")
print("Botanical Information and Ecology Network")
print("Plant traits for the Americas")
print("=" * 60)

# Load species from GBIF output
print("\nLoading GBIF species list...")
species_names = load_gbif_species()

if not species_names:
    print("No species found — run gbif_agent.py first")
    exit()

# Query BIEN for each species
print(f"\nQuerying BIEN traits for {len(species_names)} species...")
bien_traits = {}
found_count = 0

for i, name in enumerate(species_names):
    print(f"  [{i+1}/{len(species_names)}] {name}...")

    raw = query_bien_traits(name)
    traits = extract_biopod_traits(raw, name)
    bien_traits[name] = traits

    n = traits["traits_found"]
    if n > 0:
        found_count += 1
        print(f"    ✓ {n} traits found")
    else:
        print(f"    ✗ no traits")

    time.sleep(0.5)   # rate limit — be polite to BIEN


# Load original GBIF data and enrich it
print("\nMerging BIEN traits into GBIF species records...")
try:
    with open("data/output/gbif_species.json") as f:
        gbif_data = json.load(f)
    original_plants = gbif_data.get("plants", [])
    enriched_plants = enrich_gbif_species(
        original_plants, bien_traits
    )
except Exception as e:
    print(f"  ✗ Could not load GBIF data: {e}")
    enriched_plants = []


# Build output
output = {
    "dataset":       "BIEN Plant Traits — Americas",
    "site_name":     SITE_NAME,
    "version":       "1.0",
    "date_collected": "2026-03-19",

    # Raw traits per species
    "traits_by_species": bien_traits,

    # Enriched species records (GBIF + BIEN merged)
    "enriched_plants": enriched_plants,

    "summary": {
        "species_queried":    len(species_names),
        "species_with_traits": found_count,
        "species_no_traits":  len(species_names) - found_count,
    },

    "next_steps": [
        "Merge enriched_plants back into biopod_master.json",
        "Use root_mass_fraction for substrate depth calculation",
        "Use growth_form to filter species by Biopod type",
        "Supplement with TRY salinity tolerance when received"
    ]
}

# Summary
print("\n" + "=" * 60)
print("SUMMARY")
print("=" * 60)
print(f"  Species queried      : {len(species_names)}")
print(f"  With BIEN traits     : {found_count}")
print(f"  No traits found      : {len(species_names) - found_count}")

# Preview species with most traits
print("\nTop species by trait coverage:")
sorted_sp = sorted(
    bien_traits.items(),
    key=lambda x: x[1].get("traits_found", 0),
    reverse=True
)
for name, traits in sorted_sp[:5]:
    n = traits.get("traits_found", 0)
    gf = traits.get("growth_form", "unknown")
    print(f"  {name}: {n} traits, growth_form={gf}")

save_to_file(output, "bien_traits.json")
print("\nNext: run merge_agent.py again to include BIEN data")