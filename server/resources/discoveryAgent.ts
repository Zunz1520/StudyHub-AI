import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Type, type GoogleGenAI } from "@google/genai";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ResourceType } from "../../src/types/diagnosis";
import {
  callGeminiWithRetry,
  GeminiServiceError,
  getGeminiClient,
  mapGeminiError,
} from "../ai/geminiService";
import { STUDYHUB_AI_MODEL } from "../ai/studyhubAi";
import { canonicalizeSubject, normalizeAsciiKey } from "../learning/subjectTaxonomy";
import { normalizeCanonicalKey } from "./extractionPipeline";
import {
  assertSafeUrlForFetch,
  readResponseTextBounded,
  verifyExternalUrl,
  type UrlVerificationContext,
  type UrlVerificationResult,
} from "./urlVerifier";

export type DiscoveredResourceKind =
  | "lý thuyết"
  | "giải SGK"
  | "bài tập"
  | "trắc nghiệm"
  | "video"
  | "tổng hợp";

export interface ResourceDiscoveryInput {
  subject: string;
  grade: number;
  textbookSeries?: string | null;
  chapter?: string | null;
  lessonTitle: string;
  topic?: string | null;
  lessonId?: string | null;
  forceRefresh?: boolean;
}

export interface DiscoveredResourceItem {
  id: string;
  title: string;
  sourceName: string;
  domain: string;
  url: string;
  canonicalUrl: string;
  subject: string;
  grade: number;
  textbookSeries: string | null;
  chapter: string | null;
  lessonTitle: string;
  resourceType: DiscoveredResourceKind;
  dbResourceType: ResourceType;
  httpStatus: number;
  matchedTextbookSeries: boolean;
  matchedPreferredSource: boolean;
  snippet: string | null;
  discoveredAt: string;
  verifiedAt: string;
}

export interface ResourceDiscoveryResult {
  status: "found" | "not_found" | "error";
  fromCache: boolean;
  querySummary: {
    subject: string;
    grade: number;
    textbookSeries: string | null;
    chapter: string | null;
    lessonTitle: string;
    topic: string | null;
  };
  plannedQueries: string[];
  resources: DiscoveredResourceItem[];
  rejectedCount: number;
  message: string;
  errorCode?: string;
}

export interface ResourceDiscoveryDependencies {
  aiClient?: GoogleGenAI;
  fetcher?: UrlVerificationContext["fetcher"];
  dnsLookup?: UrlVerificationContext["dnsLookup"];
  supabaseClient?: SupabaseClient | null;
  skipCache?: boolean;
  now?: () => Date;
}

interface CacheEntry {
  expiresAt: number;
  result: ResourceDiscoveryResult;
}

interface CandidateUrlInfo {
  url: string;
  groundedTitle?: string;
  fromQuery?: string;
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const CACHE_FILE_PATH = path.join(os.tmpdir(), "studyhub-resource-discovery-cache.json");
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREFERRED_DOMAINS = ["loigiaihay.com", "vietjack.com"];

const memoryCache = new Map<string, CacheEntry>();
let diskCacheLoaded = false;

function loadDiskCacheOnce(): void {
  if (diskCacheLoaded) return;
  diskCacheLoaded = true;
  try {
    if (!fs.existsSync(CACHE_FILE_PATH)) return;
    const raw = fs.readFileSync(CACHE_FILE_PATH, "utf8");
    const parsed = JSON.parse(raw) as Record<string, CacheEntry>;
    if (!parsed || typeof parsed !== "object") return;
    const now = Date.now();
    for (const [k, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry.expiresAt === "number" &&
        entry.expiresAt > now &&
        entry.result &&
        Array.isArray(entry.result.resources)
      ) {
        memoryCache.set(k, entry);
      }
    }
  } catch {
    // Non-fatal cache read error
  }
}

function persistDiskCache(): void {
  try {
    const now = Date.now();
    const obj: Record<string, CacheEntry> = {};
    for (const [k, entry] of memoryCache.entries()) {
      if (entry.expiresAt > now) {
        obj[k] = entry;
      }
    }
    fs.writeFileSync(CACHE_FILE_PATH, JSON.stringify(obj), "utf8");
  } catch {
    // Non-fatal cache write error
  }
}

export function clearResourceDiscoveryCacheForTest(): void {
  memoryCache.clear();
  diskCacheLoaded = true;
  try {
    if (fs.existsSync(CACHE_FILE_PATH)) {
      fs.unlinkSync(CACHE_FILE_PATH);
    }
  } catch {
    // ignore
  }
}

function buildDiscoveryCacheKey(input: ResourceDiscoveryInput): string {
  const canonSubject = canonicalizeSubject(input.subject) || normalizeAsciiKey(input.subject);
  const parts = [
    canonSubject,
    String(input.grade),
    normalizeAsciiKey(input.textbookSeries || ""),
    normalizeAsciiKey(input.chapter || ""),
    normalizeAsciiKey(input.lessonTitle),
    normalizeAsciiKey(input.topic || ""),
  ];
  return crypto.createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 32);
}

