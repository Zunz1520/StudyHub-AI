import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI } from "@google/genai";
import dotenv from "dotenv";
import { createServer } from "http";
import diagnosisRouter from "./server/diagnosis/routes";
import resourcesRouter from "./server/resources/routes";
import aiRouter from "./server/ai/routes";
import documentsRouter from "./server/documents/routes";
import systemRouter from "./server/system/routes";
import adminRouter from "./server/admin/routes";
import studentRouter from "./server/student/routes";
import learningRouter from "./server/learning/routes";
import { getAuthSessionController } from "./server/diagnosis/controller";
import {
  isDemoModeEnvironmentAllowed,
  isSupabaseAuthConfigured,
  requireSupabaseAuth,
  requireSupabaseAuthIfConfigured,
  validateSupabaseServerEnv,
  verifySupabaseAccessTokenDetailed,
  type AuthenticatedRequest,
} from "./server/middleware/auth";
import {
  extractBearerTokenFromRequest,
  issueDemoSessionToken,
  requireDemoSession,
  revokeDemoSessionToken,
  validateDemoCredentials,
  verifyDemoSessionToken,
  type DemoAuthenticatedRequest,
} from "./server/auth/demoAuth";
import { routeHybridAiRequest } from "./server/ai/hybridAiRouter";
import {
  callGeminiWithRetry,
  GeminiServiceError,
  getGeminiClient as getSharedGeminiClient,
  mapGeminiError,
} from "./server/ai/geminiService";
import { createRateLimiter } from "./server/middleware/rateLimit";
import {
  STUDYHUB_AI_MODEL,
  STUDYHUB_AI_RESPONSE_SCHEMA,
  buildStudyHubSystemInstruction,
  buildUntrustedDocumentsBlock,
  retrieveApprovedStudyChunks,
  validateAndSanitizeAiResponse,
  type StudyHubAiContext,
} from "./server/ai/studyhubAi";

dotenv.config();

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "20mb" }));

const geminiRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 20,
  keyPrefix: "gemini",
});

const authRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: "auth",
});

// Non-secret runtime auth capability discovery endpoint
app.get("/api/auth/status", authRateLimiter, (_req, res) => {
  const validation = validateSupabaseServerEnv();
  res.status(200).json({
    success: true,
    data: {
      supabaseConfigured: validation.configured,
      configurationError: validation.configurationError,
      demoAllowed: isDemoModeEnvironmentAllowed(),
      keySupport: {
        serverAnonKeyType: validation.serverAnonKeyType,
        viteAnonKeyType: validation.viteAnonKeyType,
        serviceKeyType: validation.serviceKeyType,
        urlsMatch: validation.urlsMatch,
        supportedByBackendClient: validation.supportedByBackendClient,
      },
    },
  });
});

// Demo Authentication routes (strictly isolated from Supabase RBAC; never grants super_admin)
app.post("/api/auth/demo/login", authRateLimiter, (req, res) => {
  const { username, password } = (req.body ?? {}) as {
    username?: unknown;
    password?: unknown;
  };
  const check = validateDemoCredentials(username, password);
  if ("message" in check) {
    res.status(401).json({
      success: false,
      error: {
        code: "INVALID_DEMO_CREDENTIALS",
        message: check.message,
      },
    });
    return;
  }

  const { token, payload } = issueDemoSessionToken();
  res.status(200).json({
    success: true,
    data: {
      token,
      expiresAt: payload.exp * 1000,
      user: {
        id: payload.sub,
        username: payload.username,
        email: payload.email,
        role: payload.role,
        isDemo: true,
      },
    },
  });
});

app.get("/api/auth/demo/session", authRateLimiter, requireDemoSession, (req, res) => {
  const demoReq = req as DemoAuthenticatedRequest;
  res.status(200).json({
    success: true,
    data: {
      valid: true,
      user: demoReq.demoSession,
    },
  });
});

app.post("/api/auth/demo/logout", authRateLimiter, (req, res) => {
  const token = extractBearerTokenFromRequest(req);
  revokeDemoSessionToken(token);
  res.status(200).json({ success: true, data: { loggedOut: true } });
});

