import fs from "node:fs";

type OcrManifest = {
  version: string;
  labelAuthority: string;
  scope: string;
  source: {
    orderedImageCount: number;
    orderVerification: string;
    images: Array<{ observedResourceIndex: number; imageHash: string }>;
  };
  liveApplicationRun: {
    status: string;
    processedImages: number;
    totalImages: number;
    ocrProvider: string;
    ocrModel: string;
    ocrRegionCount: number;
    confidenceUnavailableCount: number;
    humanVerifiedCount: number;
    draftProvider: string;
    draftModel: string;
    draftKnowledgePointCount: number;
    allDraftPointsGrounded: boolean;
  };
  modelRuns: Array<{
    model: string;
    modelVersion: string | null;
    calls: number;
    successes: number;
    inputTokens: number;
    outputTokens: number;
    meanLatencyMs: number;
    estimatedCostCny: number;
    confidenceAvailable: boolean;
  }>;
  regionLabels: Array<{
    model: string;
    predictedText: string;
    humanReferenceText: string;
    localizationAccepted: boolean;
    humanVerified: boolean;
  }>;
  draftReviews: Array<{ accepted: boolean; edited: boolean }>;
  retrievalCases: Array<{ returned: boolean; imageRegionTraceable: boolean }>;
  failureCases: Array<{ classification: string; humanDisposition: string }>;
};

const manifest = JSON.parse(
  fs.readFileSync("evaluation/ocr-manifest.v1.json", "utf8")
) as OcrManifest;
const labels = manifest.regionLabels;
const draftReviews = manifest.draftReviews;
const retrievalCases = manifest.retrievalCases;
const characterPairs = labels.reduce((total, label) =>
  total + Math.max(label.predictedText.length, label.humanReferenceText.length), 0);
const exactCharacters = labels.reduce((total, label) => {
  const length = Math.min(label.predictedText.length, label.humanReferenceText.length);
  let matches = 0;
  for (let index = 0; index < length; index += 1) {
    if (label.predictedText[index] === label.humanReferenceText[index]) matches += 1;
  }
  return total + matches;
}, 0);

const report = {
  manifestVersion: manifest.version,
  verificationStatus: labels.length > 0
    ? "measured-with-human-region-labels"
    : "awaiting-human-region-labels",
  labelAuthority: manifest.labelAuthority,
  scope: manifest.scope,
  acquisition: {
    declaredImages: manifest.source.orderedImageCount,
    uniqueImageRecords: new Set(manifest.source.images.map((item) => item.imageHash)).size,
    orderVerified: !manifest.source.orderVerification.startsWith("unverified"),
    orderVerification: manifest.source.orderVerification
  },
  liveApplicationRun: manifest.liveApplicationRun,
  providerMeasurements: manifest.modelRuns,
  humanMetrics: {
    labeledRegions: labels.length,
    characterAgreement: characterPairs === 0 ? null : exactCharacters / characterPairs,
    localizationAcceptanceRate: labels.length === 0
      ? null
      : labels.filter((item) => item.localizationAccepted).length / labels.length,
    humanVerificationDisagreementRate: labels.length === 0
      ? null
      : labels.filter((item) => !item.humanVerified).length / labels.length,
    draftAcceptanceRate: draftReviews.length === 0
      ? null
      : draftReviews.filter((item) => item.accepted).length / draftReviews.length,
    draftEditRate: draftReviews.length === 0
      ? null
      : draftReviews.filter((item) => item.edited).length / draftReviews.length,
    retrievalTraceabilityRate: retrievalCases.length === 0
      ? null
      : retrievalCases.filter((item) => item.returned && item.imageRegionTraceable).length
        / retrievalCases.length
  },
  failureClassifications: manifest.failureCases,
  limitations: [
    "Null metrics are intentionally not estimated before authoritative human labels exist.",
    "Fixture and mock tests validate contracts, not live OCR accuracy.",
    "The live workflow validates acquisition, provider calls, evidence binding and draft persistence; it does not establish human-labeled OCR accuracy.",
    "General visual understanding, chart reasoning, video and audio remain outside the MVP."
  ]
};

process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
