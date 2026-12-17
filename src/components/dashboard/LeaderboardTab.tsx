"use client";

import React from "react";
import { motion } from "framer-motion";
import { Donor } from "@/lib/db";

interface LeaderboardTabProps {
  donors: Donor[];
}

export default function LeaderboardTab({ donors }: LeaderboardTabProps) {
  const groupedDonors = donors.reduce<Record<string, number>>((acc, curr) => {
    acc[curr.name] = (acc[curr.name] || 0) + curr.amount;
    return acc;
  }, {});

  const sortedLeaderboard = Object.entries(groupedDonors)
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount);

  return (
    <motion.section
      key="leaderboard"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="grid grid-cols-1 lg:grid-cols-3 gap-6"
    >
      <div className="lg:col-span-2 surface-card p-6 rounded-2xl space-y-6">
        <div>
          <h2 className="text-lg font-bold text-[#111827]">Top Supporters Leaderboard</h2>
          <p className="text-xs text-[#6B7280] mt-1">Verified donors funding critical clinical interventions.</p>
        </div>

        {sortedLeaderboard.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#6B7280]">No donation transactions registered yet.</div>
        ) : (
          <div className="space-y-3">
            {sortedLeaderboard.map((d, index) => {
              const rankLabel = String(index + 1).padStart(2, "0");
              const isTop3 = index < 3;
              return (
                <div
                  key={index}
                  className={`border rounded-xl p-4 flex items-center justify-between transition-colors ${
                    index === 0 ? "bg-[#F0FDFA] border-[#99F6E4]" : "bg-[#FAF9F6] border-[#E5E7EB]"
                  }`}
                >
                  <div className="flex items-center gap-3.5">
                    <span
                      className={`w-8 h-8 rounded-lg flex items-center justify-center text-xs font-mono font-bold ${
                        index === 0
                          ? "bg-[#0F766E] text-white"
                          : isTop3
                            ? "bg-[#111827] text-white"
                            : "bg-white border border-[#E5E7EB] text-[#4B5563]"
                      }`}
                    >
                      {rankLabel}
                    </span>
                    <div>
                      <span className="font-semibold text-sm text-[#111827] block">{d.name}</span>
                      <span className="text-[11px] text-[#6B7280] block">Verified Medical Supporter</span>
                    </div>
                  </div>

                  <span className="text-base font-bold text-[#111827] tabular-nums">₹{d.amount.toLocaleString()}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="surface-card p-6 rounded-2xl space-y-5">
        <div className="border-b border-[#E5E7EB] pb-3">
          <h2 className="text-sm font-bold text-[#111827]">Recent Contributions</h2>
          <p className="text-[11px] text-[#6B7280] mt-0.5">Live public donation activity</p>
        </div>

        <div className="space-y-4">
          {donors.slice(0, 6).map((d) => (
            <div key={d.id} className="border-b border-[#E5E7EB] pb-3 last:border-b-0 space-y-1">
              <div className="flex justify-between text-xs tabular-nums">
                <span className="font-semibold text-[#111827]">{d.name}</span>
                <span className="font-bold text-[#059669]">+₹{d.amount.toLocaleString()}</span>
              </div>
              <p className="text-[11px] text-[#6B7280] line-clamp-1">{d.campaignTitle}</p>
              <span className="text-[10px] font-mono text-[#9CA3AF] block">
                {new Date(d.timestamp).toLocaleTimeString()}
              </span>
            </div>
          ))}
        </div>
      </div>
    </motion.section>
  );
}
