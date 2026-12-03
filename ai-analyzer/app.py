"""
app.py – InfraSight AI Analyzer
Flask entry point.

Architecture:
  User Upload → React Frontend → Express Backend → Flask AI Service
             → Roboflow Inference → Severity Engine → Groq Report → Response
"""

import logging
import os

from dotenv import load_dotenv
from flask import Flask, jsonify
from flask_cors import CORS

# Load environment variables from the co-located .env (if present)
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

from routes.analyze import analyze_bp  # noqa: E402  (import after load_dotenv)

# ── Logging ────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s  %(levelname)-8s  %(name)s  %(message)s",
)
logger = logging.getLogger(__name__)

# ── Flask app ──────────────────────────────────────────────────────────
app = Flask(__name__)
CORS(app)

# Register blueprints
app.register_blueprint(analyze_bp)


# ── Health check ───────────────────────────────────────────────────────
@app.route("/health", methods=["GET"])
def health():
    return jsonify({"status": "ok", "service": "infrasight-ai-analyzer", "engine": "roboflow"}), 200


# ── Root info endpoint ─────────────────────────────────────────────────
@app.route("/", methods=["GET"])
def index():
    return jsonify(
        {
            "service": "InfraSight AI Analyzer",
            "version": "2.0.0",
            "engine": "Roboflow detection-potholes-classes/4",
            "endpoints": {
                "GET  /health": "Health check",
                "POST /analyze": "Analyse road image — body: { image, roadType }",
            },
        }
    )


# ── Entry point ────────────────────────────────────────────────────────
if __name__ == "__main__":
    port = int(os.environ.get("ANALYZER_PORT", 5001))
    logger.info("Starting InfraSight AI Analyzer on port %d", port)
    app.run(host="0.0.0.0", port=port, debug=False)
