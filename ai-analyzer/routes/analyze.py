"""
routes/analyze.py
Flask blueprint that handles POST /analyze.

Pipeline:
  1. Roboflow inference  → predictions
  2. If no predictions  → return damageDetected: false immediately
  3. Severity engine    → area, severity per prediction
  4. Groq report        → structured repair recommendation
  5. OpenCV annotation  → annotated image overlay
  6. Build & return API response
"""

import logging

from flask import Blueprint, request, jsonify

from services.roboflow_detector import detect
from services.severity import analyse_prediction
from services.groq_report import generate_report
from services.annotation import decode_base64_image, annotate, encode_to_base64

logger = logging.getLogger(__name__)

analyze_bp = Blueprint("analyze", __name__)


@analyze_bp.route("/analyze", methods=["POST"])
def analyze():
    """
    POST /analyze
    Body: { "image": "<base64>", "roadType": "arterial" }
    """
    data = request.get_json(silent=True)

    if not data or "image" not in data:
        return jsonify({"error": "Missing 'image' in request body"}), 400

    base64_image: str = data["image"]
    road_type: str = data.get("roadType", "arterial")

    # ── Step 1: Roboflow detection ────────────────────────────────
    try:
        detection = detect(base64_image)
    except Exception as exc:
        logger.error("Roboflow detection failed: %s", exc, exc_info=True)
        return jsonify({"error": f"Detection failed: {exc}", "damageDetected": False}), 500

    if not detection["damageDetected"]:
        return jsonify({
            "damageDetected": False,
            "message": "No potholes detected.",
            "predictions": [],
        }), 200

    predictions = detection["predictions"]
    img_w = detection["imageWidth"]
    img_h = detection["imageHeight"]

    # Use the highest-confidence prediction as the primary one
    primary = max(predictions, key=lambda p: p["confidence"])

    # ── Step 2: Severity + area ───────────────────────────────────
    sev_info = analyse_prediction(primary, img_w, img_h)
    severity = sev_info["severity"]
    pixel_area = sev_info["pixel_area"]
    area_pct = sev_info["area_percentage"]

    # Confidence as percentage (0-100)
    confidence_pct = round(primary["confidence"] * 100, 1)

    # ── Step 3: Groq report ───────────────────────────────────────
    try:
        groq_report = generate_report(
            damage_type=primary["class"],
            confidence=confidence_pct,
            severity=severity,
            area_percentage=area_pct,
            road_type=road_type,
        )
    except Exception as exc:
        logger.warning("Groq report skipped: %s", exc)
        groq_report = {}

    # ── Step 4: Annotated image ────────────────────────────────────
    annotated_b64 = ""
    try:
        image_np = decode_base64_image(base64_image)
        if image_np is not None:
            severities = [analyse_prediction(p, img_w, img_h)["severity"] for p in predictions]
            annotated_np = annotate(image_np, predictions, severities)
            annotated_b64 = encode_to_base64(annotated_np)
    except Exception as exc:
        logger.warning("Annotation failed (non-fatal): %s", exc)

    # ── Step 5: Build response ────────────────────────────────────
    # Convert bbox to xyxy format for frontend convenience
    def bbox_to_xyxy(bbox: dict, iw: int, ih: int) -> dict:
        cx = bbox.get("x", 0)
        cy = bbox.get("y", 0)
        bw = bbox.get("width", 0)
        bh = bbox.get("height", 0)
        return {
            "x1": max(0, cx - bw / 2),
            "y1": max(0, cy - bh / 2),
            "x2": min(iw, cx + bw / 2),
            "y2": min(ih, cy + bh / 2),
            "width": bw,
            "height": bh,
        }

    response = {
        "damageDetected": True,
        "type": primary["class"],
        "confidence": confidence_pct,
        "severity": severity,
        "boundingBox": bbox_to_xyxy(primary["bbox"], img_w, img_h),
        "polygon": primary.get("polygon", []),
        "pixelArea": pixel_area,
        "areaPercentage": area_pct,
        "depth": "Unknown",
        "groqReport": groq_report,
        "annotatedImage": annotated_b64,
        # Legacy fields kept for backend/issues.js compatibility
        "detected": True,
        "confidence_raw": primary["confidence"],
    }

    return jsonify(response), 200
