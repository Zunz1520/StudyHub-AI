import assert from "node:assert/strict";
import { understandTutorQuery } from "../intentUnderstanding";
import { validateTutorPipelineResponse } from "../validationLayer";
import { searchServerKnowledgeUnits } from "../../knowledge/knowledgeHubService";

async function runTests() {
  console.log("Running AI Tutor 2.0 Pipeline Tests...");

  // 1. All 8 natural intents classification
  {
    const theoryRes = understandTutorQuery({
      prompt: "Định nghĩa mệnh đề và mệnh đề phủ định là gì?",
      subject: "Toán học",
      grade: 10,
    });
    assert.equal(theoryRes.intent, "theory");
    assert.equal(theoryRes.needsClarification, false);

    const solveRes = understandTutorQuery({
      prompt: "Tính gia tốc của một vật nặng 2 kg chịu hợp lực 10 N.",
      subject: "Vật lý",
      grade: 10,
    });
    assert.equal(solveRes.intent, "exercise_solve");

    const explainRes = understandTutorQuery({
      prompt: "Tại sao liên kết ion thường tạo thành giữa kim loại điển hình và phi kim điển hình?",
      subject: "Hóa học",
      grade: 10,
    });
    assert.equal(explainRes.intent, "explain");

    const proveRes = understandTutorQuery({
      prompt: "Chứng minh rằng tổng hai vectơ đối nhau luôn bằng vectơ không.",
      subject: "Toán học",
      grade: 10,
    });
    assert.equal(proveRes.intent, "prove");

    const compareRes = understandTutorQuery({
      prompt: "So sánh tế bào nhân sơ và tế bào nhân thực về cấu trúc màng và nhân.",
      subject: "Sinh học",
      grade: 10,
    });
    assert.equal(compareRes.intent, "compare_analyze");

    const summarizeRes = understandTutorQuery({
      prompt: "Tóm tắt kiến thức trọng tâm bài Danh sách (List) trong Python.",
      subject: "Tin học",
      grade: 10,
    });
    assert.equal(summarizeRes.intent, "summarize");

    const followUpRes = understandTutorQuery({
      prompt: "Giải thích chi tiết hơn bước này giúp mình",
      history: [
        { role: "user", content: "Giải phương trình bậc nhất ax + b = 0 trong Toán học" },
        { role: "assistant", content: "Bước 1: Chuyển vế ax = -b..." },
      ],
    });
    assert.equal(followUpRes.intent, "follow_up");
    assert.equal(followUpRes.isFollowUp, true);
    assert.equal(followUpRes.inferredSubject, "Toán học");
    assert.ok(followUpRes.resolvedQuery.includes("ax + b = 0"));

    const vagueRes = understandTutorQuery({
      prompt: "giải giúp",
    });
    assert.equal(vagueRes.intent, "clarification_needed");
    assert.equal(vagueRes.needsClarification, true);
    assert.ok(vagueRes.clarificationPrompt && vagueRes.clarificationPrompt.length > 15);
  }

  // 2. Shared Knowledge Hub retrieval respects topK <= 5 across all 6 Grade 10 subjects
  {
    const subjects = [
      { subject: "Toán học", query: "vecto toa do menh de" },
      { subject: "Vật lý", query: "dinh luat newton van toc gia toc" },
      { subject: "Hóa học", query: "lien ket hoa hoc bang tuan hoan" },
      { subject: "Sinh học", query: "van chuyen qua mang te bao nguyen phan" },
      { subject: "Tin học", query: "python danh sach list xau" },
      { subject: "Tiếng Anh", query: "present simple passive infinitives" },
    ];
    for (const s of subjects) {
      const hits = searchServerKnowledgeUnits({
        query: s.query,
        subject: s.subject,
        grade: 10,
        topK: 10, // should still clamp to <= 5
      });
      assert.ok(hits.length >= 1, `Expected >= 1 KU match for ${s.subject}`);
      assert.ok(hits.length <= 5, `Expected topK <= 5 for ${s.subject}, got ${hits.length}`);
      assert.ok(hits.every((h) => h.subject === s.subject && h.grade === 10));
    }
  }

  // 3. Response validation strips fabricated citations and distinguishes verified vs supplementary
  {
    const retrieved = searchServerKnowledgeUnits({
      query: "Định luật II Newton hợp lực gia tốc",
      subject: "Vật lý",
      grade: 10,
      topK: 5,
    });
    assert.ok(retrieved.length >= 1);

    const validatedWithFake = validateTutorPipelineResponse({
      rawAnswer: "Theo định luật II Newton, F = m.a.",
      claimedChunkIds: ["non-existent-fake-id", retrieved[0].lessonId],
      retrievedUnits: retrieved,
      sourceMode: "hybrid",
      intent: "theory",
      isLiveGemini: true,
    });
    assert.equal(validatedWithFake.strippedFakeCitationCount, 1);
    assert.equal(validatedWithFake.citations.length, 1);
    assert.equal(validatedWithFake.citations[0].chunkId, retrieved[0].lessonId);
    assert.equal(validatedWithFake.evidenceStatus, "partially_supported");
    assert.ok(validatedWithFake.sourceDistinctionNote.includes("Knowledge Hub"));

    const validatedGeneral = validateTutorPipelineResponse({
      rawAnswer: "Đây là phần giải thích tổng quát.",
      claimedChunkIds: [retrieved[0].lessonId],
      retrievedUnits: retrieved,
      sourceMode: "general",
      intent: "explain",
      isLiveGemini: true,
    });
    assert.equal(validatedGeneral.citations.length, 0);
    assert.equal(validatedGeneral.evidenceStatus, "no_sources");
  }

  console.log("ALL AI TUTOR 2.0 PIPELINE TESTS PASSED.");
}

runTests().catch((err) => {
  console.error("AI Tutor 2.0 test failed:", err);
  process.exit(1);
});
