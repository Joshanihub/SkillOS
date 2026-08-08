"use client";

/**
 * SkillOS ThreeHero v3
 *
 * Pure CSS + SVG animated skill-tier node graph.
 * Uses CSS perspective transforms for 3D depth illusion.
 * Bold + calm design: rich orange core, gradient edges, glowing rings.
 * No Three.js — React 19 compatible.
 */

const NODES = [
  // centre — core (Tier 0)
  { id: "t0",   cx: 480, cy: 300, r: 28, color: "#E8601F", glow: 50, delay: "0s",    dur: "6s"   },
  // Tier 1 — domain ring
  { id: "t1a",  cx: 480, cy: 150, r: 18, color: "#FA8C4F", glow: 30, delay: "0.3s",  dur: "5.5s" },
  { id: "t1b",  cx: 610, cy: 220, r: 18, color: "#FA8C4F", glow: 30, delay: "0.7s",  dur: "6.2s" },
  { id: "t1c",  cx: 610, cy: 380, r: 18, color: "#FA8C4F", glow: 30, delay: "1.1s",  dur: "5.8s" },
  { id: "t1d",  cx: 480, cy: 450, r: 18, color: "#FA8C4F", glow: 30, delay: "0.5s",  dur: "6.5s" },
  { id: "t1e",  cx: 350, cy: 380, r: 18, color: "#FA8C4F", glow: 30, delay: "1.4s",  dur: "5.2s" },
  { id: "t1f",  cx: 350, cy: 220, r: 18, color: "#FA8C4F", glow: 30, delay: "0.9s",  dur: "6.8s" },
  // Tier 2 — specialist ring (purple)
  { id: "t2a",  cx: 480, cy:  72, r: 13, color: "#7C3AED", glow: 22, delay: "0.4s",  dur: "5.0s" },
  { id: "t2b",  cx: 650, cy: 125, r: 13, color: "#7C3AED", glow: 22, delay: "0.8s",  dur: "5.7s" },
  { id: "t2c",  cx: 700, cy: 300, r: 13, color: "#7C3AED", glow: 22, delay: "1.2s",  dur: "6.1s" },
  { id: "t2d",  cx: 650, cy: 475, r: 13, color: "#7C3AED", glow: 22, delay: "0.6s",  dur: "5.4s" },
  { id: "t2e",  cx: 480, cy: 528, r: 13, color: "#7C3AED", glow: 22, delay: "1.5s",  dur: "6.6s" },
  { id: "t2f",  cx: 310, cy: 475, r: 13, color: "#7C3AED", glow: 22, delay: "0.2s",  dur: "5.9s" },
  { id: "t2g",  cx: 260, cy: 300, r: 13, color: "#7C3AED", glow: 22, delay: "1.0s",  dur: "5.3s" },
  { id: "t2h",  cx: 310, cy: 125, r: 13, color: "#7C3AED", glow: 22, delay: "1.7s",  dur: "6.4s" },
  // Tier 3 — advanced (teal)
  { id: "t3a",  cx: 565, cy:  40, r:  9, color: "#0F766E", glow: 16, delay: "0.5s",  dur: "4.8s" },
  { id: "t3b",  cx: 740, cy: 185, r:  9, color: "#0F766E", glow: 16, delay: "1.1s",  dur: "5.6s" },
  { id: "t3c",  cx: 740, cy: 415, r:  9, color: "#0F766E", glow: 16, delay: "0.7s",  dur: "6.0s" },
  { id: "t3d",  cx: 565, cy: 560, r:  9, color: "#0F766E", glow: 16, delay: "1.6s",  dur: "5.2s" },
  { id: "t3e",  cx: 395, cy: 560, r:  9, color: "#0F766E", glow: 16, delay: "0.3s",  dur: "6.3s" },
  { id: "t3f",  cx: 220, cy: 415, r:  9, color: "#0F766E", glow: 16, delay: "1.3s",  dur: "5.7s" },
  { id: "t3g",  cx: 220, cy: 185, r:  9, color: "#0F766E", glow: 16, delay: "0.9s",  dur: "4.9s" },
  { id: "t3h",  cx: 395, cy:  40, r:  9, color: "#0F766E", glow: 16, delay: "1.8s",  dur: "6.7s" },
] as const;

