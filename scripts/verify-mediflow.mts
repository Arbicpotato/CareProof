import test from "node:test";
import assert from "node:assert/strict";
import { extractClinicalEntities, retrieveGuidelines } from "../src/lib/rag.ts";
import { runBiGruVitalsModel, runLstmAdherenceModel } from "../src/lib/sequenceModel.ts";
import { detectFraudRings } from "../src/lib/fraudGraph.ts";
import { toFhirBundle } from "../src/lib/fhirAdapter.ts";
import { calculateTrustScore, calculateUrgencyScore, getPredictiveIndicator } from "../src/lib/db.ts";
import { generateQrMatrix } from "../src/lib/qr.ts";
import { isGibberishText } from "../src/lib/triageValidation.ts";
import { estimatePmjayGap } from "../src/lib/pmjayEstimator.ts";
import { isAwsIamConfigured, isBedrockConfigured, isS3Configured, isSesConfigured } from "../src/lib/aws.ts";

test("Clinical Scoring: Trust & Urgency bounds check", () => {
  const trust = calculateTrustScore({
    id: "t1",
    patientName: "Aarav",
    title: "Test",
    disease: "Cardiac Bypass",
    hospitalName: "Apollo",
    targetAmount: 500000,
    raisedAmount: 0,
    story: "Test",
    daysLeft: 10,
    isHospitalVerified: true,
    hasDocument: true,
    hasAIStory: true,
    createdAt: new Date().toISOString(),
  });
  assert.ok(trust >= 80 && trust <= 100);
  const urgency = calculateUrgencyScore({
    id: "t1",
    patientName: "Aarav",
    title: "Test",
    disease: "Cardiac Bypass",
    hospitalName: "Apollo",
    targetAmount: 500000,
    raisedAmount: 0,
    story: "Test",
    daysLeft: 2,
    isHospitalVerified: true,
    hasDocument: true,
    hasAIStory: true,
    createdAt: new Date().toISOString(),
  });
  assert.ok(urgency >= 50 && urgency <= 100);
});

test("Clinical NER + 2-Stage Cross-Encoder RAG benchmark across 5 cases", async () => {
  const cases = [
    {
      disease: "Acute Lymphoblastic Leukemia",
      text: "Tab Vincristine 1.4mg, Daunorubicin, bone marrow aspiration, WBC 42000 /uL, ICD-10 C91.0",
      expectedId: "guide_leukemia",
    },
    {
      disease: "Coronary Angioplasty",
      text: "PTCA stent placement, Tab Clopidogrel 75mg OD, Troponin 2.4 ng/mL, ICD-10 I25.1",
      expectedId: "guide_angioplasty",
    },
    {
      disease: "Brain Tumor",
      text: "Craniotomy resection, Inj Dexamethasone 8mg IV, post-op MRI, ICD-10 C71.9",
      expectedId: "guide_brain_tumor",
    },
    {
      disease: "Kidney Transplant",
      text: "Renal transplant nephrectomy, Tab Tacrolimus 2mg BD, Creatinine 6.4 mg/dL, ICD-10 N18.6",
      expectedId: "guide_kidney",
    },
    {
      disease: "Septic Shock & ARDS",
      text: "Sepsis ARDS ventilator support, Inj Norepinephrine 4mg, Procalcitonin 8.5 ng/mL, ICD-10 R65.2",
      expectedId: "guide_sepsis_ards",
    },
  ];

  const origKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = ""; // Deterministic offline benchmark

  let top1Hits = 0;
  for (const c of cases) {
    const ner = extractClinicalEntities(`${c.disease} ${c.text}`);
    assert.ok(ner.icd10Entities.length >= 1, `Expected ICD-10 entity in ${c.expectedId}`);
    const results = await retrieveGuidelines(c.disease, c.text);
    if (results[0]?.guideline.id === c.expectedId) top1Hits++;
  }

  process.env.GEMINI_API_KEY = origKey;
  assert.equal(top1Hits, cases.length, `Expected 5/5 Top-1 RAG accuracy, got ${top1Hits}/${cases.length}`);
});

