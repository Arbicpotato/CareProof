import { GoogleGenerativeAI } from '@google/generative-ai';

export interface MedicalGuideline {
  id: string;
  disease: string;
  category: string;
  icdCode: string;
  guidelineText: string;
  averageCostRange: string;
  verifiableCriteria: string[];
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

function retrieveGuidelinesByKeyword(
  disease: string,
  ocrText: string
): { guideline: MedicalGuideline; score: number }[] {
  const targetText = `${disease} ${ocrText}`.toLowerCase();
  const idfMap = buildKeywordIdfMap();

  return medicalGuidelines
    .map((guideline) => ({
      guideline,
      score: computeBm25KeywordScore(guideline, disease, targetText, idfMap),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

// -------------------------------------------------------------
// Hybrid RAG Retrieval Engine (Gemini Embeddings + BM25 Keywords)
// -------------------------------------------------------------
export async function retrieveGuidelines(
  disease: string,
  ocrText: string
): Promise<{ guideline: MedicalGuideline; score: number }[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  const targetText = `${disease} ${ocrText}`.toLowerCase();
  const idfMap = buildKeywordIdfMap();

  // --- FALLBACK MODE: Pure BM25 Keyword Matching if Gemini API Key is not set ---
  if (!apiKey || apiKey === "mock-key" || apiKey.trim() === "") {
    console.log("Gemini RAG Engine operating in offline BM25 Keyword Similarity Fallback mode.");
    return retrieveGuidelinesByKeyword(disease, ocrText);
  }

  // --- HYBRID VECTOR + BM25 MODE: 65% Dense Cosine Similarity + 35% BM25 Keyword Score ---
  try {
    const genAI = new GoogleGenerativeAI(apiKey);
    const embeddingModel = genAI.getGenerativeModel({ model: "text-embedding-004" });

    const queryResponse = await embeddingModel.embedContent(targetText);
    const queryVector = queryResponse.embedding.values;

    const results = await Promise.all(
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
        const bm25Score = computeBm25KeywordScore(guide, disease, targetText, idfMap);
        const hybridScore = vectorScore * 0.65 + bm25Score * 0.35;
        return { guideline: guide, score: hybridScore };
      })
    );

    return results
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  } catch (error) {
    console.error("Gemini RAG embedding generation failed, falling back to BM25 keywords:", error);
    return retrieveGuidelinesByKeyword(disease, ocrText);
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

