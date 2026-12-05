const express = require("express");
const router = express.Router();
const { createClient } = require("@supabase/supabase-js");


const supabaseUrl = process.env.SUPABASE_URL?.trim();
const supabaseKey = process.env.SUPABASE_KEY?.trim();

let supabase = null;

if (supabaseUrl && supabaseKey) {
  try {
    supabase = createClient(supabaseUrl, supabaseKey, {
      global: {
        headers: {
          "User-Agent": "infrasight-backend/1.0"
        }
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false
      }
    });

    console.log("Supabase client initialized.");
  } catch (e) {
    console.warn("Supabase init error:", e.message);
  }
} else {
  console.warn("Supabase environment variables are missing.");
}


// In-memory fallback database store
const mockIssues = [];
let nextId = 1;

// ─── Helper: map flat DB row → shaped object for frontend ─────────
function rowToIssue(r) {
  if (!r) return null;
  return {
    _id: r.id,
    images: r.images || [],
    type: r.type,
    dimensions: { length: r.dim_length, width: r.dim_width, depth: r.dim_depth },
    severity: r.severity,
    status: r.status,
    approved: r.approved,
    admin_message: r.admin_message,
    location: { lat: r.lat, lng: r.lng },
    roadType: r.road_type,
    cost: r.cost,
    cost_range: { min: r.cost_min, max: r.cost_max },
    cost_breakdown: {
      cement_bags: r.cb_cement_bags, cement_cost_inr: r.cb_cement_cost,
      sand_cft: r.cb_sand_cft, sand_cost_inr: r.cb_sand_cost,
      aggregate_cft: r.cb_aggregate_cft, aggregate_cost_inr: r.cb_aggregate_cost,
      bitumen_kg: r.cb_bitumen_kg, bitumen_cost_inr: r.cb_bitumen_cost,
      labor_days: r.cb_labor_days, labor_cost_inr: r.cb_labor_cost,
      equipment_cost_inr: r.cb_equipment_cost,
      misc_cost_inr: r.cb_misc_cost,
    },
    repair_method: r.repair_method,
    urgency: r.urgency,
    confidence: r.confidence,
    ai_report: r.ai_report,
    timestamp: r.created_at,
  };
}

// ─── Helper: shaped body → flat DB row ───────────────────────────
function issueToRow(b) {
  return {
    images: b.images || [],
    type: b.type || "pothole",
    dim_length: b.dimensions?.length,
    dim_width: b.dimensions?.width,
    dim_depth: b.dimensions?.depth,
    severity: b.severity,
    status: b.status || "pending",
    approved: b.approved ?? null,
    admin_message: b.admin_message || "",
    lat: b.location?.lat,
    lng: b.location?.lng,
    road_type: b.roadType,
    cost: b.cost,
    cost_min: b.cost_range?.min,
    cost_max: b.cost_range?.max,
    cb_cement_bags: b.cost_breakdown?.cement_bags,
    cb_cement_cost: b.cost_breakdown?.cement_cost_inr,
    cb_sand_cft: b.cost_breakdown?.sand_cft,
    cb_sand_cost: b.cost_breakdown?.sand_cost_inr,
    cb_aggregate_cft: b.cost_breakdown?.aggregate_cft,
    cb_aggregate_cost: b.cost_breakdown?.aggregate_cost_inr,
    cb_bitumen_kg: b.cost_breakdown?.bitumen_kg,
    cb_bitumen_cost: b.cost_breakdown?.bitumen_cost_inr,
    cb_labor_days: b.cost_breakdown?.labor_days,
    cb_labor_cost: b.cost_breakdown?.labor_cost_inr,
    cb_equipment_cost: b.cost_breakdown?.equipment_cost_inr,
    cb_misc_cost: b.cost_breakdown?.misc_cost_inr,
    repair_method: b.repair_method,
    urgency: b.urgency,
    confidence: b.confidence,
    ai_report: b.ai_report,
  };
}

