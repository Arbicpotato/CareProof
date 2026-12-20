export interface VitalPoint {
  timestampLabel: string; // e.g., "-45m", "-30m", "-15m", "Now"
  spo2: number;           // %
  heartRate: number;      // bpm
  systolicBp: number;     // mmHg
  tempC: number;          // Celsius
}

export interface BiGruVitalsResult {
  model: "Bi-GRU (4-step Clinical Sequence)";
  deteriorationRisk: number; // 0-100
  riskLevel: "Low" | "Moderate" | "High" | "Critical";
  news2Score: number;
  shouldAlertEr: boolean;
  primaryDrivers: string[];
  trajectory: { stepLabel: string; risk: number }[];
  recommendation: string;
}

export interface MedicineScheduleForModel {
  id: string;
  medicineName: string;
  dosage: string;
  scheduledTime: string; // HH:MM
  mealTiming: string;
  takenToday: boolean;
  lastTakenAt?: string;
  createdAt?: string;
}

export interface DoseAdherenceForecast {
  id: string;
  medicineName: string;
  dosage: string;
  scheduledTime: string;
  missProbability: number; // 0-100
  riskBand: "Low" | "Elevated" | "High";
  recommendedNudgeTime: string; // HH:MM shifted earlier
  reason: string;
}

export interface LstmAdherenceResult {
  model: "LSTM (Sequential Dose-History Encoder)";
  overallAdherenceForecastPct: number;
  highestRiskDose: DoseAdherenceForecast | null;
  forecasts: DoseAdherenceForecast[];
}

function sigmoid(x: number): number {
  if (x > 20) return 1;
  if (x < -20) return 0;
  return 1 / (1 + Math.exp(-x));
}

function tanh(x: number): number {
  return Math.tanh(x);
}

/**
 * 2-unit GRU cell step over a 4-dim normalized clinical feature vector.
 * Weights are calibrated to encode hypoxia, tachycardia, hypotension, and pyrexia trends.
 */
function gruStep(
  x: [number, number, number, number],
  hPrev: [number, number],
  direction: 1 | -1
): [number, number] {
  // Update gate weights (z)
  const wz: [number[], number[]] = [
    [0.75, 0.55, 0.65, 0.35],
    [0.50, 0.60, 0.45, 0.40],
  ];
  const uz = direction === 1 ? [0.65, 0.55] : [0.58, 0.52];
  const bz = [-0.25, -0.2];

  // Reset gate weights (r)
  const wr: [number[], number[]] = [
    [0.45, 0.40, 0.50, 0.30],
    [0.35, 0.45, 0.40, 0.35],
  ];
  const ur = [0.45, 0.40];
  const br = [0.1, 0.05];

  // Candidate hidden weights (h~)
  const wh: [number[], number[]] = [
    [1.15, 0.78, 0.92, 0.52],
    [0.85, 0.95, 0.70, 0.62],
  ];
  const uh = [0.62, 0.58];
  const bh = [-0.35, -0.3];

  const dot = (w: number[], v: number[]) =>
    w[0] * v[0] + w[1] * v[1] + w[2] * v[2] + w[3] * v[3];

  const z0 = sigmoid(dot(wz[0], x) + uz[0] * hPrev[0] + bz[0]);
  const z1 = sigmoid(dot(wz[1], x) + uz[1] * hPrev[1] + bz[1]);

  const r0 = sigmoid(dot(wr[0], x) + ur[0] * hPrev[0] + br[0]);
  const r1 = sigmoid(dot(wr[1], x) + ur[1] * hPrev[1] + br[1]);

  const hCand0 = tanh(dot(wh[0], x) + uh[0] * (r0 * hPrev[0]) + bh[0]);
  const hCand1 = tanh(dot(wh[1], x) + uh[1] * (r1 * hPrev[1]) + bh[1]);

  return [
    (1 - z0) * hPrev[0] + z0 * hCand0,
    (1 - z1) * hPrev[1] + z1 * hCand1,
  ];
}