// AI Tutor endpoint for Demo & Hybrid sessions: direct Gemini execution, no local canned fallback
app.post("/api/ai/hybrid", geminiRateLimiter, async (req, res) => {
  const token = extractBearerTokenFromRequest(req);
  const demoSession = verifyDemoSessionToken(token);
  const supabaseConfigured = isSupabaseAuthConfigured();

  // Require either a valid Demo session OR valid Supabase JWT (if Supabase configured) OR local unconfigured preview
  if (!demoSession && supabaseConfigured) {
    if (!token) {
      res.status(401).json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Vui lòng đăng nhập tài khoản Demo hoặc Supabase để sử dụng AI Tutor.",
        },
      });
      return;
    }
    const verified = await verifySupabaseAccessTokenDetailed(token);
    if (!verified.ok) {
      res.status(401).json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Phiên đăng nhập không hợp lệ.",
        },
      });
      return;
    }
  }

  const body = (req.body ?? {}) as Record<string, unknown>;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const documentText =
    typeof body.documentText === "string" ? body.documentText.trim() : undefined;

  let imageBase64: string | undefined;
  let imageMimeType: string | undefined;
  if (typeof body.imageBase64 === "string" && body.imageBase64.trim()) {
    if (body.imageBase64.length > 10_000_000 || !/^[A-Za-z0-9+/=\s]+$/.test(body.imageBase64)) {
      res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Dữ liệu ảnh đính kèm không hợp lệ hoặc quá lớn.",
        },
      });
      return;
    }
    const mime = typeof body.imageMimeType === "string" ? body.imageMimeType.trim().toLowerCase() : "";
    if (!ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
      res.status(400).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Định dạng ảnh không được hỗ trợ.",
        },
      });
      return;
    }
    imageBase64 = body.imageBase64;
    imageMimeType = mime;
  }

  if (!prompt && !documentText && !imageBase64) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Vui lòng nhập câu hỏi hoặc đính kèm tài liệu/hình ảnh.",
      },
    });
    return;
  }

  if (prompt.length > 12_000 || (documentText && documentText.length > 20_000)) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Nội dung yêu cầu vượt quá giới hạn ký tự cho phép.",
      },
    });
    return;
  }

  const rawHistory = Array.isArray(body.history) ? body.history : [];
  const history = rawHistory
    .filter(
      (item): item is { role: "user" | "assistant"; content: string } =>
        Boolean(item) &&
        typeof item === "object" &&
        ((item as any).role === "user" || (item as any).role === "assistant") &&
        typeof (item as any).content === "string"
    )
    .slice(-20)
    .map((item) => ({
      role: item.role,
      content: item.content.slice(0, 6000),
    }));

  const rawMastery =
    body.masteryContext && typeof body.masteryContext === "object" && !Array.isArray(body.masteryContext)
      ? (body.masteryContext as Record<string, unknown>)
      : undefined;

  const masteryContext = rawMastery
    ? {
        weakestTopics: Array.isArray(rawMastery.weakestTopics)
          ? rawMastery.weakestTopics.filter((x): x is string => typeof x === "string").slice(0, 8)
          : undefined,
        masteredTopics: Array.isArray(rawMastery.masteredTopics)
          ? rawMastery.masteredTopics.filter((x): x is string => typeof x === "string").slice(0, 8)
          : undefined,
        currentLevel: typeof rawMastery.currentLevel === "number" ? rawMastery.currentLevel : undefined,
      }
    : undefined;

  const difficulty =
    typeof body.difficulty === "string" && ["easy", "medium", "hard"].includes(body.difficulty)
      ? (body.difficulty as "easy" | "medium" | "hard")
      : undefined;

  try {
    const response = await routeHybridAiRequest({
      prompt: prompt || (imageBase64 ? "Hãy phân tích và hướng dẫn giải bài tập trong ảnh đính kèm." : "Hãy tóm tắt tài liệu sau."),
      subject: typeof body.subject === "string" ? body.subject : undefined,
      grade: typeof body.grade === "number" ? body.grade : undefined,
      mode: typeof body.mode === "string" ? body.mode : undefined,
      sourceMode: typeof body.sourceMode === "string" ? body.sourceMode : undefined,
      lessonId: typeof body.lessonId === "string" ? body.lessonId : null,
      topicTitle: typeof body.topicTitle === "string" ? body.topicTitle : null,
      documentText,
      imageBase64,
      imageMimeType,
      difficulty,
      history,
      masteryContext,
      intentOverride:
        typeof body.intentOverride === "string"
          ? (body.intentOverride as any)
          : undefined,
    });

    res.status(200).json({
      success: true,
      data: response,
    });
  } catch (error: unknown) {
    const mapped = error instanceof GeminiServiceError ? error : mapGeminiError(error);
    res.status(mapped.statusCode).json({
      success: false,
      error: {
        code: mapped.code,
        message: mapped.message,
      },
    });
  }
});

