import { apiFetch } from "./apiClient";
import { isDemoDataModeActive } from "../data/DataMigrationAdapter";
import { localDataProvider } from "../data/LocalDataProvider";
import type {
  AchievementsPayload,
  DailyGoalItem,
  DailyGoalStatus,
  StudentDashboardOverviewPayload,
  StudentRecentActivityItem,
  StudySessionType,
} from "../types/student";
import {
  resolveValidTimeZone,
  type StreakOverviewPayload,
} from "./streakRewardEngine";
import type { DemoXpHistoryItem } from "../data/demoTypes";

async function studentFetch<T>(path: string, init?: RequestInit): Promise<T> {
  return apiFetch<T>(path, {
    ...init,
    requireAuth: true,
    defaultErrorMessage: "Không thể kết nối máy chủ học tập.",
  });
}

export const studentApi = {
  getDashboardOverview: async (params?: {
    subject?: string;
    curriculumId?: string;
  }): Promise<StudentDashboardOverviewPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.getStudentDashboardOverview(params);
    }
    const qs = new URLSearchParams();
    if (params?.subject && params.subject !== "all") qs.set("subject", params.subject);
    if (params?.curriculumId) qs.set("curriculumId", params.curriculumId);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return studentFetch<StudentDashboardOverviewPayload>(
      `/api/student/dashboard/overview${suffix}`
    );
  },

  getRecentActivity: async (): Promise<{ items: StudentRecentActivityItem[] }> => {
    if (isDemoDataModeActive()) {
      const ov = await localDataProvider.getStudentDashboardOverview();
      return { items: ov.recentActivity };
    }
    return studentFetch<{ items: StudentRecentActivityItem[] }>(
      "/api/student/dashboard/recent-activity"
    );
  },

  getStreakOverview: async (timeZone?: string): Promise<StreakOverviewPayload> => {
    const tz = resolveValidTimeZone(timeZone);
    if (isDemoDataModeActive()) {
      return localDataProvider.getStreakOverview({ timeZone: tz });
    }
    return studentFetch<StreakOverviewPayload>(
      `/api/student/streak?tz=${encodeURIComponent(tz)}`
    );
  },

  getXpHistory: async (): Promise<{
    totalXp: number;
    level: number;
    xpPerLevel: number;
    items: DemoXpHistoryItem[];
  }> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.listXpHistory();
    }
    return studentFetch<{
      totalXp: number;
      level: number;
      xpPerLevel: number;
      items: DemoXpHistoryItem[];
    }>("/api/student/xp-history");
  },

  startStudySession: async (payload: {
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    subject?: string | null;
    sessionType?: StudySessionType;
    clientSessionKey?: string | null;
    notes?: string;
  }) => {
    if (isDemoDataModeActive()) {
      return {
        session: {
          id: `demo-started-${Date.now()}`,
          ...payload,
          startedAt: new Date().toISOString(),
        },
        deduplicated: false,
      };
    }
    return studentFetch<{ session: Record<string, unknown>; deduplicated: boolean }>(
      "/api/student/sessions/start",
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
  },

  completeStudySession: async (payload: {
    sessionId?: string | null;
    clientSessionKey?: string | null;
    curriculumId?: string | null;
    knowledgeNodeId?: string | null;
    subject?: string | null;
    sessionType?: StudySessionType;
    durationSeconds: number;
    progressPercent?: number;
    notes?: string;
  }) => {
    if (isDemoDataModeActive()) {
      return localDataProvider.completeStudySession(payload);
    }
    return studentFetch<{
      session: Record<string, unknown>;
      deduplicated: boolean;
      newlyUnlockedAchievements: Array<{ code: string; title: string; unlockedAt: string }>;
    }>("/api/student/sessions/complete", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },





  updateDailyGoal: async (
    goalId: string,
    payload: {
      title?: string;
      subject?: string;
      targetMinutes?: number;
      completedMinutes?: number;
      targetExercises?: number;
      completedExercises?: number;
      status?: DailyGoalStatus;
    }
  ): Promise<DailyGoalItem> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.updateDailyGoal(goalId, payload);
    }
    return studentFetch<DailyGoalItem>(`/api/student/goals/${encodeURIComponent(goalId)}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },

  listAchievements: async (): Promise<AchievementsPayload> => {
    if (isDemoDataModeActive()) {
      return localDataProvider.listAchievements();
    }
    return studentFetch<AchievementsPayload>("/api/student/achievements");
  },

  listUnlockedAchievements: async () => {
    if (isDemoDataModeActive()) {
      const payload = await localDataProvider.listAchievements();
      return {
        unlockedCount: payload.unlockedCount,
        items: payload.items.filter((i) => i.isUnlocked),
      };
    }
    return studentFetch<{ unlockedCount: number; items: AchievementsPayload["items"] }>(
      "/api/student/achievements/unlocked"
    );
  },
};
