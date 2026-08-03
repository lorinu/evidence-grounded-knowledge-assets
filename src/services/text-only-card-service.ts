import { randomUUID } from "node:crypto";
import type { AppConfig } from "../config.js";
import type { TextOnlyRunRepository } from "../domain/text-only-ports.js";
import type { TextOnlyRun } from "../domain/text-only-card.js";
import { normalizeSourceInput } from "../infrastructure/share-input.js";
import type { TextOnlyCardWorkflow } from "../workflows/text-only-card.js";

export class TextOnlyCardService {
  constructor(
    private readonly config: AppConfig,
    private readonly repository: TextOnlyRunRepository,
    private readonly workflow: TextOnlyCardWorkflow
  ) {}

  async start(rawSourceInput: string, waitForCompletion = false): Promise<TextOnlyRun> {
    const source = normalizeSourceInput(
      rawSourceInput,
      this.config.allowedSourceHosts,
      this.config.sourceInputMaxChars
    );
    const run: TextOnlyRun = {
      id: `text_${randomUUID()}`,
      sourceUrl: source.safeSourceUrl,
      status: "queued",
      stage: "queued",
      startedAt: new Date().toISOString()
    };
    this.repository.create(run);
    if (waitForCompletion) return this.workflow.execute(run.id, source);
    void this.workflow.execute(run.id, source).catch(() => undefined);
    return run;
  }

  get(id: string): TextOnlyRun | undefined {
    return this.repository.get(id);
  }
}
