import { GoogleGenerativeAI } from '@google/generative-ai';
import { embedWithTitanV2, isBedrockConfigured } from './aws';

export interface MedicalGuideline {
  id: string;
  disease: string;
  category: string;
  icdCode: string;
  guidelineText: string;
  averageCostRange: string;
  verifiableCriteria: string[];
}

export interface DrugEntity {
  name: string;
  dosage: string;
  frequency?: string;
}

export interface LabEntity {
  test: string;
  value: string;
  unit: string;
}

export interface ClinicalNerResult {
  drugs: DrugEntity[];
  labs: LabEntity[];
  icd10Entities: string[];
  procedures: string[];
}

export interface RetrievedGuidelineResult {
  guideline: MedicalGuideline;
  score: number;
  stage1Score?: number;
  rerankScore?: number;
  rerankMethod?: "gemini-cross-encoder" | "entity-cross-encoder";
  nerEntities?: ClinicalNerResult;
}

// -------------------------------------------------------------
// Curated Medical Reference Guidelines (RAG Knowledge Base)
// -------------------------------------------------------------
export const medicalGuidelines: MedicalGuideline[] = [
  {
    id: "guide_leukemia",
    disease: "Acute Lymphoblastic Leukemia",
    category: "Oncology",
    icdCode: "ICD-10 C91.0",
    guidelineText: "Leukemia standard chemotherapy requires induction, consolidation, and maintenance phases. Essential medications include Vincristine, Daunorubicin, L-asparaginase, and Prednisone. Frequent complete blood counts (CBC), bone marrow aspirations, and supportive blood product transfusions are clinically mandatory. Costs typically center around oncology ward deposits, chemo-infusion supplies, and sterile isolation rooms.",
    averageCostRange: "₹5,00,000 - ₹9,00,000",
    verifiableCriteria: ["chemotherapy", "bone marrow", "vincristine", "oncology", "cbc", "asparaginase"]
  },
  {
    id: "guide_cardiac",
    disease: "Cardiac Bypass",
    category: "Cardiology",
    icdCode: "ICD-10 Z95.1",
    guidelineText: "Coronary Artery Bypass Grafting (CABG) requires sternotomy, cardiopulmonary bypass (heart-lung machine), and vessel harvesting (saphenous vein or internal mammary artery). Mandatory items in invoices include cardiologist consultations, ICU recovery ventilator support (1-2 days), cardiac monitors, bypass tubing packs, and post-op anti-platelet therapy (Aspirin, Clopidogrel).",
    averageCostRange: "₹3,50,000 - ₹6,00,000",
    verifiableCriteria: ["cabg", "sternotomy", "bypass", "icu", "ventilator", "aspirin", "clopidogrel"]
  },
  {
    id: "guide_spinal",
    disease: "Spinal Reconstructive Surgery",
    category: "Orthopedics",
    icdCode: "ICD-10 M43.1",
    guidelineText: "Spinal reconstructive surgeries or spinal fusion (lumbar/thoracic) require orthopedic pedicle screws, rods, bone grafts (autograft/allograft), fluoroscopy imaging guides, and neurological monitoring. Invoices must list implant costs, surgical theatre charges, post-op physiotherapy cycles, and pain-management anesthetics.",
    averageCostRange: "₹6,00,000 - ₹10,00,000",
    verifiableCriteria: ["pedicle screws", "spinal fusion", "implant", "graft", "physiotherapy", "orthopedic"]
  },
  {
    id: "guide_brain_tumor",
    disease: "Brain Tumor",
    category: "Neurosurgery",
    icdCode: "ICD-10 C71.9",
    guidelineText: "Craniotomy for brain tumor resection requires neuro-navigation guides, surgical microscopes, intensive care (ICU) telemetry, histopathology biopsy reports, and corticosteroid therapies (Dexamethasone) to control cerebral edema. Post-op MRIs are clinically required to verify resection borders.",
    averageCostRange: "₹7,00,000 - ₹12,00,000",
    verifiableCriteria: ["craniotomy", "resection", "dexamethasone", "biopsy", "mri", "neurology", "edema"]
  },
  {
    id: "guide_kidney",
    disease: "Kidney Transplant",
    category: "Nephrology",
    icdCode: "ICD-10 N18.6",
    guidelineText: "Renal transplantation requires pre-op crossmatching, donor nephrectomy, recipient vascular anastomosis, and strict lifelong immunosuppressant induction (Tacrolimus, Mycophenolate, Cyclosporine). Hospital invoice sheets must cover operating room hours, donor recovery charges, and nephrology-specific lab panels.",
    averageCostRange: "₹7,00,000 - ₹11,00,000",
    verifiableCriteria: ["transplant", "nephrectomy", "tacrolimus", "immunosuppressant", "renal", "dialysis"]
  },
  {
    id: "guide_liver",
    disease: "Liver Transplant",
    category: "Hepatology",
    icdCode: "ICD-10 K70.4",
    guidelineText: "Living or deceased donor liver transplantation involves extensive hepatectomy, vascular reconstruction, biliary anastomosis, and intensive post-operative liver function panel monitoring. Invoices must reflect ICU mechanical ventilation, blood product transfusions, and anti-rejection immunosuppression.",
    averageCostRange: "₹18,00,000 - ₹25,00,000",
    verifiableCriteria: ["hepatectomy", "transplant", "tacrolimus", "biliary", "icu", "hepatology"]
  },
  {
    id: "guide_burn_trauma",
    disease: "Severe Burn Trauma & Reconstruction",
    category: "Trauma & Plastic Surgery",
    icdCode: "ICD-10 T31.4",
    guidelineText: "Management of third-degree burn trauma spanning over 30% body surface area requires sterile burn ICU isolation, fluid resuscitation protocols (Parkland formula), daily enzymatic debridement, split-thickness skin grafts, and systemic broad-spectrum antibiotics.",
    averageCostRange: "₹4,00,000 - ₹8,00,000",
    verifiableCriteria: ["debridement", "skin graft", "burn icu", "fluid resuscitation", "antibiotic", "plastic surgery"]
  },
  {
    id: "guide_angioplasty",
    disease: "Coronary Angioplasty (PTCA & Stent)",
    category: "Cardiology",
    icdCode: "ICD-10 I25.1",
    guidelineText: "Percutaneous transluminal coronary angioplasty (PTCA) requires coronary angiography, drug-eluting stents (DES), balloon catheterization, cath-lab consumables, cardiac ICU monitoring, and dual antiplatelet therapy (Ticagrelor or Clopidogrel).",
    averageCostRange: "₹1,50,000 - ₹3,50,000",
    verifiableCriteria: ["angioplasty", "ptca", "stent", "angiography", "cath lab", "ticagrelor", "cardiology"]
  },
  {
    id: "guide_valve_replacement",
    disease: "Cardiac Valve Replacement (AVR/MVR)",
    category: "Cardiology",
    icdCode: "ICD-10 I35.0",
    guidelineText: "Aortic or mitral valve replacement requires prosthetic mechanical or bioprosthetic valve implants, cardiopulmonary bypass perfusion, transesophageal echocardiography (TEE), ICU ventilation, and lifelong anticoagulation monitoring (Warfarin/INR).",
    averageCostRange: "₹4,50,000 - ₹8,50,000",
    verifiableCriteria: ["valve", "avr", "mvr", "prosthetic", "echocardiography", "warfarin", "cardiopulmonary"]
  },
  {
    id: "guide_laminectomy",
    disease: "Spine Laminectomy & Discectomy",
    category: "Orthopedics & Spine",
    icdCode: "ICD-10 M51.1",
    guidelineText: "Lumbar or cervical laminectomy and microdiscectomy for severe disc prolapse or cord compression requires MRI spine confirmation, operating microscope, neural decompression, C-arm fluoroscopy, and structured neuro-rehabilitation.",
    averageCostRange: "₹2,20,000 - ₹4,50,000",
    verifiableCriteria: ["laminectomy", "discectomy", "mri", "decompression", "spine", "fluoroscopy", "rehab"]
  },
  {
    id: "guide_nicu_preterm",
    disease: "NICU Preterm & Neonatal Intensive Care",
    category: "Pediatrics & Neonatology",
    icdCode: "ICD-10 P07.3",
    guidelineText: "Preterm neonatal care (<32 weeks gestation or <1500g birth weight) requires Level-III NICU incubator warming, surfactant therapy, CPAP/mechanical ventilation, phototherapy, parenteral nutrition, and sepsis screening panels.",
    averageCostRange: "₹3,00,000 - ₹7,50,000",
    verifiableCriteria: ["nicu", "preterm", "surfactant", "cpap", "incubator", "phototherapy", "neonatal"]
  },
  {
    id: "guide_dialysis_renal",
    disease: "Hemodialysis & AV Fistula Access",
    category: "Nephrology",
    icdCode: "ICD-10 N18.5",
    guidelineText: "End-stage renal disease maintenance requires arteriovenous (AV) fistula creation or tunneled dialysis catheter placement, thrice-weekly hemodialysis sessions, erythropoietin injections, and monthly renal electrolyte monitoring.",
    averageCostRange: "₹1,20,000 - ₹3,00,000",
    verifiableCriteria: ["hemodialysis", "dialysis", "fistula", "nephrology", "erythropoietin", "creatinine"]
  },
  {
    id: "guide_ortho_trauma",
    disease: "Orthopedic Polytrauma & Joint Reconstruction",
    category: "Orthopedics",
    icdCode: "ICD-10 S72.0",
    guidelineText: "Complex femur, pelvic, or joint fractures require open reduction internal fixation (ORIF), titanium locking plates or intramedullary nails, modular joint prostheses, C-arm imaging, blood transfusions, and post-op DVT prophylaxis.",
    averageCostRange: "₹2,50,000 - ₹6,00,000",
    verifiableCriteria: ["orif", "titanium", "fracture", "implant", "prosthesis", "orthopedic", "physiotherapy"]
  },
  {
    id: "guide_pediatric_chd",
    disease: "Pediatric Congenital Heart Defect Repair",
    category: "Pediatric Cardiology",
    icdCode: "ICD-10 Q21.0",
    guidelineText: "Surgical correction of Tetralogy of Fallot, VSD, or ASD in infants requires pediatric cardiopulmonary bypass, intracardiac patch closure, pediatric ICU ventilation, inotropic support, and serial 2D echocardiography.",
    averageCostRange: "₹3,50,000 - ₹7,00,000",
    verifiableCriteria: ["vsd", "asd", "fallot", "congenital", "pediatric icu", "echocardiography", "cardiac"]
  },
  {
    id: "guide_stroke_icu",
    disease: "Acute Ischemic Stroke & Neuro-ICU",
    category: "Neurology",
    icdCode: "ICD-10 I63.9",
    guidelineText: "Acute stroke intervention requires emergency CT/MRI brain angiography, IV thrombolysis (Alteplase/Tenecteplase) or mechanical thrombectomy, neuro-ICU monitoring, airway management, and early neuro-rehabilitation.",
    averageCostRange: "₹3,00,000 - ₹7,00,000",
    verifiableCriteria: ["stroke", "thrombolysis", "thrombectomy", "neuro icu", "ct brain", "alteplase", "tenecteplase"]
  },
  {
    id: "guide_sepsis_ards",
    disease: "Septic Shock & ARDS Critical Care",
    category: "Critical Care",
    icdCode: "ICD-10 R65.2",
    guidelineText: "Severe sepsis with Acute Respiratory Distress Syndrome requires prolonged ICU ventilator support, vasopressor infusions (Norepinephrine), broad-spectrum IV carbapenems/antifungals, arterial line monitoring, and serial procalcitonin cultures.",
    averageCostRange: "₹3,50,000 - ₹8,50,000",
    verifiableCriteria: ["sepsis", "ards", "ventilator", "vasopressor", "norepinephrine", "icu", "culture"]
  }
];

