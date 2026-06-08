import httpx
import json
import time

# ── CONFIGURATION ────────────────────────────────────────────
# Change these two numbers to query any site on earth

from config import SITE_NAME, SITE_LAT, SITE_LON

# ─────────────────────────────────────────────────────────────


# Families known to contain wetland-adapted PLANTS
WETLAND_PLANT_FAMILIES = {
    "Poaceae",          # grasses — Spartina, Phragmites
    "Cyperaceae",       # sedges — Carex, Scirpus
    "Typhaceae",        # bulrushes — Typha
    "Juncaceae",        # rushes — Juncus
    "Salicaceae",       # willows — Salix
    "Myricaceae",       # bog myrtle
    "Polygonaceae",     # bistorts, knotweeds
    "Asteraceae",       # wetland composites
    "Apiaceae",         # water parsley, angelica
    "Ranunculaceae",    # water crowfoot, marsh marigold
    "Potamogetonaceae", # pondweeds
    "Hydrocharitaceae", # water soldiers
    "Haloragaceae",     # water milfoils
    "Ruppiaceae",       # widgeon grass — brackish specialist
    "Zosteraceae",      # seagrasses — coastal specialist
    "Spartinaceae",     # cordgrasses — coastal/brackish
}

# Families known to contain wetland-relevant FUNGI
WETLAND_FUNGI_FAMILIES = {
    "Glomeraceae",          # AM fungi — most common mycorrhizal
    "Claroideoglomeraceae",
    "Diversisporaceae",
    "Acaulosporaceae",
    "Agaricaceae",          # decomposers in wetland soils
    "Polyporaceae",         # wood decay fungi
}

# GBIF kingdom keys
KINGDOM_PLANTAE = 6  # Plantae
KINGDOM_FUNGI   = 5  # Fungi


def query_gbif_by_location(
    lat: float,
    lon: float,
    kingdom_key: int,
    radius_degrees: float = 2.0,
    limit: int = 100
) -> list:
    """
    Query GBIF occurrences near a lat/lon point.
    No habitat filter — zone will be assigned later by TRY traits.

    lat          = latitude  (e.g. 52.2 for Cambridge)
    lon          = longitude (e.g. 0.1  for Cambridge)
    kingdom_key  = 6 for Plantae, 5 for Fungi
    radius       = bounding box in degrees (1 deg ≈ 111 km)
    limit        = max records to return
    """

    lat_min = lat - radius_degrees
    lat_max = lat + radius_degrees
    lon_min = lon - radius_degrees
    lon_max = lon + radius_degrees

    kingdom_name = "Plantae" if kingdom_key == 6 else "Fungi"
    print(f"  Querying GBIF: {kingdom_name} near lat={lat}, lon={lon}")
    print(f"  Bounding box: {lat_min:.1f}–{lat_max:.1f} lat, "
          f"{lon_min:.1f}–{lon_max:.1f} lon")

    url = "https://api.gbif.org/v1/occurrence/search"

    params = {
        "decimalLatitude":    f"{lat_min},{lat_max}",
        "decimalLongitude":   f"{lon_min},{lon_max}",
        "hasCoordinate":      "true",
        "hasGeospatialIssue": "false",
        "kingdomKey":         kingdom_key,
        "limit":              limit
    }

    try:
        response = httpx.get(url, params=params, timeout=30)

        if response.status_code == 200:
            data    = response.json()
            results = data.get("results", [])
            total   = data.get("count", 0)
            print(f"    ✓ {len(results)} records returned "
                  f"({total} total available in GBIF)")
            return results
        else:
            print(f"    ✗ GBIF status {response.status_code}")
            return []

    except Exception as e:
        print(f"    ✗ Error: {e}")
        return []


def extract_plants(raw_records: list) -> list:
    """
    Filter raw GBIF records to relevant wetland plants only.
    Zone is left as pending — TRY will assign it via salinity tolerance.
    Returns a deduplicated list.
    """

    seen = {}

    for record in raw_records:

        # Must have a name
        name = record.get("species") or record.get("scientificName")
        if not name:
            continue

        # Must be a plant
        if record.get("kingdom") != "Plantae":
            continue

        # Must have a family
        family = record.get("family")
        if not family:
            continue

        # Must be a known wetland family
        if family not in WETLAND_PLANT_FAMILIES:
            continue

        # Skip uncertain taxonomy
        if "incertae" in name.lower():
            continue

        # Deduplicate — keep first occurrence only
        if name in seen:
            continue

        seen[name] = {
            "scientific_name":  name,
            "family":           family,
            "kingdom":          "Plantae",
            "organism_type":    "plant",
            "gbif_key":         record.get("speciesKey"),

            # Zone assigned by TRY in the next step
            "zone": "pending_try_assignment",

            "observed_lat":     record.get("decimalLatitude"),
            "observed_lon":     record.get("decimalLongitude"),
            "observed_country": record.get("countryCode"),

            # Trait placeholders — TRY fills these
            "salinity_tolerance_ppt_min": None,
            "salinity_tolerance_ppt_max": None,
            "root_depth_mm":              None,
            "nitrogen_fixation":          None,
            "growth_form":                None,

            "source":      "GBIF Occurrence API",
            "source_type": "database",
            "confidence":  0.85,
            "confidence_reason": (
                "GBIF primary global biodiversity database, "
                "peer-reviewed occurrence records"
            ),
            "biopod_use": "plant_species_selection_by_zone"
        }

    return list(seen.values())