function getTextbookAliases(textbookSeries?: string | null): {
  targetTokens: string[];
  conflictingGroups: Array<{ label: string; tokens: string[] }>;
} {
  const norm = normalizeAsciiKey(textbookSeries || "");
  const kntt = ["ket noi tri thuc", "ket-noi-tri-thuc", "kntt", "ket noi"];
  const ctst = ["chan troi sang tao", "chan-troi-sang-tao", "ctst", "chan troi"];
  const cd = ["canh dieu", "canh-dieu"];

  if (!norm) {
    return { targetTokens: [], conflictingGroups: [] };
  }
  if (norm.includes("ket noi") || norm.includes("kntt")) {
    return {
      targetTokens: kntt,
      conflictingGroups: [
        { label: "Chân trời sáng tạo", tokens: ctst },
        { label: "Cánh diều", tokens: cd },
      ],
    };
  }
  if (norm.includes("chan troi") || norm.includes("ctst")) {
    return {
      targetTokens: ctst,
      conflictingGroups: [
        { label: "Kết nối tri thức", tokens: kntt },
        { label: "Cánh diều", tokens: cd },
      ],
    };
  }
  if (norm.includes("canh dieu")) {
    return {
      targetTokens: cd,
      conflictingGroups: [
        { label: "Kết nối tri thức", tokens: kntt },
        { label: "Chân trời sáng tạo", tokens: ctst },
      ],
    };
  }
  return {
    targetTokens: [norm],
    conflictingGroups: [],
  };
}

function extractLessonNumber(lessonTitle: string): number | null {
  const norm = normalizeAsciiKey(lessonTitle);
  const match = norm.match(/\b(?:bai|unit|chuong|lesson)\s*(\d{1,2})\b/);
  if (match?.[1]) {
    const num = Number(match[1]);
    return Number.isInteger(num) ? num : null;
  }
  return null;
}

function extractExplicitLessonNumbers(text: string): number[] {
  const norm = normalizeAsciiKey(text);
  const nums: number[] = [];
  const regex = /\b(?:bai|unit|lesson)[- ](\d{1,2})\b/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(norm)) !== null) {
    const num = Number(match[1]);
    if (Number.isInteger(num) && !nums.includes(num)) {
      nums.push(num);
    }
  }
  return nums;
}

function extractExplicitGrades(text: string): number[] {
  const norm = normalizeAsciiKey(text);
  const grades: number[] = [];
  const regex = /\b(?:lop|toan|vat li|vat ly|hoa hoc|hoa|sinh hoc|sinh|tin hoc|tin|tieng anh)[- ](\d{1,2})\b/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(norm)) !== null) {
    const g = Number(match[1]);
    if (Number.isInteger(g) && g >= 6 && g <= 12 && !grades.includes(g)) {
      grades.push(g);
    }
  }
  return grades;
}

function detectSourceName(domain: string): string {
  const lower = domain.toLowerCase();
  if (lower.includes("loigiaihay.com")) return "Loigiaihay";
  if (lower.includes("vietjack.com")) return "VietJack";
  if (lower.includes("hoc247.net")) return "Hoc247";
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return "YouTube";
  return domain.replace(/^www\./, "");
}

function isPreferredSourceDomain(domain: string): boolean {
  const lower = domain.toLowerCase();
  return PREFERRED_DOMAINS.some((d) => lower === d || lower.endsWith(`.${d}`));
}