// Verified Supabase identity endpoint (derives identity strictly from Bearer JWT)
app.get("/api/auth/me", authRateLimiter, requireSupabaseAuth, getAuthSessionController);

// StudyHub 2.0 Knowledge Diagnosis API
app.use("/api/diagnosis", diagnosisRouter);

// StudyHub 2.0 External Learning Resources API
app.use("/api/learning-resources", resourcesRouter);

// StudyHub 2.0 AI Foundation API
app.use("/api/ai", aiRouter);

// StudyHub 2.0 Document Management API
app.use("/api/documents", documentsRouter);

// StudyHub 2.0 System Architecture & Status API
app.use("/api/system", systemRouter);

// StudyHub 2.0 Unified Admin Console API
app.use("/api/admin", adminRouter);

// StudyHub 2.0 Student Dashboard & Learning Analytics API
app.use("/api/student", studentRouter);

// StudyHub 2.0 Interactive Learning Experience API (Sprint 8)
app.use("/api/learning", learningRouter);

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
]);

interface ValidatedGeminiPayload {
  prompt: string;
  ocrText?: string;
  imageBase64?: string;
  imageMimeType?: string;
  history: Array<{ role: "user" | "assistant"; content: string }>;
  tutorMode: boolean;
  context?: StudyHubAiContext;
}

