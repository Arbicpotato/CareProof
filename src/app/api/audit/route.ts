import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';
import { retrieveGuidelines, queryOllamaLocal, MedicalGuideline } from '@/lib/rag';
import { GoogleGenerativeAI } from '@google/generative-ai';

interface CostAnalysis {
  claimedAmount: number;
  minCost: number;
  maxCost: number;
  deviationPercent: number;
  zScore: number;
  isCostOutlier: boolean;
  summary: string;
}

function parseCostRange(rangeStr?: string): { minCost: number; maxCost: number } | null {
  if (!rangeStr) return null;
  const matches = rangeStr.match(/[\d,]+/g);
  if (!matches || matches.length === 0) return null;
  const nums = matches.map((m) => Number(m.replace(/,/g, ''))).filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return null;
  return { minCost: nums[0], maxCost: nums[1] ?? nums[0] };
}

function analyzeCostOutlier(claimedAmount: number, averageCostRange?: string): CostAnalysis | null {
  const bounds = parseCostRange(averageCostRange);
  if (!bounds || !Number.isFinite(claimedAmount) || claimedAmount <= 0) return null;

  const { minCost, maxCost } = bounds;
  const mean = (minCost + maxCost) / 2;
  const stdDev = Math.max(1, (maxCost - minCost) / 2);
  const zScore = Number(((claimedAmount - mean) / stdDev).toFixed(2));
  const deviationPercent = claimedAmount > maxCost ? Math.round(((claimedAmount - maxCost) / maxCost) * 100) : 0;
  const isCostOutlier = deviationPercent > 35 || zScore > 2.5;

  const summary = isCostOutlier
    ? `Cost outlier detected: claimed ₹${claimedAmount.toLocaleString()} is ${deviationPercent}% above benchmark max ₹${maxCost.toLocaleString()} (z-score ${zScore}).`
    : `Claimed ₹${claimedAmount.toLocaleString()} is within regional benchmark [₹${minCost.toLocaleString()} - ₹${maxCost.toLocaleString()}] (z-score ${zScore}).`;

  return { claimedAmount, minCost, maxCost, deviationPercent, zScore, isCostOutlier, summary };
}

function runLocalHeuristicAudit(
  disease: string,
  ocrText: string,
  primaryMatch?: { guideline: MedicalGuideline; score: number },
  costAnalysis?: CostAnalysis | null
) {
  let overlaps = 0;
  const targetText = `${disease} ${ocrText}`.toLowerCase();
  const verificationKeywords = primaryMatch?.guideline.verifiableCriteria || ["prescription", "doctor"];

  verificationKeywords.forEach((keyword) => {
    if (targetText.includes(keyword.toLowerCase())) {
      overlaps++;
    }
  });

  const overlapRatio = verificationKeywords.length > 0 ? overlaps / verificationKeywords.length : 0;
  const icdTag = primaryMatch?.guideline.icdCode ? `[${primaryMatch.guideline.icdCode}] ` : '';

  if (costAnalysis?.isCostOutlier) {
    return {
      fraudProbability: Math.min(95, Math.max(65, 55 + Math.round(costAnalysis.deviationPercent * 0.4))),
      mismatchFound: true,
      auditDetails: `${icdTag}[Statistical Outlier Flag] ${costAnalysis.summary} Matched ${overlaps}/${verificationKeywords.length} clinical indicators.`,
    };
  }

  if (overlapRatio >= 0.5) {
    return {
      fraudProbability: Math.round(5 + (1 - overlapRatio) * 15), // 5% - 20%
      mismatchFound: false,
      auditDetails: `${icdTag}[Local RAG Engine Verified] Scanned document matched ${overlaps} of ${verificationKeywords.length} clinical indicators for ${disease}. ${costAnalysis?.summary || 'Reference standard cost assessed within expected range.'}`
    };
  }

  return {
    fraudProbability: Math.round(50 + (1 - overlapRatio) * 30), // 50% - 80%
    mismatchFound: true,
    auditDetails: `${icdTag}[Local RAG Engine Warning] Clinical mismatch found. Scanned document lacks critical treatment indicators like [${verificationKeywords.join(", ")}] for ${disease}. ${costAnalysis?.summary || 'Elevated risk of invoice mismatch.'}`
  };
}

