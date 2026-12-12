import assert from "node:assert/strict";
import { discoverLessonResources } from "../discoveryAgent";

async function runTests() {
  let geminiCalls = 0;
  const aiClient: any = {
    models: {
      generateContent: async () => {
        geminiCalls += 1;
        throw new Error("Gemini must never be called by resource lookup");
      },
    },
  };

  const baseInput = {
    subject: "Toán",
    grade: 10,
    textbookSeries: "Kết nối tri thức",
    lessonTitle: "Bài 1: Mệnh đề",
  };

  // A lesson without a database ID must not trigger AI or invent a URL.
  const missingLesson = await discoverLessonResources(baseInput, { aiClient });
  assert.equal(missingLesson.status, "not_found");
  assert.deepEqual(missingLesson.resources, []);
  assert.equal(missingLesson.plannedQueries.length, 0);

  // A valid lesson ID with an empty internal catalogue returns not_found.
  const query: any = {
    select: () => query,
    eq: () => query,
    order: () => query,
    limit: async () => ({ data: [], error: null }),
  };
  const supabase: any = { from: () => query };
  const emptyCatalogue = await discoverLessonResources(
    { ...baseInput, lessonId: "123e4567-e89b-12d3-a456-426614174000" },
    { aiClient, supabaseClient: supabase, skipCache: true }
  );
  assert.equal(emptyCatalogue.status, "not_found");
  assert.deepEqual(emptyCatalogue.resources, []);
  assert.equal(emptyCatalogue.plannedQueries.length, 0);
  assert.equal(geminiCalls, 0);

  console.log("Database-only resource discovery tests passed.");
}

runTests().catch((error) => {
  console.error("Database-only resource discovery tests failed:", error);
  process.exit(1);
});