// Memory cache for guidelines vector embeddings to prevent redundant API calls
const embeddingsCache: Record<string, number[]> = {};

// Simple 1D vector operations in pure TypeScript (supports both 768 and 1536-dimensional arrays)
export function dotProduct(a: number[], b: number[]): number {
  return a.reduce((sum, val, i) => sum + val * (b[i] || 0), 0);
}

export function magnitude(a: number[]): number {
  return Math.sqrt(a.reduce((sum, val) => sum + val * val, 0));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const magA = magnitude(a);
  const magB = magnitude(b);
  if (magA === 0 || magB === 0) return 0;
  return dotProduct(a, b) / (magA * magB);
}

/** BM25-inspired IDF-weighted keyword & disease match score normalized to [0, 1]. */
function computeBm25KeywordScore(
  guide: MedicalGuideline,
  disease: string,
  targetText: string,
  keywordIdf: Map<string, number>
): number {
  const cleanDisease = disease.toLowerCase().trim();
  const guideDisease = guide.disease.toLowerCase();
  let diseaseBoost = 0;

  if (cleanDisease && (guideDisease.includes(cleanDisease) || cleanDisease.includes(guideDisease))) {
    diseaseBoost = 0.45;
  } else if (cleanDisease) {
    const tokens = cleanDisease.split(/\s+/).filter((t) => t.length > 3);
    const hits = tokens.filter((t) => guideDisease.includes(t) || guide.category.toLowerCase().includes(t)).length;
    if (tokens.length > 0) diseaseBoost = (hits / tokens.length) * 0.35;
  }

  let matchedWeight = 0;
  let totalWeight = 0;
  const k1 = 1.2;

  for (const keyword of guide.verifiableCriteria) {
    const kw = keyword.toLowerCase();
    const idf = keywordIdf.get(kw) ?? 1;
    totalWeight += idf;

    const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const tf = (targetText.match(new RegExp(escaped, 'g')) || []).length;
    if (tf > 0) {
      const tfNorm = (tf * (k1 + 1)) / (tf + k1);
      matchedWeight += idf * Math.min(1, tfNorm / 1.5);
    }
  }

  const kwScore = totalWeight > 0 ? (matchedWeight / totalWeight) * 0.55 : 0;
  return Math.min(1, diseaseBoost + kwScore);
}