export function classifyDiscoveredResourceType(
  title: string,
  url: string,
  description?: string | null
): { resourceType: DiscoveredResourceKind; dbResourceType: ResourceType } {
  const hay = normalizeAsciiKey([title, url, description || ""].join(" "));

  if (hay.includes("youtube.com") || hay.includes("youtu.be") || hay.includes("video bai giang")) {
    return { resourceType: "video", dbResourceType: "video_lecture" };
  }
  if (hay.includes("trac nghiem") || hay.includes("quiz") || hay.includes("bo cau hoi")) {
    return { resourceType: "trắc nghiệm", dbResourceType: "practice_quiz" };
  }
  if (
    (hay.includes("ly thuyet") || hay.includes("tom tat kien thuc") || hay.includes("kien thuc trong tam")) &&
    !hay.includes("giai sgk") &&
    !hay.includes("giai bai tap")
  ) {
    return { resourceType: "lý thuyết", dbResourceType: "reference_article" };
  }
  if (
    hay.includes("giai sgk") ||
    hay.includes("giai bai tap") ||
    hay.includes("giai toan") ||
    hay.includes("giai vat") ||
    hay.includes("giai hoa") ||
    hay.includes("giai sinh") ||
    hay.includes("giai tin") ||
    hay.includes("giai tieng anh") ||
    hay.includes("soan") ||
    hay.includes("sgk")
  ) {
    return { resourceType: "giải SGK", dbResourceType: "textbook_solution" };
  }
  if (hay.includes("bai tap") || hay.includes("chuyen de") || hay.includes("dang bai")) {
    return { resourceType: "bài tập", dbResourceType: "practice_quiz" };
  }
  if (hay.includes("ly thuyet")) {
    return { resourceType: "lý thuyết", dbResourceType: "reference_article" };
  }
  return { resourceType: "tổng hợp", dbResourceType: "reference_article" };
}

