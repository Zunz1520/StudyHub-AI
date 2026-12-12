import type { KnowledgeUnitMatch } from "../../src/data/knowledgeIndex";
import type { HybridAiCitation, TutorPipelineIntent } from "../../src/ai/hybridAiTypes";

export interface ValidatedTutorOutput {
  answer: string;
  evidenceStatus: "supported" | "partially_supported" | "no_sources";
  citations: HybridAiCitation[];
  strippedFakeCitationCount: number;
  sourceDistinctionNote: string;
}

export function validateTutorPipelineResponse(params: {
  rawAnswer: string;
  claimedChunkIds?: string[];
  retrievedUnits: KnowledgeUnitMatch[];
  sourceMode?: string;
  intent?: TutorPipelineIntent;
  isLiveGemini?: boolean;
}): ValidatedTutorOutput {
  const cleanAnswer = params.rawAnswer.trim();

  if (params.sourceMode === "general") {
    return {
      answer: cleanAnswer,
      evidenceStatus: "no_sources",
      citations: [],
      strippedFakeCitationCount: params.claimedChunkIds?.length ?? 0,
      sourceDistinctionNote:
        "Kiến thức tổng quát từ Gemini (không dùng trích dẫn học liệu StudyHub theo lựa chọn người dùng).",
    };
  }

  const unitById = new Map<string, KnowledgeUnitMatch>();
  for (const unit of params.retrievedUnits) {
    unitById.set(unit.id, unit);
    unitById.set(unit.lessonId, unit);
    unitById.set(unit.topicId, unit);
  }

  const citations: HybridAiCitation[] = [];
  const seenLessonIds = new Set<string>();
  let strippedFakeCitationCount = 0;

  if (Array.isArray(params.claimedChunkIds) && params.claimedChunkIds.length > 0) {
    for (const rawId of params.claimedChunkIds) {
      const matched = unitById.get(String(rawId).trim());
      if (!matched) {
        strippedFakeCitationCount++;
        continue;
      }
      if (seenLessonIds.has(matched.lessonId)) continue;
      seenLessonIds.add(matched.lessonId);
      citations.push({
        chunkId: matched.lessonId,
        title: matched.title,
        curriculumTitle: matched.curriculumTitle,
        sourceReference: matched.sourceName ?? "GDPT 2018 · Học liệu StudyHub",
        reason:
          matched.matchedTerms.length > 0
            ? `Khớp chủ đề: ${matched.matchedTerms.slice(0, 3).join(", ")}`
            : `Ngữ cảnh ${matched.subject} Lớp ${matched.grade}`,
      });
    }
  }

  const evidenceStatus: ValidatedTutorOutput["evidenceStatus"] =
    citations.length > 0 ? "partially_supported" : "no_sources";

  const sourceDistinctionNote =
    citations.length > 0
      ? "Kết hợp Knowledge Hub StudyHub đã xác minh và phân tích chuyên môn từ Gemini AI."
      : "Chưa có tài liệu khớp trực tiếp trong Knowledge Hub StudyHub — câu trả lời được tạo từ kiến thức học thuật của Gemini AI.";

  return {
    answer: cleanAnswer,
    evidenceStatus,
    citations,
    strippedFakeCitationCount,
    sourceDistinctionNote,
  };
}