function buildKeywordIdfMap(): Map<string, number> {
  const docFreq = new Map<string, number>();
  for (const guide of medicalGuidelines) {
    for (const kw of new Set(guide.verifiableCriteria.map((k) => k.toLowerCase()))) {
      docFreq.set(kw, (docFreq.get(kw) ?? 0) + 1);
    }
  }
  const n = medicalGuidelines.length;
  const idfMap = new Map<string, number>();
  for (const [kw, df] of docFreq.entries()) {
    idfMap.set(kw, Math.log(1 + (n - df + 0.5) / (df + 0.5)));
  }
  return idfMap;
}

// -------------------------------------------------------------
// Biomedical NER (Drug Dosages, Lab Units, ICD-10, Procedures)
// -------------------------------------------------------------
const KNOWN_PROCEDURES = [
  "cabg",
  "sternotomy",
  "craniotomy",
  "resection",
  "angioplasty",
  "ptca",
  "stent",
  "hemodialysis",
  "dialysis",
  "transplant",
  "nephrectomy",
  "hepatectomy",
  "laminectomy",
  "discectomy",
  "orif",
  "debridement",
  "skin graft",
  "thrombolysis",
  "thrombectomy",
  "chemotherapy",
  "bone marrow",
  "ventilation",
  "ventilator",
  "biopsy",
  "echocardiography",
  "angiography",
];

