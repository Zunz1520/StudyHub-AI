import crypto from "node:crypto";
import type { DemoKnowledgeUnitRecord } from "../../src/data/demoTypes";
import { normalizeSearchText, tokenizeQuery } from "../../src/data/knowledgeIndex";
import { canonicalizeSubject, normalizeAsciiKey } from "../learning/subjectTaxonomy";
import { registerExtractedKnowledgeUnit } from "../knowledge/knowledgeHubService";
import {
  assertSafeUrlForFetch,
  extractHtmlMetadata,
  isHomepageOrSearchOrHubUrl,
  readResponseTextBounded,
  type UrlVerificationContext,
  type UrlVerificationResult,
} from "./urlVerifier";

export type ExtractionStageName =
  | "Source Discovery"
  | "URL Resolution"
  | "Content Extraction"
  | "Content Validation"
  | "Knowledge Structuring"
  | "Storage";

export type ExtractionRejectionCode =
  | "INVALID_URL"
  | "SSRF_BLOCKED"
  | "BROKEN_LINK"
  | "BLOCKED_OR_PAYWALL"
  | "TITLE_ONLY_EXTRACTION"
  | "OFF_TOPIC_CONTENT"
  | "NON_HTML_TARGET"
  | "NETWORK_ERROR";

export interface UrlExtractionPipelineInput {
  url: string;
  subject?: string;
  grade?: number;
  lessonId?: string;
  lessonTitle?: string;
  sourceName?: string;
  fetcher?: UrlVerificationContext["fetcher"];
  dnsLookup?: UrlVerificationContext["dnsLookup"];
  timeoutMs?: number;
  maxRedirects?: number;
  maxBytes?: number;
}

export interface UrlExtractionPipelineResult {
  ok: boolean;
  status: "VERIFIED_AND_STORED" | "DUPLICATE_SKIPPED" | "REJECTED";
  stagesExecuted: ExtractionStageName[];
  rejectionCode: ExtractionRejectionCode | null;
  rejectionReason: string | null;
  isDuplicate: boolean;
  duplicateOfId: string | null;
  verification: UrlVerificationResult;
  extractedTextLength: number;
  contentHash: string | null;
  knowledgeUnit: DemoKnowledgeUnitRecord | null;
}

const DEFAULT_TIMEOUT_MS = 8_000;
const DEFAULT_MAX_REDIRECTS = 5;
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024;
const MIN_USEFUL_EXTRACTED_CHARS = 180;

const SUBJECT_KEYWORDS: Record<string, string[]> = {
  "Toán học": [
    "toan",
    "dai so",
    "hinh hoc",
    "menh de",
    "tap hop",
    "ham so",
    "vecto",
    "bat phuong trinh",
    "phuong trinh",
    "do thi",
  ],
  "Vật lý": [
    "vat ly",
    "vat li",
    "chuyen dong",
    "van toc",
    "gia toc",
    "luc",
    "newton",
    "cong",
    "nang luong",
    "dong luong",
  ],
  "Hóa học": [
    "hoa hoc",
    "nguyen tu",
    "electron",
    "bang tuan hoan",
    "lien ket hoa hoc",
    "phan ung",
    "oxi hoa",
    "mol",
    "ion",
  ],
  "Sinh học": [
    "sinh hoc",
    "te bao",
    "mang sinh chat",
    "van chuyen",
    "nguyen phan",
    "giam phan",
    "protein",
    "adn",
    "enzyme",
  ],
  "Tin học": [
    "tin hoc",
    "thuat toan",
    "python",
    "du lieu",
    "lap trinh",
    "mang may tinh",
    "ham",
    "vong lap",
    "danh sach",
  ],
  "Tiếng Anh": [
    "tieng anh",
    "english",
    "grammar",
    "vocabulary",
    "tense",
    "infinitive",
    "sentence",
    "reading",
    "speaking",
  ],
};

const EDUCATIONAL_INDICATORS = [
  "bai",
  "chuong",
  "ly thuyet",
  "khai niem",
  "dinh nghia",
  "dinh luat",
  "cong thuc",
  "vi du",
  "giai",
  "phuong phap",
  "ket luan",
  "kien thuc",
  "unit",
  "lesson",
  "definition",
  "formula",
  "example",
  "sgk",
  "gdpt",
];