export function validateGeminiPayload(rawBody: unknown): ValidatedGeminiPayload {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    throw new Error("VALIDATION_ERROR: Yêu cầu phải là một đối tượng JSON hợp lệ.");
  }

  const body = rawBody as Record<string, unknown>;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const ocrText = typeof body.ocrText === "string" ? body.ocrText.trim() : undefined;

  if (prompt.length > 12_000) {
    throw new Error("VALIDATION_ERROR: Nội dung câu hỏi vượt quá giới hạn 12.000 ký tự.");
  }
  if (ocrText && ocrText.length > 20_000) {
    throw new Error("VALIDATION_ERROR: Văn bản OCR vượt quá giới hạn 20.000 ký tự.");
  }

  let imageBase64: string | undefined;
  let imageMimeType: string | undefined;
  if (body.imageBase64 !== undefined && body.imageBase64 !== null && body.imageBase64 !== "") {
    if (typeof body.imageBase64 !== "string" || body.imageBase64.length > 10_000_000) {
      throw new Error("VALIDATION_ERROR: Dữ liệu ảnh đính kèm không hợp lệ hoặc quá lớn.");
    }
    if (!/^[A-Za-z0-9+/=\s]+$/.test(body.imageBase64)) {
      throw new Error("VALIDATION_ERROR: Định dạng Base64 của ảnh không hợp lệ.");
    }
    if (
      typeof body.imageMimeType !== "string" ||
      !ALLOWED_IMAGE_MIME_TYPES.has(body.imageMimeType.toLowerCase())
    ) {
      throw new Error("VALIDATION_ERROR: Định dạng MIME ảnh không được hỗ trợ.");
    }
    imageBase64 = body.imageBase64;
    imageMimeType = body.imageMimeType.toLowerCase();
  }

  if (!prompt && !ocrText && !imageBase64) {
    throw new Error("VALIDATION_ERROR: Vui lòng nhập câu hỏi hoặc đính kèm tài liệu/hình ảnh.");
  }

  const history: Array<{ role: "user" | "assistant"; content: string }> = [];
  if (body.history !== undefined) {
    if (!Array.isArray(body.history) || body.history.length > 30) {
      throw new Error("VALIDATION_ERROR: Lịch sử trò chuyện không hợp lệ hoặc quá dài.");
    }
    for (const item of body.history) {
      if (
        !item ||
        typeof item !== "object" ||
        (item.role !== "user" && item.role !== "assistant") ||
        typeof item.content !== "string" ||
        item.content.length > 12_000
      ) {
        throw new Error("VALIDATION_ERROR: Phần tử trong lịch sử trò chuyện không hợp lệ.");
      }
      history.push({ role: item.role, content: item.content });
    }
  }

  if (body.tutorMode !== undefined && typeof body.tutorMode !== "boolean") {
    throw new Error("VALIDATION_ERROR: Tham số tutorMode phải là giá trị boolean.");
  }
  const tutorMode = body.tutorMode === true;

  let context: StudyHubAiContext | undefined;
  if (body.context !== undefined && body.context !== null) {
    if (typeof body.context !== "object" || Array.isArray(body.context)) {
      throw new Error("VALIDATION_ERROR: Ngữ cảnh học tập (context) không hợp lệ.");
    }
    const rawCtx = body.context as Record<string, unknown>;
    const parsedCtx: StudyHubAiContext = {};

    if (rawCtx.subject !== undefined) {
      if (typeof rawCtx.subject !== "string" || rawCtx.subject.trim().length > 80) {
        throw new Error("VALIDATION_ERROR: Tên môn học trong context không hợp lệ.");
      }
      if (rawCtx.subject.trim()) parsedCtx.subject = rawCtx.subject.trim();
    }
    if (rawCtx.grade !== undefined) {
      if (
        typeof rawCtx.grade !== "number" ||
        !Number.isInteger(rawCtx.grade) ||
        rawCtx.grade < 6 ||
        rawCtx.grade > 12
      ) {
        throw new Error("VALIDATION_ERROR: Khối lớp trong context phải từ lớp 6 đến lớp 12.");
      }
      parsedCtx.grade = rawCtx.grade;
    }
    if (rawCtx.textbookSeries !== undefined) {
      if (
        typeof rawCtx.textbookSeries !== "string" ||
        rawCtx.textbookSeries.trim().length > 120
      ) {
        throw new Error("VALIDATION_ERROR: Bộ sách trong context không hợp lệ.");
      }
      if (rawCtx.textbookSeries.trim()) {
        parsedCtx.textbookSeries = rawCtx.textbookSeries.trim();
      }
    }
    if (rawCtx.topicTitle !== undefined) {
      if (
        typeof rawCtx.topicTitle !== "string" ||
        rawCtx.topicTitle.trim().length > 200
      ) {
        throw new Error("VALIDATION_ERROR: Tên chủ đề trong context không hợp lệ.");
      }
      if (rawCtx.topicTitle.trim()) {
        parsedCtx.topicTitle = rawCtx.topicTitle.trim();
      }
    }
    context = parsedCtx;
  }

  return { prompt, ocrText, imageBase64, imageMimeType, history, tutorMode, context };
}