const EDGES: Array<[string, string]> = [
  // Core → Tier 1
  ["t0","t1a"],["t0","t1b"],["t0","t1c"],["t0","t1d"],["t0","t1e"],["t0","t1f"],
  // Tier 1 → Tier 2
  ["t1a","t2a"],["t1a","t2b"],["t1a","t2h"],
  ["t1b","t2b"],["t1b","t2c"],
  ["t1c","t2c"],["t1c","t2d"],
  ["t1d","t2d"],["t1d","t2e"],
  ["t1e","t2e"],["t1e","t2f"],
  ["t1f","t2f"],["t1f","t2g"],["t1f","t2h"],
  // Tier 2 → Tier 3
  ["t2a","t3a"],["t2b","t3a"],["t2b","t3b"],
  ["t2c","t3b"],["t2c","t3c"],
  ["t2d","t3c"],["t2d","t3d"],
  ["t2e","t3d"],["t2e","t3e"],
  ["t2f","t3e"],["t2f","t3f"],
  ["t2g","t3f"],["t2g","t3g"],
  ["t2h","t3g"],["t2h","t3h"],["t2a","t3h"],
];

// Build position lookup
const POS: Record<string, { cx: number; cy: number }> = {};
NODES.forEach((n) => { POS[n.id] = { cx: n.cx, cy: n.cy }; });

