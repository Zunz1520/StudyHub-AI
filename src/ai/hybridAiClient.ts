import { loadStoredDemoAuthSession } from "../auth/DemoAuthAdapter";
import { APP_MODE } from "../config/appMode";
import { supabase } from "../lib/supabase";
import type { HybridAiRequestInput, HybridAiResponsePayload } from "./hybridAiTypes";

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

export async function callHybridAiEngine(
  input: HybridAiRequestInput
): Promise<HybridAiResponsePayload> {
  const token = await resolveClientAuthToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45_000);

  try {
    const res = await fetch("/api/ai/hybrid", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(input),
      signal: controller.signal,
    });

    const body = await res.json().catch(() => null);
    if (res.ok && body?.success && body?.data) {
      return body.data as HybridAiResponsePayload;
    }

    const errorMessage =
      body?.error?.message ||
      body?.message ||
      (typeof body?.error === "string" ? body.error : null) ||
      `Không thể nhận phản hồi từ Gemini AI (HTTP ${res.status}).`;

    const err = new Error(errorMessage) as Error & { status?: number; code?: string };
    err.status = res.status;
    err.code = body?.error?.code;
    throw err;
  } catch (err: unknown) {
    if (
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError")
    ) {
      throw new Error(
        "Kết nối tới Gemini AI vượt quá thời gian chờ phản hồi. Vui lòng thử gửi lại câu hỏi."
      );
    }
    throw err instanceof Error
      ? err
      : new Error("Không thể kết nối tới máy chủ AI Tutor. Vui lòng kiểm tra kết nối và thử lại.");
  } finally {
    clearTimeout(timer);
  }
}
