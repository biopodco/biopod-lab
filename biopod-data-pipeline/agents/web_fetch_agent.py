import httpx
import anthropic
import json
import os
from dotenv import load_dotenv
from config import SITE_NAME

load_dotenv()
client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))

# Mycelium papers to verify
# Using Semantic Scholar API — no downloads, no 403s
MYCELIUM_PAPERS = [
    {
        "citation": "Jones et al., 2020, Materials",
        "search_query": "mycelium composite density mechanical properties Jones 2020",
        "parameter": "mycelium composite density",
        "claimed_value": 112,
        "claimed_unit": "kg/m3",
        "zone": "all",
        "category": "materials"
    },
    {
        "citation": "Haneef et al., 2017, Scientific Reports",
        "search_query": "mycelium composite tensile strength Haneef 2017",
        "parameter": "mycelium composite tensile strength",
        "claimed_value": 6.7,
        "claimed_unit": "MPa",
        "zone": "all",
        "category": "materials"
    },
    {
        "citation": "Elsacker et al., 2020, Advanced Materials",
        "search_query": "mycelium hemp composite density Elsacker 2020",
        "parameter": "mycelium hemp composite density",
        "claimed_value": 170,
        "claimed_unit": "kg/m3",
        "zone": "all",
        "category": "materials"
    },
    {
        "citation": "Yang et al., 2017, Journal of Cleaner Production",
        "search_query": "mycelium foam density Yang 2017 cleaner production",
        "parameter": "mycelium foam density",
        "claimed_value": 100,
        "claimed_unit": "kg/m3",
        "zone": "all",
        "category": "materials"
    },
]


def search_semantic_scholar(query: str) -> dict:
    """
    Search Semantic Scholar for a paper and return
    its abstract + open access PDF URL if available.
    No API key needed. No storage needed.
    """

    url = "https://api.semanticscholar.org/graph/v1/paper/search"
    params = {
        "query":  query,
        "limit":  3,
        "fields": "title,abstract,year,authors,openAccessPdf,externalIds"
    }

    try:
        response = httpx.get(url, params=params, timeout=30)
        if response.status_code == 200:
            data = response.json()
            papers = data.get("data", [])
            if papers:
                return papers[0]  # return best match
        return {}
    except Exception as e:
        print(f"  ✗ Semantic Scholar error: {e}")
        return {}


def fetch_open_access_text(pdf_url: str) -> str:
    """
    Fetch an open access PDF URL and return text content.
    Content lives in RAM only — never saved to disk.
    """
    try:
        response = httpx.get(
            pdf_url,
            timeout=30,
            follow_redirects=True,
            headers={"User-Agent": "Mozilla/5.0 (research bot)"}
        )
        if response.status_code == 200:
            # Return raw content — Claude can read PDF bytes
            return response.text[:8000]
        return None
    except Exception:
        return None


def verify_with_claude(
    paper_text: str,
    parameter: str,
    claimed_value: float,
    claimed_unit: str
) -> dict:
    """
    Ask Claude to find the claimed value in the paper text.
    Returns verification result with verbatim quote.
    """

    prompt = f"""Search this scientific paper text for:
Parameter: {parameter}
Claimed value: {claimed_value} {claimed_unit}

Tasks:
1. Find the exact sentence containing this measurement
2. Extract fungal species used in the experiment
3. Extract substrate material used
4. Extract post-growth treatment if mentioned
5. Extract growth duration in days if mentioned

Return JSON only — no other text:
{{
  "found": true or false,
  "verbatim_quote": "exact sentence from paper or null",
  "actual_value": number found or null,
  "values_match": true or false,
  "mycelium_species": "species name or null",
  "substrate": "substrate material or null",
  "treatment": "treatment description or null",
  "growth_duration_days": number or null
}}

Paper text:
{paper_text}"""

    message = client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=500,
        messages=[{"role": "user", "content": prompt}]
    )

    raw = message.content[0].text.strip()

    # Clean markdown backticks if present
    if raw.startswith("```"):
        raw = raw.split("\n", 1)[1]
    if raw.endswith("```"):
        raw = raw.rsplit("\n", 1)[0]

    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {"found": False, "values_match": False}