export function ThreeHero() {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      <style>{`
        @keyframes sos-float {
          0%,100% { transform: translateY(0) translateX(0) scale(1); opacity: 0.85; }
          33%      { transform: translateY(-9px) translateX(3px) scale(1.04); opacity: 1; }
          66%      { transform: translateY(5px) translateX(-2px) scale(0.97); opacity: 0.9; }
        }
        @keyframes sos-core-pulse {
          0%,100% { opacity: 0.9; transform: scale(1); }
          50%      { opacity: 1;   transform: scale(1.08); }
        }
        @keyframes sos-edge-draw {
          0%   { stroke-dashoffset: 800; opacity: 0; }
          15%  { opacity: 0.6; }
          100% { stroke-dashoffset: 0; opacity: 1; }
        }
        @keyframes sos-ring-breathe {
          0%,100% { opacity: 0.15; transform: scale(1); }
          50%      { opacity: 0.35; transform: scale(1.06); }
        }
        @keyframes sos-orbit {
          from { transform: rotate(0deg); }
          to   { transform: rotate(360deg); }
        }
      `}</style>

      <svg
        viewBox="0 0 960 600"
        preserveAspectRatio="xMidYMid slice"
        style={{ width: "100%", height: "100%", position: "absolute", inset: 0 }}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          {/* Radial glows per tier */}
          <radialGradient id="glow-orange" cx="50%" cy="50%" r="50%">
            <stop offset="0%"   stopColor="#E8601F" stopOpacity="0.6" />
            <stop offset="100%" stopColor="#E8601F" stopOpacity="0"   />
          </radialGradient>
          <radialGradient id="glow-purple" cx="50%" cy="50%" r="50%">
            <stop offset="0%"   stopColor="#7C3AED" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0"   />
          </radialGradient>
          <radialGradient id="glow-teal" cx="50%" cy="50%" r="50%">
            <stop offset="0%"   stopColor="#0F766E" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#0F766E" stopOpacity="0"   />
          </radialGradient>

          {/* Edge gradient: orange → purple */}
          <linearGradient id="edge-grad-op" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%"   stopColor="#E8601F" stopOpacity="0.6"/>
            <stop offset="100%" stopColor="#7C3AED" stopOpacity="0.3"/>
          </linearGradient>
          <linearGradient id="edge-grad-pt" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%"   stopColor="#7C3AED" stopOpacity="0.4"/>
            <stop offset="100%" stopColor="#0F766E" stopOpacity="0.2"/>
          </linearGradient>

          {/* Node sphere: 3D highlight */}
          <radialGradient id="sphere-orange" cx="35%" cy="30%" r="60%">
            <stop offset="0%"   stopColor="#FBBF97" stopOpacity="0.9" />
            <stop offset="50%"  stopColor="#E8601F" stopOpacity="1"   />
            <stop offset="100%" stopColor="#9A3200" stopOpacity="1"   />
          </radialGradient>
          <radialGradient id="sphere-amber" cx="35%" cy="30%" r="60%">
            <stop offset="0%"   stopColor="#FED7AA" stopOpacity="0.9" />
            <stop offset="50%"  stopColor="#FA8C4F" stopOpacity="1"   />
            <stop offset="100%" stopColor="#C05C1A" stopOpacity="1"   />
          </radialGradient>
          <radialGradient id="sphere-purple" cx="35%" cy="30%" r="60%">
            <stop offset="0%"   stopColor="#DDD6FE" stopOpacity="0.9" />
            <stop offset="50%"  stopColor="#7C3AED" stopOpacity="1"   />
            <stop offset="100%" stopColor="#4C1D95" stopOpacity="1"   />
          </radialGradient>
          <radialGradient id="sphere-teal" cx="35%" cy="30%" r="60%">
            <stop offset="0%"   stopColor="#99F6E4" stopOpacity="0.9" />
            <stop offset="50%"  stopColor="#0F766E" stopOpacity="1"   />
            <stop offset="100%" stopColor="#134E4A" stopOpacity="1"   />
          </radialGradient>

          {/* Soft blur filter for glow halos */}
          <filter id="halo" x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="8" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
          <filter id="halo-sm" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="4" result="blur"/>
            <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>

        {/* ── Background ambient glows ──────────────────────────────────── */}
        <ellipse cx="480" cy="300" rx="260" ry="200" fill="url(#glow-orange)" opacity="0.5" />
        <ellipse cx="700" cy="200" rx="180" ry="140" fill="url(#glow-purple)" opacity="0.35" />
        <ellipse cx="260" cy="420" rx="150" ry="110" fill="url(#glow-teal)"   opacity="0.25" />

        {/* ── Orbit rings (3D perspective illusion via rx/ry ratio) ─────── */}
        <ellipse cx="480" cy="300" rx="148" ry="50" fill="none" stroke="var(--accent)" strokeWidth="0.8" opacity="0.12"
          style={{ animation: "sos-ring-breathe 4s ease-in-out infinite" }} />
        <ellipse cx="480" cy="300" rx="230" ry="78" fill="none" stroke="#7C3AED" strokeWidth="0.8" opacity="0.10"
          style={{ animation: "sos-ring-breathe 5s ease-in-out infinite 1s" }} />
        <ellipse cx="480" cy="300" rx="310" ry="105" fill="none" stroke="#0F766E" strokeWidth="0.8" opacity="0.08"
          style={{ animation: "sos-ring-breathe 6s ease-in-out infinite 2s" }} />

        {/* ── Tier 2→3 edges ───────────────────────────────────────────── */}
        {EDGES.filter(([from]) => from.startsWith("t2")).map(([from, to], i) => {
          const a = POS[from]; const b = POS[to]; if (!a || !b) return null;
          return (
            <line key={`${from}-${to}`} x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy}
              stroke="url(#edge-grad-pt)" strokeWidth="1"
              strokeDasharray="600" className=""
              style={{ animation: `sos-edge-draw ${3 + i * 0.06}s ease-out ${i * 0.05}s both` }}
            />
          );
        })}

        {/* ── Tier 1→2 edges ───────────────────────────────────────────── */}
        {EDGES.filter(([from]) => from.startsWith("t1")).map(([from, to], i) => {
          const a = POS[from]; const b = POS[to]; if (!a || !b) return null;
          return (
            <line key={`${from}-${to}`} x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy}
              stroke="url(#edge-grad-op)" strokeWidth="1.5"
              strokeDasharray="600"
              style={{ animation: `sos-edge-draw ${2.5 + i * 0.07}s ease-out ${0.3 + i * 0.06}s both` }}
            />
          );
        })}

        {/* ── Core→Tier1 edges (bold) ──────────────────────────────────── */}
        {EDGES.filter(([from]) => from === "t0").map(([from, to], i) => {
          const a = POS[from]; const b = POS[to]; if (!a || !b) return null;
          return (
            <line key={`${from}-${to}`} x1={a.cx} y1={a.cy} x2={b.cx} y2={b.cy}
              stroke="#E8601F" strokeWidth="2" opacity="0.55"
              strokeDasharray="600"
              style={{ animation: `sos-edge-draw 2s ease-out ${i * 0.08}s both` }}
            />
          );
        })}

        {/* ── Tier 3 nodes (teal, outer) ───────────────────────────────── */}
        {NODES.filter((n) => n.id.startsWith("t3")).map((node) => (
          <g key={node.id} style={{ animation: `sos-float ${node.dur} ease-in-out ${node.delay} infinite` }}>
            <circle cx={node.cx} cy={node.cy} r={node.glow}  fill="url(#glow-teal)"   opacity="0.5" />
            <circle cx={node.cx} cy={node.cy} r={node.r}     fill="url(#sphere-teal)" filter="url(#halo-sm)" />
            <circle cx={node.cx - node.r * 0.3} cy={node.cy - node.r * 0.3} r={node.r * 0.35} fill="white" opacity="0.25" />
          </g>
        ))}

        {/* ── Tier 2 nodes (purple) ────────────────────────────────────── */}
        {NODES.filter((n) => n.id.startsWith("t2")).map((node) => (
          <g key={node.id} style={{ animation: `sos-float ${node.dur} ease-in-out ${node.delay} infinite` }}>
            <circle cx={node.cx} cy={node.cy} r={node.glow}  fill="url(#glow-purple)"   opacity="0.5" />
            <circle cx={node.cx} cy={node.cy} r={node.r}     fill="url(#sphere-purple)" filter="url(#halo-sm)" />
            <circle cx={node.cx - node.r * 0.32} cy={node.cy - node.r * 0.32} r={node.r * 0.38} fill="white" opacity="0.2" />
          </g>
        ))}

        {/* ── Tier 1 nodes (amber) ─────────────────────────────────────── */}
        {NODES.filter((n) => n.id.startsWith("t1")).map((node) => (
          <g key={node.id} style={{ animation: `sos-float ${node.dur} ease-in-out ${node.delay} infinite` }}>
            <circle cx={node.cx} cy={node.cy} r={node.glow}  fill="url(#glow-orange)"  opacity="0.55" />
            <circle cx={node.cx} cy={node.cy} r={node.r}     fill="url(#sphere-amber)" filter="url(#halo-sm)" />
            <circle cx={node.cx - node.r * 0.3} cy={node.cy - node.r * 0.3} r={node.r * 0.4} fill="white" opacity="0.25" />
          </g>
        ))}

        {/* ── Core node (t0) — largest, most prominent ─────────────────── */}
        <g style={{ animation: "sos-core-pulse 4s ease-in-out infinite" }}>
          {/* Outer glow halo */}
          <circle cx={POS.t0.cx} cy={POS.t0.cy} r={90} fill="url(#glow-orange)" opacity="0.6" />
          <circle cx={POS.t0.cx} cy={POS.t0.cy} r={60} fill="url(#glow-orange)" opacity="0.4" />
          {/* Main sphere with 3D gradient */}
          <circle cx={POS.t0.cx} cy={POS.t0.cy} r={NODES[0].r} fill="url(#sphere-orange)" filter="url(#halo)" />
          {/* Specular highlight */}
          <circle
            cx={POS.t0.cx - NODES[0].r * 0.28}
            cy={POS.t0.cy - NODES[0].r * 0.28}
            r={NODES[0].r * 0.42}
            fill="white" opacity="0.35"
          />
          {/* Inner ring */}
          <circle cx={POS.t0.cx} cy={POS.t0.cy} r={NODES[0].r + 8} fill="none" stroke="#E8601F" strokeWidth="1.5" opacity="0.3" />
        </g>
      </svg>
    </div>
  );
}
