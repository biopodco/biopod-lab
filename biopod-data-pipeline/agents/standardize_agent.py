import anthropic
import os
import json
from dotenv import load_dotenv

load_dotenv()

# client setup
client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))


def standardize_to_json(raw_text: str, zone: str, category: str) -> dict:
    """
    Takes raw text from research_agent and converts it to structured JSON.
    
    raw_text  = the text Claude returned from research_agent
    zone      = "freshwater", "brackish", or "coastal"
    category  = "hydrology", "materials", or "species"
    """

    # Telling claude ONLY return JSON, nothing else at all
    system_prompt = """You are a data standardization agent for the Biopod project.

Your only job is to convert ecological research text into strict JSON.

You must always return a JSON array (a list starting with [ and ending with ]).
Each item in the array represents one parameter and must follow this exact structure:

{
  "parameter": "short_snake_case_name",
  "value_min": number or null,
  "value_max": number or null,
  "value_typical": number or null,
  "unit": "string",
  "zone": "freshwater | brackish | coastal | all",
  "category": "hydrology | materials | species",
  "confidence": number between 0.0 and 1.0,
  "confidence_reason": "one sentence",
  "source": "Author, Year, Journal or Database",
  "source_type": "peer_reviewed | database | grey_literature",
  "verbatim_quote": "exact sentence from source or null if unavailable",
  "biopod_use": "what this parameter drives in the parametric system"
}

Rules:
- Return ONLY the JSON array. No explanation, no markdown, no extra text.
- If a value has no min/max, put the single value in value_typical and null in the others.
- confidence scores: 1.0=replicated peer reviewed, 0.8=single peer reviewed, 
  0.6=database, 0.4=modelled, 0.2=grey literature
- Never invent values. If something is unclear set confidence to 0.2 and explain why."""

    message = client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=500,
        system=system_prompt,
        messages=[
            {
                "role": "user",
                "content": f"""Convert this research text to JSON.
Zone: {zone}
Category: {category}

Research text:
{raw_text}"""
            }
        ]
    )

    # Get the raw text response
    response_text = message.content[0].text

    # Try to parse it as JSON
    # This strips those backticks before we try to parse
    cleaned = response_text.strip()
    if cleaned.startswith("```"):
        # Remove the first line (```json or ```)
        cleaned = cleaned.split("\n", 1)[1]
    if cleaned.endswith("```"):
        # Remove the last line (```)
        cleaned = cleaned.rsplit("\n", 1)[0]

    # If Claude accidentally added any extra text, this will catch it
    try:
        parsed = json.loads(cleaned)
        return cleaned
    except json.JSONDecodeError:
        # If parsing failed, print what Claude actually returned
        # so you can see what went wrong
        print("WARNING: Claude did not return valid JSON. Raw response:")
        print(response_text)
        return []


def save_to_file(data: list, filename: str):
    """Saves the JSON data to your output folder"""
    
    output_path = f"data/output/{filename}"
    
    with open(output_path, "w") as f:
        json.dump(data, f, indent=2)
    
    print(f"Saved {len(data)} parameters to {output_path}")


# --- Test it with one piece of research text ---

# This is a sample of what research_agent.py returned
# We're pasting it in manually just to test standardize_agent works
# Later this will be passed automatically between the two agents

test_research_text = """
PARAMETER: Flow velocity in coastal wetland channels
VALUE: 0.05-0.30
UNIT: m/s
SOURCE: Christiansen et al., 2000, Estuarine, Coastal and Shelf Science
SOURCE TYPE: peer-reviewed
CONFIDENCE: high
CONFIDENCE REASON: Field measurements across multiple European salt marsh channels.

PARAMETER: Flow velocity in coastal wetland channels (peak tidal flow)
VALUE: 0.20-0.50
UNIT: m/s
SOURCE: French & Stoddart, 1992, Earth Surface Processes and Landforms
SOURCE TYPE: peer-reviewed
CONFIDENCE: high
CONFIDENCE REASON: Peak velocities measured during spring tides in Norfolk salt marsh channels.
"""

print("Sending research text to standardize agent...")
print("="*60)

# Call the standardize function with our test text
result = standardize_to_json(
    raw_text=test_research_text,
    zone="coastal",
    category="hydrology"
)

# If result is a string, parse it first
if isinstance(result, str):
    result = json.loads(result)

# Print it nicely so you can read it
print(json.dumps(result, indent=2))

# Save it to your output folder
save_to_file(result, "test_hydrology.json")