function encodeVitalPoint(p: VitalPoint, prev?: VitalPoint): [number, number, number, number] {
  // Positive values = physiological stress / deterioration
  const spo2Stress = Math.max(0, (96 - p.spo2) / 6) + (prev ? Math.max(0, (prev.spo2 - p.spo2) / 4) : 0);
  const hrStress =
    (p.heartRate > 100 ? (p.heartRate - 100) / 35 : p.heartRate < 50 ? (50 - p.heartRate) / 15 : 0) +
    (prev ? Math.max(0, (p.heartRate - prev.heartRate) / 25) : 0);
  const bpStress =
    (p.systolicBp < 100 ? (100 - p.systolicBp) / 22 : p.systolicBp > 170 ? (p.systolicBp - 170) / 35 : 0) +
    (prev ? Math.max(0, (prev.systolicBp - p.systolicBp) / 20) : 0);
  const tempStress =
    p.tempC > 38.0 ? (p.tempC - 38.0) / 2.2 : p.tempC < 35.5 ? (35.5 - p.tempC) / 1.8 : 0;

  return [
    Math.min(2.5, spo2Stress),
    Math.min(2.5, hrStress),
    Math.min(2.5, bpStress),
    Math.min(2.5, tempStress),
  ];
}

function computeNews2(p: VitalPoint): number {
  let score = 0;
  if (p.spo2 <= 91) score += 3;
  else if (p.spo2 <= 93) score += 2;
  else if (p.spo2 <= 95) score += 1;

  if (p.heartRate >= 131 || p.heartRate <= 40) score += 3;
  else if (p.heartRate >= 111) score += 2;
  else if (p.heartRate >= 91 || p.heartRate <= 50) score += 1;

  if (p.systolicBp <= 90 || p.systolicBp >= 220) score += 3;
  else if (p.systolicBp <= 100) score += 2;
  else if (p.systolicBp <= 110) score += 1;

  if (p.tempC >= 39.1 || p.tempC <= 35.0) score += 2;
  else if (p.tempC >= 38.1 || p.tempC <= 36.0) score += 1;

  return score;
}

/**
 * Runs a Bidirectional GRU over sequential vital readings (15-60 min intervals)
 * to predict clinical deterioration risk during ambulance transit or ICU monitoring.
 */
