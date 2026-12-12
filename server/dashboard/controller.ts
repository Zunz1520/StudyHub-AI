import type { Response } from "express";
import { createAdminServiceClient, type AuthenticatedRequest } from "../middleware/auth";
import { classifyDatabaseError } from "../lib/errorClassifier";
import {
  optionalUuid,
  parseSubjectFilter,
  StudentHttpError,
  validateCompleteSessionInput,
  validateStartSessionInput,
} from "../student/validators";
import {
  applyVerifiedProfileReward,
  validateProfileRewardInput,
} from "../student/profileRewardService";
import { getUserStreakOverview } from "../student/streakRewardService";
import { resolveValidTimeZone } from "../../src/lib/streakRewardEngine";
import {
  completeStudySession,
  getStudentDashboardOverview,
  getStudentRecentActivity,
  startStudySession,
} from "./service";

function handleError(res: Response, err: unknown) {
  if (err instanceof StudentHttpError) {
    res.status(err.statusCode).json({
      success: false,
      error: { code: err.code, message: err.message, details: err.details },
    });
    return;
  }
  const classified = classifyDatabaseError(err);
  if (classified) {
    res.status(classified.statusCode).json({
      success: false,
      error: { code: classified.code, message: classified.message },
    });
    return;
  }
  console.error("Dashboard controller error:", err);
  res.status(500).json({
    success: false,
    error: { code: "INTERNAL_ERROR", message: "Không thể tải bảng điều khiển học sinh." },
  });
}

export async function getDashboardOverviewController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const subjectFilter = parseSubjectFilter(req.query.subject);
    const curriculumId = optionalUuid(req.query.curriculumId, "curriculumId");
    const data = await getStudentDashboardOverview(
      req.supabaseUserClient,
      {
        id: req.authUser.id,
        email: req.authUser.email,
        userMetadata: req.authUser.userMetadata,
      },
      { subjectFilter, curriculumId }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function getRecentActivityController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const data = await getStudentRecentActivity(
      req.supabaseUserClient,
      req.authUser.id
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function startStudySessionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const input = validateStartSessionInput(req.body);
    const data = await startStudySession(
      req.supabaseUserClient,
      req.authUser.id,
      input
    );
    res.status(201).json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function completeStudySessionController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const input = validateCompleteSessionInput(req.body);
    const data = await completeStudySession(
      req.supabaseUserClient,
      req.authUser.id,
      input
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function recordProfileRewardController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }

    const serviceClient = createAdminServiceClient();
    if (!serviceClient) {
      throw new StudentHttpError(
        503,
        "SERVICE_ROLE_REQUIRED",
        "Chức năng cập nhật tiến độ học tập trên máy chủ yêu cầu SUPABASE_SERVICE_ROLE_KEY hợp lệ."
      );
    }

    const validated = validateProfileRewardInput(req.body);
    const data = await applyVerifiedProfileReward(
      serviceClient,
      {
        id: req.authUser.id,
        email: req.authUser.email,
        userMetadata: req.authUser.userMetadata,
      },
      validated
    );

    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function getStudentStreakController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const rawTz = typeof req.query.tz === "string" ? req.query.tz : undefined;
    const timeZone = resolveValidTimeZone(rawTz);
    const data = await getUserStreakOverview(
      req.supabaseUserClient,
      req.authUser.id,
      { timeZone }
    );
    res.json({ success: true, data });
  } catch (err) {
    handleError(res, err);
  }
}

export async function getStudentXpHistoryController(
  req: AuthenticatedRequest,
  res: Response
): Promise<void> {
  try {
    if (!req.authUser || !req.supabaseUserClient) {
      throw new StudentHttpError(401, "UNAUTHORIZED", "Authentication required.");
    }

    const [profileRes, eventsRes] = await Promise.all([
      req.supabaseUserClient
        .from("profiles")
        .select("xp, level")
        .eq("id", req.authUser.id)
        .maybeSingle(),
      req.supabaseUserClient
        .from("learning_activity_events")
        .select("id, event_type, dedup_key, duration_seconds, occurred_at, metadata")
        .eq("user_id", req.authUser.id)
        .order("occurred_at", { ascending: false })
        .limit(40),
    ]);

    const totalXp = Math.max(0, Number(profileRes.data?.xp ?? 0));
    const level = Math.max(1, Math.floor(totalXp / 180) + 1);
    const EVENT_TITLES: Record<string, string> = {
      lesson_completed: "Hoàn thành bài học",
      quiz_completed: "Hoàn thành bài kiểm tra / chẩn đoán",
      study_session_completed: "Hoàn thành phiên học tập trung",
      goal_completed: "Điểm danh / Hoàn thành nhiệm vụ",
    };

    const items = (eventsRes.data ?? [])
      .map((row: any) => {
        const meta = (row.metadata && typeof row.metadata === "object" ? row.metadata : {}) as Record<string, any>;
        const xpAdded = Number(meta.xpGained ?? (row.event_type === "lesson_completed" ? 45 : row.event_type === "quiz_completed" ? 50 : row.event_type === "study_session_completed" ? 25 : 15));
        return {
          id: String(row.id),
          profileId: req.authUser!.id,
          eventType: String(meta.rewardActivityType || row.event_type || "study_activity"),
          eventKey: String(row.dedup_key || row.id),
          title:
            meta.rewardActivityType === "daily_checkin"
              ? "Điểm danh ngày học"
              : EVENT_TITLES[String(row.event_type)] || "Hoạt động học tập",
          xpAdded: Number.isFinite(xpAdded) ? Math.max(0, xpAdded) : 0,
          totalXpAfter: totalXp,
          levelAfter: level,
          createdAt: String(row.occurred_at || new Date().toISOString()),
        };
      })
      .filter((item: any) => item.xpAdded > 0);

    res.json({
      success: true,
      data: {
        totalXp,
        level,
        xpPerLevel: 180,
        items,
      },
    });
  } catch (err) {
    handleError(res, err);
  }
}