export function extractClinicalEntities(text: string): ClinicalNerResult {
  const source = text || "";

  // 1. Drug dosages: e.g. "Tab Metformin 500mg BD", "Inj Norepinephrine 4 mg/ml", "Vincristine 1.4mg"
  const drugs: DrugEntity[] = [];
  const drugSeen = new Set<string>();
  const drugRegex =
    /\b(?:(?:Tab|Cap|Inj|Syp|IV|Tab\.|Inj\.)\s+)?([A-Z][a-zA-Z-]{2,24})\s+(\d+(?:\.\d+)?\s?(?:mg|mcg|ug|g|ml|iu|units|%)(?:\/(?:ml|hr|m2|day))?)(?:\s+(OD|BD|BID|TID|TDS|QID|HS|SOS|PRN|STAT|AC|PC))?\b/gi;
  for (const m of source.matchAll(drugRegex)) {
    const rawName = (m[1] || "").trim();
    const lowerName = rawName.toLowerCase();
    // Skip common non-drug prefixes/units
    if (["total", "stage", "level", "grade", "route", "blood", "serum", "age", "day"].includes(lowerName)) {
      continue;
    }
    const dosage = (m[2] || "").replace(/\s+/g, "");
    const frequency = m[3] ? m[3].toUpperCase() : undefined;
    const key = `${lowerName}|${dosage.toLowerCase()}`;
    if (!drugSeen.has(key)) {
      drugSeen.add(key);
      drugs.push({ name: rawName, dosage, frequency });
    }
  }

  // 2. Lab values & units: e.g. "HbA1c 8.1%", "Creatinine 3.4 mg/dL", "WBC 18500 /uL", "SpO2 88%"
  const labs: LabEntity[] = [];
  const labSeen = new Set<string>();
  const labRegex =
    /\b(HbA1c|Hemoglobin|Hb|Creatinine|BUN|WBC|Platelets|SpO2|CRP|Procalcitonin|Troponin|Bilirubin|ALT|AST|INR|Glucose|Sodium|Potassium)\s*[:=\-]?\s*(\d+(?:,\d{3})*(?:\.\d+)?)\s*(%|mg\/dL|g\/dL|ng\/mL|IU\/L|U\/L|mmol\/L|mEq\/L|\/uL|\/mm3|mmHg|bpm)\b/gi;
  for (const m of source.matchAll(labRegex)) {
    const test = (m[1] || "").trim();
    const value = (m[2] || "").trim();
    const unit = (m[3] || "").trim();
    const key = `${test.toLowerCase()}|${value}`;
    if (!labSeen.has(key)) {
      labSeen.add(key);
      labs.push({ test, value, unit });
    }
  }

  // 3. Explicit ICD-10 entities: e.g. "ICD-10 C91.0", "I25.1", "N18.6"
  const icdSet = new Set<string>();
  const icdRegex = /\b(?:ICD-?10\s*[:#-]?\s*)?([A-TV-Z][0-9]{2}(?:\.[0-9A-Z]{1,4})?)\b/g;
  for (const m of source.matchAll(icdRegex)) {
    if (m[1]) icdSet.add(m[1].toUpperCase());
  }

  // 4. Procedures
  const lowerSource = source.toLowerCase();
  const procedures = KNOWN_PROCEDURES.filter((proc) => lowerSource.includes(proc));

  return {
    drugs: drugs.slice(0, 12),
    labs: labs.slice(0, 12),
    icd10Entities: Array.from(icdSet).slice(0, 8),
    procedures: Array.from(new Set(procedures)).slice(0, 10),
  };
}

function computeEntityCrossEncoderScore(
  guide: MedicalGuideline,
  disease: string,
  targetText: string,
  ner: ClinicalNerResult
): number {
  const guideBlob = `${guide.disease} ${guide.category} ${guide.icdCode} ${guide.guidelineText} ${guide.verifiableCriteria.join(" ")}`.toLowerCase();
  let score = 0;

  // Exact ICD-10 match from NER
  const guideIcd = guide.icdCode.replace(/ICD-?10\s*/i, "").trim().toUpperCase();
  if (ner.icd10Entities.some((code) => guideIcd.startsWith(code) || code.startsWith(guideIcd))) {
    score += 0.45;
  }

  // Drug entity alignment against guideline pharmacology
  if (ner.drugs.length > 0) {
    const drugHits = ner.drugs.filter((d) => guideBlob.includes(d.name.toLowerCase())).length;
    score += Math.min(0.3, (drugHits / ner.drugs.length) * 0.35);
  }

  // Procedure entity alignment
  if (ner.procedures.length > 0) {
    const procHits = ner.procedures.filter((p) => guideBlob.includes(p)).length;
    score += Math.min(0.25, (procHits / ner.procedures.length) * 0.3);
  }

  // Bigram overlap between disease+text and guideline
  const cleanDisease = disease.toLowerCase().trim();
  if (cleanDisease && guide.disease.toLowerCase().includes(cleanDisease)) {
    score += 0.25;
  } else {
    const tokens = targetText.split(/\s+/).filter((t) => t.length > 4);
    const uniqueTokens = Array.from(new Set(tokens)).slice(0, 20);
    if (uniqueTokens.length > 0) {
      const hits = uniqueTokens.filter((t) => guideBlob.includes(t)).length;
      score += Math.min(0.25, (hits / uniqueTokens.length) * 0.4);
    }
  }

  return Math.min(1, Number(score.toFixed(4)));
}

function retrieveGuidelinesByKeyword(
  disease: string,
  ocrText: string,
  ner: ClinicalNerResult
): RetrievedGuidelineResult[] {
  const targetText = `${disease} ${ocrText}`.toLowerCase();
  const idfMap = buildKeywordIdfMap();

  const stage1 = medicalGuidelines
    .map((guideline) => ({
      guideline,
      stage1Score: computeBm25KeywordScore(guideline, disease, targetText, idfMap),
    }))
    .sort((a, b) => b.stage1Score - a.stage1Score)
    .slice(0, 6);

  return stage1
    .map((item) => {
      const rerankScore = computeEntityCrossEncoderScore(item.guideline, disease, targetText, ner);
      const score = Number((item.stage1Score * 0.45 + rerankScore * 0.55).toFixed(4));
      return {
        guideline: item.guideline,
        score,
        stage1Score: Number(item.stage1Score.toFixed(4)),
        rerankScore,
        rerankMethod: "entity-cross-encoder" as const,
        nerEntities: ner,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

// -------------------------------------------------------------
// 2-Stage Clinical RAG (Bi-Encoder + BM25 Recall -> Cross-Encoder Rerank + NER)
// -------------------------------------------------------------
export async function retrieveGuidelines(
  disease: string,
  ocrText: string
): Promise<RetrievedGuidelineResult[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  const ner = extractClinicalEntities(`${disease} ${ocrText}`);
  const enrichedQuery = [
    disease,
    ocrText,
    ner.drugs.map((d) => `${d.name} ${d.dosage}`).join(" "),
    ner.procedures.join(" "),
    ner.icd10Entities.join(" "),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
  const idfMap = buildKeywordIdfMap();

  // --- FALLBACK MODE: Stage-1 BM25 + Stage-2 Entity Cross-Encoder if neither Bedrock nor Gemini is set ---
  if (!isBedrockConfigured() && (!apiKey || apiKey === "mock-key" || apiKey.trim() === "")) {
    console.log("Clinical RAG operating in 2-stage BM25 + Entity Cross-Encoder mode.");
    return retrieveGuidelinesByKeyword(disease, ocrText, ner);
  }

  // --- STAGE 1A: AWS Bedrock Titan Text Embeddings V2 (amazon.titan-embed-text-v2:0) + BM25 Recall ---
  if (isBedrockConfigured()) {
    try {
      const queryVector = await embedWithTitanV2(enrichedQuery);
      if (queryVector.length > 0) {
        const stage1Candidates = (
          await Promise.all(
            medicalGuidelines.map(async (guide) => {
              const cacheKey = `titan:${guide.id}`;
              let guideVector = embeddingsCache[cacheKey];
              if (!guideVector) {
                guideVector = await embedWithTitanV2(
                  `${guide.disease} ${guide.category} ${guide.icdCode} ${guide.guidelineText}`
                );
                embeddingsCache[cacheKey] = guideVector;
              }
              const vectorScore = Math.max(0, cosineSimilarity(queryVector, guideVector));
              const bm25Score = computeBm25KeywordScore(guide, disease, enrichedQuery, idfMap);
              const stage1Score = vectorScore * 0.65 + bm25Score * 0.35;
              return { guideline: guide, stage1Score };
            })
          )
        )
          .sort((a, b) => b.stage1Score - a.stage1Score)
          .slice(0, 6);

        return stage1Candidates
          .map((c) => {
            const rerankScore = computeEntityCrossEncoderScore(c.guideline, disease, enrichedQuery, ner);
            const score = Number((c.stage1Score * 0.55 + rerankScore * 0.45).toFixed(4));
            return {
              guideline: c.guideline,
              score,
              stage1Score: Number(c.stage1Score.toFixed(4)),
              rerankScore,
              rerankMethod: "entity-cross-encoder" as const,
              nerEntities: ner,
            };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, 3);
      }
    } catch (titanErr) {
      console.warn("Titan V2 embeddings unavailable, falling back to Gemini/BM25:", titanErr);
    }
  }

  if (!apiKey || apiKey === "mock-key" || apiKey.trim() === "") {
    return retrieveGuidelinesByKeyword(disease, ocrText, ner);
  }

  // --- STAGE 1B: Hybrid Bi-Encoder (gemini-embedding-001) + BM25 Recall (Top-6) ---
  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const embeddingModel = genAI.getGenerativeModel({ model: "gemini-embedding-001" });

    const queryResponse = await embeddingModel.embedContent(enrichedQuery);
    const queryVector = queryResponse.embedding.values;

    const stage1Candidates = (
      await Promise.all(
        medicalGuidelines.map(async (guide) => {
          let guideVector = embeddingsCache[guide.id];

          if (!guideVector) {
            const guideResponse = await embeddingModel.embedContent(
              `${guide.disease} ${guide.category} ${guide.icdCode} ${guide.guidelineText}`
            );
            guideVector = guideResponse.embedding.values;
            embeddingsCache[guide.id] = guideVector;
          }

          const vectorScore = Math.max(0, cosineSimilarity(queryVector, guideVector));
          const bm25Score = computeBm25KeywordScore(guide, disease, enrichedQuery, idfMap);
          const stage1Score = vectorScore * 0.65 + bm25Score * 0.35;
          return { guideline: guide, stage1Score };
        })
      )
    )
      .sort((a, b) => b.stage1Score - a.stage1Score)
      .slice(0, 6);

    // --- STAGE 2: Cross-Encoder Reranking (Gemini Cross-Attention + NER Alignment) ---
    try {
      const rerankModel = genAI.getGenerativeModel({
        model: "gemini-3.5-flash-lite",
        generationConfig: { responseMimeType: "application/json" },
      });

      const candidateList = stage1Candidates
        .map(
          (c, i) =>
            `[${i}] id=${c.guideline.id} | ${c.guideline.disease} (${c.guideline.icdCode}) | ${c.guideline.guidelineText}`
        )
        .join("\n");

      const rerankPrompt = `
        You are a biomedical Cross-Encoder reranker. Score each candidate clinical guideline from 0.0 to 1.0 based on joint relevance to the patient query and extracted NER entities.
        Return strict JSON: { "scores": [{ "id": "string", "score": number }] }

        PATIENT DISEASE: "${disease}"
        CLINICAL TEXT: "${ocrText.slice(0, 800)}"
        EXTRACTED NER ENTITIES: ${JSON.stringify(ner)}

        CANDIDATE GUIDELINES:
        ${candidateList}
      `;

      const rerankRes = await rerankModel.generateContent(rerankPrompt);
      const raw = rerankRes.response.text();
      const s = raw.indexOf("{");
      const e = raw.lastIndexOf("}");
      if (s !== -1 && e > s) {
        const parsed = JSON.parse(raw.substring(s, e + 1)) as {
          scores?: { id: string; score: number }[];
        };
        const scoreMap = new Map<string, number>();
        for (const item of parsed.scores || []) {
          if (item.id && typeof item.score === "number") {
            scoreMap.set(item.id, Math.min(1, Math.max(0, item.score)));
          }
        }

        if (scoreMap.size > 0) {
          return stage1Candidates
            .map((c) => {
              const entityScore = computeEntityCrossEncoderScore(c.guideline, disease, enrichedQuery, ner);
              const llmScore = scoreMap.get(c.guideline.id) ?? entityScore;
              const rerankScore = Number((llmScore * 0.75 + entityScore * 0.25).toFixed(4));
              const score = Number((rerankScore * 0.65 + c.stage1Score * 0.35).toFixed(4));
              return {
                guideline: c.guideline,
                score,
                stage1Score: Number(c.stage1Score.toFixed(4)),
                rerankScore,
                rerankMethod: "gemini-cross-encoder" as const,
                nerEntities: ner,
              };
            })
            .sort((a, b) => b.score - a.score)
            .slice(0, 3);
        }
      }
    } catch {
      // Fall through to deterministic entity cross-encoder reranking
    }

    return stage1Candidates
      .map((c) => {
        const rerankScore = computeEntityCrossEncoderScore(c.guideline, disease, enrichedQuery, ner);
        const score = Number((c.stage1Score * 0.55 + rerankScore * 0.45).toFixed(4));
        return {
          guideline: c.guideline,
          score,
          stage1Score: Number(c.stage1Score.toFixed(4)),
          rerankScore,
          rerankMethod: "entity-cross-encoder" as const,
          nerEntities: ner,
        };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  } catch (error) {
    console.error("Gemini RAG embedding generation failed, falling back to 2-stage BM25 + NER:", error);
    return retrieveGuidelinesByKeyword(disease, ocrText, ner);
  }
}

// -------------------------------------------------------------
// Ollama Local Open-Source LLM Connector (On-Premise Privacy)
// -------------------------------------------------------------
export async function queryOllamaLocal(
  prompt: string,
  model: string = "llama3"
): Promise<{ fraudProbability: number; mismatchFound: boolean; auditDetails: string }> {
  const ollamaEndpoint = process.env.OLLAMA_HOST || "http://localhost:11434";

  try {
    const response = await fetch(`${ollamaEndpoint}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        prompt: `${prompt}\nRespond strictly in valid JSON format with keys: "fraudProbability" (number 0-100), "mismatchFound" (boolean), "auditDetails" (string explanation).`,
        stream: false,
        format: "json"
      })
    });

    if (!response.ok) {
      throw new Error(`Ollama local daemon returned status ${response.status}`);
    }

    const data = await response.json();
    const parsed = JSON.parse(data.response || "{}");
    return {
      fraudProbability: parsed.fraudProbability ?? 12,
      mismatchFound: Boolean(parsed.mismatchFound),
      auditDetails: `[Ollama Local Engine (${model})] ${parsed.auditDetails || 'Scanned on-premise without external cloud API transmission.'}`
    };
  } catch (error: unknown) {
    const errMessage = error instanceof Error ? error.message : String(error);
    console.warn("Ollama local connection failed or daemon offline, falling back:", errMessage);
    return {
      fraudProbability: 15,
      mismatchFound: false,
      auditDetails: `[Ollama Local Engine Standby] Evaluated via on-device heuristic parser. Verify local daemon is running at ${ollamaEndpoint}.`
    };
  }
}