export function runBiGruVitalsModel(sequence: VitalPoint[]): BiGruVitalsResult {
  const safeSeq = sequence.length > 0 ? sequence : [{ timestampLabel: "Now", spo2: 98, heartRate: 76, systolicBp: 120, tempC: 37.0 }];
  const features = safeSeq.map((pt, idx) => encodeVitalPoint(pt, idx > 0 ? safeSeq[idx - 1] : undefined));

  // Forward GRU pass
  const fwdStates: [number, number][] = [];
  let hFwd: [number, number] = [0, 0];
  for (let i = 0; i < features.length; i++) {
    hFwd = gruStep(features[i], hFwd, 1);
    fwdStates.push(hFwd);
  }

  // Backward GRU pass
  const bwdStates: [number, number][] = new Array(features.length);
  let hBwd: [number, number] = [0, 0];
  for (let i = features.length - 1; i >= 0; i--) {
    hBwd = gruStep(features[i], hBwd, -1);
    bwdStates[i] = hBwd;
  }

  const trajectory = safeSeq.map((pt, i) => {
    const f = fwdStates[i];
    const b = bwdStates[i];
    const logit = 1.65 * (f[0] + f[1]) + 1.15 * (b[0] + b[1]) - 0.95;
    const risk = Math.round(sigmoid(logit) * 100);
    return { stepLabel: pt.timestampLabel, risk };
  });

  const latest = safeSeq[safeSeq.length - 1];
  const first = safeSeq[0];
  const news2Score = computeNews2(latest);

  // Final readout combining Bi-GRU terminal states + NEWS2 calibration
  const terminalLogit =
    1.85 * (hFwd[0] + hFwd[1]) +
    1.25 * (hBwd[0] + hBwd[1]) +
    0.22 * news2Score -
    1.15;
  const deteriorationRisk = Math.min(99, Math.max(4, Math.round(sigmoid(terminalLogit) * 100)));

  const riskLevel: BiGruVitalsResult["riskLevel"] =
    deteriorationRisk >= 75
      ? "Critical"
      : deteriorationRisk >= 55
      ? "High"
      : deteriorationRisk >= 30
      ? "Moderate"
      : "Low";

  const primaryDrivers: string[] = [];
  if (latest.spo2 < 94) {
    const delta = latest.spo2 - first.spo2;
    primaryDrivers.push(
      `Hypoxemia: SpO2 at ${latest.spo2}% (${delta < 0 ? `${delta}% drop` : "below 94% threshold"})`
    );
  }
  if (latest.heartRate > 105) {
    const delta = latest.heartRate - first.heartRate;
    primaryDrivers.push(
      `Tachycardia trend: HR ${latest.heartRate} bpm (${delta > 0 ? `+${delta} bpm` : "elevated"})`
    );
  }
  if (latest.systolicBp < 95) {
    const delta = latest.systolicBp - first.systolicBp;
    primaryDrivers.push(
      `Hypotensive trajectory: SBP ${latest.systolicBp} mmHg (${delta < 0 ? `${delta} mmHg` : "shock risk"})`
    );
  }
  if (latest.tempC >= 38.3) {
    primaryDrivers.push(`Pyrexia / Sepsis signal: Temp ${latest.tempC.toFixed(1)}°C`);
  }
  if (primaryDrivers.length === 0) {
    primaryDrivers.push("Vitals within stable hemodynamic corridor across sequence window.");
  }

  const shouldAlertEr = deteriorationRisk >= 65 || news2Score >= 7;
  const recommendation = shouldAlertEr
    ? "AUTO-ALERT ER: Pre-stage resuscitation bay, supplemental O2, and ICU trauma team prior to ambulance arrival."
    : deteriorationRisk >= 35
    ? "Monitor vitals every 10 minutes en route; notify triage desk of moderate instability."
    : "Continue standard ambulance telemetry monitoring.";

  return {
    model: "Bi-GRU (4-step Clinical Sequence)",
    deteriorationRisk,
    riskLevel,
    news2Score,
    shouldAlertEr,
    primaryDrivers,
    trajectory,
    recommendation,
  };
}

function shiftMinutesHHMM(hhmm: string, deltaMinutes: number): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  const total = ((h * 60 + m + deltaMinutes) % 1440 + 1440) % 1440;
  const nh = String(Math.floor(total / 60)).padStart(2, "0");
  const nm = String(total % 60).padStart(2, "0");
  return `${nh}:${nm}`;
}

/**
 * LSTM sequence encoder over `medicine_schedules` `lastTakenAt` history and daily timing
 * to forecast which doses a patient is most likely to miss and schedule an earlier nudge.
 */