const BLOCKED_OR_PAYWALL_PATTERNS = [
  "cloudflare",
  "attention required",
  "checking your browser",
  "enable javascript and cookies",
  "just a moment",
  "cf-ray",
  "access denied",
  "403 forbidden",
  "ddos protection",
  "captcha",
  "dang nhap de xem tiep",
  "noi dung danh cho thanh vien vip",
  "mua goi de doc tiep",
  "subscribe to continue reading",
];

const SOFT_404_PATTERNS = [
  "404 not found",
  "page not found",
  "khong tim thay trang",
  "khong tim thay bai viet",
  "bai viet da bi xoa",
  "lien ket khong ton tai",
];

const OFF_TOPIC_SPAM_PATTERNS = [
  "them vao gio hang",
  "dat hang ngay",
  "ma giam gia",
  "khuyen mai soc",
  "ca cuoc",
  "xo so",
  "casino",
  "vay tien nhanh",
  "tin tuc giai tri",
  "thoi trang gia re",
];

const dedupByCanonicalUrl = new Map<string, DemoKnowledgeUnitRecord>();
const dedupByContentHash = new Map<string, DemoKnowledgeUnitRecord>();

export function clearExtractionDeduplicationForTest(): void {
  dedupByCanonicalUrl.clear();
  dedupByContentHash.clear();
}

export function normalizeCanonicalKey(rawUrl: string): string {
  try {
    const u = new URL(rawUrl.trim());
    u.hash = "";
    u.hostname = u.hostname.toLowerCase().replace(/^www\./, "");
    const dropParams = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"];
    for (const p of dropParams) {
      u.searchParams.delete(p);
    }
    const entries = Array.from(u.searchParams.entries()).sort(([a], [b]) => a.localeCompare(b));
    u.search = "";
    for (const [k, v] of entries) {
      u.searchParams.append(k, v);
    }
    if (u.pathname.length > 1 && u.pathname.endsWith("/")) {
      u.pathname = u.pathname.slice(0, -1);
    }
    return u.toString();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}

function decodeEntities(input: string): string {
  return input
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, " ")
    .replace(/\u00a0/g, " ");
}

function extractCleanStructuredLines(html: string): {
  headings: string[];
  lines: string[];
  usefulText: string;
} {
  const withoutScripts = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)[^>]*>[\s\S]*?<\/\1>/gi, " ");

  const mainMatch =
    withoutScripts.match(/<main[^>]*>([\s\S]*?)<\/main>/i) ||
    withoutScripts.match(/<article[^>]*>([\s\S]*?)<\/article>/i) ||
    withoutScripts.match(/<body[^>]*>([\s\S]*?)<\/body>/i);

  const scopeHtml = mainMatch ? mainMatch[1] : withoutScripts;

  const headings: string[] = [];
  const headingMatches = scopeHtml.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi) || [];
  for (const h of headingMatches) {
    const text = decodeEntities(h.replace(/<[^>]+>/g, " "))
      .replace(/\s+/g, " ")
      .trim();
    if (text.length >= 4 && text.length <= 160) {
      headings.push(text);
    }
  }

  const withBreaks = scopeHtml
    .replace(/<\/(p|h[1-6]|li|div|section|article|tr|blockquote)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  const rawLines = decodeEntities(withBreaks)
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => {
      if (line.length < 18) return false;
      const ascii = normalizeAsciiKey(line);
      if (
        ascii.startsWith("xem them:") ||
        ascii.startsWith("quang cao") ||
        ascii.startsWith("binh luan") ||
        ascii.includes("cookie policy") ||
        ascii.includes("chinh sach bao mat")
      ) {
        return false;
      }
      return true;
    });

  const dedupLines = Array.from(new Set(rawLines));
  const usefulText = dedupLines.join(" ").replace(/\s+/g, " ").trim();
  return {
    headings: Array.from(new Set(headings)),
    lines: dedupLines,
    usefulText,
  };
}

function cleanPageTitle(rawTitle: string | null, domain: string): string {
  if (!rawTitle) return `Tài liệu tham khảo (${domain})`;
  return (
    rawTitle
      .replace(/\s*[-|–—]\s*(loigiaihay|vietjack|hoc247|vndoc|hocmai|olm).*$/i, "")
      .replace(/\s+/g, " ")
      .trim() || rawTitle.trim()
  );
}

