export interface GraphDonorInput {
  name?: string;
  email?: string;
  amount?: number;
  timestamp?: string;
}

export interface GraphCampaignInput {
  id: string;
  title?: string;
  patientName?: string;
  patientPhone?: string;
  hospitalName?: string;
  createdByUid?: string;
  donors?: GraphDonorInput[];
}

export interface FraudRingCluster {
  clusterId: string;
  ringType:
    | "Multi-Appeal Phone Cluster"
    | "Circular Self-Donation Ring"
    | "Coordinated Donor-Hospital Cluster";
  riskScore: number; // 0-100
  severity: "Critical" | "High" | "Moderate";
  campaignIds: string[];
  campaignTitles: string[];
  sharedEntities: string[];
  nodeCount: number;
  edgeCount: number;
  evidence: string;
}

export interface FraudGraphNode {
  id: string;
  label: string;
  type: "campaign" | "phone" | "donor" | "hospital";
  flagged: boolean;
}

export interface FraudGraphEdge {
  source: string;
  target: string;
  relation: "shared_phone" | "donated_to" | "self_donation" | "at_hospital";
  flagged: boolean;
}

export interface FraudGraphReport {
  totalNodes: number;
  totalEdges: number;
  campaignCount: number;
  suspiciousRings: FraudRingCluster[];
  nodes: FraudGraphNode[];
  edges: FraudGraphEdge[];
  analyzedAt: string;
}

