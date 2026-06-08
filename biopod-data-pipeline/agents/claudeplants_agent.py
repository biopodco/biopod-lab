"""
Literature Recall Agent
Queries Claude's training knowledge for ecological 
parameters not yet available in structured databases.
All values flagged confidence < 0.70 for manual 
verification before publication.
Used for: phytoremediation capacity, mycelium structural
properties, species-specific wetland behaviour.
"""

import anthropic
import json
import os
from dotenv import load_dotenv
from config import SITE_NAME

load_dotenv()
client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))

"""
Claude Plants Agent
Queries Claude's training knowledge for plant ecological
parameters not available in structured databases —
primarily phytoremediation capacity and nitrogen fixation.

All values flagged confidence < 0.70 for manual
verification before publication.

Cite as: "Values recalled via Anthropic Claude API
(claude-sonnet-4-5) training knowledge; flagged for
manual verification against primary literature."
"""

HEAVY_METALS = [
    "lead_pb", "cadmium_cd", "zinc_zn",
    "copper_cu", "arsenic_as", "chromium_cr"
]


def load_wetland_species() -> list:
    """Load species — prefer USDA confirmed list, fall back to GBIF"""
    try:
        with open("data/output/usda_wetland_status.json") as f:
            data = json.load(f)
        confirmed = data.get("wetland_confirmed", [])
        if confirmed:
            print(f"  ✓ {len(confirmed)} species from USDA filter")
            return confirmed
    except Exception:
        pass

    try:
        with open("data/output/gbif_species.json") as f:
            data = json.load(f)
        names = [p["scientific_name"]
                 for p in data.get("plants", [])]
        print(f"  ✓ {len(names)} species from GBIF (fallback)")
        return names
    except Exception as e:
        print(f"  ✗ Could not load species: {e}")
        return []


def recall_plant_ecology(species_name: str) -> dict:
    """
    Ask Claude to recall ecological behaviour traits
    from its training knowledge of published literature.
    Returns phytoremediation + N-fixation data.
    """

    prompt = f"""You are a plant ecophysiology expert 
recalling published research findings.

Species: {species_name}
Site context: urban fringe marsh, Charles River watershed,
Cambridge MA — potential heavy metal contamination from
urban runoff.

Report from published literature:

1. NITROGEN FIXATION
   Does this species fix atmospheric nitrogen?
   If yes, approximate rate kg N/ha/year if known.

2. PHYTOREMEDIATION — for each metal: 
   {', '.join(HEAVY_METALS)}
   - accumulation: "high" | "moderate" | "low" | "none" | "unknown"
   - mechanism: "phytoextraction" | "phytostabilisation" | 
                "rhizofiltration" | null
   - max_tissue_concentration_mg_kg: number or null

3. URBAN WETLAND SUITABILITY
   Overall suitability for contaminated urban fringe marsh.

Return JSON only — no other text:
{{
  "species": "{species_name}",
  "nitrogen_fixation": {{
    "fixes_nitrogen": true or false,
    "rate_kg_N_ha_yr": number or null,
    "mechanism": "symbiotic_rhizobium | free_living | null",
    "reference": "Author Year or null"
  }},
  "phytoremediation": {{
    "overall_capacity": "high | moderate | low | none",
    "urban_wetland_suitability": "high | moderate | low",
    "metals": {{
      "lead_pb":     {{"accumulation": "...", "mechanism": "...", 
                      "max_mg_kg": null}},
      "cadmium_cd":  {{"accumulation": "...", "mechanism": "...", 
                      "max_mg_kg": null}},
      "zinc_zn":     {{"accumulation": "...", "mechanism": "...", 
                      "max_mg_kg": null}},
      "copper_cu":   {{"accumulation": "...", "mechanism": "...", 
                      "max_mg_kg": null}},
      "arsenic_as":  {{"accumulation": "...", "mechanism": "...", 
                      "max_mg_kg": null}},
      "chromium_cr": {{"accumulation": "...", "mechanism": "...", 
                      "max_mg_kg": null}}
    }},
    "notes": "one sentence summary"
  }}
}}"""

    message = client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=800,
        messages=[{"role": "user", "content": prompt}]
    )

    raw = message.content[0].text.strip()
    if raw.startswith("```"):
        raw = raw.split("\n", 1)[1]
    if raw.endswith("```"):
        raw = raw.rsplit("\n", 1)[0]

    try:
        result = json.loads(raw)
        result["source"] = (
            "Anthropic Claude API (claude-sonnet-4-5) "
            "training knowledge recall"
        )
        result["source_type"]  = "llm_training_recall"
        result["confidence"]   = 0.65
        result["confidence_reason"] = (
            "Recalled from LLM training data — "
            "verify against primary literature "
            "before publication"
        )
        result["biopod_use"] = (
            "species_selection_by_remediation_goal + "
            "nitrogen_budget_calculation"
        )
        return result

    except json.JSONDecodeError:
        return {
            "species":    species_name,
            "error":      "parse_failed",
            "confidence": 0.0
        }


