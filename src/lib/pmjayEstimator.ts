export interface PmjayEstimate {
  schemeName: string;
  icd10Code: string;
  totalEstimatedInr: number;
  govtCoverInr: number;
  netCrowdfundingGapInr: number;
  coveragePercent: number;
  notes: string;
}

const PMJAY_PACKAGE_CAPS: { match: RegExp; capInr: number; packageName: string }[] = [
  { match: /C91|leukemia|oncology|chemo/i, capInr: 450000, packageName: "PM-JAY Medical Oncology Package" },
  { match: /Z95|I25|I35|Q21|cardiac|bypass|angioplasty|valve|stent/i, capInr: 300000, packageName: "PM-JAY Cardiothoracic & Vascular Package" },
  { match: /C71|I63|brain|craniotomy|stroke|neuro/i, capInr: 350000, packageName: "PM-JAY Neurosurgery & Stroke Package" },
  { match: /M43|M51|S72|spine|laminectomy|ortho|fracture/i, capInr: 250000, packageName: "PM-JAY Orthopedics & Polytrauma Package" },
  { match: /N18|K70|transplant|dialysis|renal|liver/i, capInr: 500000, packageName: "PM-JAY Organ & Renal Support Cap" },
  { match: /T31|P07|R65|burn|nicu|sepsis|ards/i, capInr: 300000, packageName: "PM-JAY Critical Care / NICU / Burn Package" },
];

/**
 * Estimates Ayushman Bharat (PM-JAY) / State Health Scheme coverage (up to ₹5,00,000)
 * so crowdfunding targets reflect only the uninsured out-of-pocket gap.
 */
export function estimatePmjayGap(params: {
  totalEstimatedInr: number;
  icd10Code?: string;
  disease?: string;
  eligibleForPmjay?: boolean;
}): PmjayEstimate {
  const total = Math.max(0, Math.round(params.totalEstimatedInr || 0));
  const icd = (params.icd10Code || "R69").trim();
  const key = `${icd} ${params.disease || ""}`;

  if (params.eligibleForPmjay === false || total === 0) {
    return {
      schemeName: "No Active Govt Scheme Applied",
      icd10Code: icd,
      totalEstimatedInr: total,
      govtCoverInr: 0,
      netCrowdfundingGapInr: total,
      coveragePercent: 0,
      notes: "Full clinical estimate included in crowdfunding target.",
    };
  }

  const matched = PMJAY_PACKAGE_CAPS.find((p) => p.match.test(key));
  const cap = matched?.capInr ?? 200000;
  const govtCoverInr = Math.min(total, cap, 500000);
  const netCrowdfundingGapInr = Math.max(0, total - govtCoverInr);
  const coveragePercent = total > 0 ? Math.round((govtCoverInr / total) * 100) : 0;

  return {
    schemeName: matched?.packageName || "Ayushman Bharat PM-JAY General Cover",
    icd10Code: icd,
    totalEstimatedInr: total,
    govtCoverInr,
    netCrowdfundingGapInr,
    coveragePercent,
    notes:
      netCrowdfundingGapInr === 0
        ? "Estimated cost is within standard ₹5L PM-JAY package ceiling."
        : `Crowdfunding only the ₹${netCrowdfundingGapInr.toLocaleString()} uninsured gap after ₹${govtCoverInr.toLocaleString()} scheme cover.`,
  };
}