// ─── GET /issues ──────────────────────────────────────────────────
router.get("/", async (req, res) => {
  if (!supabase) {
    return res.json(mockIssues.map(rowToIssue));
  }
  const { data, error } = await supabase
    .from("issues")
    .select("*")
    .order("created_at", { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data.map(rowToIssue));
});

// ─── POST /issues ─────────────────────────────────────────────────
router.post("/", async (req, res) => {
  const row = issueToRow(req.body);
  if (!supabase) {
    row.id = String(nextId++);
    row.created_at = new Date().toISOString();
    mockIssues.unshift(row);
    const issue = rowToIssue(row);
    const io = req.app.get("io");
    if (io) io.emit("new_issue", issue);
    return res.status(201).json(issue);
  }
  const { data, error } = await supabase
    .from("issues")
    .insert(row)
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  const issue = rowToIssue(data);
  const io = req.app.get("io");
  if (io) io.emit("new_issue", issue);
  res.status(201).json(issue);
});

// ─── PATCH /issues/:id ────────────────────────────────────────────
router.patch("/:id", async (req, res) => {
  const b = req.body;
  const patch = {};
  if (b.status !== undefined) patch.status = b.status;
  if (b.approved !== undefined) patch.approved = b.approved;
  if (b.admin_message !== undefined) patch.admin_message = b.admin_message;

  if (!supabase) {
    const item = mockIssues.find((x) => String(x.id) === String(req.params.id));
    if (!item) return res.status(404).json({ error: "Issue not found" });
    Object.assign(item, patch);
    const issue = rowToIssue(item);
    const io = req.app.get("io");
    if (io) io.emit("update_issue", issue);
    return res.json(issue);
  }

  const { data, error } = await supabase
    .from("issues")
    .update(patch)
    .eq("id", req.params.id)
    .select()
    .single();
  if (error) return res.status(400).json({ error: error.message });
  const issue = rowToIssue(data);
  const io = req.app.get("io");
  if (io) io.emit("update_issue", issue);
  res.json(issue);
});

// ─── POST /issues/analyze — Roboflow + Groq AI Vision ───────────────
router.post("/analyze", async (req, res) => {
  const { image, roadType } = req.body;

  if (!image) {
    return res.status(400).json({ error: "Missing 'image' in request" });
  }

  try {
    // Step 1: Forward to Flask AI service (Roboflow → Severity → Groq → Annotation)
    const analyzerUrl = process.env.ANALYZER_URL || "http://localhost:5001";
    const analyzerResponse = await fetch(`${analyzerUrl}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image, roadType: roadType || "arterial" }),
    });

    
if (!analyzerResponse.ok) {
  const errorBody = await analyzerResponse.text();
  throw new Error(
    `Analyzer service error ${analyzerResponse.status}: ${errorBody.slice(0, 500)}`
  );
}
    const aiResult = await analyzerResponse.json();

    // Step 2: No damage detected – return immediately
    if (!aiResult.damageDetected) {
      return res.json({
        detected: false,
        damageDetected: false,
        message: aiResult.message || "No potholes detected.",
        predictions: [],
        materials: {},
        total_cost_inr: 0,
        cost_range: { min: 0, max: 0 },
        repair_method: "None",
        urgency: "none",
        ai_report: "No road damage detected in the submitted image.",
      });
    }

    // Step 3: Damage detected – Flask already called Groq internally.
    //         Extract groqReport fields for the frontend and Supabase.
    const groq = aiResult.groqReport || {};

    // Step 4: Build a cost estimate using severity (Groq provides cost string,
    //         but we still need structured numbers for the DB / cost breakdown UI)
    const severity = aiResult.severity || "medium";
    const fallbackCost = buildFallbackCost(severity, {});
    const repairMethod = groq.repair_method || fallbackCost.repair_method;
    const urgency = groq.urgency || fallbackCost.urgency;

    const finalResult = {
      // New Roboflow fields
      detected: true,
      damageDetected: true,
      type: aiResult.type || "Pothole",
      confidence: aiResult.confidence,           // 0-100 percentage
      severity: aiResult.severity,
      boundingBox: aiResult.boundingBox || {},
      polygon: aiResult.polygon || [],
      pixelArea: aiResult.pixelArea || 0,
      areaPercentage: aiResult.areaPercentage || 0,
      depth: "Unknown",
      annotatedImage: aiResult.annotatedImage || "",

      // Groq report (nested for frontend, also spread for legacy DB fields)
      groqReport: groq,
      ai_report: groq.repair_recommendation || "Damage detected. Repair recommended.",
      repair_method: repairMethod,
      urgency,
      approximate_repair_cost: groq.approximate_repair_cost || "",
      maintenance_notes: groq.maintenance_notes || "",

      // Cost breakdown (structured numbers for DB / UI)
      ...fallbackCost,

      // Legacy fields (kept so the Supabase /POST /issues body still works)
      description: groq.repair_recommendation || "Pothole detected by Roboflow AI.",
      dimensions_estimate: { length_m: 0, width_m: 0, depth_m: 0 },
    };

    return res.json(finalResult);
  } catch (err) {
    console.error("Analysis error:", err.message);
    return res.status(500).json({
      error: err.message,
      detected: false,
      damageDetected: false,
    });
  }
});

// ─── Dynamic Cost Calculation (used when Groq cost string isn't enough) ──────────
// Note: Groq report + repair text now come from Flask/services/groq_report.py.
//       This function provides STRUCTURED numbers for the Supabase cost_breakdown columns.
// ─────────────────────────────────────────────────────────────────────────────────
function _removedGroqHelpers() {} // intentionally empty — removed, handled by Flask

// ─── Dynamic Cost Calculation: Scaled to severity (kept for Supabase schema) ────

function buildFallbackCost(severity, dimensions = {}) {
  const length = dimensions.length_m || (severity === "high" ? 1.8 : severity === "medium" ? 1.0 : 0.4);
  const width = dimensions.width_m || (severity === "high" ? 1.2 : severity === "medium" ? 0.7 : 0.3);
  const depth = dimensions.depth_m || (severity === "high" ? 0.15 : severity === "medium" ? 0.08 : 0.04);

  const area_m2 = length * width;
  const volume_m3 = area_m2 * depth;

  // Material formulas per m³ of asphalt fill
  // 1 m³ asphalt mix ≈ 2400 kg. Cement (~15%), Sand (~35%), Aggregate (~45%), Bitumen (~5%)
  const cement_bags = Math.max(1, Math.round(volume_m3 * 18));
  const cement_cost_inr = cement_bags * 400; // ₹400/bag

  const sand_cft = Math.max(1, Math.round(volume_m3 * 35.315 * 0.4));
  const sand_cost_inr = sand_cft * 60; // ₹60/cft

  const aggregate_cft = Math.max(1, Math.round(volume_m3 * 35.315 * 0.6));
  const aggregate_cost_inr = aggregate_cft * 55; // ₹55/cft

  const bitumen_kg = Math.max(2, Math.round(volume_m3 * 120));
  const bitumen_cost_inr = bitumen_kg * 65; // ₹65/kg

  // Labor: ~0.5 days base + area scaling
  const labor_days = Math.max(0.5, Math.round((0.5 + area_m2 * 0.6) * 10) / 10);
  const labor_cost_inr = Math.round(labor_days * 750); // ₹750/day

  // Equipment & Misc scale with area and severity
  const equipBase = severity === "high" ? 3500 : severity === "medium" ? 1500 : 500;
  const equipment_cost_inr = Math.round(equipBase + area_m2 * 400);

  const miscBase = severity === "high" ? 600 : severity === "medium" ? 300 : 150;
  const misc_cost_inr = Math.round(miscBase + volume_m3 * 1000);

  const total_cost_inr = cement_cost_inr + sand_cost_inr + aggregate_cost_inr + 
                          bitumen_cost_inr + labor_cost_inr + equipment_cost_inr + misc_cost_inr;

  const min = Math.round(total_cost_inr * 0.85);
  const max = Math.round(total_cost_inr * 1.20);

  const repair_method = area_m2 > 1.5 ? "Full Depth Reclamation" : area_m2 > 0.5 ? "Hot Mix Patching" : "Cold Mix Patching";
  const urgency = severity === "high" ? "immediate" : severity === "medium" ? "within_week" : "within_month";

  return {
    materials: {
      cement_bags,
      cement_cost_inr,
      sand_cft,
      sand_cost_inr,
      aggregate_cft,
      aggregate_cost_inr,
      bitumen_kg,
      bitumen_cost_inr,
      labor_days,
      labor_cost_inr,
      equipment_cost_inr,
      misc_cost_inr,
    },
    total_cost_inr,
    cost_range: { min, max },
    repair_method,
    urgency,
  };
}

module.exports = router;