function isSpecificHubOrIndexUrl(finalUrl: string): boolean {
  try {
    const parsed = new URL(finalUrl);
    const pathLower = parsed.pathname.toLowerCase();
    const hostLower = parsed.hostname.toLowerCase();

    if (hostLower.includes("vietjack.com")) {
      if (
        /\/index\.jsp$/i.test(pathLower) ||
        /^\/[a-z0-9-]+-ket-noi-tri-thuc\.jsp$/i.test(pathLower) ||
        /^\/giai-[a-z0-9-]+\.jsp$/i.test(pathLower)
      ) {
        return true;
      }
    }

    if (hostLower.includes("loigiaihay.com")) {
      if (
        /^\/[a-z0-9-]+-c\d+\.html$/i.test(pathLower) &&
        !/(bai-\d+|unit-\d+|menh-de|tap-hop)/i.test(pathLower)
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

export function evaluateCandidateMatch(
  input: ResourceDiscoveryInput,
  verification: UrlVerificationResult
): { accepted: boolean; matchedTextbookSeries: boolean; score: number; reason?: string } {
  if (verification.status !== "LINK_VERIFIED") {
    return {
      accepted: false,
      matchedTextbookSeries: false,
      score: 0,
      reason: verification.reasons[0] || verification.errorCode || "LINK_NOT_VERIFIED",
    };
  }

  const finalUrl = verification.canonicalUrl || verification.finalUrl;
  if (isSpecificHubOrIndexUrl(finalUrl)) {
    return {
      accepted: false,
      matchedTextbookSeries: false,
      score: 0,
      reason: "HUB_INDEX_URL",
    };
  }

  const pageTitle = verification.pageTitle || "";
  const haystack = normalizeAsciiKey(
    [pageTitle, verification.description || "", finalUrl].join(" ")
  );

  // 1. Grade match check
  const explicitGrades = extractExplicitGrades(
    `${pageTitle} ${finalUrl}`
  );
  if (explicitGrades.length > 0 && !explicitGrades.includes(input.grade)) {
    return {
      accepted: false,
      matchedTextbookSeries: false,
      score: 0,
      reason: `GRADE_MISMATCH (found ${explicitGrades.join(",")}, expected ${input.grade})`,
    };
  }

  // 2. Textbook series match check
  const { targetTokens, conflictingGroups } = getTextbookAliases(input.textbookSeries);
  const matchedTextbookSeries =
    targetTokens.length > 0 && targetTokens.some((tok) => haystack.includes(tok));
  const conflictsOtherTextbook = conflictingGroups.some((grp) =>
    grp.tokens.some((tok) => haystack.includes(tok))
  );

  if (conflictsOtherTextbook && !matchedTextbookSeries) {
    return {
      accepted: false,
      matchedTextbookSeries: false,
      score: 0,
      reason: "TEXTBOOK_SERIES_MISMATCH",
    };
  }

  // 3. Lesson number check (if lesson number is specified, reject clearly different lesson number)
  const targetLessonNum = extractLessonNumber(input.lessonTitle);
  const candidateLessonNums = extractExplicitLessonNumbers(`${pageTitle} ${finalUrl}`);
  if (
    targetLessonNum !== null &&
    candidateLessonNums.length > 0 &&
    !candidateLessonNums.includes(targetLessonNum)
  ) {
    return {
      accepted: false,
      matchedTextbookSeries,
      score: 0,
      reason: `LESSON_NUMBER_MISMATCH (found ${candidateLessonNums.join(",")}, expected ${targetLessonNum})`,
    };
  }

  // 4. Score ranking: Loigiaihay & VietJack priority + textbook + lesson keywords
  let score = 0;
  if (isPreferredSourceDomain(verification.domain)) score += 100;
  if (matchedTextbookSeries) score += 50;
  if (explicitGrades.includes(input.grade)) score += 20;
  if (targetLessonNum !== null && candidateLessonNums.includes(targetLessonNum)) score += 25;

  const lessonKeywords = normalizeAsciiKey(input.lessonTitle)
    .split(" ")
    .filter(
      (w) =>
        w.length >= 3 &&
        !["bai", "chuong", "unit", "lesson", "lop", "mon", "voi", "cua", "cac"].includes(w)
    );
  const keywordHits = lessonKeywords.filter((kw) => haystack.includes(kw)).length;
  score += Math.min(30, keywordHits * 10);

  if (input.topic) {
    const topicKeywords = normalizeAsciiKey(input.topic)
      .split(" ")
      .filter((w) => w.length >= 3);
    score += topicKeywords.filter((kw) => haystack.includes(kw)).length * 8;
  }

  return {
    accepted: true,
    matchedTextbookSeries,
    score,
  };
}

const QUERY_PLANNER_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    normalizedSubject: { type: Type.STRING },
    shortTextbook: { type: Type.STRING },
    queries: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: ["normalizedSubject", "queries"],
};

export async function planDiscoveryQueriesWithGemini(
  ai: GoogleGenAI,
  input: ResourceDiscoveryInput
): Promise<string[]> {
  const subjectCanon = canonicalizeSubject(input.subject) || input.subject.trim();
  const textbook = (input.textbookSeries || "").trim();
  const chapter = (input.chapter || "").trim();
  const lessonTitle = input.lessonTitle.trim();
  const topic = (input.topic || "").trim();

  const prompt = [
    "Bạn là trợ lý lập kế hoạch truy vấn tìm kiếm học liệu phổ thông Việt Nam (GDPT 2018).",
    "Hãy phân tích thông tin bài học sau và tạo 3 đến 4 truy vấn tìm kiếm chính xác bằng tiếng Việt, ưu tiên tìm bài học tương ứng trên loigiaihay.com và vietjack.com.",
    `Môn học: ${subjectCanon}`,
    `Lớp: ${input.grade}`,
    textbook ? `Bộ sách: ${textbook}` : "",
    chapter ? `Chương: ${chapter}` : "",
    `Tên bài học: ${lessonTitle}`,
    topic ? `Chủ đề cần tìm: ${topic}` : "",
    "Yêu cầu:",
    "- Truy vấn 1 bắt buộc có `site:loigiaihay.com` và tên bài học, lớp, bộ sách.",
    "- Truy vấn 2 bắt buộc có `site:vietjack.com` và tên bài học, lớp, bộ sách.",
    "- Truy vấn 3 tìm lý thuyết / giải bài tập / trắc nghiệm trên loigiaihay.com hoặc vietjack.com.",
    "- Không bịa URL, chỉ sinh từ khóa tìm kiếm.",
  ]
    .filter(Boolean)
    .join("\n");

  const response = await callGeminiWithRetry(
    () =>
      ai.models.generateContent({
        model: STUDYHUB_AI_MODEL,
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        config: {
          responseMimeType: "application/json",
          responseSchema: QUERY_PLANNER_SCHEMA,
        },
      }),
    { timeoutMs: 20_000, maxRetries: 1 }
  );

  const parsedQueries: string[] = [];
  try {
    const rawText = response?.text?.trim() || "";
    if (rawText) {
      const parsed = JSON.parse(rawText) as { queries?: unknown };
      if (Array.isArray(parsed?.queries)) {
        for (const q of parsed.queries) {
          if (typeof q === "string" && q.trim().length > 3) {
            parsedQueries.push(q.trim());
          }
        }
      }
    }
  } catch {
    // Fall back to deterministic domain queries constructed from Gemini input context
  }

  const baseTerms = [subjectCanon, `Lớp ${input.grade}`, textbook, lessonTitle, topic]
    .filter(Boolean)
    .join(" ");

  const hasLoigiaihay = parsedQueries.some((q) => q.toLowerCase().includes("loigiaihay.com"));
  const hasVietjack = parsedQueries.some((q) => q.toLowerCase().includes("vietjack.com"));

  if (!hasLoigiaihay) {
    parsedQueries.unshift(`site:loigiaihay.com ${baseTerms}`);
  }
  if (!hasVietjack) {
    parsedQueries.splice(1, 0, `site:vietjack.com ${baseTerms}`);
  }

  return parsedQueries.slice(0, 4);
}

function extractGroundingCandidates(response: any, query: string): CandidateUrlInfo[] {
  const candidates: CandidateUrlInfo[] = [];
  const groundingChunks = response?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(groundingChunks)) return candidates;

  for (const chunk of groundingChunks) {
    const uri = typeof chunk?.web?.uri === "string" ? chunk.web.uri.trim() : "";
    const title = typeof chunk?.web?.title === "string" ? chunk.web.title.trim() : undefined;
    if (uri && (uri.startsWith("http://") || uri.startsWith("https://"))) {
      candidates.push({
        url: uri,
        groundedTitle: title,
        fromQuery: query,
      });
    }
  }
  return candidates;
}

async function discoverLessonLinksFromHubPage(
  hubUrl: string,
  input: ResourceDiscoveryInput,
  deps: ResourceDiscoveryDependencies
): Promise<CandidateUrlInfo[]> {
  const fetcher = deps.fetcher ?? ((url: string, init: RequestInit) => fetch(url, init));
  const discovered: CandidateUrlInfo[] = [];
  try {
    const safety = await assertSafeUrlForFetch(hubUrl, deps.dnsLookup);
    if ("errorCode" in safety) return discovered;
    const hostLower = safety.parsed.hostname.toLowerCase();
    if (!isPreferredSourceDomain(hostLower)) return discovered;

    const res = await fetcher(safety.parsed.toString(), {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(7_000),
      headers: {
        "User-Agent": "StudyHub-ResourceDiscovery/1.0 (+metadata-only)",
        Accept: "text/html,application/xhtml+xml",
      },
    });
    if (res.status < 200 || res.status >= 400) return discovered;
    const html = await readResponseTextBounded(res, 600_000);

    const targetLessonNum = extractLessonNumber(input.lessonTitle);
    const lessonKeywords = normalizeAsciiKey(input.lessonTitle)
      .split(" ")
      .filter((w) => w.length >= 3 && !["bai", "chuong", "unit", "lesson"].includes(w));

    const anchorRegex = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
    let match: RegExpExecArray | null;
    while ((match = anchorRegex.exec(html)) !== null) {
      const hrefRaw = match[1]?.trim();
      const anchorText = (match[2] || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (!hrefRaw || hrefRaw.startsWith("#") || hrefRaw.startsWith("javascript:")) continue;

      let resolved: URL;
      try {
        resolved = new URL(hrefRaw, safety.parsed.toString());
      } catch {
        continue;
      }
      if (resolved.hostname.replace(/^www\./, "") !== safety.parsed.hostname.replace(/^www\./, "")) {
        continue;
      }
      if (isSpecificHubOrIndexUrl(resolved.toString())) continue;

      const combined = normalizeAsciiKey(`${resolved.pathname} ${anchorText}`);
      const nums = extractExplicitLessonNumbers(combined);
      const lessonNumMatches =
        targetLessonNum !== null && nums.includes(targetLessonNum);
      const keywordMatches =
        lessonKeywords.length > 0 && lessonKeywords.some((kw) => combined.includes(kw));

      if (lessonNumMatches || keywordMatches) {
        discovered.push({
          url: resolved.toString(),
          groundedTitle: anchorText || undefined,
          fromQuery: `hub:${hubUrl}`,
        });
        if (discovered.length >= 6) break;
      }
    }
  } catch {
    // Non-fatal hub crawl error
  }
  return discovered;
}

async function runGroundedSearchQueries(
  ai: GoogleGenAI,
  queries: string[],
  input: ResourceDiscoveryInput
): Promise<CandidateUrlInfo[]> {
  const subjectCanon = canonicalizeSubject(input.subject) || input.subject;
  const searchTasks = queries.slice(0, 3).map(async (query) => {
    const searchPrompt = [
      `Tìm các trang bài học thật trên internet cho truy vấn: ${query}`,
      `Bối cảnh: ${subjectCanon} Lớp ${input.grade}${input.textbookSeries ? `, bộ sách ${input.textbookSeries}` : ""}${input.chapter ? `, ${input.chapter}` : ""}, ${input.lessonTitle}.`,
      "Hãy tìm các trang bài học cụ thể (lý thuyết, giải SGK, bài tập, trắc nghiệm) trên loigiaihay.com và vietjack.com.",
    ].join("\n");

    const response = await callGeminiWithRetry(
      () =>
        ai.models.generateContent({
          model: STUDYHUB_AI_MODEL,
          contents: [{ role: "user", parts: [{ text: searchPrompt }] }],
          config: {
            tools: [{ googleSearch: {} }],
          },
        }),
      { timeoutMs: 30_000, maxRetries: 1 }
    );

    return extractGroundingCandidates(response, query);
  });

  const settled = await Promise.allSettled(searchTasks);
  const allCandidates: CandidateUrlInfo[] = [];
  let firstError: unknown = null;
  let anySucceeded = false;

  for (const outcome of settled) {
    if (outcome.status === "fulfilled") {
      anySucceeded = true;
      allCandidates.push(...outcome.value);
    } else if (!firstError) {
      firstError = outcome.reason;
    }
  }

  if (!anySucceeded && firstError) {
    throw firstError;
  }

  return allCandidates;
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  }

  const runners = Array.from({ length: Math.min(limit, items.length) }, () => next());
  await Promise.all(runners);
  return results;
}

async function loadFromSupabaseIfAvailable(
  supabase: SupabaseClient | null | undefined,
  input: ResourceDiscoveryInput
): Promise<DiscoveredResourceItem[]> {
  if (!supabase || !input.lessonId || !UUID_REGEX.test(input.lessonId)) {
    return [];
  }
  try {
    const { data, error } = await supabase
      .from("learning_resources")
      .select(
        "id, source_name, source_url, canonical_url, fetched_page_title, verified_domain, http_status, resource_type, verification_status, pipeline_status, usage_notes, last_verified_at, created_at"
      )
      .eq("lesson_id", input.lessonId)
      .eq("verification_status", "verified")
      .limit(20);

    if (error || !Array.isArray(data)) return [];

    const items: DiscoveredResourceItem[] = [];
    for (const row of data as any[]) {
      const rawUrl = String(row.canonical_url || row.source_url || "").trim();
      if (!rawUrl || isSpecificHubOrIndexUrl(rawUrl)) continue;
      let domain = String(row.verified_domain || "");
      if (!domain) {
        try {
          domain = new URL(rawUrl).hostname.replace(/^www\./, "");
        } catch {
          continue;
        }
      }
      const title = String(row.fetched_page_title || `${row.source_name} · ${input.lessonTitle}`);
      const classified = classifyDiscoveredResourceType(title, rawUrl, row.usage_notes);
      items.push({
        id: String(row.id || crypto.createHash("sha1").update(rawUrl).digest("hex").slice(0, 16)),
        title,
        sourceName: String(row.source_name || detectSourceName(domain)),
        domain,
        url: rawUrl,
        canonicalUrl: normalizeCanonicalKey(rawUrl),
        subject: canonicalizeSubject(input.subject) || input.subject,
        grade: input.grade,
        textbookSeries: input.textbookSeries ?? null,
        chapter: input.chapter ?? null,
        lessonTitle: input.lessonTitle,
        resourceType: classified.resourceType,
        dbResourceType: classified.dbResourceType,
        httpStatus: typeof row.http_status === "number" ? row.http_status : 200,
        matchedTextbookSeries: true,
        matchedPreferredSource: isPreferredSourceDomain(domain),
        snippet: typeof row.usage_notes === "string" ? row.usage_notes : null,
        discoveredAt: String(row.created_at || new Date().toISOString()),
        verifiedAt: String(row.last_verified_at || row.created_at || new Date().toISOString()),
      });
    }
    return items;
  } catch {
    return [];
  }
}

async function persistMetadataToSupabaseBestEffort(
  supabase: SupabaseClient | null | undefined,
  input: ResourceDiscoveryInput,
  items: DiscoveredResourceItem[]
): Promise<void> {
  if (!supabase || !input.lessonId || !UUID_REGEX.test(input.lessonId) || items.length === 0) {
    return;
  }
  try {
    const { data: existing } = await supabase
      .from("learning_resources")
      .select("source_url, canonical_url")
      .eq("lesson_id", input.lessonId);

    const existingKeys = new Set<string>();
    for (const row of (existing || []) as Array<{ source_url?: string; canonical_url?: string }>) {
      if (row.canonical_url) existingKeys.add(normalizeCanonicalKey(row.canonical_url));
      if (row.source_url) existingKeys.add(normalizeCanonicalKey(row.source_url));
    }

    const toInsert = items
      .filter((item) => !existingKeys.has(item.canonicalUrl))
      .map((item) => ({
        lesson_id: input.lessonId,
        source_name: item.sourceName,
        source_url: item.url,
        resource_type: item.dbResourceType,
        verification_status: "verified",
        usage_notes: item.snippet || `Tài liệu ${item.resourceType} cho ${item.lessonTitle}.`,
        content_mode: "EXTERNAL_REFERENCE",
        pipeline_status: "LINK_VERIFIED",
        canonical_url: item.url,
        fetched_page_title: item.title,
        verified_domain: item.domain,
        http_status: item.httpStatus,
        last_verified_at: item.verifiedAt,
        last_checked_at: item.verifiedAt,
      }));

    if (toInsert.length > 0) {
      await supabase.from("learning_resources").insert(toInsert);
    }
  } catch {
    // Non-fatal: student RLS will disallow direct inserts; cache still retains discovered metadata.
  }
}

export async function discoverLessonResources(
  rawInput: ResourceDiscoveryInput,
  deps: ResourceDiscoveryDependencies = {}
): Promise<ResourceDiscoveryResult> {
  loadDiskCacheOnce();
  const nowFn = deps.now ?? (() => new Date());
  const subjectCanon = canonicalizeSubject(rawInput.subject) || rawInput.subject.trim();
  const input: ResourceDiscoveryInput = {
    ...rawInput,
    subject: subjectCanon,
    textbookSeries: rawInput.textbookSeries?.trim() || null,
    chapter: rawInput.chapter?.trim() || null,
    lessonTitle: rawInput.lessonTitle.trim(),
    topic: rawInput.topic?.trim() || null,
  };

  const querySummary = {
    subject: input.subject,
    grade: input.grade,
    textbookSeries: input.textbookSeries ?? null,
    chapter: input.chapter ?? null,
    lessonTitle: input.lessonTitle,
    topic: input.topic ?? null,
  };

  const cacheKey = buildDiscoveryCacheKey(input);
  if (!deps.skipCache && !input.forceRefresh) {
    const cached = memoryCache.get(cacheKey);
    if (cached && cached.expiresAt > nowFn().getTime()) {
      return {
        ...cached.result,
        fromCache: true,
      };
    }

    const dbResources = await loadFromSupabaseIfAvailable(deps.supabaseClient, input);
    if (dbResources.length > 0) {
      const dbResult: ResourceDiscoveryResult = {
        status: "found",
        fromCache: true,
        querySummary,
        plannedQueries: [],
        resources: dbResources,
        rejectedCount: 0,
        message: `Đã tải ${dbResources.length} tài liệu tham khảo đã xác minh.`,
      };
      memoryCache.set(cacheKey, {
        expiresAt: nowFn().getTime() + CACHE_TTL_MS,
        result: dbResult,
      });
      return dbResult;
    }
  }

  let ai: GoogleGenAI;
  try {
    ai = deps.aiClient ?? getGeminiClient();
  } catch (err) {
    const mapped = err instanceof GeminiServiceError ? err : mapGeminiError(err);
    return {
      status: "error",
      fromCache: false,
      querySummary,
      plannedQueries: [],
      resources: [],
      rejectedCount: 0,
      errorCode: mapped.code,
      message: mapped.message,
    };
  }

  let plannedQueries: string[] = [];
  let rawCandidates: CandidateUrlInfo[] = [];

  try {
    plannedQueries = await planDiscoveryQueriesWithGemini(ai, input);
    rawCandidates = await runGroundedSearchQueries(ai, plannedQueries, input);
  } catch (err) {
    const mapped = err instanceof GeminiServiceError ? err : mapGeminiError(err);
    return {
      status: "error",
      fromCache: false,
      querySummary,
      plannedQueries,
      resources: [],
      rejectedCount: 0,
      errorCode: mapped.code,
      message: mapped.message,
    };
  }

  // Deduplicate candidate URLs prior to verification
  const seenCandidateUrls = new Set<string>();
  const uniqueCandidates: CandidateUrlInfo[] = [];
  for (const c of rawCandidates) {
    const key = normalizeCanonicalKey(c.url);
    if (!seenCandidateUrls.has(key)) {
      seenCandidateUrls.add(key);
      uniqueCandidates.push(c);
    }
  }

  const verifyContext: UrlVerificationContext = {
    subject: input.subject,
    grade: input.grade,
    lessonTitle: input.lessonTitle,
    fetcher: deps.fetcher,
    dnsLookup: deps.dnsLookup,
    timeoutMs: 8_000,
    maxRedirects: 5,
  };

  // Verify initial grounded URLs
  const verifications = await mapWithConcurrency(uniqueCandidates.slice(0, 18), 5, async (cand) => ({
    candidate: cand,
    verification: await verifyExternalUrl(cand.url, verifyContext),
  }));

  // If any grounded URL resolved to a preferred-domain hub/category page, inspect its live links
  const hubExpansionCandidates: CandidateUrlInfo[] = [];
  for (const item of verifications) {
    const resolvedUrl = item.verification.finalUrl;
    if (
      isPreferredSourceDomain(item.verification.domain) &&
      (item.verification.errorCode === "GENERIC_CATEGORY_HUB_URL" ||
        isSpecificHubOrIndexUrl(resolvedUrl))
    ) {
      const subLinks = await discoverLessonLinksFromHubPage(resolvedUrl, input, deps);
      for (const sl of subLinks) {
        const key = normalizeCanonicalKey(sl.url);
        if (!seenCandidateUrls.has(key)) {
          seenCandidateUrls.add(key);
          hubExpansionCandidates.push(sl);
        }
      }
    }
  }

  if (hubExpansionCandidates.length > 0) {
    const expandedVerifications = await mapWithConcurrency(
      hubExpansionCandidates.slice(0, 10),
      5,
      async (cand) => ({
        candidate: cand,
        verification: await verifyExternalUrl(cand.url, verifyContext),
      })
    );
    verifications.push(...expandedVerifications);
  }

  // Filter, score, classify, and deduplicate by final canonical URL
  const acceptedMap = new Map<
    string,
    { score: number; item: DiscoveredResourceItem }
  >();
  let rejectedCount = 0;

  for (const { candidate, verification } of verifications) {
    const evaluation = evaluateCandidateMatch(input, verification);
    if (!evaluation.accepted) {
      rejectedCount += 1;
      continue;
    }

    const finalUrl = verification.canonicalUrl || verification.finalUrl;
    const canonicalKey = normalizeCanonicalKey(finalUrl);
    if (acceptedMap.has(canonicalKey)) continue;

    const title = verification.pageTitle || candidate.groundedTitle || input.lessonTitle;
    const classified = classifyDiscoveredResourceType(
      title,
      finalUrl,
      verification.description
    );
    const nowIso = nowFn().toISOString();

    const resourceItem: DiscoveredResourceItem = {
      id: crypto.createHash("sha1").update(canonicalKey).digest("hex").slice(0, 16),
      title,
      sourceName: detectSourceName(verification.domain),
      domain: verification.domain,
      url: finalUrl,
      canonicalUrl: canonicalKey,
      subject: input.subject,
      grade: input.grade,
      textbookSeries: input.textbookSeries ?? null,
      chapter: input.chapter ?? null,
      lessonTitle: input.lessonTitle,
      resourceType: classified.resourceType,
      dbResourceType: classified.dbResourceType,
      httpStatus: verification.httpStatus ?? 200,
      matchedTextbookSeries: evaluation.matchedTextbookSeries,
      matchedPreferredSource: isPreferredSourceDomain(verification.domain),
      snippet: verification.description,
      discoveredAt: nowIso,
      verifiedAt: verification.checkedAt,
    };

    acceptedMap.set(canonicalKey, {
      score: evaluation.score,
      item: resourceItem,
    });
  }

  const sortedResources = Array.from(acceptedMap.values())
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.item);

  const result: ResourceDiscoveryResult =
    sortedResources.length > 0
      ? {
          status: "found",
          fromCache: false,
          querySummary,
          plannedQueries,
          resources: sortedResources,
          rejectedCount,
          message: `Đã tìm thấy ${sortedResources.length} tài liệu xác minh cho ${input.lessonTitle}.`,
        }
      : {
          status: "not_found",
          fromCache: false,
          querySummary,
          plannedQueries,
          resources: [],
          rejectedCount,
          message:
            "Không tìm thấy đường dẫn bài học phù hợp và còn hoạt động trên Loigiaihay hoặc VietJack cho bài học này.",
        };

  if (sortedResources.length > 0 && !deps.skipCache) {
    memoryCache.set(cacheKey, {
      expiresAt: nowFn().getTime() + CACHE_TTL_MS,
      result,
    });
    persistDiskCache();
    await persistMetadataToSupabaseBestEffort(deps.supabaseClient, input, sortedResources);
  }

  return result;
}
