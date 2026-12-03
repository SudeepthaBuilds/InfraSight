"""
analyzer.py – DEPRECATED
This file is intentionally empty.

All detection logic has been migrated to:
  services/roboflow_detector.py  – Roboflow inference
  services/severity.py           – Severity classification
  services/groq_report.py        – Groq repair report
  services/annotation.py         – OpenCV annotation
  routes/analyze.py              – Flask route orchestrator
  app.py                         – Flask entry point

The old YOLO-based / CV-heuristic PotholeAnalyzer class has been REMOVED.
"""

raise ImportError(
    "analyzer.py is deprecated. "
    "Import from services.roboflow_detector, services.severity, "
    "services.groq_report, or services.annotation instead."
)
