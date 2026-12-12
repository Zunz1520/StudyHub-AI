import { Router, type NextFunction, type Response } from "express";
import {
  isSupabaseAuthConfigured,
  requireRole,
  requireSupabaseAuth,
  verifySupabaseAccessTokenDetailed,
  type AuthenticatedRequest,
} from "../middleware/auth";
import {
  extractBearerTokenFromRequest,
  verifyDemoSessionToken,
} from "../auth/demoAuth";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  createLearningResourceController,
  deleteLearningResourceController,
  discoverLearningResourcesController,
  extractUrlLearningResourceController,
  getLearningResourcesController,
  updateLearningResourceController,
  verifyUrlLearningResourceController,
} from "./controller";

const resourcesRouter = Router();
const resourcesRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 90,
  keyPrefix: "resources",
});

const discoveryRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
  keyPrefix: "resources-discover",
});

async function requireDemoOrSupabaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const token = extractBearerTokenFromRequest(req);
  const demoSession = verifyDemoSessionToken(token);
  if (demoSession) {
    next();
    return;
  }

  const supabaseConfigured = isSupabaseAuthConfigured();
  if (!supabaseConfigured) {
    next();
    return;
  }

  if (!token) {
    res.status(401).json({
      success: false,
      error: {
        code: "UNAUTHORIZED",
        message: "Vui lòng đăng nhập tài khoản Demo hoặc Supabase để tìm kiếm tài liệu.",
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

  req.authUser = verified.authUser;
  req.supabaseUserClient = verified.supabaseUserClient;
  next();
}

// Hidden Resource Discovery Agent endpoint (supports both Demo & Supabase sessions)
resourcesRouter.post(
  "/discover",
  discoveryRateLimiter,
  requireDemoOrSupabaseAuth,
  discoverLearningResourcesController
);

resourcesRouter.use(requireSupabaseAuth);
resourcesRouter.use(resourcesRateLimiter);

// Authenticated users (students, reviewers, admins) can view learning resources & run URL extraction pipeline
resourcesRouter.get("/", getLearningResourcesController);
resourcesRouter.post("/extract-url", extractUrlLearningResourceController);

// Staff URL verification & management of external references
resourcesRouter.post(
  "/verify-url",
  requireRole("super_admin", "admin", "content_manager", "reviewer", "content_reviewer"),
  verifyUrlLearningResourceController
);
resourcesRouter.post(
  "/",
  requireRole("super_admin", "admin", "content_manager"),
  createLearningResourceController
);
resourcesRouter.put(
  "/:id",
  requireRole("super_admin", "admin", "content_manager"),
  updateLearningResourceController
);
resourcesRouter.delete(
  "/:id",
  requireRole("super_admin", "admin", "content_manager"),
  deleteLearningResourceController
);

resourcesRouter.use((_req, res) => {
  res.status(404).json({
    success: false,
    error: {
      code: "NOT_FOUND",
      message: "Learning resources endpoint not found.",
    },
  });
});

export default resourcesRouter;
