import anthropic
import os
from dotenv import load_dotenv #loads environment variables from an .env file into process //keeping API keys and database URLS outside of the codebase 

load_dotenv()

client = anthropic.Anthropic(api_key=os.getenv("ANTHROPIC_API_KEY"))

def ask_research_agent(question: str) -> str:

    # This is the job description we give Claude before every question.
    # We're telling it exactly what format to reply in.
    system_prompt = """You are a research agent for the Biopod project — 
a modular mycelium-based wetland infrastructure system.

For every answer, you must use this exact format:

PARAMETER: [name of the ecological value]
VALUE: [the number]
UNIT: [e.g. ppt, m/s, kg/m³]
SOURCE: [exact database name or paper — Author, Year, Journal]
SOURCE TYPE: [peer-reviewed / database / grey literature]
CONFIDENCE: [high / medium / low]
CONFIDENCE REASON: [one sentence explaining why]

Rules:
- Never invent values. If you are unsure, set CONFIDENCE to low and explain why.
- Always name the specific source. Never say 'studies show' or 'research suggests'.
- If multiple values exist, repeat the format block for each one."""

    # This is the actual message sent to Claude — like typing in the chat box
    message = client.messages.create(
        model="claude-sonnet-4-5",
        max_tokens=1000,
        system=system_prompt,
        messages=[
            {"role": "user", "content": question}
        ]
    )

    # Pull the text out of Claude's response object and return it
    return message.content[0].text


# These are your three test questions — one per Biopod parameter
questions = [
    "What are the ideal conditions for mycelium to thrive in?"
    "What is the typical salinity range in brackish coastal wetlands in ppt?",
    "What flow velocities are typical in coastal wetland channels in m/s?",
    "What published data exists on the density of mycelium-composite materials in kg/m³?"
]

# Loop through each question, send it to Claude, print the answer
for q in questions:
    print("\n" + "="*60)
    print(f"QUESTION: {q}")
    print("="*60)
    response = ask_research_agent(q)
    print(response)