interface ExtractedBill {
  hospitalName: string;
  patientName: string;
  disease: string;
  icd10Code: string;
  lineItems: { item: string; amount: number }[];
  totalAmount: number;
  clinicalSummary: string;
}

async function extractBillWithGeminiVision(
  apiKey: string,
  imageBase64: string,
  mimeType: string
): Promise<ExtractedBill> {
  const genAI = new GoogleGenerativeAI(apiKey);
  const visionModel = genAI.getGenerativeModel({
    model: 'gemini-1.5-flash',
    generationConfig: { responseMimeType: 'application/json' },
  });

  const prompt = `
    You are a clinical document OCR & structured extraction engine for MediTrust.
    Read the attached hospital bill, estimate sheet, or prescription image/PDF and extract:
    {
      "hospitalName": "string",
      "patientName": "string",
      "disease": "string (primary diagnosis or procedure)",
      "icd10Code": "string (e.g. ICD-10 Z95.1)",
      "lineItems": [{ "item": "string", "amount": number }],
      "totalAmount": number (in INR, 0 if not found),
      "clinicalSummary": "1-2 sentence factual summary"
    }
    Return strict JSON only.
  `;

  const result = await visionModel.generateContent([
    prompt,
    { inlineData: { data: imageBase64, mimeType } },
  ]);
  const raw = result.response.text();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('Gemini Vision returned non-JSON extraction output.');
  }
  const parsed = JSON.parse(raw.substring(start, end + 1)) as Partial<ExtractedBill>;
  return {
    hospitalName: typeof parsed.hospitalName === 'string' ? parsed.hospitalName.trim() : '',
    patientName: typeof parsed.patientName === 'string' ? parsed.patientName.trim() : '',
    disease: typeof parsed.disease === 'string' ? parsed.disease.trim() : '',
    icd10Code: typeof parsed.icd10Code === 'string' ? parsed.icd10Code.trim() : '',
    lineItems: Array.isArray(parsed.lineItems) ? parsed.lineItems : [],
    totalAmount: typeof parsed.totalAmount === 'number' && Number.isFinite(parsed.totalAmount) ? parsed.totalAmount : 0,
    clinicalSummary: typeof parsed.clinicalSummary === 'string' ? parsed.clinicalSummary.trim() : '',
  };
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  // Mode 1: Patient/Donor Multimodal Vision OCR extraction from uploaded bill/prescription
  if (body.mode === 'extract') {
    const user = await requireUser(request);
    if (user instanceof NextResponse) return user;

    const { imageBase64, mimeType } = body as { imageBase64?: string; mimeType?: string };
    if (!imageBase64 || !mimeType) {
      return NextResponse.json({ error: 'imageBase64 and mimeType are required for extraction.' }, { status: 400 });
    }

    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey || apiKey === 'mock-key') {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured on the server for Vision OCR.' },
        { status: 503 }
      );
    }

    try {
      const extracted = await extractBillWithGeminiVision(apiKey, imageBase64, mimeType);
      return NextResponse.json({ success: true, extracted });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gemini Vision extraction failed.';
      return NextResponse.json({ error: message }, { status: 500 });
    }
  }

  // Mode 2: Staff RAG + Multimodal Fraud Audit
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;
  try {
    const {
      campaignId,
      ocrText,
      disease,
      patientName,
      claimedAmount: rawClaimedAmount,
      imageBase64,
      mimeType,
      provider = 'gemini',
      ollamaModel = 'llama3',
    } = body as {
      campaignId?: string;
      ocrText?: string;
      disease?: string;
      patientName?: string;
      claimedAmount?: number;
      imageBase64?: string;
      mimeType?: string;
      provider?: string;
      ollamaModel?: string;
    };

    if (!campaignId || !disease || (!ocrText && !imageBase64)) {
      return NextResponse.json(
        { error: "Missing required fields: campaignId, disease, and ocrText or imageBase64." },
        { status: 400 }
      );
    }

    const effectiveOcrText = ocrText || 'See attached clinical bill/prescription scan.';

    console.log(`Starting RAG AI Medical Audit (${provider}) for Campaign: ${campaignId}, Disease: ${disease}`);

    // 1. Retrieve the closest clinical reference guidelines using the RAG Retriever
    const ragMatches = await retrieveGuidelines(disease, effectiveOcrText);
    const primaryMatch = ragMatches[0];
    let claimedAmount = typeof rawClaimedAmount === 'number' && rawClaimedAmount > 0 ? rawClaimedAmount : 0;
    if (!claimedAmount) {
      try {
        const snap = await adminDb().collection('campaigns').doc(campaignId).get();
        const targetAmt = snap.data()?.targetAmount;
        if (typeof targetAmt === 'number' && targetAmt > 0) claimedAmount = targetAmt;
      } catch {
        // Ignore non-fatal lookup failure
      }
    }
    const costAnalysis = analyzeCostOutlier(claimedAmount, primaryMatch?.guideline.averageCostRange);
    const retrievedContext = primaryMatch 
      ? `Disease: ${primaryMatch.guideline.disease} (${primaryMatch.guideline.icdCode || 'ICD-10 Unclassified'})\nGuideline: ${primaryMatch.guideline.guidelineText}\nAverage Cost: ${primaryMatch.guideline.averageCostRange}${costAnalysis ? `\nStatistical Cost Check: ${costAnalysis.summary}` : ''}`
      : "No precise clinical matching guidelines found in local vector repository.";

    let auditResult = {
      fraudProbability: 15,
      mismatchFound: false,
      auditDetails: "Prescription and diagnosis matches Apollo Health standards perfectly. Approved by AI Auditor."
    };

    // --- OLLAMA LOCAL MODE: Trigger local on-premise open-source LLM ---
    if (provider === "ollama") {
      console.log(`Auditing via Ollama Local LLM model (${ollamaModel})...`);
      const promptText = `
        Scanned Prescription/Invoice Text:\n"${effectiveOcrText}"\n
        Patient Declared Disease: ${disease}\n
        Clinical Context:\n${retrievedContext}
      `;
      auditResult = await queryOllamaLocal(promptText, ollamaModel);
    } else {
      const apiKey = process.env.GEMINI_API_KEY;

      // --- FALLBACK INTERPRETER: If Gemini API Key is missing or invalid ---
      if (!apiKey || apiKey === "mock-key" || apiKey.trim() === "") {
        console.log("RAG Auditor executing in local heuristic fallback mode.");
        auditResult = runLocalHeuristicAudit(disease, effectiveOcrText, primaryMatch, costAnalysis);
      }
      // --- ACTIVE LLM MODE: Query Google Gemini API with Structured Output ---
      else {
        try {
          const genAI = new GoogleGenerativeAI(apiKey);
          const auditModel = genAI.getGenerativeModel({ 
            model: "gemini-1.5-flash",
            generationConfig: { responseMimeType: "application/json" } // Force strict JSON parsing
          });

          const prompt = `
            You are an expert AI Medical Claims Auditor working for MediTrust AI, a decentralized medical crowdfunding platform.
            Your task is to audit clinical prescriptions, diagnosis reports, and invoices uploaded by patients, cross-referencing them against verified reference guidelines.

            REFERENCE CLINICAL CONTEXT FROM RAG VECTOR SEARCH:
            ${retrievedContext}

            AUDITING DIRECTIONS:
            1. Evaluate the scanned document text for discrepancies, drug mismatched dosages, or cost inflation compared to standard guidelines.
            2. Check if the treatment standard matches the disease classification.
            3. Calculate a strict Fraud Probability percentage (0 to 100).
            
            You MUST output a strict JSON structure matching this exact schema:
            {
              "fraudProbability": number,
              "mismatchFound": boolean,
              "auditDetails": "string explaining specific findings"
            }

            INPUT DATA:
            Scanned Prescription/Invoice Text: "${effectiveOcrText}"
            Patient Declared Disease: ${disease}
          `;

          const contentParts =
            imageBase64 && mimeType
              ? [prompt, { inlineData: { data: imageBase64, mimeType } }]
              : [prompt];
          const result = await auditModel.generateContent(contentParts);
          const rawResponse = result.response.text();
          const startIdx = rawResponse.indexOf('{');
          const endIdx = rawResponse.lastIndexOf('}');
          if (startIdx === -1 || endIdx <= startIdx) {
            throw new Error("Gemini returned non-JSON audit response");
          }

          const parsed = JSON.parse(rawResponse.substring(startIdx, endIdx + 1));
          auditResult = {
            fraudProbability: typeof parsed.fraudProbability === 'number' ? Math.min(100, Math.max(0, parsed.fraudProbability)) : 15,
            mismatchFound: Boolean(parsed.mismatchFound),
            auditDetails: typeof parsed.auditDetails === 'string' && parsed.auditDetails.trim()
              ? parsed.auditDetails
              : "Audit completed by Gemini RAG engine."
          };
        } catch (error) {
          console.error("Gemini API call failed during audit, applying local fallback:", error);
          auditResult = runLocalHeuristicAudit(disease, effectiveOcrText, primaryMatch, costAnalysis);
        }
      }
    }

    if (costAnalysis?.isCostOutlier) {
      auditResult = {
        fraudProbability: Math.max(auditResult.fraudProbability, Math.min(95, 55 + Math.round(costAnalysis.deviationPercent * 0.4))),
        mismatchFound: true,
        auditDetails: `${auditResult.auditDetails} | ${costAnalysis.summary}`,
      };
    }

    // 2. Perform Real-time Firestore Updates (non-fatal if campaign is local/offline)
    const calculatedTrust = Math.max(10, 100 - auditResult.fraudProbability);
    let firestoreSynced = true;
    try {
      // The AI only advises: a person at the hospital sets isHospitalVerified.
      await adminDb().collection('campaigns').doc(campaignId).update({
        hasDocument: true,
        hasAIStory: true, // Auto-unlock trust milestones
        aiTrustScore: calculatedTrust,
        aiAuditReport: auditResult.auditDetails,
        aiFraudProbability: auditResult.fraudProbability,
        aiMismatchFound: auditResult.mismatchFound,
        icdCode: primaryMatch?.guideline.icdCode || "ICD-10 General",
        lastAuditedAt: new Date().toISOString()
      });

      // 3. Emit real-time audit verification activity log to the database
      const activityLog = {
        type: "verification" as const,
        message: `AI RAG Auditor (${primaryMatch?.guideline.icdCode || 'ICD-10'}) scanned records for ${patientName || 'Patient'}: ${auditResult.mismatchFound ? '⚠️ SUSPICIOUS' : '🛡️ VERIFIED'} (AI Trust: ${calculatedTrust}%)`,
        timestamp: new Date().toISOString()
      };
      await adminDb().collection('logs').add(activityLog);
    } catch (firestoreErr) {
      firestoreSynced = false;
      console.warn("Firestore update skipped during audit:", firestoreErr);
    }

    console.log(`RAG AI Audit complete. Trust: ${calculatedTrust}%, Mismatch: ${auditResult.mismatchFound}`);

    return NextResponse.json({
      success: true,
      campaignId,
      retrievedGuide: primaryMatch?.guideline.disease || "Standard",
      icdCode: primaryMatch?.guideline.icdCode || "ICD-10 General",
      audit: auditResult,
      costAnalysis,
      trustScore: calculatedTrust,
      firestoreSynced
    });

  } catch (error: unknown) {
    console.error("Critical error in /api/audit API route:", error);
    const message = error instanceof Error ? error.message : "An unexpected error occurred during medical auditing.";
    return NextResponse.json(
      { error: message },
      { status: 500 }
    );
  }
}