test("Bi-GRU Vitals Model detects shock deterioration vs stable transit", () => {
  const shock = runBiGruVitalsModel([
    { timestampLabel: "-45m", spo2: 96, heartRate: 88, systolicBp: 114, tempC: 37.2 },
    { timestampLabel: "-30m", spo2: 94, heartRate: 102, systolicBp: 104, tempC: 37.4 },
    { timestampLabel: "-15m", spo2: 91, heartRate: 116, systolicBp: 94, tempC: 37.6 },
    { timestampLabel: "Now", spo2: 88, heartRate: 128, systolicBp: 86, tempC: 37.8 },
  ]);
  assert.equal(shock.shouldAlertEr, true);
  assert.ok(shock.deteriorationRisk >= 65);

  const stable = runBiGruVitalsModel([
    { timestampLabel: "-45m", spo2: 98, heartRate: 76, systolicBp: 122, tempC: 36.9 },
    { timestampLabel: "Now", spo2: 98, heartRate: 77, systolicBp: 120, tempC: 37.0 },
  ]);
  assert.equal(stable.shouldAlertEr, false);
  assert.ok(stable.deteriorationRisk < 35);
});

test("LSTM Adherence Model ranks untaken evening dose higher risk than taken morning dose", () => {
  const res = runLstmAdherenceModel(
    [
      {
        id: "m1",
        medicineName: "Metformin",
        dosage: "500mg",
        scheduledTime: "08:00",
        mealTiming: "After Breakfast",
        takenToday: true,
        lastTakenAt: new Date().toISOString(),
      },
      {
        id: "m2",
        medicineName: "Atorvastatin",
        dosage: "20mg",
        scheduledTime: "21:30",
        mealTiming: "At Bedtime",
        takenToday: false,
      },
    ],
    new Date("2026-12-18T18:00:00Z")
  );
  assert.equal(res.highestRiskDose?.id, "m2");
  assert.ok(res.highestRiskDose!.missProbability > res.forecasts[0].missProbability);
});

test("Fraud Graph detects shared phone & circular self-donation ring", () => {
  const report = detectFraudRings([
    {
      id: "c1",
      title: "Appeal One",
      patientName: "Ravi Kumar",
      patientPhone: "+91 9876543210",
      hospitalName: "Apollo Hospital",
      donors: [{ name: "Ravi Kumar", email: "ravi@example.com", amount: 1000 }],
    },
    {
      id: "c2",
      title: "Appeal Two",
      patientName: "Suresh",
      patientPhone: "9876543210",
      hospitalName: "Apollo Hospital",
      donors: [{ name: "Helper", email: "ravi@example.com", amount: 500 }],
    },
  ]);
  assert.equal(report.suspiciousRings.length, 1);
  assert.equal(report.suspiciousRings[0].ringType, "Circular Self-Donation Ring");
  assert.ok(report.suspiciousRings[0].riskScore >= 70);
});

test("HL7 FHIR R4 Bundle Adapter produces valid Patient, AllergyIntolerance & DiagnosticReport", () => {
  const bundle = toFhirBundle({
    patient: {
      uid: "u1",
      uhid: "UHID-2026-123456",
      abhaId: "12-3456-7890-1234",
      fullName: "Aarav Sharma",
      phone: "9876543210",
      allergies: ["Penicillin"],
      chronicConditions: [],
      caregiverUids: [],
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    },
    reports: [
      {
        id: "r1",
        userUid: "u1",
        hospitalName: "Lilavati",
        testType: "CBC",
        reportDate: "2026-12-10",
        summary: "Normal",
        createdAt: "2026-12-10T10:00:00Z",
      },
    ],
  });
  assert.equal(bundle.resourceType, "Bundle");
  assert.equal(bundle.entry.length, 3);
  assert.equal(bundle.entry[0].resource.resourceType, "Patient");
  assert.equal(bundle.entry[1].resource.resourceType, "AllergyIntolerance");
  assert.equal(bundle.entry[2].resource.resourceType, "DiagnosticReport");
  const ids = bundle.entry[0].resource.identifier as { system: string }[];
  assert.equal(ids[0].system, "https://meditrust.health/uhid");
  assert.ok(bundle.meta.source.includes("MediTrust"));
});

