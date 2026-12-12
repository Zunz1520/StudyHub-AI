import assert from "node:assert/strict";
import { buildSeedCatalogFromBlueprints } from "../../../src/data/seeds/curriculumBuilder";
import { SUBJECTS_PART_1_BLUEPRINTS } from "../../../src/data/seeds/subjectsPart1";
import { SUBJECTS_PART_2_BLUEPRINTS } from "../../../src/data/seeds/subjectsPart2";
import { buildKnowledgeUnitsFromCatalog } from "../../../src/data/knowledgeIndex";
import {
  clearExtractedKnowledgeUnitsForTest,
  listExtractedKnowledgeUnits,
  searchServerKnowledgeUnits,
} from "../../knowledge/knowledgeHubService";
import {
  clearExtractionDeduplicationForTest,
  runUrlExtractionPipeline,
} from "../extractionPipeline";

const EXPECTED_TEN_SECTION_TITLES = [
  "1. Mục tiêu bài học",
  "2. Kiến thức nền tảng",
  "3. Nội dung lý thuyết chi tiết",
  "4. Khái niệm và định nghĩa",
  "5. Công thức, ký hiệu",
  "6. Ví dụ minh họa",
  "7. Phương pháp giải bài tập",
  "8. Kiến thức trọng tâm",
  "9. Bài tập vận dụng",
  "10. Tài liệu tham khảo",
];