def process_paper(paper: dict) -> dict:
    """
    Full pipeline for one paper:
    1. Search Semantic Scholar
    2. Fetch open access text if available
    3. Verify value with Claude
    4. Return structured result
    """

    print(f"\n{'='*50}")
    print(f"Paper: {paper['citation']}")
    print(f"Looking for: {paper['parameter']} "
          f"= {paper['claimed_value']} {paper['claimed_unit']}")

    # Step 1 — find paper on Semantic Scholar
    print("  Searching Semantic Scholar...")
    ss_result = search_semantic_scholar(paper["search_query"])

    if not ss_result:
        print("  ✗ Paper not found on Semantic Scholar")
        return _build_result(paper, None, {})

    title = ss_result.get("title", "unknown")
    year  = ss_result.get("year", "unknown")
    print(f"  ✓ Found: {title[:60]}... ({year})")

    # Step 2 — get abstract (always available)
    abstract = ss_result.get("abstract") or ""
    print(f"  Abstract: {len(abstract)} chars")

    # Step 3 — try to get full text if open access
    full_text = ""
    oa_pdf = ss_result.get("openAccessPdf")
    if oa_pdf and oa_pdf.get("url"):
        pdf_url = oa_pdf["url"]
        print(f"  Fetching open access PDF...")
        fetched = fetch_open_access_text(pdf_url)
        if fetched:
            full_text = fetched
            print(f"  ✓ Got {len(full_text)} chars from PDF")
        else:
            print(f"  ✗ PDF fetch failed — using abstract only")

    # Combine abstract + any full text for verification
    text_for_verification = abstract
    if full_text:
        text_for_verification = abstract + "\n\n" + full_text

    if not text_for_verification.strip():
        print("  ✗ No text available to verify")
        return _build_result(paper, ss_result, {})

    # Step 4 — ask Claude to verify
    print("  Asking Claude to verify value...")
    verification = verify_with_claude(
        paper_text=text_for_verification,
        parameter=paper["parameter"],
        claimed_value=paper["claimed_value"],
        claimed_unit=paper["claimed_unit"]
    )

    verified = verification.get("values_match", False)
    print(f"  → Verified: {verified}")
    if verification.get("verbatim_quote"):
        print(f"  → Quote: {verification['verbatim_quote'][:80]}...")

    return _build_result(paper, ss_result, verification)


def _build_result(
    paper: dict,
    ss_result: dict,
    verification: dict
) -> dict:
    """Assembles the final structured data point"""

    verified = verification.get("values_match", False)

    # Get DOI if available
    external_ids = (ss_result or {}).get("externalIds", {})
    doi = external_ids.get("DOI", None)

    return {
        "parameter":            paper["parameter"],
        "value_typical":        paper["claimed_value"],
        "unit":                 paper["claimed_unit"],
        "mycelium_species":     verification.get("mycelium_species"),
        "substrate":            verification.get("substrate"),
        "treatment":            verification.get("treatment"),
        "growth_duration_days": verification.get("growth_duration_days"),
        "zone":                 paper["zone"],
        "category":             paper["category"],
        "verified":             verified,
        "verbatim_quote":       verification.get("verbatim_quote"),
        "source":               paper["citation"],
        "doi":                  doi,
        "source_type":          "peer_reviewed",
        "confidence":           0.92 if verified else 0.45,
        "confidence_reason": (
            "Value confirmed with verbatim quote from source"
            if verified else
            "Abstract found but value not confirmed in available text"
        ),
        "biopod_use": "mycelium_material_properties"
    }


def save_to_file(data: dict, filename: str):
    path = f"data/output/{filename}"
    with open(path, "w") as f:
        json.dump(data, f, indent=2)
    print(f"\n✓ Saved to {path}")


# ── RUN ──────────────────────────────────────────────────────

print("=" * 60)
print("WEB FETCH AGENT — Mycelium Paper Verification")
print("via Semantic Scholar API — no downloads needed")
print("=" * 60)

results = []
for paper in MYCELIUM_PAPERS:
    result = process_paper(paper)
    results.append(result)

# Build output
verified_count = sum(1 for r in results if r["verified"])

output = {
    "dataset":        "Mycelium Material Properties — Verified",
    "site_name":      SITE_NAME,
    "version":        "1.0",
    "date_collected": "2026-03-19",
    "total_papers":   len(MYCELIUM_PAPERS),
    "verified_count": verified_count,
    "parameters":     results,
    "next_steps": [
        "Add more papers to MYCELIUM_PAPERS list",
        "Merge into biopod_master.json",
        "Use density values in buoyancy parametric calculation"
    ]
}

# Summary
print("\n" + "=" * 60)
print("SUMMARY")
print("=" * 60)
print(f"  Papers searched : {len(results)}")
print(f"  Verified        : {verified_count}")
print(f"  Unverified      : {len(results) - verified_count}")
print()
for r in results:
    status = "✓" if r["verified"] else "✗"
    print(f"  {status} {r['source'][:45]}")
    print(f"    {r['parameter']}: "
          f"{r['value_typical']} {r['unit']}")
    if r.get("mycelium_species"):
        print(f"    species: {r['mycelium_species']}")
    if r.get("substrate"):
        print(f"    substrate: {r['substrate']}")

save_to_file(output, "mycelium_verified.json")