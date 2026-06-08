import httpx
import json
from datetime import datetime, timezone
from config import SITE_NAME, SITE_LAT, SITE_LON

USGS_PARAMETERS = {
    "00400": "pH",
    "00300": "dissolved_oxygen_mgl",
    "00010": "water_temperature_c",
    "00095": "specific_conductance_us_cm",
    "00060": "stream_discharge_cfs",
    "00065": "gauge_height_ft",
    "63680": "turbidity_fnu",
    "00600": "total_nitrogen_mgl",
    "00665": "phosphorus_mgl",
}


def conductance_to_salinity_ppt(conductance: float) -> float:
    return round(conductance * 0.00064, 3)


def _get_biopod_use(param_name: str) -> str:
    mapping = {
        "pH":                         "substrate_chemistry_compatibility",
        "dissolved_oxygen_mgl":       "species_viability_threshold",
        "water_temperature_c":        "seasonal_growth_modelling",
        "specific_conductance_us_cm": "salinity_zone_proxy",
        "stream_discharge_cfs":       "flow_velocity_structural_loading",
        "gauge_height_ft":            "tidal_range_buoyancy_design",
        "turbidity_fnu":              "light_penetration_plant_selection",
        "total_nitrogen_mgl":         "nutrient_loading_species_selection",
        "phosphorus_mgl":             "nutrient_loading_species_selection",
    }
    return mapping.get(param_name, "water_quality_monitoring")


def query_usgs_water_quality(lat: float, lon: float) -> dict:
    """
    Query USGS Water Quality Portal for monitoring stations
    near a lat/lon point. Returns latest measurements.
    """

    print(f"Querying USGS Water Quality near {SITE_NAME}...")

    url = "https://waterservices.usgs.gov/nwis/iv/"

    # Tight bounding box — stays within Greater Boston
    # Format must be: west,south,east,north — no spaces
    west  = round(lon - 0.15, 4)
    south = round(lat - 0.15, 4)
    east  = round(lon + 0.15, 4)
    north = round(lat + 0.15, 4)

    params = {
        "format":      "json",
        "bBox":        f"{west},{south},{east},{north}",
        "parameterCd": ",".join(USGS_PARAMETERS.keys()),
        "siteStatus":  "active",
        "siteType":    "ST,ES",
    }

    try:
        response = httpx.get(url, params=params, timeout=30)

        if response.status_code != 200:
            print(f"  ✗ USGS status {response.status_code}")
            print(f"  URL attempted: {response.url}")
            return {}

        data = response.json()
        time_series = data.get("value", {}).get(
            "timeSeries", []
        )

        if not time_series:
            print("  ✗ No active stations in this area")
            return {}

        print(f"  ✓ Found {len(time_series)} sensor readings")

        measurements = {}
        stations_found = set()

        for series in time_series:

            source_info  = series.get("sourceInfo", {})
            station_name = source_info.get("siteName", "unknown")
            station_code = source_info.get(
                "siteCode", [{}]
            )[0].get("value", "unknown")

            variable   = series.get("variable", {})
            param_code = variable.get(
                "variableCode", [{}]
            )[0].get("value", "")
            param_name = USGS_PARAMETERS.get(
                param_code, param_code
            )
            unit = variable.get(
                "unit", {}
            ).get("unitCode", "")

            values = series.get(
                "values", [{}]
            )[0].get("value", [])
            if not values:
                continue

            latest    = values[-1]
            raw_value = latest.get("value")

            if raw_value in ["-999999", None]:
                continue

            try:
                numeric_value = round(float(raw_value), 4)
            except ValueError:
                continue

            # Staleness check
            timestamp_str = latest.get("dateTime", "")
            confidence = 0.95
            confidence_reason = (
                "Direct sensor measurement, USGS "
                "calibrated monitoring station"
            )

            if timestamp_str:
                try:
                    ts = datetime.fromisoformat(
                        timestamp_str.replace("Z", "+00:00")
                    )
                    age_days = (
                        datetime.now(timezone.utc) - ts
                    ).days
                    if age_days > 30:
                        confidence = 0.60
                        confidence_reason = (
                            f"Reading is {age_days} days old "
                            f"— may not reflect current conditions"
                        )
                except ValueError:
                    pass

            if param_name not in measurements:
                measurements[param_name] = {
                    "value":            numeric_value,
                    "unit":             unit,
                    "station":          station_name,
                    "station_id":       station_code,
                    "timestamp":        timestamp_str,
                    "source":           "USGS Instantaneous Values API",
                    "source_type":      "live_sensor",
                    "confidence":       confidence,
                    "confidence_reason": confidence_reason,
                    "biopod_use":       _get_biopod_use(param_name)
                }

            stations_found.add(station_name)

        # Derive salinity from conductance
        if "specific_conductance_us_cm" in measurements:
            cond = measurements[
                "specific_conductance_us_cm"
            ]["value"]
            measurements["salinity_ppt_estimated"] = {
                "value":        conductance_to_salinity_ppt(cond),
                "unit":         "ppt",
                "station":      measurements[
                    "specific_conductance_us_cm"
                ]["station"],
                "derived_from": "specific_conductance_us_cm",
                "source":       "USGS + conductance conversion",
                "source_type":  "derived",
                "confidence":   0.75,
                "confidence_reason": (
                    "Estimated from conductance — valid for "
                    "freshwater/brackish, less accurate >10 ppt"
                ),
                "biopod_use":   "salinity_zone_classifier"
            }

        print(f"  ✓ {len(measurements)} parameters extracted")
        for s in stations_found:
            print(f"    Station: {s}")

        return measurements

    except Exception as e:
        print(f"  ✗ Error: {e}")
        return {}


def save_to_file(data: dict, filename: str):
    path = f"data/output/{filename}"
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    print(f"\n✓ Saved to {path}")


# ── RUN ──────────────────────────────────────────────────────

print("=" * 60)
print(f"USGS WATER QUALITY AGENT — {SITE_NAME}")
print(f"Coordinates: lat={SITE_LAT}, lon={SITE_LON}")
print("=" * 60)

measurements = query_usgs_water_quality(SITE_LAT, SITE_LON)

if measurements:
    output = {
        "dataset":        "USGS Live Water Quality",
        "site_name":      SITE_NAME,
        "site_lat":       SITE_LAT,
        "site_lon":       SITE_LON,
        "version":        "1.0",
        "date_collected": "2026-03-21",
        "parameters":     measurements,
        "next_steps": [
            "Use salinity_ppt_estimated to assign zone",
            "Use gauge_height for tidal range buoyancy",
            "Use dissolved_oxygen for species viability filter"
        ]
    }

    print("\n" + "=" * 60)
    print("MEASUREMENTS")
    print("=" * 60)
    for param, d in measurements.items():
        age = ""
        if "days old" in d.get("confidence_reason", ""):
            age = " ⚠ STALE"
        print(f"  {param:35} {d['value']} {d['unit']}{age}")

    save_to_file(output, "usgs_water_quality.json")

else:
    # Widen search if nothing found
    print("\n✗ No stations in tight bounding box")
    print("Try widening — edit bBox offsets from 0.15 to 0.3")
