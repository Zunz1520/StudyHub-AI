import assert from "node:assert/strict";
import {
  clearResourceDiscoveryCacheForTest,
  discoverLessonResources,
} from "../discoveryAgent";

const publicDns = async () => ["93.184.216.34"];

function makeHtmlResponse(title: string, description = "", canonical?: string) {
  const html = [
    "<html><head>",
    `<title>${title}</title>`,
    description ? `<meta name="description" content="${description}" />` : "",
    canonical ? `<link rel="canonical" href="${canonical}" />` : "",
    "</head><body><main><h1>" + title + "</h1></main></body></html>",
  ].join("");
  return {
    status: 200,
    headers: { get: () => "text/html; charset=utf-8" },
    text: async () => html,
  };
}

async function runTests() {
  console.log("Running Resource Discovery Agent Tests...");

  clearResourceDiscoveryCacheForTest();

  // 1. Discovers multiple verified links from Loigiaihay & VietJack, resolves grounding redirects,
  //    deduplicates canonical URLs, rejects wrong textbook/grade/lesson/404/hallucinated URLs, and caches results
  {
    let geminiCalls = 0;
    const mockAiClient: any = {
      models: {
        generateContent: async (req: any) => {
          geminiCalls += 1;
          // Query planner call (has responseSchema)
          if (req?.config?.responseSchema) {
            return {
              text: JSON.stringify({
                normalizedSubject: "Toán học",
                shortTextbook: "Kết nối tri thức",
                queries: [
                  "site:loigiaihay.com Toán 10 Kết nối tri thức Bài 1 Mệnh đề",
                  "site:vietjack.com Toán 10 Kết nối tri thức Bài 1 Mệnh đề",
                ],
              }),
            };
          }

          // Grounded search calls
          const promptText = String(req?.contents?.[0]?.parts?.[0]?.text || "");
          if (promptText.includes("site:loigiaihay.com")) {
            return {
              // Hallucinated URL in text must be ignored because it's NOT in groundingChunks
              text: "Xem thêm tại https://loigiaihay.com/fake-invented-url.html",
              candidates: [
                {
                  groundingMetadata: {
                    groundingChunks: [
                      {
                        web: {
                          uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/lg-b1",
                          title: "Giải Toán 10 Bài 1: Mệnh đề - Kết nối tri thức",
                        },
                      },
                      {
                        // Duplicate of same canonical page with tracking params
                        web: {
                          uri: "https://loigiaihay.com/bai-1-menh-de-toan-10-kntt-a105396.html?utm_source=google",
                          title: "Giải Toán 10 Bài 1: Mệnh đề",
                        },
                      },
                      {
                        // Wrong textbook series (Chân trời sáng tạo) must be filtered out
                        web: {
                          uri: "https://loigiaihay.com/bai-1-menh-de-toan-10-chan-troi-sang-tao.html",
                          title: "Giải Toán 10 Bài 1: Mệnh đề - Chân trời sáng tạo",
                        },
                      },
                      {
                        // Broken 404 link must be rejected
                        web: {
                          uri: "https://loigiaihay.com/bai-1-menh-de-broken-404.html",
                          title: "Broken link",
                        },
                      },
                    ],
                  },
                },
              ],
            };
          }

          return {
            text: "",
            candidates: [
              {
                groundingMetadata: {
                  groundingChunks: [
                    {
                      web: {
                        uri: "https://vietjack.com/toan-10-kn/ly-thuyet-bai-1-menh-de.jsp",
                        title: "Lý thuyết Toán 10 Kết nối tri thức Bài 1: Mệnh đề",
                      },
                    },
                    {
                      web: {
                        uri: "https://vietjack.com/toan-10-kn/trac-nghiem-bai-1-menh-de.jsp",
                        title: "Trắc nghiệm Toán 10 Kết nối tri thức Bài 1: Mệnh đề",
                      },
                    },
                    {
                      // Wrong lesson number (Bài 2) must be filtered out
                      web: {
                        uri: "https://vietjack.com/toan-10-kn/bai-2-tap-hop.jsp",
                        title: "Toán 10 Kết nối tri thức Bài 2: Tập hợp",
                      },
                    },
                  ],
                },
              },
            ],
          };
        },
      },
    };

    const mockFetcher = async (url: string) => {
      if (url === "https://vertexaisearch.cloud.google.com/grounding-api-redirect/lg-b1") {
        return {
          status: 302,
          headers: {
            get: (k: string) =>
              k.toLowerCase() === "location"
                ? "https://loigiaihay.com/bai-1-menh-de-toan-10-kntt-a105396.html"
                : null,
          },
          text: async () => "",
        };
      }
      if (url.startsWith("https://loigiaihay.com/bai-1-menh-de-toan-10-kntt-a105396.html")) {
        return makeHtmlResponse(
          "Giải SGK Toán 10 Bài 1: Mệnh đề - Kết nối tri thức - Loigiaihay",
          "Hướng dẫn giải bài tập SGK Toán 10 Kết nối tri thức Bài 1 Mệnh đề",
          "https://loigiaihay.com/bai-1-menh-de-toan-10-kntt-a105396.html"
        );
      }
      if (url.includes("chan-troi-sang-tao")) {
        return makeHtmlResponse(
          "Giải Toán 10 Bài 1: Mệnh đề - Chân trời sáng tạo - Loigiaihay"
        );
      }
      if (url.includes("broken-404")) {
        return {
          status: 404,
          headers: { get: () => "text/html" },
          text: async () => "<title>404 Not Found</title>",
        };
      }
      if (url.includes("ly-thuyet-bai-1-menh-de.jsp")) {
        return makeHtmlResponse(
          "Lý thuyết Toán 10 Bài 1: Mệnh đề Kết nối tri thức - VietJack",
          "Tóm tắt lý thuyết trọng tâm Bài 1 Mệnh đề Toán 10"
        );
      }
      if (url.includes("trac-nghiem-bai-1-menh-de.jsp")) {
        return makeHtmlResponse(
          "Trắc nghiệm Toán 10 Bài 1: Mệnh đề Kết nối tri thức - VietJack",
          "Câu hỏi trắc nghiệm Toán 10 Bài 1 Mệnh đề có đáp án"
        );
      }
      if (url.includes("bai-2-tap-hop.jsp")) {
        return makeHtmlResponse(
          "Giải Toán 10 Bài 2: Tập hợp Kết nối tri thức - VietJack"
        );
      }
      throw new Error(`Unexpected URL fetch in test: ${url}`);
    };

    const result = await discoverLessonResources(
      {
        subject: "Toán",
        grade: 10,
        textbookSeries: "Kết nối tri thức",
        chapter: "Chương I",
        lessonTitle: "Bài 1: Mệnh đề",
      },
      {
        aiClient: mockAiClient,
        fetcher: mockFetcher,
        dnsLookup: publicDns,
      }
    );

    assert.equal(result.status, "found");
    assert.equal(result.fromCache, false);
    assert.equal(result.resources.length, 3, "Expected 3 deduplicated verified resources (1 Loigiaihay + 2 VietJack)");
    assert.ok(result.rejectedCount >= 2, "Expected mismatched textbook/lesson/404 links to be rejected");

    const urls = result.resources.map((r) => r.url);
    assert.ok(urls.includes("https://loigiaihay.com/bai-1-menh-de-toan-10-kntt-a105396.html"));
    assert.ok(urls.includes("https://vietjack.com/toan-10-kn/ly-thuyet-bai-1-menh-de.jsp"));
    assert.ok(urls.includes("https://vietjack.com/toan-10-kn/trac-nghiem-bai-1-menh-de.jsp"));
    assert.ok(!urls.some((u) => u.includes("fake-invented-url")), "Must never include ungrounded URLs");

    const types = new Set(result.resources.map((r) => r.resourceType));
    assert.ok(types.has("giải SGK"));
    assert.ok(types.has("lý thuyết"));
    assert.ok(types.has("trắc nghiệm"));

    // Second call uses cache (no extra Gemini calls)
    const callsBeforeCache = geminiCalls;
    const cachedResult = await discoverLessonResources(
      {
        subject: "Toán học",
        grade: 10,
        textbookSeries: "Kết nối tri thức",
        chapter: "Chương I",
        lessonTitle: "Bài 1: Mệnh đề",
      },
      {
        aiClient: mockAiClient,
        fetcher: mockFetcher,
        dnsLookup: publicDns,
      }
    );
    assert.equal(cachedResult.fromCache, true);
    assert.equal(cachedResult.resources.length, 3);
    assert.equal(geminiCalls, callsBeforeCache);
  }

  // 2. Returns explicit not_found when no valid match exists (never invents fake URLs)
  {
    const mockEmptyAi: any = {
      models: {
        generateContent: async (req: any) => {
          if (req?.config?.responseSchema) {
            return {
              text: JSON.stringify({
                normalizedSubject: "Vật lý",
                queries: [
                  "site:loigiaihay.com Vật lý 10 Kết nối tri thức Bài 1",
                  "site:vietjack.com Vật lý 10 Kết nối tri thức Bài 1",
                ],
              }),
            };
          }
          return {
            text: "",
            candidates: [{ groundingMetadata: { groundingChunks: [] } }],
          };
        },
      },
    };

    const notFoundResult = await discoverLessonResources(
      {
        subject: "Vật lý",
        grade: 10,
        textbookSeries: "Kết nối tri thức",
        lessonTitle: "Bài 1",
      },
      {
        aiClient: mockEmptyAi,
        dnsLookup: publicDns,
        skipCache: true,
      }
    );

    assert.equal(notFoundResult.status, "not_found");
    assert.deepEqual(notFoundResult.resources, []);
  }

  // 3. Missing GEMINI_API_KEY returns GEMINI_KEY_MISSING cleanly without fake URLs
  {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    try {
      const missingKeyResult = await discoverLessonResources(
        {
          subject: "Hóa học",
          grade: 10,
          textbookSeries: "Kết nối tri thức",
          lessonTitle: "Bài 1",
        },
        { skipCache: true }
      );
      assert.equal(missingKeyResult.status, "error");
      assert.equal(missingKeyResult.errorCode, "GEMINI_KEY_MISSING");
      assert.deepEqual(missingKeyResult.resources, []);
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  }

  console.log("All Resource Discovery Agent Tests passed.");
}

runTests().catch((err) => {
  console.error("Resource Discovery Agent Tests FAILED:", err);
  process.exit(1);
});
