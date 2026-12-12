import { Router } from "express";
import { requireSupabaseAuth } from "../middleware/auth";
import { createRateLimiter } from "../middleware/rateLimit";
import {
  completeStudySessionController,
  getDashboardOverviewController,
  getRecentActivityController,
  getStudentStreakController,
  getStudentXpHistoryController,
  recordProfileRewardController,
  startStudySessionController,
} from "../dashboard/controller";
import {
  updateGoalController,
} from "../goals/controller";
import {
  listAchievementsController,
  listUnlockedAchievementsController,
} from "../achievements/controller";

const studentRouter = Router();

const studentReadLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 120,
  keyPrefix: "student-read",
});

const studentWriteLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: "student-write",
});

// Strict server-side authentication on ALL student workspace routes
studentRouter.use(requireSupabaseAuth);

// 1. Dashboard & Verified Study Sessions
studentRouter.get("/dashboard/overview", studentReadLimiter, getDashboardOverviewController);
studentRouter.get("/dashboard/recent-activity", studentReadLimiter, getRecentActivityController);
studentRouter.get("/streak", studentReadLimiter, getStudentStreakController);
studentRouter.get("/xp-history", studentReadLimiter, getStudentXpHistoryController);
studentRouter.post("/sessions/start", studentWriteLimiter, startStudySessionController);
studentRouter.post("/sessions/complete", studentWriteLimiter, completeStudySessionController);
studentRouter.post("/profile/reward", studentWriteLimiter, recordProfileRewardController);

// 2. Dashboard Daily Task Completion
studentRouter.patch("/goals/:id", studentWriteLimiter, updateGoalController);

// 6. Server-Verified Achievements (read-only evaluation; zero client unlock endpoint)
studentRouter.get("/achievements", studentReadLimiter, listAchievementsController);
studentRouter.get("/achievements/unlocked", studentReadLimiter, listUnlockedAchievementsController);

export default studentRouter;
