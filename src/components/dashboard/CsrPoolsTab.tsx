"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { collection, doc, addDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Layers } from "lucide-react";
import { CSRPool } from "@/lib/db";
import { ShowToastFn } from "./types";

interface CsrPoolsTabProps {
  csrPools: CSRPool[];
  showToast: ShowToastFn;
}

export default function CsrPoolsTab({ csrPools, showToast }: CsrPoolsTabProps) {
  const [csrSponsorName, setCsrSponsorName] = useState("");
  const [csrTitle, setCsrTitle] = useState("");
  const [csrFocusDisease, setCsrFocusDisease] = useState("All");
  const [csrMatchRatio, setCsrMatchRatio] = useState<number>(1);
  const [csrTotalBudget, setCsrTotalBudget] = useState<number>(100000);

  const createCsrPool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csrSponsorName.trim() || !csrTitle.trim() || csrTotalBudget <= 0) {
      showToast("Enter sponsor name, pool title, and a valid budget.", "error");
      return;
    }
    try {
      const poolData: Omit<CSRPool, "id"> = {
        sponsorName: csrSponsorName.trim(),
        title: csrTitle.trim(),
        focusDisease: csrFocusDisease.trim() || "All",
        matchRatio: csrMatchRatio,
        totalBudget: csrTotalBudget,
        remainingBudget: csrTotalBudget,
        active: true,
        createdAt: new Date().toISOString(),
      };
      await addDoc(collection(db, "csr_pools"), poolData);
      await addDoc(collection(db, "logs"), {
        type: "creation",
        message: `CSR MATCHING POOL CREATED: ${poolData.sponsorName} launched "${poolData.title}" (${poolData.matchRatio}:1 up to ₹${poolData.totalBudget.toLocaleString()}).`,
        timestamp: new Date().toISOString(),
      });
      setCsrSponsorName("");
      setCsrTitle("");
      setCsrFocusDisease("All");
      setCsrMatchRatio(1);
      setCsrTotalBudget(100000);
      showToast("Corporate CSR Matching Pool created in Firestore.", "success");
    } catch (err) {
      console.error("Failed to create CSR pool:", err);
      showToast("Could not create CSR pool.", "error");
    }
  };

  const toggleCsrPool = async (pool: CSRPool) => {
    if (!pool.id) return;
    try {
      await updateDoc(doc(db, "csr_pools", pool.id), { active: !pool.active });
      showToast(`CSR Pool ${!pool.active ? "activated" : "paused"}.`, "success");
    } catch {
      showToast("Failed to update CSR pool status.", "error");
    }
  };

  return (
    <motion.section
      key="csr"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.2 }}
      className="grid grid-cols-1 lg:grid-cols-3 gap-6"
    >
      <form onSubmit={createCsrPool} className="surface-card p-6 rounded-2xl space-y-4 h-fit">
        <div>
          <h2 className="text-base font-bold text-[#0E1C31]">Create CSR Matching Pool</h2>
          <p className="text-xs text-[#64748B] mt-0.5">
            Sponsor 1:1 or 2:1 matching funds so donor impact is multiplied automatically at checkout.
          </p>
        </div>

        <div>
          <label className="text-[11px] font-semibold text-[#475569] block mb-1">Corporate Sponsor Name</label>
          <input
            type="text"
            placeholder="e.g. Tata Trusts Healthcare CSR"
            value={csrSponsorName}
            onChange={(e) => setCsrSponsorName(e.target.value)}
            required
            className="w-full px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
        </div>

        <div>
          <label className="text-[11px] font-semibold text-[#475569] block mb-1">Pool Title</label>
          <input
            type="text"
            placeholder="e.g. Match 1:1 up to ₹1,00,000 for Pediatric Oncology"
            value={csrTitle}
            onChange={(e) => setCsrTitle(e.target.value)}
            required
            className="w-full px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
        </div>

        <div>
          <label className="text-[11px] font-semibold text-[#475569] block mb-1">
            Disease Focus (or &quot;All&quot;)
          </label>
          <input
            type="text"
            placeholder="e.g. All, Leukemia, Cardiac, Spinal"
            value={csrFocusDisease}
            onChange={(e) => setCsrFocusDisease(e.target.value)}
            className="w-full px-3.5 py-2 rounded-xl border border-[#E2E8F0] text-xs focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-[11px] font-semibold text-[#475569] block mb-1">Match Ratio</label>
            <select
              value={csrMatchRatio}
              onChange={(e) => setCsrMatchRatio(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs bg-white focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
            >
              <option value={1}>1:1 (2x Impact)</option>
              <option value={2}>2:1 (3x Impact)</option>
            </select>
          </div>
          <div>
            <label className="text-[11px] font-semibold text-[#475569] block mb-1">Total Budget (INR)</label>
            <input
              type="number"
              min={1000}
              value={csrTotalBudget || ""}
              onChange={(e) => setCsrTotalBudget(Number(e.target.value))}
              required
              className="w-full px-3 py-2 rounded-xl border border-[#E2E8F0] text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0A8571]"
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 bg-[#0A8571] hover:bg-[#076B5B] text-white rounded-xl text-xs font-semibold transition-colors cursor-pointer"
        >
          Launch CSR Matching Pool
        </button>
      </form>

      <div className="lg:col-span-2 space-y-4">
        <div className="surface-card p-5 rounded-2xl flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-[#0E1C31]">Active Corporate Matching Pools</h3>
            <p className="text-[11px] text-[#64748B]">
              Eligible pools automatically match donor contributions at checkout in real time.
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-[#0A8571] bg-[#F0FDFA] border border-[#CCFBF1] px-3 py-1 rounded-full">
            {csrPools.filter((p) => p.active && p.remainingBudget > 0).length} Active
          </span>
        </div>

        {csrPools.length === 0 ? (
          <div className="surface-card p-10 rounded-2xl text-center space-y-2">
            <Layers className="w-9 h-9 text-[#94A3B8] mx-auto" />
            <h4 className="text-sm font-semibold text-[#0E1C31]">No CSR Matching Pools Yet</h4>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              Create a corporate matching pool on the left to double donor contributions at checkout.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {csrPools.map((pool) => {
              const used = Math.max(0, pool.totalBudget - pool.remainingBudget);
              const usedPct = pool.totalBudget > 0 ? Math.round((used / pool.totalBudget) * 100) : 0;
              return (
                <div key={pool.id} className="surface-card p-5 rounded-2xl space-y-4 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-[#F0FDFA] text-[#0A8571] border border-[#CCFBF1]">
                        {pool.matchRatio}:1 Match &middot; {pool.focusDisease}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded ${
                          pool.active && pool.remainingBudget > 0
                            ? "bg-[#ECFDF5] text-[#0FA38A]"
                            : "bg-[#F1F5F9] text-[#64748B]"
                        }`}
                      >
                        {pool.remainingBudget <= 0 ? "Depleted" : pool.active ? "Active" : "Paused"}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-[#0E1C31]">{pool.title}</h4>
                    <p className="text-xs text-[#64748B]">Sponsor: {pool.sponsorName}</p>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between text-xs tabular-nums">
                      <span className="text-[#64748B]">Remaining</span>
                      <span className="font-bold text-[#0E1C31]">
                        ₹{pool.remainingBudget.toLocaleString()} / ₹{pool.totalBudget.toLocaleString()}
                      </span>
                    </div>
                    <div className="w-full bg-[#F1F5F9] h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-[#0A8571] h-full rounded-full"
                        style={{ width: `${Math.min(100, 100 - usedPct)}%` }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCsrPool(pool)}
                      className="w-full mt-2 py-2 rounded-lg border border-[#E2E8F0] hover:bg-[#F8FAFC] text-xs font-semibold text-[#0E1C31] cursor-pointer"
                    >
                      {pool.active ? "Pause Pool" : "Activate Pool"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </motion.section>
  );
}
