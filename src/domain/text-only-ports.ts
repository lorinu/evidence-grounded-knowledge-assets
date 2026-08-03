import type { NormalizedSourceInput } from "./types.js";
import type {
  TextClassificationResponse,
  TextClassificationType,
  TextOnlyExtraction,
  TextOnlyGeneratedResult,
  TextOnlyRun,
  TextOnlyRunStage
} from "./text-only-card.js";

export interface TextOnlyExtractor {
  extract(source: NormalizedSourceInput): Promise<TextOnlyExtraction>;
}

export interface TextContentClassifier {
  readonly provider: string;
  readonly model: string;
  readonly promptVersion: string;
  classify(extraction: TextOnlyExtraction): Promise<TextClassificationResponse>;
}

export interface TypedTextCardGenerator {
  readonly provider: string;
  readonly model: string;
  templateVersion(type: Exclude<TextClassificationType, "unsupported">): string;
  generate(
    type: Exclude<TextClassificationType, "unsupported">,
    extraction: TextOnlyExtraction
  ): Promise<TextOnlyGeneratedResult>;
}

export interface TextOnlyRunRepository {
  create(run: TextOnlyRun): void;
  get(id: string): TextOnlyRun | undefined;
  updateStage(id: string, stage: TextOnlyRunStage): TextOnlyRun;
  saveExtraction(id: string, extraction: TextOnlyExtraction): TextOnlyRun;
  saveClassification(id: string, classification: NonNullable<TextOnlyRun["classification"]>): TextOnlyRun;
  complete(id: string, result: TextOnlyGeneratedResult): TextOnlyRun;
  markUnsupported(id: string, reason: string): TextOnlyRun;
  markFailed(id: string, code: string, reason: string): TextOnlyRun;
}
