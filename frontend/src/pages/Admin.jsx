import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import Toast from "../components/Toast";
import socket from "../socket";

const BACKEND = import.meta.env.VITE_BACKEND_URL || "http://localhost:5000";

// Fix default marker icon broken by webpack/vite
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png",
});

const SEV_COLOR = { high: "#ef4444", medium: "#f59e0b", low: "#10b981" };
const SEV_BG = { high: "bg-red-500/10 border-red-500/25", medium: "bg-amber-500/10 border-amber-500/25", low: "bg-emerald-500/10 border-emerald-500/25" };
const STATUS_COLOR = {
  pending: { text: "text-amber-400", bg: "bg-amber-500/10", border: "border-amber-500/20", dot: "#f59e0b" },
  "in-progress": { text: "text-sky-400", bg: "bg-sky-500/10", border: "border-sky-500/20", dot: "#38bdf8" },
  completed: { text: "text-emerald-400", bg: "bg-emerald-500/10", border: "border-emerald-500/20", dot: "#10b981" },
};

const URGENCY_LABEL = {
  immediate: { label: "Immediate", color: "text-red-400" },
  within_week: { label: "Within week", color: "text-amber-400" },
  within_month: { label: "Within month", color: "text-emerald-400" },
};

function makeIcon(severity) {
  const color = SEV_COLOR[severity] || "#888";
  return L.divIcon({
    html: `<div style="
      width:14px;height:14px;border-radius:50%;
      background:${color};
      border:2px solid rgba(255,255,255,0.85);
      box-shadow:0 0 12px ${color}99, 0 2px 8px rgba(0,0,0,0.5);
    "></div>`,
    className: "",
    iconSize: [14, 14],
    iconAnchor: [7, 7],
  });
}