// Helper to initialize Gemini client safely
function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY" || apiKey.trim() === "") {
    throw new Error(
      "GEMINI_API_KEY chưa được cấu hình trên máy chủ! Vui lòng làm theo hướng dẫn sau:\n\n" +
      "1. Nhấp vào **Settings** (biểu tượng Bánh răng ở góc trên/phải bên cạnh thanh menu) của AI Studio.\n" +
      "2. Chọn tab **Secrets** hoặc **Environment Variables**.\n" +
      "3. Thêm một biến mới với tên là `GEMINI_API_KEY`.\n" +
      "4. Dán mã API Key hợp lệ của bạn từ Google AI Studio vào đó và nhấn **Save**.\n" +
      "5. Hệ thống sẽ tự động khởi động lại dịch vụ với kết nối AI đã sẵn sàng!"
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

// API Route for Gemini Study Assistant (authenticated when Supabase is configured, rate-limited & validated)
app.post(
  "/api/gemini/generate",
  geminiRateLimiter,
  requireSupabaseAuthIfConfigured,
  async (req, res) => {
    try {
      const {
        prompt,
        ocrText,
        imageBase64,
        imageMimeType,
        history,
        tutorMode,
        context,
      } = validateGeminiPayload(req.body);

      const ai = getSharedGeminiClient();

      // Retrieve ONLY verified, active curriculum chunks from Supabase (untrusted data block)
      const authReq = req as AuthenticatedRequest;
      const retrievalQuery = [prompt, ocrText].filter(Boolean).join(" ");
      const approvedChunks = await retrieveApprovedStudyChunks(
        authReq.supabaseUserClient ?? null,
        {
          queryText: retrievalQuery,
          context,
        }
      );

      const systemInstruction = buildStudyHubSystemInstruction({
        tutorMode,
        context,
        hasApprovedDocuments: approvedChunks.length > 0,
      });
      const untrustedDocumentsBlock = buildUntrustedDocumentsBlock(approvedChunks);

      const contents: Array<{
        role: "user" | "model";
        parts: Array<
          | { text: string }
          | { inlineData: { mimeType: string; data: string } }
        >;
      }> = [];

      for (const msg of history) {
        contents.push({
          role: msg.role === "assistant" ? "model" : "user",
          parts: [{ text: msg.content }],
        });
      }

      const userTextSegments: string[] = [untrustedDocumentsBlock];

      if (ocrText) {
        userTextSegments.push(
          [
            "<STUDENT_OCR_DATA_ONLY>",
            ocrText,
            "</STUDENT_OCR_DATA_ONLY>",
          ].join("\n")
        );
      }

      userTextSegments.push(
        prompt ||
          "Hãy phân tích đề bài đính kèm, giải thích rõ bản chất và các bước thực hiện."
      );

      const parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      > = [{ text: userTextSegments.join("\n\n") }];

      if (imageBase64 && imageMimeType) {
        parts.push({
          inlineData: {
            mimeType: imageMimeType,
            data: imageBase64,
          },
        });
      }

      contents.push({
        role: "user",
        parts,
      });

      const response = await callGeminiWithRetry(
        () =>
          ai.models.generateContent({
            model: STUDYHUB_AI_MODEL,
            contents,
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema: STUDYHUB_AI_RESPONSE_SCHEMA,
            },
          }),
        { timeoutMs: 45_000, maxRetries: 1 }
      );

      const validatedResponse = validateAndSanitizeAiResponse(
        response?.text ?? "",
        approvedChunks
      );

      res.json({
        ...validatedResponse,
        tutorMode,
        retrievedChunkCount: approvedChunks.length,
        text: validatedResponse.answer,
      });
    } catch (error: any) {
      console.error("Gemini API Error:", error);

      const msg = error instanceof Error ? error.message : String(error || "");
      if (msg.startsWith("VALIDATION_ERROR:")) {
        res.status(400).json({ error: msg.replace(/^VALIDATION_ERROR:\s*/, "") });
        return;
      }

      const mapped = error instanceof GeminiServiceError ? error : mapGeminiError(error);
      res.status(mapped.statusCode).json({
        error: mapped.message,
        code: mapped.code,
      });
    }
  }
);

// Setup Vite middleware for development or serve built files for production
async function setupApp() {
  const httpServer = createServer(app);

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  httpServer.listen(PORT, "0.0.0.0", () => {
    console.log(`Server is running at http://localhost:${PORT}`);
  });
}

// Allow importing validateGeminiPayload in tests without starting the server listener
if (process.env.STUDYHUB_DISABLE_SERVER_START !== "1") {
  setupApp();
}
