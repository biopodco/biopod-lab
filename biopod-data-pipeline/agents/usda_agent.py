import httpx
import json
import time
from config import SITE_NAME

# USDA PLANTS Database
# Free, no API key needed
# Wetland indicator status + functional traits
# Authoritative for USA plant characteristics

# Wetland indicator codes explained:
WETLAND_CODES = {
    "OBL":  "Obligate wetland — almost always in wetlands",
    "FACW": "Facultative wetland — usually in wetlands",
    "FAC":  "Facultative — equal wetland and upland",
    "FACU": "Facultative upland — usually in upland",
    "UPL":  "Upland — almost never in wetlands"
}

# Only these codes count as wetland species for Biopods
WETLAND_SPECIES_CODES = {"OBL", "FACW", "FAC"}


def load_gbif_species() -> list:
    """Load species names from GBIF output"""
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


def query_usda_species(species_name: str) -> dict:
    """
    Query USDA PLANTS using their current API endpoint.
    """

    # Current working USDA PLANTS API endpoint
    url = "https://plantsservices.sc.egov.usda.gov/api/PlantProfile"
    params = {"symbol": species_name}

    # USDA works better with symbol lookup
    # First get the symbol from name search
    search_url = "https://plantsservices.sc.egov.usda.gov/api/NameSearch"
    search_params = {"q": species_name, "type": "scientificName"}

    try:
        # Step 1 — find the USDA symbol for this species
        search_resp = httpx.get(
            search_url,
            params=search_params,
            timeout=30
        )

        if search_resp.status_code != 200:
            return {}

        search_data = search_resp.json()
        if not search_data:
            return {}

        # Take first result
        first = search_data[0] if isinstance(
            search_data, list
        ) else search_data

        symbol   = first.get("Symbol", "")
        indicator = first.get("WetlandIndicator", "")
        growth   = first.get("GrowthHabit", "")
        duration = first.get("Duration", "")
        nfix     = first.get("NitrogenFixation", "")

        if not symbol:
            return {}

        return {
            "scientific_name":   species_name,
            "usda_symbol":       symbol,
            "wetland_indicator": indicator,
            "wetland_description": WETLAND_CODES.get(
                indicator, "unknown"
            ),
            "is_wetland_species": indicator in
                WETLAND_SPECIES_CODES,
            "duration":          duration,
            "growth_habit":      growth,
            "nitrogen_fixation": nfix,
            "source":            "USDA PLANTS Database",
            "source_type":       "database",
            "confidence":        0.90,
            "confidence_reason": (
                "USDA PLANTS authoritative USA database"
            ),
            "biopod_use":        "wetland_species_filter"
        }

    except Exception as e:
        print(f"    ✗ USDA error: {e}")
        return {}


def save_to_file(data: dict, filename: str):
    path = f"data/output/{filename}"
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    print(f"\n✓ Saved to {path}")


# ── RUN ──────────────────────────────────────────────────────

print("=" * 60)
print(f"USDA PLANTS AGENT — {SITE_NAME}")
print("Wetland indicator status + functional traits")
print("=" * 60)

print("\nLoading GBIF species...")
species_names = load_gbif_species()

if not species_names:
    print("No species found — run gbif_agent.py first")
    exit()

print(f"\nQuerying USDA PLANTS for {len(species_names)} species...")

results = {}
wetland_confirmed  = []
wetland_excluded   = []
not_found          = []

for i, name in enumerate(species_names):
    print(f"  [{i+1}/{len(species_names)}] {name}...")
    data = query_usda_species(name)

    if not data:
        print(f"    ✗ Not found in USDA")
        not_found.append(name)
        results[name] = {
            "scientific_name":    name,
            "wetland_indicator":  None,
            "is_wetland_species": None,
            "source":             "USDA PLANTS Database",
            "note":               "Species not found in USDA"
        }
    else:
        results[name] = data
        indicator  = data.get("wetland_indicator", "unknown")
        is_wetland = data.get("is_wetland_species", False)
        nfix       = data.get("nitrogen_fixation", "No")

        if is_wetland:
            wetland_confirmed.append(name)
            nfix_flag = " [N-fixer]" if nfix == "Yes" else ""
            print(f"    ✓ {indicator} — "
                  f"WETLAND{nfix_flag}")
        else:
            wetland_excluded.append(name)
            print(f"    ✗ {indicator} — excluded")

    time.sleep(0.5)

# Build output
output = {
    "dataset":     "USDA PLANTS Wetland Status",
    "site_name":   SITE_NAME,
    "version":     "1.0",
    "date_collected": "2026-03-19",

    # All results keyed by species name
    "species_status": results,

    # Filtered lists for your parametric system
    "wetland_confirmed":  wetland_confirmed,
    "wetland_excluded":   wetland_excluded,
    "not_found_in_usda":  not_found,

    "summary": {
        "total_queried":      len(species_names),
        "confirmed_wetland":  len(wetland_confirmed),
        "excluded_non_wetland": len(wetland_excluded),
        "not_found":          len(not_found),
    },

    "next_steps": [
        "Use wetland_confirmed list as authoritative "
        "species input to parametric system",
        "Cross-reference nitrogen_fixation field "
        "with TRY trait 341 when CSV arrives",
        "Feed into merge_agent.py to update master JSON"
    ]
}

# Summary
print("\n" + "=" * 60)
print("SUMMARY")
print("=" * 60)
s = output["summary"]
print(f"  Total queried        : {s['total_queried']}")
print(f"  Confirmed wetland    : {s['confirmed_wetland']}")
print(f"  Excluded (non-wetland): {s['excluded_non_wetland']}")
print(f"  Not found in USDA   : {s['not_found']}")

print("\nConfirmed wetland species:")
for name in wetland_confirmed:
    ind = results[name].get("wetland_indicator")
    nfix = results[name].get("nitrogen_fixation", "No")
    print(f"  {ind} — {name}"
          + (" [N-fixer]" if nfix == "Yes" else ""))

print("\nExcluded species:")
for name in wetland_excluded:
    ind = results[name].get("wetland_indicator", "UPL")
    print(f"  {ind} — {name}")

save_to_file(output, "usda_wetland_status.json")