import type { PatientProfile } from "@/lib/db";
import type { HealthReportRecord } from "@/app/api/health-passport/route";
import type { EncounterRecord } from "@/app/api/encounters/route";

export interface FhirBundle {
  resourceType: "Bundle";
  type: "collection";
  timestamp: string;
  meta: {
    profile: string[];
    source: string;
  };
  entry: {
    fullUrl: string;
    resource: Record<string, unknown>;
  }[];
}

/**
 * Converts MediFlow patient identity, diagnostic reports, and approved encounters
 * into an HL7 FHIR R4 Bundle (ABDM-ready schema).
 */
export function toFhirBundle(params: {
  patient?: PatientProfile | null;
  reports?: HealthReportRecord[];
  encounters?: EncounterRecord[];
}): FhirBundle {
  const { patient, reports = [], encounters = [] } = params;
  const entry: FhirBundle["entry"] = [];

  if (patient) {
    entry.push({
      fullUrl: `urn:uuid:patient-${patient.uid}`,
      resource: {
        resourceType: "Patient",
        id: patient.uid,
        identifier: [
          { system: "https://careproof.health/uhid", value: patient.uhid },
          ...(patient.abhaId
            ? [{ system: "https://abdm.gov.in/abha", value: patient.abhaId }]
            : []),
        ],
        name: [{ text: patient.fullName }],
        telecom: patient.phone ? [{ system: "phone", value: patient.phone }] : [],
        ...(patient.gender ? { gender: patient.gender } : {}),
        ...(patient.dateOfBirth ? { birthDate: patient.dateOfBirth } : {}),
      },
    });

    for (const allergy of patient.allergies || []) {
      entry.push({
        fullUrl: `urn:uuid:allergy-${patient.uid}-${allergy.toLowerCase().replace(/\s+/g, "-")}`,
        resource: {
          resourceType: "AllergyIntolerance",
          clinicalStatus: {
            coding: [{ system: "http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical", code: "active" }],
          },
          code: { text: allergy },
          patient: { reference: `urn:uuid:patient-${patient.uid}` },
        },
      });
    }
  }

  for (const r of reports) {
    entry.push({
      fullUrl: `urn:uuid:diagnostic-${r.id}`,
      resource: {
        resourceType: "DiagnosticReport",
        id: r.id,
        status: "final",
        code: { text: r.testType },
        effectiveDateTime: r.reportDate,
        performer: [{ display: r.hospitalName }],
        conclusion: r.summary,
      },
    });
  }

  for (const e of encounters) {
    entry.push({
      fullUrl: `urn:uuid:encounter-${e.id}`,
      resource: {
        resourceType: "Encounter",
        id: e.id,
        status: e.status === "approved" ? "finished" : "in-progress",
        reasonCode: [{ text: e.chiefComplaint }],
        diagnosis: [
          {
            condition: { display: e.assessment },
            use: { coding: [{ system: "http://hl7.org/fhir/sid/icd-10", code: e.diagnosisIcd10 }] },
          },
        ],
        period: { start: e.createdAt, end: e.approvedAt || e.updatedAt },
      },
    });
  }

  return {
    resourceType: "Bundle",
    type: "collection",
    timestamp: new Date().toISOString(),
    meta: {
      profile: ["https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle"],
      source: "CareProof AI (ABDM-Ready Export)",
    },
    entry,
  };
}
