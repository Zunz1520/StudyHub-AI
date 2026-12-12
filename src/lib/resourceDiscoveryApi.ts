import { loadStoredDemoAuthSession } from "../auth/DemoAuthAdapter";
import { APP_MODE } from "../config/appMode";
import { supabase } from "./supabase";

export type DiscoveredResourceKind =
  | "lý thuyết"
  | "giải SGK"
  | "bài tập"
  | "trắc nghiệm"
  | "video"
  | "tổng hợp";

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
  dbResourceType: "textbook_solution" | "video_lecture" | "practice_quiz" | "reference_article";
  httpStatus: number;
  matchedTextbookSeries: boolean;
  matchedPreferredSource: boolean;
  snippet: string | null;
  discoveredAt: string;
  verifiedAt: string;
}

export interface ResourceDiscoveryRequest {
  subject: string;
  grade: number;
  textbookSeries?: string | null;
  chapter?: string | null;
  lessonTitle: string;
  topic?: string | null;
  lessonId?: string | null;
  forceRefresh?: boolean;
}

export interface ResourceDiscoveryResponse {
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

const clientDiscoveryCache = new Map<string, ResourceDiscoveryResponse>();

function buildClientCacheKey(input: ResourceDiscoveryRequest): string {
  return [
    input.subject.trim().toLowerCase(),
    String(input.grade),
    (input.textbookSeries || "").trim().toLowerCase(),
    (input.chapter || "").trim().toLowerCase(),
    input.lessonTitle.trim().toLowerCase(),
    (input.topic || "").trim().toLowerCase(),
  ].join("|");
}

async function resolveClientAuthToken(): Promise<string | null> {
  const demoSession = loadStoredDemoAuthSession();
  if (demoSession?.accessToken) {
    return demoSession.accessToken;
  }
  if (APP_MODE === "production" && supabase) {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    return session?.access_token ?? null;
  }
  return null;
}

export async function discoverLessonResources(
  input: ResourceDiscoveryRequest,
  signal?: AbortSignal
): Promise<ResourceDiscoveryResponse> {
  const cacheKey = buildClientCacheKey(input);
  if (!input.forceRefresh) {
    const cached = clientDiscoveryCache.get(cacheKey);
    if (cached && cached.status === "found" && cached.resources.length > 0) {
      return { ...cached, fromCache: true };
    }
  }

  const token = await resolveClientAuthToken();
  const res = await fetch("/api/learning-resources/discover", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(input),
    signal,
  });

  const body = await res.json().catch(() => null);
  if (res.ok && body?.success && body?.data) {
    const data = body.data as ResourceDiscoveryResponse;
    if (data.status === "found" && data.resources.length > 0) {
      clientDiscoveryCache.set(cacheKey, data);
    }
    return data;
  }

  const message =
    body?.error?.message ||
    body?.data?.message ||
    `Không thể tìm tài liệu cho bài học này (HTTP ${res.status}).`;

  const err = new Error(message) as Error & { code?: string; status?: number };
  err.code = body?.error?.code;
  err.status = res.status;
  throw err;
}
