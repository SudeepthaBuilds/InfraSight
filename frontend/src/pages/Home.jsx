import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";

const STATLINE = [
  { label: "Potholes Detected", value: "2,847" },
  { label: "Repairs Funded", value: "₹1.2Cr" },
  { label: "Response Time", value: "< 48h" },
  { label: "Accuracy Rate", value: "94.3%" },
];

function useCounter(target, duration = 1200) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let start = null;
    const end = parseFloat(target.replace(/[^0-9.]/g, "")) || 0;
    const step = (timestamp) => {
      if (!start) start = timestamp;
      const progress = Math.min((timestamp - start) / duration, 1);
      setCount(Math.floor(progress * end));
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, [target, duration]);
  return count;
}

export default function Home() {
  const navigate = useNavigate();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setMounted(true), 100);
    return () => clearTimeout(t);
  }, []);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center relative overflow-hidden bg-[#0a0a0f]">
      <style>{`
        @keyframes floatUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes glow-pulse {
          0%, 100% { opacity: 0.04; transform: scale(1); }
          50% { opacity: 0.08; transform: scale(1.05); }
        }
        @keyframes scan-h {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(100vw); }
        }
        .float-1 { animation: floatUp 0.6s ease 0.1s both; }
        .float-2 { animation: floatUp 0.6s ease 0.25s both; }
        .float-3 { animation: floatUp 0.6s ease 0.4s both; }
        .float-4 { animation: floatUp 0.6s ease 0.55s both; }
        .float-5 { animation: floatUp 0.6s ease 0.7s both; }
      `}</style>

      {/* Grid */}
      <div
        className="absolute inset-0 opacity-[0.035]"
        style={{
          backgroundImage: "linear-gradient(#e8e8f0 1px, transparent 1px), linear-gradient(90deg, #e8e8f0 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />

      {/* Primary glow */}
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[700px] rounded-full pointer-events-none"
        style={{
          background: "radial-gradient(circle, rgba(251,146,60,0.06) 0%, rgba(251,146,60,0.02) 50%, transparent 70%)",
          animation: "glow-pulse 4s ease-in-out infinite",
        }}
      />

      {/* Secondary glow */}
      <div
        className="absolute top-1/3 right-1/4 w-[300px] h-[300px] rounded-full pointer-events-none opacity-30"
        style={{
          background: "radial-gradient(circle, rgba(56,189,248,0.06) 0%, transparent 70%)",
        }}
      />

      {/* Scan line */}
      <div
        className="absolute top-0 bottom-0 w-px bg-gradient-to-b from-transparent via-orange-400/20 to-transparent pointer-events-none"
        style={{ animation: "scan-h 8s linear infinite", left: 0 }}
      />

      <div className="relative z-10 flex flex-col items-center gap-12 px-6 w-full max-w-3xl">

        {/* Live indicator */}
        <div className="flex items-center gap-3 float-1">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full border border-orange-500/20 bg-orange-500/5">
            <div className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
            <span className="text-orange-400/80 text-[11px] tracking-[0.35em] uppercase font-display">Live System · Hyderabad</span>
            <div className="w-1.5 h-1.5 rounded-full bg-orange-400 animate-pulse" />
          </div>
        </div>

        {/* Header */}
        <div className="text-center float-2">
          <h1 className="font-display text-5xl md:text-7xl font-bold text-white mb-3 tracking-tight leading-none">
            INFRA<span className="text-orange-400">SIGHT</span>
          </h1>
          <p className="text-white/35 text-sm tracking-[0.25em] uppercase font-display">
            AI Road Infrastructure Monitoring
          </p>
          <div className="flex items-center justify-center gap-2 mt-3">
            {["YOLOv8", "Groq LLM", "Socket.io"].map((tech) => (
              <span key={tech} className="text-[10px] font-display px-2 py-0.5 rounded-full border border-white/10 text-white/30 tracking-wider">
                {tech}
              </span>
            ))}
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-4 gap-3 w-full float-3">
          {STATLINE.map(({ label, value }) => (
            <div key={label} className="text-center border border-white/5 rounded-xl py-3 px-2 bg-white/[0.02] hover:bg-white/[0.04] transition-colors">
              <div className="font-display text-lg text-white leading-none mb-1">{value}</div>
              <div className="text-[10px] text-white/25 font-display tracking-wider">{label}</div>
            </div>
          ))}
        </div>

        {/* Role buttons */}
        <div className="flex flex-col sm:flex-row gap-4 w-full float-4">

          {/* Engineer card */}
          <button
            onClick={() => navigate("/engineer")}
            className="flex-1 group relative overflow-hidden rounded-2xl border border-orange-500/25 bg-orange-500/5 px-7 py-7 text-left transition-all hover:bg-orange-500/10 hover:border-orange-500/50 hover:scale-[1.02] hover:shadow-xl hover:shadow-orange-500/10"
          >
            {/* Glow corner */}
            <div className="absolute top-0 right-0 w-40 h-40 bg-gradient-to-bl from-orange-500/10 to-transparent rounded-full -translate-x-4 -translate-y-8 group-hover:opacity-150 transition-opacity" />

            {/* Content */}
            <div className="relative">
              <div className="w-10 h-10 rounded-xl bg-orange-500/15 border border-orange-500/25 flex items-center justify-center text-xl mb-4">
                🔧
              </div>
              <div className="font-display text-white text-lg mb-1 tracking-wide">Field Engineer</div>
              <div className="text-white/35 text-xs mb-4 leading-relaxed">
                Capture road damage · Run AI scan · Submit for review
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] px-2 py-0.5 rounded-full border border-orange-500/20 text-orange-400/70 font-display">YOLOv8</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full border border-orange-500/20 text-orange-400/70 font-display">GPS</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full border border-orange-500/20 text-orange-400/70 font-display">Groq Cost</span>
                <span className="ml-auto text-orange-400/50 group-hover:text-orange-400 transition-colors text-sm">→</span>
              </div>
            </div>
          </button>

          {/* Admin card */}
          <button
            onClick={() => navigate("/admin")}
            className="flex-1 group relative overflow-hidden rounded-2xl border border-sky-500/25 bg-sky-500/5 px-7 py-7 text-left transition-all hover:bg-sky-500/10 hover:border-sky-500/50 hover:scale-[1.02] hover:shadow-xl hover:shadow-sky-500/10"
          >
            <div className="absolute top-0 right-0 w-40 h-40 bg-gradient-to-bl from-sky-500/10 to-transparent rounded-full -translate-x-4 -translate-y-8 group-hover:opacity-150 transition-opacity" />

            <div className="relative">
              <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/25 flex items-center justify-center text-xl mb-4">
                📊
              </div>
              <div className="font-display text-white text-lg mb-1 tracking-wide">Admin Dashboard</div>
              <div className="text-white/35 text-xs mb-4 leading-relaxed">
                Review issues · Approve repairs · Monitor on live map
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] px-2 py-0.5 rounded-full border border-sky-500/20 text-sky-400/70 font-display">Live Map</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full border border-sky-500/20 text-sky-400/70 font-display">Socket.io</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full border border-sky-500/20 text-sky-400/70 font-display">Analytics</span>
                <span className="ml-auto text-sky-400/50 group-hover:text-sky-400 transition-colors text-sm">→</span>
              </div>
            </div>
          </button>
        </div>

        <p className="text-white/15 text-[10px] font-display tracking-[0.4em] float-5">
          HYDERABAD MUNICIPAL INFRASTRUCTURE MONITORING SYSTEM
        </p>
      </div>
    </div>
  );
}
