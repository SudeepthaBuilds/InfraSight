"""
Groq report generation service.
Groq ONLY receives structured JSON — never image pixels.
It generates: repair_recommendation, urgency, repair_method,
estimated_materials, approximate_repair_cost, maintenance_notes.
"""

import os
import json
import logging

import requests

logger = logging.getLogger(__name__)

GROQ_API_URL = "https://api.groqcloud.com/openai/v1/chat/completions"
# Production Groq endpoint:
GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions"
GROQ_MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile")


def generate_report(
    damage_type: str,
    confidence: float,
    severity: str,
    area_percentage: float,
    road_type: str = "arterial",
) -> dict:
    """
    Send structured damage metadata to Groq and return a repair report.

    Parameters
    ----------
    damage_type     : e.g. "Pothole"
    confidence      : 0-100 (percentage)
    severity        : "low" | "medium" | "high"
    area_percentage : percent of image covered
    road_type       : e.g. "arterial"

    Returns
    -------
    dict with keys:
        repair_recommendation, urgency, repair_method,
        estimated_materials, approximate_repair_cost, maintenance_notes
    """
    api_key = os.environ.get("GROQ_API_KEY", "")
    if not api_key or not api_key.startswith("gsk_"):
        logger.warning("Groq API key missing — returning fallback report")
        return _fallback_report(severity)

    payload = {
        "type": damage_type,
        "confidence": round(confidence, 1),
        "severity": severity.capitalize(),
        "area_percent": round(area_percentage, 2),
        "road_type": road_type,
    }

    prompt = (
        "You are a civil infrastructure repair expert for Hyderabad municipal roads. "
        "You receive structured JSON data from an AI road damage detector. "
        "You must NOT attempt to see or analyse any image. "
        "Based ONLY on the following damage metadata, generate a concise repair report.\n\n"
        f"DAMAGE METADATA: {json.dumps(payload)}\n\n"
        "Return ONLY valid JSON (no markdown, no code fences) with EXACTLY these keys:\n"
        "{\n"
        '  "repair_recommendation": "<2-3 sentence action plan>",\n'
        '  "urgency": "immediate" | "within_week" | "within_month",\n'
        '  "repair_method": "Cold Mix Patching" | "Hot Mix Patching" | "Full Depth Reclamation",\n'
        '  "estimated_materials": "<brief materials list>",\n'
        '  "approximate_repair_cost": "<cost range in INR e.g. ₹2,000 – ₹5,000>",\n'
        '  "maintenance_notes": "<1-2 sentence follow-up guidance>"\n'
        "}"
    )

    try:
        resp = requests.post(
            GROQ_API_URL,
            json={
                "model": GROQ_MODEL,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.3,
                "max_tokens": 400,
            },
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            timeout=20,
        )
        resp.raise_for_status()

        content = resp.json()["choices"][0]["message"]["content"].strip()

        # Strip accidental markdown fences
        if content.startswith("```"):
            content = content.split("```")[1]
            if content.startswith("json"):
                content = content[4:]

        report = json.loads(content)
        logger.info("Groq report generated successfully for severity=%s", severity)
        return report

    except Exception as exc:
        logger.error("Groq report generation failed: %s", exc, exc_info=True)
        return _fallback_report(severity)


def _fallback_report(severity: str) -> dict:
    """Static fallback report used when Groq is unavailable."""
    severity = severity.lower()

    if severity == "high":
        return {
            "repair_recommendation": (
                "Immediate repair required. The pothole poses a serious risk to vehicles "
                "and pedestrians. Deploy a patching crew within 24 hours."
            ),
            "urgency": "immediate",
            "repair_method": "Full Depth Reclamation",
            "estimated_materials": "Bituminous mix, aggregate, bonding agent",
            "approximate_repair_cost": "₹8,000 – ₹20,000",
            "maintenance_notes": (
                "Re-inspect within 30 days post-repair. Monitor drainage to prevent recurrence."
            ),
        }
    elif severity == "medium":
        return {
            "repair_recommendation": (
                "Schedule repair within the week. Apply hot-mix patching to restore "
                "surface integrity and prevent further deterioration."
            ),
            "urgency": "within_week",
            "repair_method": "Hot Mix Patching",
            "estimated_materials": "Hot bituminous mix, compactor",
            "approximate_repair_cost": "₹3,000 – ₹8,000",
            "maintenance_notes": (
                "Seal adjacent micro-cracks to prevent water ingress. Follow-up in 60 days."
            ),
        }
    else:
        return {
            "repair_recommendation": (
                "Schedule routine maintenance within the month. "
                "Cold-mix patching is adequate for this minor defect."
            ),
            "urgency": "within_month",
            "repair_method": "Cold Mix Patching",
            "estimated_materials": "Cold-mix bitumen, hand tools",
            "approximate_repair_cost": "₹500 – ₹2,000",
            "maintenance_notes": (
                "Monitor for expansion. Include in next scheduled maintenance cycle."
            ),
        }
