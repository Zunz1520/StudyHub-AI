import { GoogleGenAI } from "@google/genai";
import { STUDYHUB_AI_MODEL } from "./studyhubAi";

export type GeminiPart =
  | { text: string }
  | { inlineData: { mimeType: string; data: string } };

export interface GeminiContentMessage {
  role: "user" | "model";
  parts: GeminiPart[];
}

export class GeminiServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.name = "GeminiServiceError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function resolveConfiguredGeminiApiKey(overrideKey?: string | null): string | null {
  const raw = overrideKey !== undefined ? overrideKey : process.env.GEMINI_API_KEY;
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (!trimmed || trimmed === "MY_GEMINI_API_KEY") {
    return null;
  }
  return trimmed;
}

export function getGeminiClient(overrideKey?: string | null): GoogleGenAI {
  const apiKey = resolveConfiguredGeminiApiKey(overrideKey);
  if (!apiKey) {
    throw new GeminiServiceError(
      503,
      "GEMINI_KEY_MISSING",
      "GEMINI_API_KEY chưa được cấu hình trên máy chủ! Vui lòng thêm khóa GEMINI_API_KEY hợp lệ trong Settings > Secrets để sử dụng AI Tutor."
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

export function mapGeminiError(err: unknown): GeminiServiceError {
  if (err instanceof GeminiServiceError) return err;

  const rawMsg = err instanceof Error ? err.message : String(err || "");
  const lower = rawMsg.toLowerCase();
  const statusFromErr =
    typeof (err as any)?.status === "number"
      ? (err as any).status
      : typeof (err as any)?.statusCode === "number"
        ? (err as any).statusCode
        : undefined;

  if (lower.includes("ai_timeout") || lower.includes("hybrid_ai_timeout") || lower.includes("timed out")) {
    return new GeminiServiceError(
      504,
      "GEMINI_TIMEOUT",
      "Kết nối tới Gemini AI vượt quá thời gian chờ phản hồi. Vui lòng thử gửi lại câu hỏi."
    );
  }

  if (
    statusFromErr === 429 ||
    lower.includes("resource_exhausted") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests")
  ) {
    return new GeminiServiceError(
      429,
      "GEMINI_RATE_LIMIT",
      "Hệ thống Gemini AI đang tạm chạm giới hạn lượt gọi (Quota/Rate Limit). Vui lòng thử lại sau khoảng 1 phút hoặc kiểm tra gói API Key trong Settings > Secrets."
    );
  }

  if (
    statusFromErr === 401 ||
    statusFromErr === 403 ||
    lower.includes("api_key_invalid") ||
    lower.includes("api key not valid") ||
    lower.includes("invalid api key") ||
    lower.includes("permission_denied") ||
    lower.includes("gemini_api_key chưa được cấu hình")
  ) {
    return new GeminiServiceError(
      statusFromErr === 403 ? 403 : 401,
      "GEMINI_KEY_INVALID",
      "API Key Gemini không hợp lệ hoặc không có quyền truy cập. Vui lòng kiểm tra lại GEMINI_API_KEY trong Settings > Secrets."
    );
  }

  if (statusFromErr === 404 || (lower.includes("not_found") && lower.includes("model"))) {
    return new GeminiServiceError(
      502,
      "GEMINI_MODEL_UNAVAILABLE",
      `Model ${STUDYHUB_AI_MODEL} hiện không khả dụng trên endpoint Gemini API.`
    );
  }

  if (lower.includes("empty_gemini_response")) {
    return new GeminiServiceError(
      502,
      "GEMINI_EMPTY_RESPONSE",
      "Gemini AI không trả về nội dung phản hồi hợp lệ. Vui lòng thử lại."
    );
  }

  return new GeminiServiceError(
    502,
    "GEMINI_UPSTREAM_ERROR",
    rawMsg
      ? `Không thể hoàn tất yêu cầu tới Gemini AI: ${rawMsg}`
      : "Đã xảy ra lỗi khi kết nối với dịch vụ Gemini AI."
  );
}

function isRetryableGeminiError(mapped: GeminiServiceError): boolean {
  return (
    mapped.statusCode >= 500 &&
    mapped.code !== "GEMINI_KEY_MISSING" &&
    mapped.code !== "GEMINI_MODEL_UNAVAILABLE"
  );
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function callGeminiWithRetry<T>(
  operation: () => Promise<T>,
  options?: { timeoutMs?: number; maxRetries?: number }
): Promise<T> {
  const timeoutMs = Math.max(5_000, Math.min(options?.timeoutMs ?? 45_000, 90_000));
  const maxRetries = Math.min(2, Math.max(0, options?.maxRetries ?? 1));

  let lastMappedError: GeminiServiceError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error("AI_TIMEOUT: Yêu cầu tới Gemini AI vượt quá thời gian chờ cho phép."));
        }, timeoutMs);
      });

      return await Promise.race([operation(), timeoutPromise]);
    } catch (err) {
      const mapped = mapGeminiError(err);
      lastMappedError = mapped;
      console.error(
        `[GeminiService] Attempt ${attempt + 1}/${maxRetries + 1} failed (${mapped.code}):`,
        err instanceof Error ? err.message : err
      );

      if (!isRetryableGeminiError(mapped) || attempt >= maxRetries) {
        throw mapped;
      }

      const backoffMs = 400 * Math.pow(2, attempt);
      await sleep(backoffMs);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  throw (
    lastMappedError ??
    new GeminiServiceError(502, "GEMINI_UPSTREAM_ERROR", "Không thể kết nối với Gemini AI.")
  );
}

export async function callGeminiStructuredChat(options: {
  systemInstruction: string;
  contents: GeminiContentMessage[];
  responseSchema?: any;
  timeoutMs?: number;
  maxRetries?: number;
  apiKeyOverride?: string | null;
}): Promise<string> {
  const ai = getGeminiClient(options.apiKeyOverride);

  return await callGeminiWithRetry(
    async () => {
      const response = await ai.models.generateContent({
        model: STUDYHUB_AI_MODEL,
        contents: options.contents,
        config: {
          systemInstruction: options.systemInstruction,
          ...(options.responseSchema
            ? {
                responseMimeType: "application/json",
                responseSchema: options.responseSchema,
              }
            : {}),
        },
      });

      const text = response?.text;
      if (!text || !text.trim()) {
        throw new Error("EMPTY_GEMINI_RESPONSE");
      }

      return text;
    },
    {
      timeoutMs: options.timeoutMs ?? 45_000,
      maxRetries: options.maxRetries ?? 1,
    }
  );
}
