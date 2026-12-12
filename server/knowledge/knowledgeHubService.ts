import type { DemoKnowledgeUnitRecord } from "../../src/data/demoTypes";
import {
  getDefaultKnowledgeUnits,
  searchKnowledgeUnits,
  type KnowledgeUnitMatch,
  type KnowledgeUnitSearchQuery,
} from "../../src/data/knowledgeIndex";

const extractedKnowledgeUnits = new Map<string, DemoKnowledgeUnitRecord>();

export function registerExtractedKnowledgeUnit(unit: DemoKnowledgeUnitRecord): DemoKnowledgeUnitRecord {
  extractedKnowledgeUnits.set(unit.id, unit);
  return unit;
}

export function listAllServerKnowledgeUnits(): DemoKnowledgeUnitRecord[] {
  const base = getDefaultKnowledgeUnits();
  if (extractedKnowledgeUnits.size === 0) {
    return base;
  }
  const byId = new Map<string, DemoKnowledgeUnitRecord>();
  for (const unit of base) {
    byId.set(unit.id, unit);
  }
  for (const [id, unit] of extractedKnowledgeUnits.entries()) {
    byId.set(id, unit);
  }
  return Array.from(byId.values());
}

export function searchServerKnowledgeUnits(
  querySpec: KnowledgeUnitSearchQuery
): KnowledgeUnitMatch[] {
  const clampedTopK = Math.min(5, Math.max(1, querySpec.topK ?? 5));
  return searchKnowledgeUnits(
    {
      ...querySpec,
      topK: clampedTopK,
    },
    listAllServerKnowledgeUnits()
  );
}

export function listExtractedKnowledgeUnits(): DemoKnowledgeUnitRecord[] {
  return Array.from(extractedKnowledgeUnits.values());
}

export function findKnowledgeUnitsForContext(params: {
  query?: string;
  subject?: string;
  grade?: number;
  lessonId?: string | null;
  topK?: number;
}): KnowledgeUnitMatch[] {
  const query = params.query?.trim() || params.subject?.trim() || "kiến thức trọng tâm";
  return searchServerKnowledgeUnits({
    query,
    subject: params.subject,
    grade: params.grade,
    lessonId: params.lessonId ?? undefined,
    topK: params.topK ?? 5,
  });
}

export function clearExtractedKnowledgeUnitsForTest(): void {
  extractedKnowledgeUnits.clear();
}
