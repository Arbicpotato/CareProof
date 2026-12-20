import { NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import { requireUser } from "@/lib/server";
import { calculateTriageMetrics } from "@/lib/db";
import type { AnatomicalSystem } from "@/components/ClinicalHuman3D";

interface TriageResultPayload {
  esiLevel: 1 | 2 | 3 | 4 | 5;
  urgencyScore: number;
  category: "Critical" | "Moderate" | "Stable";
  recommendedDepartment: string;
  bodySystem: AnatomicalSystem;
  redFlags: string[];
  clinicalSummary: string;
  icd10Code: string;
  estimatedCostRange: string;
  suggestedTarget: number;
  icuDays: number;
  recommendedCSR: string;
  source: "gemini" | "fallback";
}

function isGibberishText(input: string): boolean {
  const s = input.trim().toLowerCase();
  if (!s) return false;
  // Repeated single character (e.g. "aaaaaa", "111111") or punctuation-only
  if (!/[a-z]{2,}/i.test(s)) return true;
  const compact = s.replace(/[^a-z]/g, "");
  if (compact.length >= 4 && new Set(compact).size <= 2) return true;
  // Repeated 2-3 char syllable pattern (e.g. "dadadadad", "hahaha", "abcabc")
  if (compact.length >= 6 && /^([a-z]{1,3})\1{2,}/.test(compact)) return true;
  // Keyboard mash / single long word with almost no vowels
  const words = s.split(/\s+/).filter(Boolean);
  if (words.length === 1 && compact.length >= 8 && !/[aeiou]{1}/.test(compact)) return true;
  return false;
}

function inferBodySystem(disease: string, symptoms: string): AnatomicalSystem {
  const text = `${disease} ${symptoms}`.toLowerCase();
  if (/cardiac|heart|bypass|angioplasty|valve|chest pain|arrhythmia|cabg|stent/.test(text)) return "cardiac";
  if (/brain|neuro|tumor|stroke|seizure|craniotomy|coma|headache/.test(text)) return "neuro";
  if (/spine|spinal|vertebra|disc|laminectomy|ortho|paralysis/.test(text)) return "spine";
  if (/lung|respiratory|ards|ventilator|asthma|pneumonia|spo2|breath/.test(text)) return "respiratory";
  if (/liver|digestive|gastro|hepatectomy|abdomen|bowel/.test(text)) return "digestive";
  if (/kidney|renal|dialysis|nephro|creatinine|uremia/.test(text)) return "renal";
  return "all";
}

function buildFallbackTriage(
  disease: string,
  severity: number,
  hospitalName: string,
  symptoms: string
): TriageResultPayload {
  const base = calculateTriageMetrics(disease, severity, hospitalName);
  const esiLevel: 1 | 2 | 3 | 4 | 5 =
    severity >= 9 ? 1 : severity >= 7 ? 2 : severity >= 5 ? 3 : severity >= 3 ? 4 : 5;
  const bodySystem = inferBodySystem(disease, symptoms);
  const deptMap: Record<AnatomicalSystem, string> = {
    cardiac: "Cardiology & Cardiothoracic ICU",
    neuro: "Neurosurgery & Neuro-ICU",
    spine: "Orthopedics & Spine Surgery",
    respiratory: "Pulmonology & Critical Care",
    digestive: "Hepatology & GI Surgery",
    renal: "Nephrology & Transplant Unit",
    all: "Emergency & Critical Care",
  };
  const redFlags: string[] = [];
  if (severity >= 8) redFlags.push("High symptom acuity requiring immediate stabilization");
  if (/chest|cardiac|bp|spo2|breath|unconscious|stroke/i.test(symptoms)) {
    redFlags.push("Acute cardiopulmonary / neurological warning signs");
  }
  if (redFlags.length === 0) {
    redFlags.push("Monitor vitals and complete diagnostic workup");
  }

  return {
    esiLevel,
    urgencyScore: Math.min(100, Math.max(15, severity * 10)),
    category: base.urgencyLevel,
    recommendedDepartment: deptMap[bodySystem],
    bodySystem,
    redFlags,
    clinicalSummary: `ESI Level ${esiLevel} assessment for ${disease}. ${base.icuDays} projected ICU days at ${hospitalName || "partner facility"}.`,
    icd10Code: base.icdCode,
    estimatedCostRange: base.estimatedCostRange,
    suggestedTarget: base.suggestedTarget,
    icuDays: base.icuDays,
    recommendedCSR: base.recommendedCSR,
    source: "fallback",
  };
}

export async function POST(request: Request) {
  const user = await requireUser(request);
  if (user instanceof NextResponse) return user;

  const body = (await request.json().catch(() => null)) as {
    mode?: "triage" | "story";
    disease?: string;
    symptoms?: string;
    vitals?: string;
    severity?: number;
    hospitalName?: string;
    patientName?: string;
  } | null;

  if (!body) {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const mode = body.mode || "triage";
  const disease = (body.disease || "Emergency Care").trim();
  const symptoms = (body.symptoms || "").trim();
  const vitals = (body.vitals || "").trim();
  const severity = Math.min(10, Math.max(1, Number(body.severity) || 7));
  const hospitalName = (body.hospitalName || "Partner Hospital").trim();
  const patientName = (body.patientName || "Patient").trim();
  const apiKey = process.env.GEMINI_API_KEY?.trim();

  if (mode === "story") {
    if (!apiKey || apiKey === "mock-key") {
      return NextResponse.json({
        title: `Urgent Medical Support for ${patientName} — ${disease}`,
        story: `${patientName} is undergoing critical treatment for ${disease} at ${hospitalName}. Immediate medical intervention has been advised by the clinical team.`,
        costBreakdown: ["60% Surgery & Procedure", "20% Pharmacy & Diagnostics", "20% ICU & Post-Op Care"],
      });
    }
    try {
      const genAI = new GoogleGenerativeAI(apiKey);
      const model = genAI.getGenerativeModel({
        model: "gemini-3.5-flash-lite",
        generationConfig: { responseMimeType: "application/json" },
      });
      const res = await model.generateContent(
        `Write a compassionate, factual crowdfunding appeal for patient ${patientName} with ${disease} at ${hospitalName}. Return JSON: { "title": string, "story": string, "costBreakdown": string[] }.`
      );
      const raw = res.response.text();
      const s = raw.indexOf("{");
      const e = raw.lastIndexOf("}");
      return NextResponse.json(JSON.parse(raw.substring(s, e + 1)));
    } catch {
      return NextResponse.json({
        title: `Urgent Medical Support for ${patientName} — ${disease}`,
        story: `${patientName} is undergoing critical treatment for ${disease} at ${hospitalName}.`,
        costBreakdown: ["60% Surgery & Procedure", "20% Pharmacy & Diagnostics", "20% ICU & Post-Op Care"],
      });
    }
  }

  const fallback = buildFallbackTriage(disease, severity, hospitalName, `${symptoms} ${vitals}`);
  if (symptoms && isGibberishText(symptoms)) {
    return NextResponse.json(
      { error: "Please enter real clinical symptoms or vitals (for example: 'fever, fatigue, shortness of breath, SpO2 92%') or leave the field blank." },
      { status: 400 }
    );
  }
  if (!apiKey || apiKey === "mock-key") {
    return NextResponse.json(fallback);
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const model = genAI.getGenerativeModel({
      model: "gemini-3.5-flash-lite",
      generationConfig: { responseMimeType: "application/json" },
    });

    const prompt = `
      You are an Emergency Medicine Triage Physician using the Emergency Severity Index (ESI 1-5).
      Classify the patient case using these few-shot clinical anchors:
      - Example 1: "Cardiac Bypass, crushing chest pain, BP 80/50, SpO2 88%" -> esiLevel: 1, category: "Critical", bodySystem: "cardiac", recommendedDepartment: "Cardiology & Cardiothoracic ICU"
      - Example 2: "Brain Tumor, severe headache, focal seizure" -> esiLevel: 2, category: "Critical", bodySystem: "neuro", recommendedDepartment: "Neurosurgery & Neuro-ICU"
      - Example 3: "Spinal Reconstructive Surgery, chronic lumbar radiculopathy, stable vitals" -> esiLevel: 3, category: "Moderate", bodySystem: "spine", recommendedDepartment: "Orthopedics & Spine Surgery"

      Return strict JSON matching:
      {
        "esiLevel": 1 | 2 | 3 | 4 | 5,
        "urgencyScore": number (0-100),
        "category": "Critical" | "Moderate" | "Stable",
        "recommendedDepartment": "string",
        "bodySystem": "all" | "cardiac" | "neuro" | "spine" | "respiratory" | "digestive" | "renal",
        "redFlags": ["string"],
        "clinicalSummary": "2-sentence clinical triage summary",
        "icd10Code": "string"
      }

      INPUT CASE:
      Condition: ${disease}
      Reported Severity (1-10): ${severity}
      Symptoms: ${symptoms || "Not specified"}
      Vitals: ${vitals || "Not specified"}
      Hospital: ${hospitalName}
    `;

    const result = await model.generateContent(prompt);
    const raw = result.response.text();
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start === -1 || end <= start) {
      return NextResponse.json(fallback);
    }

    const parsed = JSON.parse(raw.substring(start, end + 1)) as Partial<TriageResultPayload>;
    const validSystems: AnatomicalSystem[] = ["all", "cardiac", "neuro", "spine", "respiratory", "digestive", "renal"];
    const esi = [1, 2, 3, 4, 5].includes(Number(parsed.esiLevel)) ? (Number(parsed.esiLevel) as 1 | 2 | 3 | 4 | 5) : fallback.esiLevel;

    return NextResponse.json({
      ...fallback,
      esiLevel: esi,
      urgencyScore: typeof parsed.urgencyScore === "number" ? Math.min(100, Math.max(0, parsed.urgencyScore)) : fallback.urgencyScore,
      category: parsed.category === "Critical" || parsed.category === "Moderate" || parsed.category === "Stable" ? parsed.category : fallback.category,
      recommendedDepartment: typeof parsed.recommendedDepartment === "string" && parsed.recommendedDepartment.trim() ? parsed.recommendedDepartment.trim() : fallback.recommendedDepartment,
      bodySystem: parsed.bodySystem && validSystems.includes(parsed.bodySystem) ? parsed.bodySystem : fallback.bodySystem,
      redFlags: Array.isArray(parsed.redFlags) && parsed.redFlags.length > 0 ? parsed.redFlags.slice(0, 4) : fallback.redFlags,
      clinicalSummary: typeof parsed.clinicalSummary === "string" && parsed.clinicalSummary.trim() ? parsed.clinicalSummary.trim() : fallback.clinicalSummary,
      icd10Code: typeof parsed.icd10Code === "string" && parsed.icd10Code.trim() ? parsed.icd10Code.trim() : fallback.icd10Code,
      source: "gemini",
    } satisfies TriageResultPayload);
  } catch {
    return NextResponse.json(fallback);
  }
}
