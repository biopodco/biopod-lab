import json
import os
from config import SITE_NAME, SITE_LAT, SITE_LON

def load_json(filename: str) -> dict:
    """Load a JSON file from data/output/"""
    path = f"data/output/{filename}"
    if not os.path.exists(path):
        print(f"  ✗ Missing: {path} — skipping")
        return {}
    with open(path) as f:
        data = json.load(f)
    print(f"  ✓ Loaded: {filename}")
    return data


def merge_all() -> dict:
    """
    Concatenate all output JSON files into one
    master database for the Biopod parametric system.
    """

    print("Loading all datasets...")

    gbif    = load_json("gbif_species.json")
    usgs    = load_json("usgs_water_quality.json")
    hydro   = load_json("test_hydrology.json")
    mycel   = load_json("mycelium_verified.json")
    try_data  = load_json("try_traits.json")
    claude_pl = load_json("claudeplants_ecology.json")
    usda      = load_json("usda_wetland_status.json")
    spun      = load_json("spun_am_fungi.json")
    bien      = load_json("bien_traits.json")

    # Build master database
    master = {

        "dataset": "Biopod Master Ecological Database",
        "site_name": SITE_NAME,
        "site_lat":  SITE_LAT,
        "site_lon":  SITE_LON,
        "version":   "1.0",
        "date_built": "2026-03-19",

        # ── Species ──────────────────────────────────────
        "species": {
            "plants": gbif.get("plants", []),
            "fungi":  gbif.get("fungi", []),
            "total_plants": gbif.get("total_plants", 0),
            "total_fungi":  gbif.get("total_fungi", 0),
            "zone_assignment": "pending_TRY_data",
            "source": "GBIF Occurrence API"
        },

        "species_traits": {
            "try_database":    try_data.get("species_traits", {}),
            "wetland_filter":  usda.get("species_status", {}),
            "confirmed_wetland": usda.get("wetland_confirmed", []),
            "claude_ecology":  claude_pl.get("species_ecology", {}),
            "nitrogen_fixers": claude_pl.get("nitrogen_fixers", []),
            "high_remediators": claude_pl.get("high_remediators", []),
        },

        "fungal_community": {
            "am_richness":     spun.get("layers_sampled", {}).get(
                "am_richness_predicted", {}
            ).get("value"),
            "am_rwr":          spun.get("layers_sampled", {}).get(
                "am_rwr_predicted", {}
            ).get("value"),
            "interpretation":  spun.get(
                "interpretation", {}
            ).get("am_richness_category"),
            "source":          "SPUN 2025"
        },

        # ── Water quality ─────────────────────────────────
        "water_quality": {
            "parameters": usgs.get("parameters", {}),
            "source": "USGS Instantaneous Values API",
            "note": "Live sensor data — values update in real time"
        },

        # ── Hydrology ─────────────────────────────────────
        "hydrology": {
            "parameters": hydro if isinstance(hydro, list) else [],
            "source": "Research Agent + peer-reviewed literature"
        },

        # ── Materials ─────────────────────────────────────
        "materials": {
            "mycelium": mycel.get("parameters", []),
            "total_papers": mycel.get("total_papers", 0),
            "verified_count": mycel.get("verified_count", 0),
            "source": "Semantic Scholar + peer-reviewed literature"
        },

        # ── Pending datasets ──────────────────────────────
        "pending": {
            "TRY_plant_traits": {
                "status": "requested — awaiting email",
                "will_fill": [
                    "species.plants[].salinity_tolerance_ppt_min",
                    "species.plants[].salinity_tolerance_ppt_max",
                    "species.plants[].root_depth_mm",
                    "species.plants[].nitrogen_fixation",
                    "species.plants[].growth_form",
                    "species.plants[].zone"
                ]
            },
            "SPUN_AM_fungi": {
                "status": "files downloaded — agent not run",
                "will_fill": [
                    "species.fungi[].mycorrhizal_type",
                    "species.fungi[].am_richness_predicted",
                    "species.fungi[].rwr_predicted"
                ]
            },
            "SoilGrids": {
                "status": "not yet queried",
                "will_fill": [
                    "soil.pH",
                    "soil.clay_percent",
                    "soil.organic_carbon_percent"
                ]
            }
        },

        # ── Summary stats ─────────────────────────────────
        "summary": {
            "total_species":    (
                gbif.get("total_plants", 0) +
                gbif.get("total_fungi", 0)
            ),
            "total_parameters": (
                len(usgs.get("parameters", {})) +
                len(hydro if isinstance(hydro, list) else []) +
                len(mycel.get("parameters", []))
            ),
            "datasets_complete":  4,
            "datasets_pending":   3,
            "overall_confidence": "mixed — see individual records",
            "ready_for_ui":       True
        },

        # ── Next steps ────────────────────────────────────
        "next_steps": [
            "Load TRY CSV when received → run try_agent.py",
            "Run spun_agent.py → fill fungal community data",
            "Query SoilGrids API → add soil substrate data",
            "Connect biopod_master.json to React UI",
            "Use water_quality.salinity_ppt_estimated to "
            "drive zone classifier in parametric system"
        ]
    }

    return master


def save_to_file(data: dict, filename: str):
    path = f"data/output/{filename}"
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    size_kb = os.path.getsize(path) / 1024
    print(f"\n✓ Saved: {path} ({size_kb:.1f} KB)")


# ── RUN ──────────────────────────────────────────────────────

print("=" * 60)
print("MERGE AGENT — Building biopod_master.json")
print("=" * 60)

master = merge_all()

# Print summary
print("\n" + "=" * 60)
print("MASTER DATABASE SUMMARY")
print("=" * 60)
s = master["summary"]
print(f"  Species total      : {s['total_species']}")
print(f"  Parameters total   : {s['total_parameters']}")
print(f"  Datasets complete  : {s['datasets_complete']}")
print(f"  Datasets pending   : {s['datasets_pending']}")
print(f"  Ready for UI       : {s['ready_for_ui']}")

print("\nTop-level keys in master database:")
for key in master.keys():
    print(f"  → {key}")

save_to_file(master, "biopod_master.json")

print("\nNext: connect data/output/biopod_master.json to your UI")
print("Your parametric system reads from this single file.")