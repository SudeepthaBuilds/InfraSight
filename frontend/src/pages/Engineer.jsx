import { useRef, useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Toast from "../components/Toast";
import socket from "../socket";

const BACKEND = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

const severityColors = {
  low: { text: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/30", hex: "#10b981" },
  medium: { text: "text-amber-400", bg: "bg-amber-500/10", border: "border-amber-500/30", hex: "#f59e0b" },
  high: { text: "text-red-400", bg: "bg-red-500/10", border: "border-red-500/30", hex: "#ef4444" },
};

const urgencyLabel = {
  immediate: { label: "⚠ Immediate action required", color: "text-red-400" },
  within_week: { label: "📅 Within a week", color: "text-amber-400" },
  within_month: { label: "🗓 Within a month", color: "text-emerald-400" },
};

const statusColor = {
  pending: "text-amber-400",
  "in-progress": "text-sky-400",
  completed: "text-emerald-400",
};

const statusNext = { pending: "in-progress", "in-progress": "completed" };

// ── Animated scan overlay ─────────────────────────────────────────────
function ScanOverlay() {
  return (
    <div className="absolute inset-0 pointer-events-none overflow-hidden">
      {/* Grid */}
      <div
        className="absolute inset-0 opacity-10"
        style={{
          backgroundImage: "linear-gradient(rgba(251,146,60,0.3) 1px, transparent 1px), linear-gradient(90deg, rgba(251,146,60,0.3) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
      />
      {/* Scan line */}
      <div
        className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-orange-400 to-transparent"
        style={{ animation: "scanline 2s linear infinite" }}
      />
      {/* Corner brackets */}
      {[
        "top-2 left-2 border-t-2 border-l-2",
        "top-2 right-2 border-t-2 border-r-2",
        "bottom-2 left-2 border-b-2 border-l-2",
        "bottom-2 right-2 border-b-2 border-r-2",
      ].map((cls, i) => (
        <div key={i} className={`absolute w-5 h-5 border-orange-400 ${cls}`} />
      ))}
      {/* Status text */}
      <div className="absolute top-3 left-1/2 -translate-x-1/2 text-[10px] font-display text-orange-400/80 tracking-[0.3em]">
        AI SCANNING...
      </div>
    </div>
  );
}

// ── Metric card ───────────────────────────────────────────────────────
function MetricCard({ label, value, sub }) {
  return (
    <div className="bg-black/40 border border-white/8 rounded-xl p-3 text-center flex flex-col gap-0.5">
      <div className="font-display text-white text-sm leading-tight">{value}</div>
      {sub && <div className="text-white/30 text-[9px] leading-tight">{sub}</div>}
      <div className="text-white/25 text-[9px] tracking-widest mt-0.5">{label}</div>
    </div>
  );
}

export default function Engineer() {
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const autoProcessingRef = useRef(false);
const lastAutoSubmitRef = useRef(0);

  const [cameraActive, setCameraActive] = useState(false);

  const [images, setImages] = useState([]);
  const [previewIdx, setPreviewIdx] = useState(0);
  const [toast, setToast] = useState(null);
  const [issues, setIssues] = useState([]);
  const [submitting, setSubmitting] = useState(false);

  // AI analysis state
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);

  // GPS state
  const [gpsStatus, setGpsStatus] = useState("idle");
  const [location, setLocation] = useState({ lat: null, lng: null });

  // Form
  const [roadType, setRoadType] = useState("arterial");

  // ── Fetch issues ──────────────────────────────────────────────────
  const fetchIssues = useCallback(async () => {
    try {
      const res = await fetch(`/issues`);
      const data = await res.json();
      setIssues(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error("Failed to fetch issues:", e);
      setIssues([]);
    }
  }, []);

  useEffect(() => {
    fetchIssues();
    socket.on("new_issue", fetchIssues);
    socket.on("update_issue", fetchIssues);
    return () => {
      socket.off("new_issue", fetchIssues);
      socket.off("update_issue", fetchIssues);
    };
  }, []);
  // Camera controls
const startCamera = async () => {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
      },
      audio: false,
    });

    streamRef.current = stream;
    console.log("Camera stream:", stream);
console.log("Video tracks:", stream.getVideoTracks());
console.log("Track settings:", stream.getVideoTracks()[0]?.getSettings());

    if (videoRef.current) {
      videoRef.current.srcObject = stream;
    }

    setCameraActive(true);
    setToast({ message: "Camera started successfully", type: "success" });
  } catch (error) {
    console.error("Camera error:", error);
    setToast({
      message: "Camera access failed. Check browser permissions.",
      type: "error",
    });
  }
};

const stopCamera = () => {
  if (streamRef.current) {
    streamRef.current.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  setCameraActive(false);
};

const captureFrame = () => {
  const video = videoRef.current;

  if (!video || !video.videoWidth) {
    setToast({ message: "Camera is not ready", type: "error" });
    return;
  }

  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  const context = canvas.getContext("2d");
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  const capturedImage = canvas.toDataURL("image/jpeg", 0.85);

  setImages([capturedImage]);
  setPreviewIdx(0);
  setAnalysis(null);

  setToast({ message: "Road frame captured!", type: "success" });
};
const captureAutomaticFrame = () => {
  const video = videoRef.current;

  if (!video || !video.videoWidth || !video.videoHeight) {
    return null;
  }

  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  const context = canvas.getContext("2d");
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  return canvas.toDataURL("image/jpeg", 0.85);
};
  // ── GPS ───────────────────────────────────────────────────────────
  const getGPS = () => {
    if (!navigator.geolocation) {
      setLocation({ lat: "", lng: "" });
      setGpsStatus("error");
      setToast({ message: "GPS is not supported by this device", type: "error" });
      return;
    }

    setGpsStatus("loading");

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocation({
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        });
        setGpsStatus("found");
      },
      () => {
        setLocation({ lat: "", lng: "" });
        setGpsStatus("error");
        setToast({ message: "GPS unavailable. Please enable location access.", type: "error" });
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  };
  const getCurrentGPS = () => {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("GPS is not supported"));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (error) => reject(error),
      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 3000,
      }
    );
  });
};
  useEffect(() => { getGPS(); }, []);

  // ── Upload ────────────────────────────────────────────────────────
  const handleUpload = (e) => {
    const files = Array.from(e.target.files);
    if (!files.length) return;
    setAnalysis(null);
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setImages((prev) => {
          const updated = [...prev, ev.target.result];
          setPreviewIdx(updated.length - 1);
          return updated;
        });
      };
      reader.readAsDataURL(file);
    });
    e.target.value = "";
  };

  const deleteImage = (idx) => {
    setImages((prev) => {
      const updated = prev.filter((_, i) => i !== idx);
      setPreviewIdx(Math.max(0, idx - 1));
      return updated;
    });
    setAnalysis(null);
  };

  // ── AI Analysis ───────────────────────────────────────────────────
  const runAnalysis = async () => {
    if (!images.length) {
      setToast({ message: "Upload at least one image first", type: "error" });
      return;
    }
    setAnalysis(null);
    setAnalyzing(true);
    try {
      const imageToAnalyze = images[previewIdx] ?? images[0];
      const res = await fetch(`${BACKEND}/issues/analyze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: imageToAnalyze, roadType }),
      });
      const data = await res.json();
      setAnalysis(data);
      if (data.detected) {
        setToast({ message: `${data.type?.toUpperCase()} detected — ${data.severity?.toUpperCase()} severity`, type: "success" });
      } else {
        setToast({ message: "No significant road damage detected", type: "warn" });
      }
    } catch {
      setToast({ message: "AI analysis failed. Is the AI analyzer running?", type: "error" });
    }
    setAnalyzing(false);
  };

  // ── Submit ────────────────────────────────────────────────────────
  const handleSubmit = async () => {
    if (!analysis?.detected) {
      setToast({ message: "No damage detected to submit", type: "error" });
      return;
    }
    if (!location.lat) {
      setToast({ message: "Waiting for GPS location", type: "error" });
      return;
    }
    setSubmitting(true);
    try {
      // Normalise confidence: Roboflow returns 0-100, legacy returned 0-1
      const confNorm = (analysis.confidence || 0) > 1
        ? analysis.confidence / 100
        : (analysis.confidence || 0);

      const body = {
        images,
        type: analysis.type,
        dimensions: { length: 0, width: 0, depth: 0 },   // depth unknown for Roboflow
        severity: analysis.severity,
        cost: analysis.total_cost_inr || 0,
        cost_range: analysis.cost_range || { min: 0, max: 0 },
        cost_breakdown: analysis.materials || {},
        repair_method: analysis.repair_method || analysis.groqReport?.repair_method || "None",
        urgency: analysis.urgency || analysis.groqReport?.urgency || "none",
        location: { lat: Number(location.lat), lng: Number(location.lng) },
        roadType,
        timestamp: new Date(),
        ai_report: analysis.groqReport?.repair_recommendation || analysis.ai_report || "Damage detected.",
        confidence: confNorm,
        status: "pending",
        admin_message: "",
      };
      await fetch(`/issues`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setToast({ message: "Issue submitted successfully!", type: "success" });
      setImages([]);
      setAnalysis(null);
      setPreviewIdx(0);
      getGPS();
    } catch {
      setToast({ message: "Submit failed", type: "error" });
    }
    setSubmitting(false);
  };
  // ── Automatic AI detection and issue submission ────────────────
const processAutomaticFrame = async () => {
  if (autoProcessingRef.current) return;

  const frame = captureAutomaticFrame();
  if (!frame) return;

  autoProcessingRef.current = true;

  try {
    // Step 1: Send frame for AI analysis
    const analyzeRes = await fetch(`${BACKEND}/issues/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        image: frame,
        roadType,
      }),
    });

    if (!analyzeRes.ok) {
  const errorBody = await analyzeRes.text();
  throw new Error(
    `AI analysis failed (${analyzeRes.status}): ${errorBody.slice(0, 500)}`
  );
}

    const data = await analyzeRes.json();

    // Step 2: Stop if no pothole is detected
    if (!data.detected) return;

    // Step 3: Avoid duplicate submissions during cooldown
    if (Date.now() - lastAutoSubmitRef.current < 30000) {
      console.log("Automatic submission skipped: cooldown active");
      return;
    }

    // Step 4: Get fresh GPS coordinates
    const gps = await getCurrentGPS();

    // Step 5: Prepare issue record
    const confidence = (data.confidence || 0) > 1
      ? data.confidence / 100
      : (data.confidence || 0);

    const body = {
      images: [frame],
      type: data.type || "Pothole",
      dimensions: { length: 0, width: 0, depth: 0 },
      severity: data.severity || "medium",
      cost: data.total_cost_inr || 0,
      cost_range: data.cost_range || { min: 0, max: 0 },
      cost_breakdown: data.materials || {},
      repair_method: data.repair_method || data.groqReport?.repair_method || "None",
      urgency: data.urgency || data.groqReport?.urgency || "none",
      location: gps,
      roadType,
      timestamp: new Date(),
      ai_report: data.groqReport?.repair_recommendation ||
        data.ai_report || "Damage detected automatically.",
      confidence,
      status: "pending",
      admin_message: "",
    };

    // Step 6: Automatically save the issue
    const submitRes = await fetch(`${BACKEND}/issues`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    if (!submitRes.ok) {
      throw new Error("Issue submission failed");
    }

    lastAutoSubmitRef.current = Date.now();

    setToast({
      message: "Pothole detected and issue submitted automatically!",
      type: "success",
    });

 
} catch (error) {
  console.error("Automatic detection error:", error);
  setToast({
    message: error.message || "Automatic AI detection failed",
    type: "error"
    });
  } finally {
    autoProcessingRef.current = false;
  }
};
// ── Automatic camera scanning loop ────────────────────────────
useEffect(() => {
  if (!cameraActive) return;

  const scanTimer = setInterval(() => {
    processAutomaticFrame();
  }, 5000);

  return () => clearInterval(scanTimer);
}, [cameraActive, roadType]);

  const updateStatus = async (id, status) => {
    await fetch(`/issues/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
  };

  const sc = analysis?.severity ? severityColors[analysis.severity] : null;
  const hasImages = images.length > 0;
  const previewSrc = hasImages ? images[previewIdx] : null;
  const urgInfo = analysis?.urgency ? urgencyLabel[analysis.urgency] : null;

// Attach camera stream after the video element is mounted
useEffect(() => {
  if (cameraActive && videoRef.current && streamRef.current) {
    videoRef.current.srcObject = streamRef.current;

    videoRef.current.play().catch((error) => {
      console.error("Video playback error:", error);
    });
  }
}, [cameraActive]);

// Stop camera when leaving the Engineer page
useEffect(() => {
  return () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };
}, []);

return (
    <div className="min-h-screen bg-[#0a0a0f] text-white">
      <style>{`
        @keyframes scanline {
          0% { top: 10%; opacity: 0; }
          5% { opacity: 1; }
          95% { opacity: 1; }
          100% { top: 90%; opacity: 0; }
        }
        @keyframes fadeUp {
          from { opacity: 0; transform: translateY(10px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .fade-up { animation: fadeUp 0.4s ease forwards; }
        @keyframes pulse-ring {
          0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(251,146,60, 0.4); }
          70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(251,146,60, 0); }
          100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(251,146,60, 0); }
        }
        .pulse-ring { animation: pulse-ring 2s ease infinite; }
      `}</style>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Header */}
      <div className="border-b border-white/5 px-6 py-4 flex items-center justify-between sticky top-0 bg-[#0a0a0f]/95 backdrop-blur z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/")} className="text-white/30 hover:text-white/70 text-sm transition-colors">←</button>
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-orange-400" />
            <span className="font-display text-orange-400 text-xs tracking-[0.25em]">FIELD ENGINEER</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full transition-colors ${
            gpsStatus === "found" ? "bg-emerald-400 pulse-ring" :
            gpsStatus === "loading" ? "bg-amber-400 animate-pulse" : "bg-red-400"
          }`} />
          <span className="text-white/30 text-[11px] font-display tracking-wider">
            {gpsStatus === "found" ? `${location.lat}, ${location.lng}` :
             gpsStatus === "loading" ? "ACQUIRING GPS..." : "NO GPS"}
          </span>
        </div>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-6 space-y-5">

        {/* ── Section 1: Capture / Upload ── */}
        <div className="rounded-2xl border border-white/8 bg-white/[0.015] p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <span className="text-white/20 font-display text-[10px]">01</span>
              <h2 className="font-display text-xs text-white/50 tracking-[0.2em]">CAPTURE IMAGE</h2>
            </div>
            <select
              value={roadType}
              onChange={(e) => setRoadType(e.target.value)}
              className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-xs text-white/70 focus:outline-none focus:border-orange-500/40 transition-colors"
            >
              <option value="arterial">Arterial Road</option>
              <option value="residential">Residential</option>
              <option value="highway">Highway</option>
              <option value="service">Service Road</option>
            </select>
          </div>

          {/* Main preview viewport */}
          <div className="relative bg-black rounded-xl overflow-hidden aspect-video mb-3 flex items-center justify-center border border-white/5">
          
             {cameraActive ? (
              <video
                ref={videoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-contain"
              />
            ) : previewSrc ? (
              <img
                src={previewSrc}
                alt="Preview"
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-3 text-white/15">
                <div className="w-14 h-14 rounded-2xl border-2 border-dashed border-white/10 flex items-center justify-center text-2xl">📷</div>
                <span className="text-xs font-display tracking-widest">NO FEED</span>
                <span className="text-[11px] text-white/10">Upload an image to begin</span>
              </div>
            )}
            {analyzing && <ScanOverlay />}

            {/* Image counter badge */}
            {hasImages && (
              <div className="absolute top-2 right-2 bg-black/70 border border-white/10 rounded-lg px-2 py-1 text-[11px] text-white/50 font-display">
                {previewIdx + 1} / {images.length}
              </div>
            )}

            {/* Detected overlay badge */}
            {analysis?.detected && !analyzing && (
              <div
                className="absolute top-2 left-2 px-2 py-1 rounded-lg text-[10px] font-display tracking-wider border"
                style={{
                  background: `${sc?.hex}22`,
                  borderColor: `${sc?.hex}55`,
                  color: sc?.hex,
                }}
              >
                ✓ {analysis.type?.toUpperCase()} · {analysis.severity?.toUpperCase()}
              </div>
            )}
          </div>
          {/* Camera controls */}
<div className="flex gap-2 mb-3">
  {!cameraActive ? (
    <button
      onClick={startCamera}
      className="flex-1 py-3 rounded-xl bg-orange-500/20 border border-orange-500/40 text-orange-300 text-xs font-display tracking-widest hover:bg-orange-500/30"
    >
      START CAMERA
    </button>
  ) : (
    <>
      <button
        onClick={captureFrame}
        className="flex-1 py-3 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 text-xs font-display tracking-widest"
      >
        CAPTURE FRAME
      </button>

      <button
        onClick={stopCamera}
        className="flex-1 py-3 rounded-xl bg-red-500/20 border border-red-500/40 text-red-300 text-xs font-display tracking-widest"
      >
        STOP CAMERA
      </button>
    </>
  )}
</div>
          {/* Thumbnails row */}
          {hasImages && (
            <div className="flex gap-2 mb-3 flex-wrap">
              {images.map((img, i) => (
                <div
                  key={i}
                  className={`relative group cursor-pointer rounded-lg overflow-hidden transition-all ${
                    i === previewIdx ? "ring-2 ring-orange-400 ring-offset-1 ring-offset-black" : "opacity-50 hover:opacity-90"
                  }`}
                  onClick={() => setPreviewIdx(i)}
                >
                  <img src={img} className="w-14 h-14 object-cover" alt={`img-${i}`} />
                  <button
                    onClick={(e) => { e.stopPropagation(); deleteImage(i); }}
                    className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-red-500 hover:bg-red-400 text-white text-[11px] hidden group-hover:flex items-center justify-center z-10 shadow-lg transition-all"
                    title="Remove image"
                  >×</button>
                </div>
              ))}
            </div>
          )}

          {/* Action buttons */}
          <div className="flex gap-2">
            <label className="flex-1 py-3 rounded-xl bg-white/5 border border-white/10 text-white/50 text-xs font-display hover:bg-white/10 hover:text-white/80 transition-all cursor-pointer flex items-center justify-center gap-2 tracking-wider">
              <span>📁</span> UPLOAD IMAGE
              <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden" onChange={handleUpload} />
            </label>

            {hasImages && (
              <button
                onClick={runAnalysis}
                disabled={analyzing}
                className={`flex-1 py-3 rounded-xl font-display text-xs tracking-widest transition-all disabled:opacity-40 ${
                  analysis
                    ? "bg-sky-500/20 border border-sky-500/40 text-sky-300 hover:bg-sky-500/30"
                    : "bg-orange-500/20 border border-orange-500/40 text-orange-300 hover:bg-orange-500/30"
                }`}
              >
                {analyzing ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-3.5 h-3.5 border border-orange-400 border-t-transparent rounded-full animate-spin" />
                    SCANNING...
                  </span>
                ) : analysis ? "🔄 RE-SCAN" : "🔍 SCAN IMAGE"}
              </button>
            )}
          </div>
        </div>

        {/* ── Section 2: AI Detection Result ── */}
        {(analyzing || analysis) && (
          <div className={`rounded-2xl border p-5 transition-all fade-up ${
            sc ? `${sc.bg} ${sc.border}` : "border-white/8 bg-white/[0.015]"
          }`}>
            <div className="flex items-center gap-2 mb-4">
              <span className="text-white/20 font-display text-[10px]">02</span>
              <h2 className="font-display text-xs text-white/50 tracking-[0.2em]">AI DETECTION</h2>
              {analysis && !analyzing && (
                <div className="ml-auto flex items-center gap-1.5">
                  <div className={`w-1.5 h-1.5 rounded-full ${analysis.detected ? "bg-orange-400" : "bg-white/30"}`} />
                  <span className="text-[10px] font-display text-white/30">
                    {analysis.detected ? "DAMAGE FOUND" : "CLEAR"}
                  </span>
                </div>
              )}
            </div>

            {analyzing && (
              <span className="flex items-center gap-3 text-white/40 py-4">
                <div className="w-4 h-4 border border-orange-400/60 border-t-transparent rounded-full animate-spin" />
                <span className="text-xs font-display tracking-wider">Roboflow AI scanning + Groq report...</span>
              </span>
            )}

            {!analyzing && analysis && (
              <div className="space-y-4">
                {/* Detection badges row */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`px-3 py-1.5 rounded-lg font-display text-[11px] tracking-wider border ${
                    analysis.detected
                      ? "bg-orange-500/20 text-orange-300 border-orange-500/30"
                      : "bg-white/5 text-white/30 border-white/10"
                  }`}>
                    {analysis.detected ? `✓ ${analysis.type?.toUpperCase()} DETECTED` : "✗ NO DAMAGE"}
                  </span>

                  {analysis.detected && (
                    <>
                      <span className={`px-3 py-1.5 rounded-lg font-display text-[11px] tracking-wider border ${sc?.bg} ${sc?.text} ${sc?.border}`}>
                        {analysis.severity?.toUpperCase()}
                      </span>
                      <span className="text-[11px] text-white/30 font-display ml-auto">
                        {typeof analysis.confidence === 'number' && analysis.confidence > 1
                          ? `${analysis.confidence.toFixed(1)}% confidence`
                          : `${Math.round((analysis.confidence || 0) * 100)}% confidence`}
                      </span>
                    </>
                  )}
                </div>

                {/* Annotated image from Roboflow + OpenCV */}
                {analysis.annotatedImage && (
                  <div className="rounded-xl overflow-hidden border border-white/8">
                    <div className="text-[10px] font-display text-white/25 tracking-widest px-3 pt-3 pb-1">ANNOTATED DETECTION</div>
                    <img src={analysis.annotatedImage} alt="Annotated" className="w-full object-contain" />
                  </div>
                )}

                {/* Groq repair recommendation */}
                {(analysis.groqReport?.repair_recommendation || analysis.ai_report) && (
                  <div className="bg-black/30 border border-white/5 rounded-xl px-4 py-3">
                    <div className="text-[10px] font-display text-white/25 tracking-widest mb-2">GROQ REPAIR REPORT</div>
                    <p className="text-sm text-white/70 leading-relaxed">
                      {analysis.groqReport?.repair_recommendation || analysis.ai_report}
                    </p>
                    {analysis.groqReport?.maintenance_notes && (
                      <p className="text-xs text-white/40 mt-2 leading-relaxed">
                        🔧 {analysis.groqReport.maintenance_notes}
                      </p>
                    )}
                  </div>
                )}

                {/* Roboflow detection metrics */}
                {analysis.detected && (
                  <div className="grid grid-cols-3 gap-2">
                    <MetricCard
                      label="AREA %"
                      value={`${(analysis.areaPercentage || 0).toFixed(2)}%`}
                      sub="of image covered"
                    />
                    <MetricCard
                      label="PIXEL AREA"
                      value={`${(analysis.pixelArea || 0).toLocaleString()}`}
                      sub="px² segmentation"
                    />
                    <MetricCard
                      label="DEPTH"
                      value="Unknown"
                      sub="RGB only"
                    />
                  </div>
                )}

                {/* Repair + Urgency chips */}
                {analysis.detected && (
                  <div className="flex gap-2 flex-wrap">
                    {analysis.repair_method && analysis.repair_method !== "None" && (
                      <span className="text-xs px-3 py-1.5 rounded-lg bg-sky-500/10 border border-sky-500/20 text-sky-300 font-display tracking-wider">
                        🔧 {analysis.repair_method}
                      </span>
                    )}
                    {urgInfo && (
                      <span className={`text-xs px-3 py-1.5 rounded-lg bg-white/5 border border-white/8 font-display tracking-wider ${urgInfo.color}`}>
                        {urgInfo.label}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── Section 3: Cost Breakdown ── */}
        {analysis?.detected && analysis.materials && (
          <div className="rounded-2xl border border-white/8 bg-white/[0.015] p-5 fade-up">
            <div className="flex items-center gap-2 mb-4">
              <span className="text-white/20 font-display text-[10px]">03</span>
              <h2 className="font-display text-xs text-white/50 tracking-[0.2em]">COST ESTIMATE</h2>
            </div>

            {/* Cost hero */}
            <div className="bg-gradient-to-r from-orange-500/10 to-amber-500/5 border border-orange-500/20 rounded-xl p-4 mb-4">
              <div className="flex items-end justify-between">
                <div>
                  <div className="text-white/30 text-[10px] font-display tracking-widest mb-1">ESTIMATED RANGE</div>
                  <div className="font-display text-2xl text-white">
                    ₹{(analysis.cost_range?.min || 0).toLocaleString()}
                    <span className="text-white/40 text-lg"> – </span>
                    ₹{(analysis.cost_range?.max || 0).toLocaleString()}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-white/30 text-[10px] font-display tracking-widest mb-1">BASE</div>
                  <div className="font-display text-orange-400 text-xl">
                    ₹{(analysis.total_cost_inr || 0).toLocaleString()}
                  </div>
                </div>
              </div>
            </div>

            {/* Line items */}
            <div className="space-y-1.5">
              {[
                { label: "Cement", qty: `${analysis.materials.cement_bags} bags`, cost: analysis.materials.cement_cost_inr },
                { label: "River Sand", qty: `${analysis.materials.sand_cft} cft`, cost: analysis.materials.sand_cost_inr },
                { label: "Aggregate (20mm)", qty: `${analysis.materials.aggregate_cft} cft`, cost: analysis.materials.aggregate_cost_inr },
                { label: "Bitumen VG-30", qty: `${analysis.materials.bitumen_kg} kg`, cost: analysis.materials.bitumen_cost_inr },
                { label: "Labor", qty: `${analysis.materials.labor_days} day(s)`, cost: analysis.materials.labor_cost_inr },
                { label: "Equipment Hire", qty: "—", cost: analysis.materials.equipment_cost_inr },
                { label: "Miscellaneous", qty: "—", cost: analysis.materials.misc_cost_inr },
              ].filter((r) => r.cost > 0).map(({ label, qty, cost }) => (
                <div key={label} className="flex items-center justify-between py-2 border-b border-white/[0.04]">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-white/65">{label}</span>
                    <span className="text-[10px] text-white/25 font-display">{qty}</span>
                  </div>
                  <span className="font-display text-xs text-white/70">₹{cost?.toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Section 4: GPS & Submit ── */}
        {analysis?.detected && (
          <div className="rounded-2xl border border-white/8 bg-white/[0.015] p-5 fade-up">
            <div className="flex items-center gap-2 mb-4">
              <span className="text-white/20 font-display text-[10px]">04</span>
              <h2 className="font-display text-xs text-white/50 tracking-[0.2em]">LOCATION & SUBMIT</h2>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-4">
              {[
                { label: "LATITUDE", val: location.lat },
                { label: "LONGITUDE", val: location.lng },
              ].map(({ label, val }) => (
                <div key={label}>
                  <label className="text-[10px] text-white/30 font-display tracking-widest block mb-1">{label}</label>
                  <div className="bg-black/30 border border-white/8 rounded-lg px-3 py-2.5 text-xs text-white/55 font-display">
                    {val || "—"}
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                onClick={getGPS}
                className="px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-white/40 text-xs font-display hover:bg-white/10 hover:text-white/60 transition-all tracking-wider"
              >
                🔄 RE-ACQUIRE
              </button>
              <button
                onClick={handleSubmit}
                disabled={submitting || !location.lat}
                className="flex-1 py-3 rounded-xl bg-gradient-to-r from-orange-500/25 to-amber-500/15 border border-orange-500/40 text-orange-300 font-display tracking-widest hover:from-orange-500/35 hover:to-amber-500/25 transition-all disabled:opacity-30 text-xs"
              >
                {submitting ? (
                  <span className="flex items-center justify-center gap-2">
                    <span className="w-3 h-3 border border-orange-400 border-t-transparent rounded-full animate-spin" />
                    SUBMITTING...
                  </span>
                ) : "SUBMIT ISSUE →"}
              </button>
            </div>
          </div>
        )}

        {/* ── Section 5: My Submissions ── */}
        <div className="rounded-2xl border border-white/8 bg-white/[0.015] p-5">
          <div className="flex items-center gap-2 mb-4">
            <span className="text-white/20 font-display text-[10px]">05</span>
            <h2 className="font-display text-xs text-white/50 tracking-[0.2em]">MY SUBMISSIONS</h2>
            {issues.length > 0 && (
              <span className="ml-auto bg-white/8 border border-white/10 rounded-full px-2 py-0.5 text-[10px] font-display text-white/40">
                {issues.length}
              </span>
            )}
          </div>

          {issues.length === 0 ? (
            <div className="text-center py-8 text-white/15 text-xs font-display tracking-widest">NO ISSUES YET</div>
          ) : (
            <div className="space-y-2">
              {issues.map((issue) => {
                const col = severityColors[issue.severity];
                return (
                  <div
                    key={issue._id}
                    className={`flex items-center gap-3 p-3 rounded-xl border transition-all ${
                      col?.border || "border-white/5"
                    } ${col?.bg || "bg-white/[0.02]"}`}
                  >
                    {issue.images?.[0] ? (
                      <img src={issue.images[0]} className="w-12 h-12 rounded-lg object-cover flex-shrink-0" alt="" />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-white/5 flex items-center justify-center text-lg flex-shrink-0">📍</div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap mb-0.5">
                        <span className="text-xs font-display text-white/80">{issue.type?.toUpperCase()}</span>
                        <span className={`text-[10px] font-display ${col?.text}`}>{issue.severity}</span>
                        <span className={`text-[10px] font-display ${statusColor[issue.status]}`}>• {issue.status}</span>
                      </div>
                      <div className="text-[11px] text-white/35">
                        ₹{(issue.cost || 0).toLocaleString()} · {issue.repair_method || "—"}
                      </div>
                      {issue.admin_message && (
                        <div className="text-[10px] text-sky-300/60 mt-0.5 truncate">
                          Admin: {issue.admin_message}
                        </div>
                      )}
                    </div>
                    {statusNext[issue.status] && (
                      <button
                        onClick={() => updateStatus(issue._id, statusNext[issue.status])}
                        className="text-[10px] px-2 py-1.5 rounded-lg bg-white/5 border border-white/10 text-white/35 font-display hover:bg-white/10 whitespace-nowrap transition-all"
                      >
                        → {statusNext[issue.status]}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