function makePulsingIcon(severity) {
  const color = SEV_COLOR[severity] || "#888";
  return L.divIcon({
    html: `<div style="position:relative;width:20px;height:20px;">
      <div style="
        position:absolute;inset:0;border-radius:50%;
        background:${color}33;
        animation:ripple 1.5s ease-out infinite;
      "></div>
      <div style="
        position:absolute;inset:3px;border-radius:50%;
        background:${color};
        border:2px solid rgba(255,255,255,0.9);
        box-shadow:0 0 14px ${color}cc;
      "></div>
    </div>`,
    className: "",
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

// ── Compact stat pill ─────────────────────────────────────────────────
function StatBadge({ label, value, color = "text-white" }) {
  return (
    <div className="flex flex-col items-center py-3 px-4">
      <div className={`font-display text-xl font-bold leading-none mb-1 ${color}`}>{value}</div>
      <div className="text-[10px] font-display text-white/25 tracking-widest">{label}</div>
    </div>
  );
}

export default function Admin() {
  const navigate = useNavigate();
  const mapContainer = useRef(null);
  const mapInstance = useRef(null);
  const markersRef = useRef([]);

  const [issues, setIssues] = useState([]);
  const [selected, setSelected] = useState(null);
  const [msgInput, setMsgInput] = useState("");
  const [toast, setToast] = useState(null);
  const [filter, setFilter] = useState("all");
  const [imgModalSrc, setImgModalSrc] = useState(null);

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
    socket.on("new_issue", (issue) => setIssues((p) => [issue, ...p]));
    socket.on("update_issue", (upd) => {
      setIssues((p) => p.map((i) => (i._id === upd._id ? upd : i)));
      setSelected((p) => (p?._id === upd._id ? upd : p));
    });
    return () => { socket.off("new_issue"); socket.off("update_issue"); };
  }, []);

  // ── Init Leaflet map ──────────────────────────────────────────────
  useEffect(() => {
    if (!mapContainer.current || mapInstance.current) return;

    const map = L.map(mapContainer.current, {
      center: [17.385, 78.4867],
      zoom: 12,
      zoomControl: false,
    });

    // OpenStreetMap tiles — no API key required
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
}).addTo(map);

    L.control.zoom({ position: "bottomright" }).addTo(map);
    mapInstance.current = map;

    return () => {
      map.remove();
      mapInstance.current = null;
    };
  }, []);

  // ── Update markers when issues change ────────────────────────────
  useEffect(() => {
    const map = mapInstance.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const validIssues = issues.filter((i) => i.location?.lat && i.location?.lng);
    const isSelected = (issue) => selected?._id === issue._id;

    validIssues.forEach((issue) => {
      const icon = isSelected(issue) ? makePulsingIcon(issue.severity) : makeIcon(issue.severity);
      const marker = L.marker([issue.location.lat, issue.location.lng], { icon }).addTo(map);

      marker.bindPopup(`
        <div style="font-family:'Space Mono',monospace;min-width:180px;background:#111;color:#e8e8f0;border-radius:8px;padding:12px;border:1px solid #333;">
          <div style="font-size:11px;color:#888;margin-bottom:6px;letter-spacing:0.1em;">${issue.type?.toUpperCase() || "ISSUE"}</div>
          <div style="font-size:13px;font-weight:600;margin-bottom:8px;color:${SEV_COLOR[issue.severity]}">
            ${issue.severity?.toUpperCase()} SEVERITY
          </div>
          <div style="font-size:11px;color:#aaa;line-height:1.8">
            Cost: <b style="color:#fff">₹${(issue.cost || 0).toLocaleString()}</b><br/>
            Status: <b style="color:#fff">${issue.status}</b><br/>
            ${issue.repair_method ? `Method: <b style="color:#fff">${issue.repair_method}</b>` : ""}
          </div>
        </div>
      `, { maxWidth: 240, className: "dark-popup" });

      marker.on("click", () => {
        setSelected(issue);
        setMsgInput("");
      });
      markersRef.current.push(marker);
    });

    if (validIssues.length > 0 && markersRef.current.length > 0) {
      const group = L.featureGroup(markersRef.current);
      map.fitBounds(group.getBounds().pad(0.2), { maxZoom: 14 });
    }
  }, [issues, selected]);

  // ── Approval actions ──────────────────────────────────────────────
  const patch = async (id, body) => {
    const res = await fetch(`/issues/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return res.json();
  };

  const approve = async () => {
    if (!selected) return;
    await patch(selected._id, { approved: true, admin_message: msgInput || "Approved for repair", status: "in-progress" });
    setToast({ message: "Issue approved", type: "success" });
    setMsgInput("");
  };

  const reject = async () => {
    if (!selected) return;
    await patch(selected._id, { approved: false, admin_message: msgInput || "Rejected" });
    setToast({ message: "Issue rejected", type: "error" });
    setMsgInput("");
  };

  const markComplete = async () => {
    if (!selected) return;
    await patch(selected._id, { status: "completed" });
    setToast({ message: "Marked as completed", type: "success" });
  };

  // ── Stats ─────────────────────────────────────────────────────────
  const stats = {
    total: issues.length,
    high: issues.filter((i) => i.severity === "high").length,
    pending: issues.filter((i) => i.status === "pending").length,
    budget: issues.reduce((a, b) => a + (b.cost || 0), 0),
  };

  const filtered = filter === "all" ? issues : issues.filter(
    (i) => i.severity === filter || i.status === filter
  );

  const selSC = selected ? STATUS_COLOR[selected.status] : null;

  return (
    <div className="h-screen bg-[#0a0a0f] text-white flex flex-col overflow-hidden">
      <style>{`
        @keyframes ripple {
          0% { transform: scale(0.8); opacity: 0.8; }
          100% { transform: scale(2.5); opacity: 0; }
        }
        .dark-popup .leaflet-popup-content-wrapper {
          background: transparent !important;
          box-shadow: none !important;
          padding: 0 !important;
        }
        .dark-popup .leaflet-popup-tip {
          background: #333 !important;
        }
        @keyframes slideIn {
          from { opacity: 0; transform: translateX(10px); }
          to { opacity: 1; transform: translateX(0); }
        }
        .slide-in { animation: slideIn 0.25s ease forwards; }
      `}</style>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}

      {/* Image modal */}
      {imgModalSrc && (
        <div
          className="fixed inset-0 bg-black/90 z-[9999] flex items-center justify-center p-4"
          onClick={() => setImgModalSrc(null)}
        >
          <img src={imgModalSrc} className="max-w-full max-h-full rounded-xl shadow-2xl" alt="Full size" />
        </div>
      )}

      {/* Header */}
      <div className="border-b border-white/5 px-6 py-3.5 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/")} className="text-white/30 hover:text-white/70 text-sm transition-colors">←</button>
          <div className="w-px h-4 bg-white/10" />
          <div className="flex items-center gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-sky-400" />
            <span className="font-display text-sky-400 text-xs tracking-[0.25em]">ADMIN DASHBOARD</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-white/30 text-[11px] font-display tracking-wider">LIVE</span>
          </div>
        </div>
      </div>

      {/* Stats strip */}
      <div className="grid grid-cols-4 border-b border-white/5 flex-shrink-0 bg-black/20">
        <StatBadge label="TOTAL" value={stats.total} />
        <StatBadge label="HIGH SEV" value={stats.high} color="text-red-400" />
        <StatBadge label="PENDING" value={stats.pending} color="text-amber-400" />
        <StatBadge label="BUDGET" value={`₹${(stats.budget / 1000).toFixed(0)}K`} color="text-sky-400" />
      </div>

      {/* Main layout */}
      <div className="flex flex-1 overflow-hidden">

        {/* Map */}
        <div className="flex-1 relative">
          <div ref={mapContainer} className="w-full h-full" />

          {/* Severity legend */}
          <div className="absolute top-3 left-3 z-[1000] flex gap-2">
            {Object.entries(SEV_COLOR).map(([sev, color]) => (
              <button
                key={sev}
                onClick={() => setFilter((f) => (f === sev ? "all" : sev))}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg backdrop-blur-md text-xs font-display transition-all border ${
                  filter === sev
                    ? "bg-white/20 border-white/30 shadow-lg"
                    : "bg-black/60 border-white/10 hover:bg-black/80"
                }`}
              >
                <div className="w-2 h-2 rounded-full" style={{ background: color }} />
                <span className="text-white/75">{sev}</span>
              </button>
            ))}
          </div>

          {/* Issue count overlay */}
          {filtered.length > 0 && (
            <div className="absolute bottom-4 left-3 z-[1000]">
              <div className="bg-black/70 backdrop-blur-sm border border-white/10 rounded-lg px-3 py-2 text-[11px] font-display text-white/50 tracking-wider">
                {filtered.length} ISSUE{filtered.length !== 1 ? "S" : ""} ON MAP
              </div>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="w-80 border-l border-white/5 flex flex-col overflow-hidden bg-[#0a0a0f]">

          {/* Filter bar */}
          <div className="px-4 py-3 border-b border-white/5 flex items-center justify-between flex-shrink-0">
            <span className="text-xs font-display text-white/35 tracking-widest">ISSUES</span>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              className="bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-[10px] text-white/50 focus:outline-none focus:border-sky-500/40 transition-colors"
            >
              <option value="all">All</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="pending">Pending</option>
              <option value="in-progress">In Progress</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          {/* Issue list */}
          <div className="flex-1 overflow-y-auto">
            {filtered.length === 0 && (
              <div className="p-8 text-center text-white/15 text-xs font-display tracking-widest">
                NO ISSUES
              </div>
            )}

            {filtered.map((issue) => {
              const sev = SEV_COLOR[issue.severity];
              const stCol = STATUS_COLOR[issue.status];
              const isSelected = selected?._id === issue._id;
              return (
                <div
                  key={issue._id}
                  onClick={() => {
                    setSelected(isSelected ? null : issue);
                    setMsgInput("");
                    if (!isSelected && issue.location?.lat && mapInstance.current) {
                      mapInstance.current.flyTo([issue.location.lat, issue.location.lng], 16, { duration: 0.8 });
                    }
                  }}
                  className={`p-3 border-b border-white/[0.04] cursor-pointer transition-all ${
                    isSelected
                      ? "bg-sky-500/8 border-l-2 border-l-sky-400"
                      : "hover:bg-white/[0.025]"
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    {issue.images?.[0] ? (
                      <img src={issue.images[0]} className="w-11 h-11 rounded-lg object-cover flex-shrink-0 border border-white/8" alt="" />
                    ) : (
                      <div className="w-11 h-11 rounded-lg bg-white/5 border border-white/8 flex items-center justify-center text-sm flex-shrink-0">📍</div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <div
                          className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                          style={{ background: sev || "#888" }}
                        />
                        <span className="text-xs font-display text-white/80 truncate">{issue.type?.toUpperCase()}</span>
                        <span
                          className="text-[9px] font-display ml-auto px-1.5 py-0.5 rounded flex-shrink-0"
                          style={{ background: `${sev}22`, color: sev }}
                        >
                          {issue.severity}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] text-white/35">₹{(issue.cost || 0).toLocaleString()}</span>
                        <span className={`text-[9px] font-display ${stCol?.text}`}>• {issue.status}</span>
                      </div>
                      {issue.urgency && (
                        <div className={`text-[9px] mt-0.5 ${URGENCY_LABEL[issue.urgency]?.color || "text-white/20"}`}>
                          {URGENCY_LABEL[issue.urgency]?.label || issue.urgency}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Detail + Approval Panel */}
          {selected && (
            <div className="border-t border-white/10 bg-[#0d0d14] flex-shrink-0 max-h-[62%] overflow-y-auto slide-in">
              <div className="p-4 space-y-3">
                {/* Panel header */}
                <div className="flex items-center justify-between">
                  <div className="font-display text-[10px] text-white/35 tracking-widest">
                    REVIEW · {selected.type?.toUpperCase()}
                  </div>
                  <button
                    onClick={() => setSelected(null)}
                    className="text-white/20 hover:text-white/50 text-sm transition-colors"
                  >
                    ×
                  </button>
                </div>

                {/* Image */}
                {selected.images?.[0] && (
                  <div
                    className="cursor-zoom-in"
                    onClick={() => setImgModalSrc(selected.images[0])}
                    title="Click to enlarge"
                  >
                    <img
                      src={selected.images[0]}
                      className="w-full h-28 object-cover rounded-xl border border-white/8 hover:border-white/20 transition-colors"
                      alt="Issue"
                    />
                    {selected.images.length > 1 && (
                      <div className="text-[9px] text-white/25 font-display text-center mt-1">
                        {selected.images.length} IMAGES
                      </div>
                    )}
                  </div>
                )}

                {/* Status badge */}
                {selSC && (
                  <div className={`flex items-center gap-2 px-3 py-2 rounded-lg border ${selSC.bg} ${selSC.border}`}>
                    <div className="w-1.5 h-1.5 rounded-full" style={{ background: selSC.dot }} />
                    <span className={`text-[10px] font-display ${selSC.text} tracking-wider`}>
                      {selected.status?.toUpperCase()}
                    </span>
                    {selected.approved === true && (
                      <span className="ml-auto text-[9px] text-emerald-400 font-display">✓ APPROVED</span>
                    )}
                    {selected.approved === false && (
                      <span className="ml-auto text-[9px] text-red-400 font-display">✗ REJECTED</span>
                    )}
                  </div>
                )}

                {/* AI Field Report */}
                {selected.ai_report && (
                  <div className="bg-sky-500/5 border border-sky-500/15 rounded-xl px-3 py-2.5">
                    <div className="text-[9px] font-display text-sky-400/60 tracking-widest mb-1.5">AI FIELD REPORT</div>
                    <p className="text-[11px] text-white/55 leading-relaxed">{selected.ai_report}</p>
                  </div>
                )}

                {/* Detail grid */}
                <div className="grid grid-cols-2 gap-1.5">
                  {[
                    { label: "Cost", value: `₹${(selected.cost || 0).toLocaleString()}` },
                    { label: "Severity", value: selected.severity, color: SEV_COLOR[selected.severity] },
                    { label: "Method", value: selected.repair_method || "—" },
                    { label: "Urgency", value: URGENCY_LABEL[selected.urgency]?.label || selected.urgency?.replace("_", " ") || "—" },
                    { label: "Road Type", value: selected.roadType || "—" },
                    { label: "Confidence", value: selected.confidence ? `${Math.round(selected.confidence * 100)}%` : "—" },
                  ].map(({ label, value, color }) => (
                    <div key={label} className="bg-white/[0.03] border border-white/5 rounded-lg p-2">
                      <div className="text-white/25 text-[9px] font-display tracking-wider mb-0.5">{label}</div>
                      <div className="text-xs font-display" style={color ? { color } : { color: "#fff" }}>
                        {value}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Dimensions */}
                {selected.dimensions && (selected.dimensions.length || selected.dimensions.width || selected.dimensions.depth) && (
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { label: "L", value: `${selected.dimensions.length || 0}m` },
                      { label: "W", value: `${selected.dimensions.width || 0}m` },
                      { label: "D", value: `${selected.dimensions.depth || 0}m` },
                    ].map(({ label, value }) => (
                      <div key={label} className="bg-white/[0.03] border border-white/5 rounded-lg p-2 text-center">
                        <div className="text-xs font-display text-white/70">{value}</div>
                        <div className="text-[9px] text-white/25">{label}</div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Cost breakdown mini */}
                {selected.cost_breakdown && (
                  <div className="space-y-1">
                    <div className="text-[9px] font-display text-white/25 tracking-widest">COST BREAKDOWN</div>
                    {[
                      { label: "Cement", cost: selected.cost_breakdown.cement_cost_inr },
                      { label: "Sand", cost: selected.cost_breakdown.sand_cost_inr },
                      { label: "Aggregate", cost: selected.cost_breakdown.aggregate_cost_inr },
                      { label: "Bitumen", cost: selected.cost_breakdown.bitumen_cost_inr },
                      { label: "Labor", cost: selected.cost_breakdown.labor_cost_inr },
                      { label: "Equipment", cost: selected.cost_breakdown.equipment_cost_inr },
                    ].filter((r) => r.cost > 0).map(({ label, cost }) => (
                      <div key={label} className="flex justify-between items-center text-[10px]">
                        <span className="text-white/35">{label}</span>
                        <span className="text-white/55 font-display">₹{cost?.toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Admin message input */}
                <textarea
                  value={msgInput}
                  onChange={(e) => setMsgInput(e.target.value)}
                  placeholder="Add decision note..."
                  rows={2}
                  className="w-full bg-white/[0.04] border border-white/10 rounded-xl px-3 py-2.5 text-xs text-white/70 placeholder-white/15 resize-none focus:outline-none focus:border-sky-500/40 transition-colors"
                />

                {/* Action buttons */}
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    onClick={approve}
                    className="py-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-300 text-[10px] font-display hover:bg-emerald-500/25 transition-all tracking-wider"
                  >
                    ✓ APPROVE
                  </button>
                  <button
                    onClick={reject}
                    className="py-2.5 rounded-xl bg-red-500/15 border border-red-500/25 text-red-300 text-[10px] font-display hover:bg-red-500/25 transition-all tracking-wider"
                  >
                    ✗ REJECT
                  </button>
                  <button
                    onClick={markComplete}
                    disabled={selected.status === "completed"}
                    className="py-2.5 rounded-xl bg-sky-500/15 border border-sky-500/25 text-sky-300 text-[10px] font-display hover:bg-sky-500/25 transition-all disabled:opacity-25 tracking-wider"
                  >
                    DONE
                  </button>
                </div>

                {/* Previous note */}
                {selected.admin_message && (
                  <div className="text-[10px] text-white/25 bg-white/[0.025] border border-white/5 rounded-lg px-2.5 py-2 leading-relaxed">
                    <span className="text-white/15 tracking-wider font-display text-[9px]">NOTE: </span>
                    {selected.admin_message}
                  </div>
                )}

                {/* Coordinates */}
                {selected.location?.lat && (
                  <div className="text-[9px] text-white/20 font-display text-center tracking-wider">
                    {selected.location.lat}, {selected.location.lng}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