async function runTests() {
  console.log("Running Knowledge Hub 10-Part & URL Extraction Pipeline Tests...");

  // 1. Verify all 6 Grade 10 KNTT subjects have 10-part lessons, Topic nodes, and Knowledge Units
  {
    const catalog = buildSeedCatalogFromBlueprints([
      ...SUBJECTS_PART_1_BLUEPRINTS,
      ...SUBJECTS_PART_2_BLUEPRINTS,
    ]);
    const g10Curricula = catalog.curricula.filter(
      (c) => c.grade === 10 && c.textbook_series === "Kết nối tri thức với cuộc sống"
    );
    assert.equal(g10Curricula.length, 6, "Expected all 6 Grade 10 KNTT subjects");

    const g10CurrIds = new Set(g10Curricula.map((c) => c.id));
    const g10Lessons = catalog.lessons.filter((l) => g10CurrIds.has(l.curriculumId));
    assert.ok(g10Lessons.length >= 23, `Expected expanded Grade 10 lessons, got ${g10Lessons.length}`);

    for (const lesson of g10Lessons) {
      assert.equal(
        lesson.sections.length,
        10,
        `Lesson ${lesson.slug} must have 10 sections, got ${lesson.sections.length}`
      );
      const titles = lesson.sections.map((s) => s.title);
      EXPECTED_TEN_SECTION_TITLES.forEach((prefix, idx) => {
        assert.ok(
          titles[idx]?.startsWith(prefix),
          `Lesson ${lesson.slug} section ${idx + 1} expected prefix "${prefix}", got "${titles[idx]}"`
        );
      });
      const lessonTopics = catalog.nodes.filter(
        (n) => n.node_type === "topic" && n.parent_id === lesson.knowledgeNodeId
      );
      assert.ok(lessonTopics.length >= 1, `Lesson ${lesson.slug} must have Topic nodes`);
    }

    const kus = buildKnowledgeUnitsFromCatalog(catalog);
    assert.ok(kus.length >= g10Lessons.length);
  }

  // 2. URL Extraction Pipeline tests with injected fetcher & public DNS
  clearExtractionDeduplicationForTest();
  clearExtractedKnowledgeUnitsForTest();
  const publicDns = async () => ["93.184.216.34"];

  // 2a. Valid 200 HTML strips scripts/nav/footer, structures KU without raw HTML, and stores in shared index
  {
    const longPhysicsBody = `
      <html>
        <head>
          <title>Động lượng và Định luật bảo toàn động lượng - Vật lý 10 - Loigiaihay</title>
          <meta name="description" content="Khái niệm động lượng p = m.v, xung lượng của lực và định luật bảo toàn động lượng trong hệ cô lập." />
          <link rel="canonical" href="https://edu.example.org/vat-ly-10/dong-luong-bao-toan" />
        </head>
        <body>
          <nav>Trang chủ | Đăng nhập | Mua khóa học</nav>
          <script>window.__ads = true; console.log("ignore me");</script>
          <main>
            <h1>Động lượng và Định luật bảo toàn động lượng</h1>
            <h2>Khái niệm động lượng</h2>
            <p>Động lượng của một vật khối lượng m đang chuyển động với vận tốc v là đại lượng được xác định bởi tích của khối lượng và vectơ vận tốc của vật đó.</p>
            <p>Công thức tính động lượng: p = m * v với đơn vị chuẩn là kg.m/s trong hệ đo lường SI.</p>
            <h2>Định luật bảo toàn động lượng</h2>
            <p>Trong một hệ cô lập hoàn toàn không có ngoại lực tác dụng, tổng động lượng của hệ luôn được bảo toàn theo thời gian: p1 + p2 = const.</p>
          </main>
          <footer>Bản quyền thuộc edu.example.org</footer>
        </body>
      </html>
    `;

    const res = await runUrlExtractionPipeline({
      url: "https://edu.example.org/vat-ly-10/dong-luong-bao-toan?utm_source=google",
      subject: "Vật lý",
      grade: 10,
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 200,
        headers: { get: () => "text/html; charset=utf-8" },
        text: async () => longPhysicsBody,
      }),
    });

    assert.equal(res.ok, true);
    assert.equal(res.status, "VERIFIED_AND_STORED");
    assert.deepEqual(res.stagesExecuted, [
      "Source Discovery",
      "URL Resolution",
      "Content Extraction",
      "Content Validation",
      "Knowledge Structuring",
      "Storage",
    ]);
    assert.ok(res.knowledgeUnit);
    assert.equal(res.knowledgeUnit.subject, "Vật lý");
    assert.ok(!res.knowledgeUnit.summary.includes("<script>"));
    assert.ok(!res.knowledgeUnit.summary.includes("ignore me"));
    assert.ok(res.knowledgeUnit.formulas.length >= 1);

    // Shared Knowledge Hub & AI Tutor index immediately finds the extracted KU
    const hits = searchServerKnowledgeUnits({
      query: "dong luong he co lap p = m * v",
      subject: "Vật lý",
      grade: 10,
      topK: 5,
    });
    assert.ok(hits.some((h) => h.id === res.knowledgeUnit!.id));

    // 2b. Canonical URL + SHA-256 deduplication prevents duplicate storage
    const dupRes = await runUrlExtractionPipeline({
      url: "https://edu.example.org/vat-ly-10/dong-luong-bao-toan/?fbclid=12345",
      subject: "Vật lý",
      grade: 10,
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 200,
        headers: { get: () => "text/html; charset=utf-8" },
        text: async () => longPhysicsBody,
      }),
    });
    assert.equal(dupRes.ok, true);
    assert.equal(dupRes.status, "DUPLICATE_SKIPPED");
    assert.equal(dupRes.isDuplicate, true);
    assert.equal(dupRes.duplicateOfId, res.knowledgeUnit.id);
    assert.equal(listExtractedKnowledgeUnits().length, 1);
  }

  // 2c. Redirect resolution works cleanly
  {
    const chemHtml = `
      <html>
        <head><title>Cân bằng phản ứng oxi hóa khử - Hóa học 10</title></head>
        <body>
          <article>
            <h1>Phản ứng oxi hóa - khử</h1>
            <p>Phản ứng oxi hóa - khử là phản ứng hóa học trong đó có sự chuyển electron giữa các chất phản ứng, làm thay đổi số oxi hóa của một số nguyên tố.</p>
            <p>Phương pháp thăng bằng electron dựa trên nguyên tắc tổng số electron chất khử nhường bằng tổng số electron chất oxi hóa nhận.</p>
          </article>
        </body>
      </html>
    `;
    let hop = 0;
    const redirRes = await runUrlExtractionPipeline({
      url: "https://short.example.org/hoa10-oxh",
      subject: "Hóa học",
      grade: 10,
      dnsLookup: publicDns,
      fetcher: async () => {
        hop += 1;
        if (hop === 1) {
          return {
            status: 302,
            headers: {
              get: (k) =>
                k.toLowerCase() === "location"
                  ? "https://edu.example.org/hoa-10/phan-ung-oxi-hoa-khu"
                  : null,
            },
            text: async () => "",
          };
        }
        return {
          status: 200,
          headers: { get: () => "text/html; charset=utf-8" },
          text: async () => chemHtml,
        };
      },
    });
    assert.equal(redirRes.ok, true);
    assert.equal(redirRes.status, "VERIFIED_AND_STORED");
    assert.equal(
      redirRes.verification.finalUrl,
      "https://edu.example.org/hoa-10/phan-ung-oxi-hoa-khu"
    );
  }

  // 2d. 404 Broken Link
  {
    const res404 = await runUrlExtractionPipeline({
      url: "https://edu.example.org/missing-lesson",
      subject: "Toán học",
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 404,
        headers: { get: () => "text/html" },
        text: async () => "<title>404 Not Found</title>",
      }),
    });
    assert.equal(res404.ok, false);
    assert.equal(res404.rejectionCode, "BROKEN_LINK");
  }

  // 2e. 403 / Cloudflare block
  {
    const res403 = await runUrlExtractionPipeline({
      url: "https://blocked.example.org/bai-1",
      subject: "Toán học",
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 403,
        headers: { get: () => "text/html" },
        text: async () => "<title>Attention Required! | Cloudflare</title>",
      }),
    });
    assert.equal(res403.ok, false);
    assert.equal(res403.rejectionCode, "BLOCKED_OR_PAYWALL");

    const resCfInterstitial = await runUrlExtractionPipeline({
      url: "https://cf.example.org/bai-2",
      subject: "Toán học",
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 200,
        headers: { get: () => "text/html" },
        text: async () =>
          "<html><head><title>Just a moment...</title></head><body><p>Checking your browser before accessing cf.example.org. Please enable JavaScript and cookies to continue.</p></body></html>",
      }),
    });
    assert.equal(resCfInterstitial.ok, false);
    assert.equal(resCfInterstitial.rejectionCode, "BLOCKED_OR_PAYWALL");
  }

  // 2f. Title-only / thin content rejection (< 180 chars)
  {
    const thinRes = await runUrlExtractionPipeline({
      url: "https://edu.example.org/thin-page",
      subject: "Sinh học",
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 200,
        headers: { get: () => "text/html" },
        text: async () =>
          "<html><head><title>Bài 11: Vận chuyển qua màng sinh chất</title></head><body><h1>Bài 11</h1><p>Xem chi tiết bên dưới.</p></body></html>",
      }),
    });
    assert.equal(thinRes.ok, false);
    assert.equal(thinRes.rejectionCode, "TITLE_ONLY_EXTRACTION");
  }

  // 2g. Off-topic rejection
  {
    const offTopicRes = await runUrlExtractionPipeline({
      url: "https://shop.example.org/flash-sale-laptop",
      subject: "Toán học",
      dnsLookup: publicDns,
      fetcher: async () => ({
        status: 200,
        headers: { get: () => "text/html" },
        text: async () =>
          "<html><head><title>Khuyến mãi sốc Laptop văn phòng</title></head><body><main><p>Thêm vào giỏ hàng để nhận mã giảm giá cực lớn hôm nay. Đặt hàng ngay miễn phí vận chuyển toàn quốc với nhiều ưu đãi hấp dẫn cho sinh viên và người đi làm.</p><p>Chính sách bảo hành đổi trả trong 30 ngày tại hệ thống cửa hàng chính hãng trên toàn quốc.</p></main></body></html>",
      }),
    });
    assert.equal(offTopicRes.ok, false);
    assert.equal(offTopicRes.rejectionCode, "OFF_TOPIC_CONTENT");
  }

  console.log("ALL KNOWLEDGE HUB 10-PART & URL EXTRACTION PIPELINE TESTS PASSED.");
}

runTests().catch((err) => {
  console.error("Knowledge Hub extraction test failed:", err);
  process.exit(1);
});
