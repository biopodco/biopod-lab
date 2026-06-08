# ── SITE CONFIGURATION ───────────────────────────────────────
# Change these values to run the entire pipeline for any site

SITE_NAME = "Cambridge, MA, USA"
SITE_LAT  = 42.3601
SITE_LON  = -71.0589

# ── PIPELINE SETTINGS ────────────────────────────────────────
GBIF_RADIUS_DEGREES = 2.0   # search radius around the site
GBIF_LIMIT          = 100   # max species records per query
OUTPUT_DIR          = "data/output"