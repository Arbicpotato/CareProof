"use client";

import React, { useMemo, useState } from "react";
import type { FraudGraphEdge, FraudGraphNode } from "@/lib/fraudGraph";

interface FraudRingGraphSvgProps {
  nodes: FraudGraphNode[];
  edges: FraudGraphEdge[];
}

const NODE_COLORS: Record<FraudGraphNode["type"], string> = {
  campaign: "#0A8571",
  phone: "#D97706",
  donor: "#2563EB",
  hospital: "#475569",
};

export default function FraudRingGraphSvg({ nodes, edges }: FraudRingGraphSvgProps) {
  const [selectedNode, setSelectedNode] = useState<FraudGraphNode | null>(null);

  const layout = useMemo(() => {
    const width = 680;
    const height = 280;
    const cx = width / 2;
    const cy = height / 2;

    const groups: Record<FraudGraphNode["type"], FraudGraphNode[]> = {
      campaign: [],
      phone: [],
      donor: [],
      hospital: [],
    };
    nodes.forEach((n) => groups[n.type].push(n));

    const positions = new Map<string, { x: number; y: number }>();
    const placeRing = (list: FraudGraphNode[], rx: number, ry: number, offsetAngle: number) => {
      list.forEach((n, idx) => {
        const angle = offsetAngle + (2 * Math.PI * idx) / Math.max(1, list.length);
        positions.set(n.id, {
          x: cx + rx * Math.cos(angle),
          y: cy + ry * Math.sin(angle),
        });
      });
    };

    placeRing(groups.campaign, 110, 62, 0);
    placeRing(groups.phone, 200, 95, Math.PI / 6);
    placeRing(groups.donor, 275, 115, Math.PI / 4);
    placeRing(groups.hospital, 240, 108, -Math.PI / 3);

    return { width, height, positions };
  }, [nodes]);

  if (nodes.length === 0) return null;

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-[#0A1526] p-3 space-y-2.5 text-white">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <span className="font-mono font-semibold text-teal-300">
          Interactive Entity-Link Graph ({nodes.length} nodes · {edges.length} edges)
        </span>
        <div className="flex flex-wrap items-center gap-3 text-[10px] text-slate-300">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#0A8571]" /> Appeal
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#D97706]" /> Phone
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#2563EB]" /> Donor
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-[#475569]" /> Hospital
          </span>
          <span className="inline-flex items-center gap-1 text-rose-400 font-semibold">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse" /> Flagged Ring
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${layout.width} ${layout.height}`}
        className="w-full h-64 rounded-lg bg-[#0E1C31]/80 border border-slate-800"
      >
        {edges.map((e, idx) => {
          const p1 = layout.positions.get(e.source);
          const p2 = layout.positions.get(e.target);
          if (!p1 || !p2) return null;
          return (
            <line
              key={idx}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={e.flagged ? "#F43F5E" : "#334155"}
              strokeWidth={e.flagged ? 2.2 : 1.1}
              strokeDasharray={e.relation === "self_donation" ? "4 3" : undefined}
              opacity={e.flagged ? 0.95 : 0.6}
            />
          );
        })}

        {nodes.map((n) => {
          const pos = layout.positions.get(n.id);
          if (!pos) return null;
          const fill = n.flagged ? "#E11D48" : NODE_COLORS[n.type];
          return (
            <g
              key={n.id}
              onClick={() => setSelectedNode(n)}
              className="cursor-pointer"
            >
              {n.flagged && (
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={14}
                  fill="none"
                  stroke="#FB7185"
                  strokeWidth={1.5}
                  opacity={0.7}
                />
              )}
              <circle
                cx={pos.x}
                cy={pos.y}
                r={8.5}
                fill={fill}
                stroke="#F8FAFC"
                strokeWidth={1.4}
              />
              <text
                x={pos.x}
                y={pos.y + 19}
                textAnchor="middle"
                fontSize={9}
                fill={n.flagged ? "#FDA4AF" : "#CBD5E1"}
                fontFamily="monospace"
              >
                {n.label.length > 14 ? `${n.label.slice(0, 12)}…` : n.label}
              </text>
            </g>
          );
        })}
      </svg>

      {selectedNode && (
        <div className="text-[11px] font-mono bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 flex items-center justify-between">
          <span>
            Selected: <strong className="text-white">{selectedNode.label}</strong> ({selectedNode.type})
          </span>
          <span className={selectedNode.flagged ? "text-rose-400 font-bold" : "text-emerald-400"}>
            {selectedNode.flagged ? "FLAGGED IN CLUSTER" : "NORMAL"}
          </span>
        </div>
      )}
    </div>
  );
}