function normalizePhone(raw?: string): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function normalizeText(raw?: string): string {
  return (raw || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function addEdge(adj: Map<string, Set<string>>, a: string, b: string) {
  if (!adj.has(a)) adj.set(a, new Set());
  if (!adj.has(b)) adj.set(b, new Set());
  adj.get(a)!.add(b);
  adj.get(b)!.add(a);
}

/**
 * Builds an entity-link graph across campaigns, patientPhone, donors, hospitalName, and creator UIDs,
 * then runs BFS connected-component clustering to surface Sybil appeals and circular self-donations.
 */
export function detectFraudRings(campaigns: GraphCampaignInput[]): FraudGraphReport {
  // Identity-bridge graph (phone, creator, donor, campaign) — hospital alone is a weak bridge unless paired
  const identityAdj = new Map<string, Set<string>>();
  const campaignMap = new Map<string, GraphCampaignInput>();
  const hospitalCounts = new Map<string, string[]>();
  let totalEdges = 0;

  for (const c of campaigns) {
    if (!c.id) continue;
    campaignMap.set(c.id, c);
    const cNode = `campaign:${c.id}`;
    if (!identityAdj.has(cNode)) identityAdj.set(cNode, new Set());

    const phone = normalizePhone(c.patientPhone);
    if (phone.length >= 7) {
      addEdge(identityAdj, cNode, `phone:${phone}`);
      totalEdges++;
    }

    if (c.createdByUid) {
      addEdge(identityAdj, cNode, `creator:${c.createdByUid}`);
      totalEdges++;
    }

    const hosp = normalizeText(c.hospitalName);
    if (hosp) {
      if (!hospitalCounts.has(hosp)) hospitalCounts.set(hosp, []);
      hospitalCounts.get(hosp)!.push(c.id);
      totalEdges++;
    }

    const patientNorm = normalizeText(c.patientName);
    for (const d of c.donors || []) {
      const donorKey = normalizeText(d.email) || normalizeText(d.name);
      if (!donorKey || donorKey === "anonymous" || donorKey === "well-wisher") continue;
      const dNode = `donor:${donorKey}`;
      addEdge(identityAdj, cNode, dNode);
      totalEdges++;

      // Direct self-donation signal: donor name/email matches patient name
      if (patientNorm && donorKey.includes(patientNorm)) {
        addEdge(identityAdj, dNode, `self:${c.id}`);
      }
    }
  }

  // BFS Connected Components over identityAdj
  const visited = new Set<string>();
  const suspiciousRings: FraudRingCluster[] = [];
  let clusterIdx = 1;

  for (const startNode of identityAdj.keys()) {
    if (visited.has(startNode)) continue;
    const queue = [startNode];
    visited.add(startNode);
    const componentNodes: string[] = [];

    while (queue.length > 0) {
      const curr = queue.shift()!;
      componentNodes.push(curr);
      for (const nxt of identityAdj.get(curr) || []) {
        if (!visited.has(nxt)) {
          visited.add(nxt);
          queue.push(nxt);
        }
      }
    }

    const compCampaignIds = componentNodes
      .filter((n) => n.startsWith("campaign:"))
      .map((n) => n.replace("campaign:", ""));
    const sharedPhones = componentNodes
      .filter((n) => n.startsWith("phone:") && (identityAdj.get(n)?.size ?? 0) >= 2)
      .map((n) => n.replace("phone:", ""));
    const sharedCreators = componentNodes
      .filter((n) => n.startsWith("creator:") && (identityAdj.get(n)?.size ?? 0) >= 2)
      .map((n) => n.replace("creator:", ""));
    const repeatDonors = componentNodes
      .filter((n) => n.startsWith("donor:") && (identityAdj.get(n)?.size ?? 0) >= 2)
      .map((n) => n.replace("donor:", ""));
    const selfSignals = componentNodes.filter((n) => n.startsWith("self:"));

    // Count intra-component edges
    let compEdges = 0;
    for (const n of componentNodes) {
      compEdges += identityAdj.get(n)?.size ?? 0;
    }
    compEdges = Math.floor(compEdges / 2);

    const hasPhoneRing = sharedPhones.length > 0;
    const hasCreatorRing = sharedCreators.length > 0;
    const hasCircularDonor = selfSignals.length > 0 || (repeatDonors.length > 0 && (hasPhoneRing || hasCreatorRing));
    const hasCoordinatedCluster = compCampaignIds.length >= 2 && repeatDonors.length >= 2;

    if (!hasPhoneRing && !hasCreatorRing && !hasCircularDonor && !hasCoordinatedCluster) {
      continue;
    }

    const ringType: FraudRingCluster["ringType"] = hasCircularDonor
      ? "Circular Self-Donation Ring"
      : hasPhoneRing || hasCreatorRing
      ? "Multi-Appeal Phone Cluster"
      : "Coordinated Donor-Hospital Cluster";

    const riskScore = Math.min(
      98,
      35 +
        sharedPhones.length * 25 +
        sharedCreators.length * 18 +
        repeatDonors.length * 15 +
        selfSignals.length * 25 +
        Math.max(0, compCampaignIds.length - 1) * 10
    );

    const severity: FraudRingCluster["severity"] =
      riskScore >= 75 ? "Critical" : riskScore >= 55 ? "High" : "Moderate";

    const evidenceParts: string[] = [];
    if (sharedPhones.length > 0) {
      evidenceParts.push(`Shared patientPhone (${sharedPhones.join(", ")}) across ${compCampaignIds.length} appeals`);
    }
    if (sharedCreators.length > 0) {
      evidenceParts.push(`Same creator UID linked to ${compCampaignIds.length} campaigns`);
    }
    if (selfSignals.length > 0) {
      evidenceParts.push(`Patient/creator identity matched a donor record (possible self-donation)`);
    }
    if (repeatDonors.length > 0) {
      evidenceParts.push(`Repeated donor(s) (${repeatDonors.slice(0, 3).join(", ")}) bridging linked appeals`);
    }

    suspiciousRings.push({
      clusterId: `RING-${String(clusterIdx++).padStart(2, "0")}`,
      ringType,
      riskScore,
      severity,
      campaignIds: compCampaignIds,
      campaignTitles: compCampaignIds.map((id) => campaignMap.get(id)?.title || id),
      sharedEntities: [
        ...sharedPhones.map((p) => `Phone: ${p}`),
        ...repeatDonors.slice(0, 3).map((d) => `Donor: ${d}`),
        ...sharedCreators.map((u) => `UID: ${u.slice(0, 8)}…`),
      ],
      nodeCount: componentNodes.length,
      edgeCount: compEdges,
      evidence: evidenceParts.join("; ") + ".",
    });
  }

  suspiciousRings.sort((a, b) => b.riskScore - a.riskScore);

  const flaggedCampaignIds = new Set(suspiciousRings.flatMap((r) => r.campaignIds));
  const nodeMap = new Map<string, FraudGraphNode>();
  const edges: FraudGraphEdge[] = [];

  for (const c of campaigns) {
    if (!c.id) continue;
    const cId = `campaign:${c.id}`;
    const isFlagged = flaggedCampaignIds.has(c.id);
    nodeMap.set(cId, {
      id: cId,
      label: c.title || c.patientName || c.id.slice(0, 8),
      type: "campaign",
      flagged: isFlagged,
    });

    const phone = normalizePhone(c.patientPhone);
    if (phone.length >= 7) {
      const pId = `phone:${phone}`;
      if (!nodeMap.has(pId)) {
        nodeMap.set(pId, { id: pId, label: `***${phone.slice(-4)}`, type: "phone", flagged: isFlagged });
      } else if (isFlagged) {
        nodeMap.get(pId)!.flagged = true;
      }
      edges.push({ source: pId, target: cId, relation: "shared_phone", flagged: isFlagged });
    }

    const hosp = normalizeText(c.hospitalName);
    if (hosp) {
      const hId = `hospital:${hosp}`;
      if (!nodeMap.has(hId)) {
        nodeMap.set(hId, { id: hId, label: c.hospitalName || hosp, type: "hospital", flagged: false });
      }
      edges.push({ source: cId, target: hId, relation: "at_hospital", flagged: false });
    }

    const patientNorm = normalizeText(c.patientName);
    for (const d of c.donors || []) {
      const donorKey = normalizeText(d.email) || normalizeText(d.name);
      if (!donorKey || donorKey === "anonymous" || donorKey === "well-wisher") continue;
      const dId = `donor:${donorKey}`;
      const isSelf = Boolean(patientNorm && donorKey.includes(patientNorm));
      if (!nodeMap.has(dId)) {
        nodeMap.set(dId, { id: dId, label: d.name || d.email || donorKey, type: "donor", flagged: isFlagged || isSelf });
      } else if (isFlagged || isSelf) {
        nodeMap.get(dId)!.flagged = true;
      }
      edges.push({
        source: dId,
        target: cId,
        relation: isSelf ? "self_donation" : "donated_to",
        flagged: isFlagged || isSelf,
      });
    }
  }

  return {
    totalNodes: identityAdj.size + hospitalCounts.size,
    totalEdges,
    campaignCount: campaigns.length,
    suspiciousRings,
    nodes: Array.from(nodeMap.values()).slice(0, 40),
    edges: edges.slice(0, 60),
    analyzedAt: new Date().toISOString(),
  };
}