test("LSTM Adherence Model guards malformed scheduledTime (#6)", () => {
  const res = runLstmAdherenceModel([
    {
      id: "bad-time",
      medicineName: "Aspirin",
      dosage: "75mg",
      scheduledTime: "bogus",
      mealTiming: "After Food",
      takenToday: false,
    },
  ]);
  assert.equal(Number.isNaN(res.forecasts[0].missProbability), false);
  assert.equal(res.forecasts[0].scheduledTime, "08:00");
  assert.ok(res.forecasts[0].missProbability >= 0 && res.forecasts[0].missProbability <= 100);
});

test("QR Generator supports 207-char URL with timing-line alignment (#7)", () => {
  const url207 = "https://meditrust.health/verify/" + "A".repeat(174);
  const mat = generateQrMatrix(url207);
  assert.equal(mat.length, 53);
  assert.equal(mat[6][22], true);
  assert.equal(mat[22][6], true);
});

test("getPredictiveIndicator uses honest heuristic estimate copy (#8)", () => {
  const msg = getPredictiveIndicator({
    id: "p1",
    patientName: "Patient",
    title: "Test",
    disease: "Cardiac Bypass",
    hospitalName: "Apollo",
    targetAmount: 500000,
    raisedAmount: 100000,
    story: "Test",
    daysLeft: 5,
    isHospitalVerified: true,
    hasDocument: true,
    hasAIStory: true,
    createdAt: new Date().toISOString(),
  });
  assert.ok(msg.toLowerCase().includes("heuristic"));
  assert.equal(/within \d+ days/i.test(msg), false);
});

test("isGibberishText rejects non-clinical mash and accepts real symptoms", () => {
  assert.equal(isGibberishText("dadadadad"), true);
  assert.equal(isGibberishText("111111"), true);
  assert.equal(isGibberishText("aaaaaa"), true);
  assert.equal(isGibberishText("bcdfghjklm"), true);
  assert.equal(isGibberishText(""), false);
  assert.equal(isGibberishText("Crushing chest pain, SpO2 88%, BP 90/60"), false);
  assert.equal(isGibberishText("high fever and cough for 3 days"), false);
});

test("estimatePmjayGap applies package caps and respects opt-out", () => {
  const onc = estimatePmjayGap({
    totalEstimatedInr: 780000,
    icd10Code: "C91.0",
    disease: "Acute Lymphoblastic Leukemia",
    eligibleForPmjay: true,
  });
  assert.equal(onc.govtCoverInr, 450000);
  assert.equal(onc.netCrowdfundingGapInr, 330000);

  const optOut = estimatePmjayGap({
    totalEstimatedInr: 500000,
    icd10Code: "Z95.1",
    eligibleForPmjay: false,
  });
  assert.equal(optOut.govtCoverInr, 0);
  assert.equal(optOut.netCrowdfundingGapInr, 500000);

  const zero = estimatePmjayGap({ totalEstimatedInr: 0, eligibleForPmjay: true });
  assert.equal(zero.govtCoverInr, 0);
  assert.equal(zero.coveragePercent, 0);
});

test("AWS config helpers accurately reflect environment flags", () => {
  const keys = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "S3_BUCKET", "SES_FROM_EMAIL", "BEDROCK_MODEL_ID", "AWS_BEARER_TOKEN_BEDROCK"];
  const prev = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  try {
    for (const k of keys) delete process.env[k];
    assert.equal(isAwsIamConfigured(), false);
    assert.equal(isS3Configured(), false);
    assert.equal(isBedrockConfigured(), false);
    assert.equal(isSesConfigured(), false);

    process.env.AWS_ACCESS_KEY_ID = "test-id";
    process.env.AWS_SECRET_ACCESS_KEY = "test-secret";
    process.env.S3_BUCKET = "test-bucket";
    process.env.SES_FROM_EMAIL = "MediTrust <noreply@example.com>";
    process.env.BEDROCK_MODEL_ID = "apac.amazon.nova-lite-v1:0";
    assert.equal(isAwsIamConfigured(), true);
    assert.equal(isS3Configured(), true);
    assert.equal(isBedrockConfigured(), true);
    assert.equal(isSesConfigured(), true);
  } finally {
    for (const k of keys) {
      if (prev[k] === undefined) delete process.env[k];
      else process.env[k] = prev[k];
    }
  }
});
