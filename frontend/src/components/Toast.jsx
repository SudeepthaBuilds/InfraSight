import { useEffect, useState } from "react";

const TYPE_CONFIG = {
  success: {
    classes: "bg-emerald-500/15 border-emerald-500/40 text-emerald-300",
    icon: "✓",
    bar: "bg-emerald-500",
  },
  error: {
    classes: "bg-red-500/15 border-red-500/40 text-red-300",
    icon: "✕",
    bar: "bg-red-500",
  },
  warn: {
    classes: "bg-amber-500/15 border-amber-500/40 text-amber-300",
    icon: "⚠",
    bar: "bg-amber-500",
  },
};

export default function Toast({ message, type = "success", onClose, duration = 3500 }) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const hideTimer = setTimeout(() => {
      setExiting(true);
    }, duration - 300);
    const closeTimer = setTimeout(() => {
      onClose?.();
    }, duration);
    return () => {
      clearTimeout(hideTimer);
      clearTimeout(closeTimer);
    };
  }, [duration]);

  const cfg = TYPE_CONFIG[type] || TYPE_CONFIG.success;

  return (
    <div
      className={`fixed top-4 right-4 z-[9000] max-w-sm rounded-xl border backdrop-blur-md shadow-2xl overflow-hidden transition-all ${cfg.classes} ${
        exiting ? "opacity-0 translate-x-2" : "opacity-100 translate-x-0"
      }`}
      style={{ transition: "opacity 0.25s ease, transform 0.25s ease" }}
    >
      <style>{`
        @keyframes toastSlideIn {
          from { opacity: 0; transform: translateX(24px); }
          to   { opacity: 1; transform: translateX(0); }
        }
        @keyframes progressBar {
          from { width: 100%; }
          to   { width: 0%; }
        }
      `}</style>
      <div className="px-4 py-3 flex items-start gap-3" style={{ animation: "toastSlideIn 0.3s ease" }}>
        <span className="text-base flex-shrink-0 mt-px">{cfg.icon}</span>
        <p className="text-sm font-display leading-relaxed flex-1">{message}</p>
        <button
          onClick={() => { setExiting(true); setTimeout(() => onClose?.(), 250); }}
          className="text-white/30 hover:text-white/60 transition-colors flex-shrink-0 text-xs mt-0.5"
        >
          ×
        </button>
      </div>
      {/* Progress bar */}
      <div className="h-0.5 bg-white/10">
        <div
          className={`h-full ${cfg.bar} opacity-60`}
          style={{ animation: `progressBar ${duration}ms linear forwards` }}
        />
      </div>
    </div>
  );
}