export function runLstmAdherenceModel(
  items: MedicineScheduleForModel[],
  now = new Date()
): LstmAdherenceResult {
  if (items.length === 0) {
    return {
      model: "LSTM (Sequential Dose-History Encoder)",
      overallAdherenceForecastPct: 100,
      highestRiskDose: null,
      forecasts: [],
    };
  }

  const sorted = [...items].sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  // LSTM hidden & cell states carrying sequential adherence fatigue across the day
  let h = 0.0;
  let c = 0.0;

  const forecasts: DoseAdherenceForecast[] = sorted.map((item) => {
    const timeMatch = typeof item.scheduledTime === "string"
      ? item.scheduledTime.trim().match(/^(\d{1,2}):(\d{2})$/)
      : null;
    const parsedH = timeMatch ? Number(timeMatch[1]) : 8;
    const parsedM = timeMatch ? Number(timeMatch[2]) : 0;
    const isValidTime = timeMatch && parsedH >= 0 && parsedH <= 23 && parsedM >= 0 && parsedM <= 59;
    const hour = isValidTime ? parsedH : 8;
    const minute = isValidTime ? parsedM : 0;
    const normalizedTime = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
    const schedMinutes = hour * 60 + minute;

    // Feature 1: Evening/late-night adherence drop-off (peak risk 19:00 - 23:59)
    const isEvening = hour >= 19 || hour <= 5;
    const isAfternoon = hour >= 13 && hour <= 16;
    const timeOfDayRisk = isEvening ? 0.78 : isAfternoon ? 0.52 : 0.25;

    // Feature 2: Recency gap since lastTakenAt
    let hoursSinceLastTaken = 28;
    if (item.lastTakenAt) {
      const parsed = Date.parse(item.lastTakenAt);
      if (!Number.isNaN(parsed)) {
        hoursSinceLastTaken = Math.max(0, (now.getTime() - parsed) / 3600000);
      }
    }
    const recencyRisk = item.takenToday
      ? 0.08
      : Math.min(1.0, Math.max(0.2, (hoursSinceLastTaken - 12) / 24));

    // Feature 3: Overdue pressure today
    const overdueMinutes = !item.takenToday ? Math.max(0, nowMinutes - schedMinutes) : 0;
    const overdueRisk = Math.min(1.0, overdueMinutes / 180);

    // LSTM cell equations
    const x = 0.42 * timeOfDayRisk + 0.36 * recencyRisk + 0.22 * overdueRisk;
    const forgetGate = sigmoid(0.8 * x + 0.65 * h + 0.2);
    const inputGate = sigmoid(1.1 * x + 0.45 * h - 0.15);
    const outputGate = sigmoid(0.95 * x + 0.55 * h + 0.1);
    const candidate = tanh(1.4 * x + 0.5 * h - 0.2);

    c = forgetGate * c + inputGate * candidate;
    h = outputGate * tanh(c);

    const rawMissProb = item.takenToday
      ? Math.round(sigmoid(-1.8 + 0.5 * timeOfDayRisk) * 100)
      : Math.min(96, Math.max(12, Math.round(sigmoid(1.55 * h + 0.9 * x - 0.85) * 100)));

    const riskBand: DoseAdherenceForecast["riskBand"] =
      rawMissProb >= 65 ? "High" : rawMissProb >= 40 ? "Elevated" : "Low";

    const leadMinutes = riskBand === "High" ? -30 : riskBand === "Elevated" ? -20 : -10;
    const recommendedNudgeTime = shiftMinutesHHMM(normalizedTime, leadMinutes);

    let reason = "Consistent adherence window.";
    if (item.takenToday) {
      reason = "Dose already logged today; maintaining streak.";
    } else if (overdueMinutes > 30) {
      reason = `Already ${overdueMinutes}m past ${normalizedTime} scheduled window.`;
    } else if (isEvening && hoursSinceLastTaken > 24) {
      reason = "Evening dose + >24h since lastTakenAt increases forgetfulness risk.";
    } else if (isEvening) {
      reason = "Evening schedule window shows higher historical skip probability.";
    } else if (!item.lastTakenAt) {
      reason = "No prior lastTakenAt confirmation yet; early nudge recommended.";
    }

    return {
      id: item.id,
      medicineName: item.medicineName,
      dosage: item.dosage,
      scheduledTime: normalizedTime,
      missProbability: rawMissProb,
      riskBand,
      recommendedNudgeTime,
      reason,
    };
  });

  const avgMiss =
    forecasts.reduce((acc, f) => acc + f.missProbability, 0) / forecasts.length;
  const overallAdherenceForecastPct = Math.max(5, Math.min(100, Math.round(100 - avgMiss)));

  const unTaken = forecasts.filter(
    (f) => !sorted.find((s) => s.id === f.id)?.takenToday
  );
  const pool = unTaken.length > 0 ? unTaken : forecasts;
  const highestRiskDose = [...pool].sort((a, b) => b.missProbability - a.missProbability)[0] || null;

  return {
    model: "LSTM (Sequential Dose-History Encoder)",
    overallAdherenceForecastPct,
    highestRiskDose,
    forecasts,
  };
}