def extract_fungi(raw_records: list) -> list:
    """
    Filter raw GBIF records to relevant wetland fungi only.
    Will later merge with SPUN mycorrhizal community data.
    Returns a deduplicated list.
    """

    seen = {}

    for record in raw_records:

        name = record.get("species") or record.get("scientificName")
        if not name:
            continue

        if record.get("kingdom") != "Fungi":
            continue

        family = record.get("family")
        if not family:
            continue

        if family not in WETLAND_FUNGI_FAMILIES:
            continue

        if "incertae" in name.lower():
            continue

        if name in seen:
            continue

        seen[name] = {
            "scientific_name":  name,
            "family":           family,
            "kingdom":          "Fungi",
            "organism_type":    "fungus",
            "gbif_key":         record.get("speciesKey"),

            # Zone assigned later via SPUN data
            "zone": "pending_spun_assignment",

            "observed_lat":     record.get("decimalLatitude"),
            "observed_lon":     record.get("decimalLongitude"),
            "observed_country": record.get("countryCode"),

            # Placeholders — SPUN fills these
            "mycorrhizal_type":     None,
            "substrate_preference": None,
            "hyphal_density":       None,

            "source":      "GBIF Occurrence API",
            "source_type": "database",
            "confidence":  0.80,
            "confidence_reason": (
                "GBIF fungal records less complete than plant "
                "records — supplement with SPUN data"
            ),
            "biopod_use": "fungal_community_by_zone"
        }

    return list(seen.values())


def save_to_file(data: dict, filename: str):
    """Save data to the output folder"""
    output_path = f"data/output/{filename}"
    with open(output_path, "w") as f:
        json.dump(data, f, indent=2)
    print(f"\n✓ Saved to {output_path}")

print("=" * 60)
print(f"GBIF AGENT — Site: {SITE_NAME}")
print(f"Coordinates: lat={SITE_LAT}, lon={SITE_LON}")
print("Kingdoms: Plantae (6) + Fungi (5)")
print("=" * 60)

# ── Query plants ─────────────────────────────────────────────
print("\n── Querying PLANTS (Plantae) ──")
raw_plants = query_gbif_by_location(
    lat=SITE_LAT,
    lon=SITE_LON,
    kingdom_key=KINGDOM_PLANTAE,
    limit=100
)
all_plants = extract_plants(raw_plants)
print(f"  → {len(all_plants)} wetland plants extracted")

time.sleep(1)  # be polite to GBIF

# ── Query fungi ──────────────────────────────────────────────
print("\n── Querying FUNGI (Fungi) ──")
raw_fungi = query_gbif_by_location(
    lat=SITE_LAT,
    lon=SITE_LON,
    kingdom_key=KINGDOM_FUNGI,
    limit=100
)
all_fungi = extract_fungi(raw_fungi)
print(f"  → {len(all_fungi)} wetland fungi extracted")

# ── Build output ─────────────────────────────────────────────
output = {
    "dataset":        "GBIF Wetland Species — Plants + Fungi",
    "site_name":      SITE_NAME,
    "site_lat":       SITE_LAT,
    "site_lon":       SITE_LON,
    "version":        "1.0",
    "date_collected": "2026-03-18",
    "total_plants":   len(all_plants),
    "total_fungi":    len(all_fungi),
    "plants":         all_plants,
    "fungi":          all_fungi,
    "next_steps": [
        "Query TRY database for each species salinity tolerance",
        "Use salinity tolerance to assign freshwater/brackish/coastal zone",
        "Merge fungi with SPUN mycorrhizal community data",
        "Add SoilGrids soil parameters for this site"
    ]
}

# ── Summary ──────────────────────────────────────────────────
print("\n" + "=" * 60)
print("SUMMARY")
print("=" * 60)
print(f"  Plants : {len(all_plants)}")
print(f"  Fungi  : {len(all_fungi)}")
print(f"  TOTAL  : {len(all_plants) + len(all_fungi)}")

# Preview first three plants
print("\nPREVIEW — first 3 plants:")
for s in all_plants[:3]:
    print(f"  {s['scientific_name']} "
          f"({s['family']}) — {s['observed_country']}")

# Preview first three fungi
print("\nPREVIEW — first 3 fungi:")
for s in all_fungi[:3]:
    print(f"  {s['scientific_name']} "
          f"({s['family']}) — {s['observed_country']}")

save_to_file(output, "gbif_species.json")