function detectSubjectFromText(haystack: string, preferredSubject?: string): string {
  const canonicalPreferred = canonicalizeSubject(preferredSubject);
  if (canonicalPreferred) return canonicalPreferred;
  const normalized = normalizeSearchText(haystack);
  let bestSubject = "Tổng hợp";
  let bestHits = 0;
  for (const [subj, terms] of Object.entries(SUBJECT_KEYWORDS)) {
    const hits = terms.filter((t) => normalized.includes(t)).length;
    if (hits > bestHits) {
      bestHits = hits;
      bestSubject = subj;
    }
  }
  return bestSubject;
}

function extractFormulasFromText(lines: string[]): string[] {
  const formulas = new Set<string>();
  const formulaPattern = /\b[A-Za-z][A-Za-z0-9_']{0,6}\s*=\s*[^.;,\n]{2,42}/g;
  for (const line of lines) {
    const matches = line.match(formulaPattern);
    if (matches) {
      for (const m of matches) {
        const cleaned = m.trim();
        if (cleaned.length >= 5 && cleaned.length <= 50 && !/https?=/i.test(cleaned)) {
          formulas.add(cleaned);
        }
        if (formulas.size >= 5) return Array.from(formulas);
      }
    }
  }
  return Array.from(formulas);
}

function synthesizeKnowledgeStructure(params: {
  title: string;
  description: string | null;
  headings: string[];
  lines: string[];
  subject: string;
}): {
  summary: string;
  keyConcepts: string[];
  formulas: string[];
  keywords: string[];
} {
  const { title, description, headings, lines, subject } = params;
  const conceptCandidates: string[] = [];

  for (const h of headings) {
    const cleanH = h.trim();
    if (cleanH.length >= 6 && cleanH.length <= 110 && cleanH.toLowerCase() !== title.toLowerCase()) {
      conceptCandidates.push(cleanH);
    }
    if (conceptCandidates.length >= 4) break;
  }

  for (const line of lines) {
    const ascii = normalizeAsciiKey(line);
    if (
      ascii.includes("la ") ||
      ascii.includes("duoc dinh nghia") ||
      ascii.includes("cong thuc") ||
      ascii.includes("dinh luat") ||
      ascii.includes("tinh chat")
    ) {
      const condensed = line.split(/[.!?]/)[0]?.trim() || line.slice(0, 120);
      if (condensed.length >= 20 && condensed.length <= 135) {
        conceptCandidates.push(condensed);
      }
    }
    if (conceptCandidates.length >= 6) break;
  }

  const keyConcepts = Array.from(new Set(conceptCandidates)).slice(0, 6);
  const formulas = extractFormulasFromText(lines);

  const summaryBase =
    description && description.trim().length >= 35
      ? description.trim()
      : keyConcepts.length > 0
        ? `Tổng hợp kiến thức trọng tâm ${subject} về "${title}": ${keyConcepts.slice(0, 3).join("; ")}.`
        : `Tóm tắt học liệu ${subject} cho chủ đề "${title}" (${lines[0]?.slice(0, 140) || ""}).`;

  const summary =
    summaryBase.length > 260 ? `${summaryBase.slice(0, 257).trim()}...` : summaryBase;

  const keywords = tokenizeQuery(`${title} ${subject} ${keyConcepts.join(" ")}`).slice(0, 10);

  return {
    summary,
    keyConcepts,
    formulas,
    keywords,
  };
}

export async function runUrlExtractionPipeline(
  input: UrlExtractionPipelineInput
): Promise<UrlExtractionPipelineResult> {
  const checkedAt = new Date().toISOString();
  const stagesExecuted: ExtractionStageName[] = ["Source Discovery"];
  const trimmedUrl = (input.url || "").trim();
  const fetcher = input.fetcher ?? ((url: string, init: RequestInit) => fetch(url, init));
  const timeoutMs = input.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects = input.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const maxBytes = input.maxBytes ?? DEFAULT_MAX_BYTES;
  const redirectChain: string[] = [];

  const fail = (
    rejectionCode: ExtractionRejectionCode,
    rejectionReason: string,
    partial: Partial<UrlVerificationResult> = {},
    extractedTextLength = 0,
    contentHash: string | null = null
  ): UrlExtractionPipelineResult => ({
    ok: false,
    status: "REJECTED",
    stagesExecuted,
    rejectionCode,
    rejectionReason,
    isDuplicate: false,
    duplicateOfId: null,
    extractedTextLength,
    contentHash,
    knowledgeUnit: null,
    verification: {
      status: "LINK_NOT_VERIFIED",
      contentMode: "EXTERNAL_REFERENCE",
      originalUrl: trimmedUrl,
      finalUrl: partial.finalUrl ?? trimmedUrl,
      canonicalUrl: partial.canonicalUrl ?? null,
      domain: partial.domain ?? "",
      httpStatus: partial.httpStatus ?? null,
      pageTitle: partial.pageTitle ?? null,
      description: partial.description ?? null,
      redirectChain,
      errorCode: rejectionCode,
      reasons: [rejectionReason],
      checkedAt,
    },
  });

  // Stage 1: Source Discovery
  const initialSafety = await assertSafeUrlForFetch(trimmedUrl, input.dnsLookup);
  if ("errorCode" in initialSafety) {
    const code: ExtractionRejectionCode = initialSafety.errorCode.startsWith("SSRF_")
      ? "SSRF_BLOCKED"
      : "INVALID_URL";
    return fail(code, initialSafety.reason);
  }

  const initialDomain = initialSafety.parsed.hostname.replace(/^www\./, "");
  const initialStructure = isHomepageOrSearchOrHubUrl(
    initialSafety.parsed,
    Boolean(input.lessonTitle || input.subject)
  );
  if (initialStructure.rejected) {
    return fail(
      "OFF_TOPIC_CONTENT",
      initialStructure.reason || "URL chỉ là trang chủ hoặc trang tìm kiếm.",
      { domain: initialDomain }
    );
  }

  // Stage 2: URL Resolution (redirects + HTTP status + canonical)
  stagesExecuted.push("URL Resolution");
  let currentUrl = trimmedUrl;
  let finalUrl = trimmedUrl;
  let response: Awaited<ReturnType<typeof fetcher>> | null = null;

  try {
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const safety = await assertSafeUrlForFetch(currentUrl, input.dnsLookup);
      if ("errorCode" in safety) {
        const code: ExtractionRejectionCode = safety.errorCode.startsWith("SSRF_")
          ? "SSRF_BLOCKED"
          : "INVALID_URL";
        return fail(code, safety.reason, { finalUrl: currentUrl, domain: initialDomain });
      }
      finalUrl = safety.parsed.toString();
      response = await fetcher(finalUrl, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          "User-Agent": "StudyHub-KnowledgeExtractor/2.0",
          Accept: "text/html,application/xhtml+xml",
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get("location");
        if (!loc) {
          return fail("BROKEN_LINK", `Chuyển hướng HTTP ${response.status} thiếu Location.`, {
            finalUrl,
            domain: safety.parsed.hostname.replace(/^www\./, ""),
            httpStatus: response.status,
          });
        }
        const nextUrl = new URL(loc, finalUrl).toString();
        redirectChain.push(nextUrl);
        currentUrl = nextUrl;
        if (hop === maxRedirects) {
          return fail("BROKEN_LINK", "URL chuyển hướng quá số lần cho phép.", {
            finalUrl: nextUrl,
            domain: safety.parsed.hostname.replace(/^www\./, ""),
            httpStatus: response.status,
          });
        }
        continue;
      }
      break;
    }
  } catch (err: any) {
    return fail(
      "NETWORK_ERROR",
      err?.name === "TimeoutError"
        ? `Quá thời gian kết nối (${timeoutMs}ms).`
        : `Lỗi mạng khi tải URL: ${err?.message || "network error"}`,
      { finalUrl, domain: initialDomain }
    );
  }

  if (!response) {
    return fail("NETWORK_ERROR", "Không nhận được phản hồi từ máy chủ đích.", {
      finalUrl,
      domain: initialDomain,
    });
  }

  const finalParsed = new URL(finalUrl);
  const finalDomain = finalParsed.hostname.replace(/^www\./, "");

  if (response.status === 401 || response.status === 403 || response.status === 429) {
    return fail(
      "BLOCKED_OR_PAYWALL",
      `Nguồn tài liệu chặn truy cập tự động hoặc yêu cầu quyền truy cập (HTTP ${response.status}).`,
      { finalUrl, domain: finalDomain, httpStatus: response.status }
    );
  }

  if (response.status >= 400) {
    return fail("BROKEN_LINK", `Liên kết trả về lỗi HTTP ${response.status}.`, {
      finalUrl,
      domain: finalDomain,
      httpStatus: response.status,
    });
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (contentType && !contentType.includes("html") && !contentType.includes("xml") && !contentType.includes("text")) {
    return fail(
      "NON_HTML_TARGET",
      `Content-Type "${contentType}" không phải trang HTML văn bản học tập.`,
      { finalUrl, domain: finalDomain, httpStatus: response.status }
    );
  }

  // Stage 3: Content Extraction
  stagesExecuted.push("Content Extraction");
  const html = await readResponseTextBounded(response, maxBytes);
  const meta = extractHtmlMetadata(html, finalUrl);
  const resolvedCanonical = meta.canonicalUrl || finalUrl;
  const extracted = extractCleanStructuredLines(html);
  const usefulText = extracted.usefulText;

  // Stage 4: Content Validation
  stagesExecuted.push("Content Validation");
  const validationHaystack = normalizeAsciiKey(`${meta.pageTitle || ""} ${usefulText}`);

  if (BLOCKED_OR_PAYWALL_PATTERNS.some((pat) => validationHaystack.includes(pat))) {
    return fail(
      "BLOCKED_OR_PAYWALL",
      "Trang đích hiển thị màn hình Cloudflare/Captcha/Paywall thay vì nội dung học tập.",
      {
        finalUrl,
        canonicalUrl: resolvedCanonical,
        domain: finalDomain,
        httpStatus: response.status,
        pageTitle: meta.pageTitle,
        description: meta.description,
      },
      usefulText.length
    );
  }

  if (SOFT_404_PATTERNS.some((pat) => validationHaystack.includes(pat))) {
    return fail(
      "BROKEN_LINK",
      "Trang đích trả về nội dung báo lỗi 404 / không tìm thấy bài viết.",
      {
        finalUrl,
        canonicalUrl: resolvedCanonical,
        domain: finalDomain,
        httpStatus: response.status,
        pageTitle: meta.pageTitle,
        description: meta.description,
      },
      usefulText.length
    );
  }

  const cleanTitle = cleanPageTitle(meta.pageTitle, finalDomain);
  const usefulWithoutTitle = normalizeSearchText(usefulText)
    .replace(normalizeSearchText(cleanTitle), "")
    .trim();

  if (usefulText.length < MIN_USEFUL_EXTRACTED_CHARS || usefulWithoutTitle.length < 120) {
    return fail(
      "TITLE_ONLY_EXTRACTION",
      `Nội dung trích xuất chỉ chứa tiêu đề hoặc quá ngắn (${usefulText.length}/${MIN_USEFUL_EXTRACTED_CHARS} ký tự), không đủ dữ liệu để cấu trúc đơn vị kiến thức.`,
      {
        finalUrl,
        canonicalUrl: resolvedCanonical,
        domain: finalDomain,
        httpStatus: response.status,
        pageTitle: meta.pageTitle,
        description: meta.description,
      },
      usefulText.length
    );
  }

  if (OFF_TOPIC_SPAM_PATTERNS.some((pat) => validationHaystack.includes(pat))) {
    return fail(
      "OFF_TOPIC_CONTENT",
      "Nội dung trang không phải tài liệu giáo dục hợp lệ (chứa dấu hiệu trang thương mại/quảng cáo ngoài chủ đề).",
      {
        finalUrl,
        canonicalUrl: resolvedCanonical,
        domain: finalDomain,
        httpStatus: response.status,
        pageTitle: meta.pageTitle,
        description: meta.description,
      },
      usefulText.length
    );
  }

  const targetSubject = canonicalizeSubject(input.subject);
  if (targetSubject) {
    const allowedTokens = SUBJECT_KEYWORDS[targetSubject] || [normalizeAsciiKey(targetSubject)];
    const hasSubjectMatch = allowedTokens.some((tok) => validationHaystack.includes(tok));
    const hasEduSignal = EDUCATIONAL_INDICATORS.some((tok) => validationHaystack.includes(tok));
    const collidingSubject = Object.entries(SUBJECT_KEYWORDS).find(
      ([subj, toks]) => subj !== targetSubject && toks.some((t) => t.length >= 5 && validationHaystack.includes(t))
    );
    if (!hasSubjectMatch && (collidingSubject || !hasEduSignal)) {
      return fail(
        "OFF_TOPIC_CONTENT",
        `Nội dung trang không khớp với môn học mục tiêu (${targetSubject}).`,
        {
          finalUrl,
          canonicalUrl: resolvedCanonical,
          domain: finalDomain,
          httpStatus: response.status,
          pageTitle: meta.pageTitle,
          description: meta.description,
        },
        usefulText.length
      );
    }
  } else {
    const eduHits = EDUCATIONAL_INDICATORS.filter((tok) => validationHaystack.includes(tok)).length;
    const anySubjectHits = Object.values(SUBJECT_KEYWORDS)
      .flat()
      .filter((tok) => validationHaystack.includes(tok)).length;
    if (eduHits === 0 && anySubjectHits === 0) {
      return fail(
        "OFF_TOPIC_CONTENT",
        "Nội dung trang không chứa từ khóa học thuật hoặc bài học thuộc chương trình phổ thông.",
        {
          finalUrl,
          canonicalUrl: resolvedCanonical,
          domain: finalDomain,
          httpStatus: response.status,
          pageTitle: meta.pageTitle,
          description: meta.description,
        },
        usefulText.length
      );
    }
  }

  // Stage 5: Knowledge Structuring (copyright-safe synthesis + SHA-256 hash)
  stagesExecuted.push("Knowledge Structuring");
  const detectedSubject = detectSubjectFromText(
    `${cleanTitle} ${usefulText}`,
    input.subject
  );
  const structured = synthesizeKnowledgeStructure({
    title: cleanTitle,
    description: meta.description,
    headings: extracted.headings,
    lines: extracted.lines,
    subject: detectedSubject,
  });

  const canonicalKey = normalizeCanonicalKey(resolvedCanonical);
  const contentHash = crypto
    .createHash("sha256")
    .update(normalizeSearchText(usefulText))
    .digest("hex");

  // Stage 6: Storage & Deduplication
  stagesExecuted.push("Storage");
  const existingDuplicate =
    dedupByCanonicalUrl.get(canonicalKey) ?? dedupByContentHash.get(contentHash) ?? null;

  const verificationResult: UrlVerificationResult = {
    status: "LINK_VERIFIED",
    contentMode: "EXTERNAL_REFERENCE",
    originalUrl: trimmedUrl,
    finalUrl,
    canonicalUrl: resolvedCanonical,
    domain: finalDomain,
    httpStatus: response.status,
    pageTitle: meta.pageTitle,
    description: meta.description,
    redirectChain,
    errorCode: null,
    reasons: [],
    checkedAt,
  };

  if (existingDuplicate) {
    return {
      ok: true,
      status: "DUPLICATE_SKIPPED",
      stagesExecuted,
      rejectionCode: null,
      rejectionReason: null,
      isDuplicate: true,
      duplicateOfId: existingDuplicate.id,
      verification: verificationResult,
      extractedTextLength: usefulText.length,
      contentHash,
      knowledgeUnit: existingDuplicate,
    };
  }

  const grade = input.grade ?? 10;
  const knowledgeUnit: DemoKnowledgeUnitRecord = {
    id: `ku-ext-${contentHash.slice(0, 12)}`,
    curriculumId: `curr-ext-${normalizeAsciiKey(detectedSubject).replace(/\s+/g, "-")}-${grade}`,
    subject: detectedSubject,
    grade,
    chapterNodeId: `ch-ext-${grade}`,
    chapterTitle: "Học liệu tổng hợp từ nguồn ngoài đã xác minh",
    lessonId: input.lessonId || `ext-${contentHash.slice(0, 10)}`,
    lessonCode: `EXT-${grade}`,
    lessonTitle: input.lessonTitle || cleanTitle,
    topicId: `topic-ext-${contentHash.slice(0, 10)}`,
    topicTitle: cleanTitle,
    title: cleanTitle,
    summary: structured.summary,
    keyConcepts: structured.keyConcepts,
    formulas: structured.formulas,
    keywords: structured.keywords,
    sourceUrl: canonicalKey,
    sourceName: input.sourceName?.trim() || finalDomain,
  };

  dedupByCanonicalUrl.set(canonicalKey, knowledgeUnit);
  dedupByContentHash.set(contentHash, knowledgeUnit);
  registerExtractedKnowledgeUnit(knowledgeUnit);

  return {
    ok: true,
    status: "VERIFIED_AND_STORED",
    stagesExecuted,
    rejectionCode: null,
    rejectionReason: null,
    isDuplicate: false,
    duplicateOfId: null,
    verification: verificationResult,
    extractedTextLength: usefulText.length,
    contentHash,
    knowledgeUnit,
  };
}
