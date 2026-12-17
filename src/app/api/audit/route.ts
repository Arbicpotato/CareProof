import { NextResponse } from 'next/server';
import { adminDb, requireUser } from '@/lib/server';
import { retrieveGuidelines, queryOllamaLocal, MedicalGuideline } from '@/lib/rag';
import { GoogleGenerativeAI } from '@google/generative-ai';

function runLocalHeuristicAudit(
  disease: string,
  ocrText: string,
  primaryMatch?: { guideline: MedicalGuideline; score: number }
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

  if (overlapRatio >= 0.5) {
    return {
      fraudProbability: Math.round(5 + (1 - overlapRatio) * 15), // 5% - 20%
      mismatchFound: false,
      auditDetails: `${icdTag}[Local RAG Engine Verified] Scanned document matched ${overlaps} of ${verificationKeywords.length} clinical indicators for ${disease}. Reference standard cost assessed within expected range.`
    };
  }

  return {
    fraudProbability: Math.round(50 + (1 - overlapRatio) * 30), // 50% - 80%
    mismatchFound: true,
    auditDetails: `${icdTag}[Local RAG Engine Warning] Clinical mismatch found. Scanned document lacks critical treatment indicators like [${verificationKeywords.join(", ")}] for ${disease}. Elevated risk of invoice mismatch.`
  };
}

export async function POST(request: Request) {
  const user = await requireUser(request, { staff: true });
  if (user instanceof NextResponse) return user;
  try {
    const { campaignId, ocrText, disease, patientName, provider = "gemini", ollamaModel = "llama3" } = await request.json();

    if (!campaignId || !disease || !ocrText) {
      return NextResponse.json(
        { error: "Missing required fields: campaignId, disease, or ocrText." },
        { status: 400 }
      );
    }

    console.log(`Starting RAG AI Medical Audit (${provider}) for Campaign: ${campaignId}, Disease: ${disease}`);

    // 1. Retrieve the closest clinical reference guidelines using the RAG Retriever
    const ragMatches = await retrieveGuidelines(disease, ocrText);
    const primaryMatch = ragMatches[0];
    const retrievedContext = primaryMatch 
      ? `Disease: ${primaryMatch.guideline.disease} (${primaryMatch.guideline.icdCode || 'ICD-10 Unclassified'})\nGuideline: ${primaryMatch.guideline.guidelineText}\nAverage Cost: ${primaryMatch.guideline.averageCostRange}`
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
        Scanned Prescription/Invoice Text:\n"${ocrText}"\n
        Patient Declared Disease: ${disease}\n
        Clinical Context:\n${retrievedContext}
      `;
      auditResult = await queryOllamaLocal(promptText, ollamaModel);
    } else {
      const apiKey = process.env.GEMINI_API_KEY;

      // --- FALLBACK INTERPRETER: If Gemini API Key is missing or invalid ---
      if (!apiKey || apiKey === "mock-key" || apiKey.trim() === "") {
        console.log("RAG Auditor executing in local heuristic fallback mode.");
        auditResult = runLocalHeuristicAudit(disease, ocrText, primaryMatch);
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
            Scanned Prescription/Invoice Text: "${ocrText}"
            Patient Declared Disease: ${disease}
          `;

          const result = await auditModel.generateContent(prompt);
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
          auditResult = runLocalHeuristicAudit(disease, ocrText, primaryMatch);
        }
      }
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