def save_to_file(data: dict, filename: str):
    path = f"data/output/{filename}"
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    print(f"\n✓ Saved to {path}")


# ── RUN ──────────────────────────────────────────────────────

print("=" * 60)
print(f"CLAUDE PLANTS AGENT — {SITE_NAME}")
print("LLM training knowledge recall")
print("Phytoremediation + nitrogen fixation")
print("Confidence: 0.65 — verify before publication")
print("=" * 60)

print("\nLoading wetland species...")
species = load_wetland_species()

if not species:
    print("No species found — run gbif_agent.py first")
    exit()

print(f"\nRecalling ecology for {len(species)} species...")
results = {}
n_fixers     = []
high_remediat = []

for i, name in enumerate(species):
    print(f"\n  [{i+1}/{len(species)}] {name}")
    data = recall_plant_ecology(name)
    results[name] = data

    # Summarise N fixation
    nfix = data.get("nitrogen_fixation", {})
    if nfix.get("fixes_nitrogen"):
        rate = nfix.get("rate_kg_N_ha_yr", "unknown")
        n_fixers.append(name)
        print(f"    N-fixer: yes ({rate} kg N/ha/yr)")
    else:
        print(f"    N-fixer: no")

    # Summarise phytoremediation
    phyto = data.get("phytoremediation", {})
    cap   = phyto.get("overall_capacity", "unknown")
    print(f"    Phytoremediation: {cap}")
    if cap == "high":
        high_remediat.append(name)


output = {
    "dataset":    "Claude Plants — LLM Ecology Recall",
    "site_name":  SITE_NAME,
    "version":    "1.0",
    "date_collected": "2026-03-21",
    "method": (
        "Anthropic Claude API (claude-sonnet-4-5) queried "
        "for phytoremediation and nitrogen fixation data. "
        "All values recalled from LLM training data. "
        "Confidence 0.65 — manual verification required "
        "before publication."
    ),
    "species_ecology":    results,
    "nitrogen_fixers":    n_fixers,
    "high_remediators":   high_remediat,
    "summary": {
        "total_species":      len(species),
        "nitrogen_fixers":    len(n_fixers),
        "high_remediators":   len(high_remediat),
        "confidence_all":     0.65,
    },
    "next_steps": [
        "Verify N-fixers against USDA PLANTS NitrogenFixation field",
        "Verify phytoremediation against primary literature",
        "Register at phytodb.org when site is back online",
        "Run merge_agent.py to include in biopod_master.json"
    ]
}

print("\n" + "=" * 60)
print("SUMMARY")
print("=" * 60)
print(f"  Species assessed   : {len(species)}")
print(f"  Nitrogen fixers    : {len(n_fixers)}")
print(f"  High remediators   : {len(high_remediat)}")
print(f"  All confidence     : 0.65 (verify before pub)")

if n_fixers:
    print(f"\nNitrogen fixers: {', '.join(n_fixers)}")
if high_remediat:
    print(f"High remediators: {', '.join(high_remediat)}")

save_to_file(output, "claudeplants_ecology.json")
print("\nNext: run merge_agent.py")