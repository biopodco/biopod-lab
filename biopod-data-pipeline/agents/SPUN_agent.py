import json
import os
from config import SITE_NAME, SITE_LAT, SITE_LON

try:
    import rasterio
    from rasterio.sample import sample_gen
    RASTERIO_AVAILABLE = True
except ImportError:
    RASTERIO_AVAILABLE = False
    print("WARNING: rasterio not installed. Run: pip install rasterio")


# The three SPUN files we downloaded
SPUN_FILES = {
    "am_richness_predicted": {
        "path": "data/raw/spun/AM_Fungi_Richness_Predicted.tif",
        "description": "Predicted AM fungal species richness",
        "unit": "species_count",
        "biopod_use": "fungal_diversity_substrate_design"
    },
    "am_rwr_predicted": {
        "path": "data/raw/spun/AM_Fungi_RWR_Empirical_Predicted.tif",
        "description": "AM fungal relative weighted range — abundance proxy",
        "unit": "index_0_to_1",
        "biopod_use": "mycorrhizal_inoculation_potential"
    },
    "am_richness_extrapolation": {
        "path": "data/raw/spun/AM_Fungi_Richness_Extrapolation.tif",
        "description": "Extrapolation confidence for richness prediction",
        "unit": "confidence_index",
        "biopod_use": "data_quality_flag"
    },
}


def sample_tif_at_point(
    tif_path: str,
    lat: float,
    lon: float
) -> float:
    """
    Read a single pixel value from a GeoTIFF at a lat/lon point.

    rasterio handles the coordinate conversion automatically —
    it knows the map projection and converts lat/lon to
    the correct pixel location in the image.
    """

    if not os.path.exists(tif_path):
        print(f"  ✗ File not found: {tif_path}")
        return None

    try:
        with rasterio.open(tif_path) as dataset:

            # Sample returns an iterator — we take the first value
            # coords must be (lon, lat) order for rasterio
            coords = [(lon, lat)]
            values = list(sample_gen(dataset, coords))

            if values and len(values[0]) > 0:
                raw = float(values[0][0])

                # SPUN uses -9999 or very large negatives for nodata
                if raw < -9000:
                    print(f"  ✗ No data at this location")
                    return None

                return round(raw, 4)
            return None

    except Exception as e:
        print(f"  ✗ Error reading {tif_path}: {e}")
        return None


def build_spun_profile(lat: float, lon: float) -> dict:
    """
    Sample all SPUN layers at a single point and
    build a Biopod-ready fungal community profile.
    """

    print(f"\nSampling SPUN maps at lat={lat}, lon={lon}")

    profile = {}

    for key, info in SPUN_FILES.items():
        print(f"  Reading {key}...")
        value = sample_tif_at_point(info["path"], lat, lon)

        profile[key] = {
            "value":       value,
            "unit":        info["unit"],
            "description": info["description"],
            "source":      "SPUN Mycorrhizal Spatial Maps, 2025",
            "source_type": "database",
            "confidence":  0.82,
            "confidence_reason": (
                "SPUN predictive model based on global "
                "soil sampling data, February 2025 release"
            ),
            "biopod_use":  info["biopod_use"]
        }

        if value is not None:
            print(f"    ✓ {key}: {value} {info['unit']}")
        else:
            print(f"    ✗ {key}: no data")

    return profile


def interpret_am_richness(richness_value: float) -> str:
    """
    Translate raw richness number into a Biopod design recommendation.
    Higher AM richness = better mycorrhizal inoculation potential.
    """
    if richness_value is None:
        return "unknown"
    elif richness_value > 50:
        return "high — excellent mycorrhizal inoculation potential"
    elif richness_value > 25:
        return "moderate — adequate for Biopod establishment"
    elif richness_value > 10:
        return "low — recommend supplemental inoculation"
    else:
        return "very_low — manual inoculation required"


def save_to_file(data: dict, filename: str):
    path = f"data/output/{filename}"
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    print(f"\n✓ Saved to {path}")


# ── RUN ──────────────────────────────────────────────────────

print("=" * 60)
print(f"SPUN AGENT — {SITE_NAME}")
print(f"Coordinates: lat={SITE_LAT}, lon={SITE_LON}")
print("AM Fungi spatial prediction maps")
print("=" * 60)

if not RASTERIO_AVAILABLE:
    print("Cannot run — install rasterio first:")
    print("  pip install rasterio")
    exit()

# Sample all layers at Cambridge MA
profile = build_spun_profile(42.4604, -71.3489)

# Get richness for interpretation
richness = profile.get(
    "am_richness_predicted", {}
).get("value")

interpretation = interpret_am_richness(richness)

output = {
    "dataset":         "SPUN AM Fungi Spatial Predictions",
    "site_name":       SITE_NAME,
    "site_lat":        SITE_LAT,
    "site_lon":        SITE_LON,
    "version":         "1.0",
    "date_collected":  "2026-03-19",
    "fungal_type":     "AM (Arbuscular Mycorrhizal)",
    "layers_sampled":  profile,
    "interpretation": {
        "am_richness_category": interpretation,
        "biopod_recommendation": (
            "High AM fungal diversity supports direct "
            "mycelium-plant symbiosis in Biopod substrate. "
            "Inoculate growing medium with locally-sourced "
            "AM fungi before deployment."
            if richness and richness > 25
            else
            "Low AM diversity at site — include commercial "
            "mycorrhizal inoculant in Biopod substrate mix."
        )
    },
    "next_steps": [
        "Merge with GBIF plant species list",
        "Match AM fungi richness to plant species requirements",
        "Use richness value to parameterise substrate inoculation density"
    ]
}

# Summary
print("\n" + "=" * 60)
print("SUMMARY")
print("=" * 60)
for key, val in profile.items():
    v = val.get("value")
    u = val.get("unit")
    print(f"  {key:35} → {v} {u}")

print(f"\n  Interpretation: {interpretation}")

save_to_file(output, "spun_am_fungi.json")
