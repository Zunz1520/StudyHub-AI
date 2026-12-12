import {
  buildStreakOverview,
  createEmptyVip2RewardState,
  createInitialUserStreakState,
  formatLocalDateKey,
  recordQualifyingStudyActivity,
  type QualifyingStudyActivityType,
  type RecordQualifyingStudyResult,
  type StreakOverviewPayload,
  type UserStreakStorageState,
} from "../lib/streakRewardEngine";
import type { DemoDatabase } from "./DemoDatabase";
import type {
  DemoAchievementStateEntity,
  DemoDailyQuest,
  DemoFamilySubProfile,
  DemoXpHistoryItem,
} from "./demoTypes";

export type GamificationEventType =
  | "lesson_completed"
  | "study_session"
  | "quiz_submitted"
  | "todo_completed"
  | "note_created"
  | "daily_goal_completed"
  | "quest_claimed"
  | "daily_checkin";

export interface GamificationAwardResult {
  xpAdded: number;
  petXpAdded: number;
  totalXp: number;
  level: number;
  petXp: number;
  petLevel: number;
  currentStreak: number;
  newlyUnlockedAchievements: Array<{
    code: string;
    title: string;
    unlockedAt: string;
  }>;
  updatedQuests: DemoDailyQuest[];
}

export function calculateLevelFromXp(xp: number): number {
  if (xp <= 0) return 1;
  return Math.max(1, Math.floor(xp / 180) + 1);
}

export function calculatePetLevelFromXp(petXp: number): number {
  if (petXp <= 0) return 1;
  return Math.max(1, Math.floor(petXp / 75) + 1);
}

export function xpForNextLevel(level: number): number {
  return level * 180;
}

const EVENT_XP_REWARDS: Record<GamificationEventType, { xp: number; petXp: number }> = {
  lesson_completed: { xp: 45, petXp: 0 },
  study_session: { xp: 25, petXp: 0 },
  quiz_submitted: { xp: 50, petXp: 0 },
  todo_completed: { xp: 15, petXp: 0 },
  note_created: { xp: 10, petXp: 0 },
  daily_goal_completed: { xp: 30, petXp: 0 },
  quest_claimed: { xp: 0, petXp: 0 },
  daily_checkin: { xp: 15, petXp: 0 },
};

const EVENT_LABELS: Record<GamificationEventType, string> = {
  lesson_completed: "Hoàn thành bài học",
  study_session: "Hoàn thành phiên học tập trung",
  quiz_submitted: "Hoàn thành bài kiểm tra / chẩn đoán",
  todo_completed: "Hoàn thành việc cần làm",
  note_created: "Tạo ghi chú học tập mới",
  daily_goal_completed: "Hoàn thành mục tiêu học tập",
  quest_claimed: "Nhận thưởng nhiệm vụ ngày",
  daily_checkin: "Điểm danh ngày học",
};

const QUEST_MAP: Partial<Record<GamificationEventType, DemoDailyQuest["questKey"]>> = {
  lesson_completed: "complete_lesson",
  study_session: "finish_pomodoro",
  quiz_submitted: "take_quiz",
  note_created: "add_note",
};

export function createDefaultDailyQuests(
  profileId: string,
  questDate: string
): DemoDailyQuest[] {
  return [
    {
      id: `quest:${profileId}:${questDate}:complete_lesson`,
      profileId,
      questDate,
      questKey: "complete_lesson",
      title: "Hoàn thành 1 bài học",
      description: "Đọc hết các mục và đánh dấu hoàn thành 1 bài học hôm nay.",
      targetCount: 1,
      currentCount: 0,
      xpReward: 40,
      completed: false,
      claimed: false,
    },
    {
      id: `quest:${profileId}:${questDate}:finish_pomodoro`,
      profileId,
      questDate,
      questKey: "finish_pomodoro",
      title: "Hoàn thành 1 phiên tập trung",
      description: "Ghi nhận ít nhất 1 phiên Pomodoro hoặc phiên tự học hợp lệ.",
      targetCount: 1,
      currentCount: 0,
      xpReward: 35,
      completed: false,
      claimed: false,
    },
    {
      id: `quest:${profileId}:${questDate}:take_quiz`,
      profileId,
      questDate,
      questKey: "take_quiz",
      title: "Làm 1 bài kiểm tra / chẩn đoán",
      description: "Hoàn thành 1 bài kiểm tra để AI cập nhật bản đồ kiến thức.",
      targetCount: 1,
      currentCount: 0,
      xpReward: 50,
      completed: false,
      claimed: false,
    },
    {
      id: `quest:${profileId}:${questDate}:add_note`,
      profileId,
      questDate,
      questKey: "add_note",
      title: "Tạo 1 ghi chú học tập",
      description: "Tổng hợp kiến thức trọng tâm vào sổ tay cá nhân.",
      targetCount: 1,
      currentCount: 0,
      xpReward: 25,
      completed: false,
      claimed: false,
    },
  ];
}

function ensureProfileStreakState(
  profile: DemoFamilySubProfile,
  now: Date = new Date()
): UserStreakStorageState {
  if (profile.streakState && profile.streakState.userId === profile.id) {
    return profile.streakState;
  }

  const count = Math.max(0, Math.round(profile.currentStreak || 0));
  if (count === 0) {
    return createInitialUserStreakState(profile.id, now);
  }

  const studiedDates: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    studiedDates.push(formatLocalDateKey(d));
  }

  return {
    userId: profile.id,
    currentStreak: count,
    longestStreak: count,
    lastStudyDate: studiedDates[studiedDates.length - 1] ?? null,
    studiedDates,
    streakEpoch: 1,
    processedActivityIds: [],
    vip2Reward: createEmptyVip2RewardState(),
    updatedAt: now.toISOString(),
  };
}

export class DemoGamificationService {
  constructor(private readonly db: DemoDatabase) {}

  async getStreakOverview(
    profileId: string,
    now: Date = new Date(),
    timeZone?: string | null
  ): Promise<StreakOverviewPayload> {
    const profile = await this.db.get<DemoFamilySubProfile>("profiles", profileId);
    if (!profile) {
      const empty = createInitialUserStreakState(profileId, now);
      return buildStreakOverview(empty, now, timeZone);
    }

    const state = ensureProfileStreakState(profile, now);
    const overview = buildStreakOverview(state, now, timeZone);

    if (
      !profile.streakState ||
      overview.currentStreak !== profile.currentStreak
    ) {
      await this.db.put("profiles", {
        ...profile,
        currentStreak: overview.currentStreak,
        streakState: state,
      });
    }

    return overview;
  }

  async recordQualifyingStreakActivity(
    profileId: string,
    input: {
      activityType: QualifyingStudyActivityType;
      activityId?: string | null;
      durationSeconds?: number;
      occurredAt?: Date | string | number;
      timeZone?: string | null;
    }
  ): Promise<RecordQualifyingStudyResult> {
    const profile = await this.db.get<DemoFamilySubProfile>("profiles", profileId);
    if (!profile) {
      throw new Error("Không tìm thấy hồ sơ học sinh để cập nhật chuỗi ngày học.");
    }

    const now =
      input.occurredAt instanceof Date
        ? input.occurredAt
        : input.occurredAt !== undefined
          ? new Date(input.occurredAt)
          : new Date();

    const existingState = ensureProfileStreakState(profile, now);
    const result = recordQualifyingStudyActivity(existingState, {
      ...input,
      occurredAt: now,
    });

    if ((result.qualified && !result.deduplicated) || !profile.streakState) {
      await this.db.put("profiles", {
        ...profile,
        currentStreak: result.overview.currentStreak,
        streakState: result.state,
      });
      await this.syncAchievements(profileId);
    }

    return result;
  }

  async ensureDailyQuests(profileId: string): Promise<DemoDailyQuest[]> {
    const today = formatLocalDateKey(new Date());
    const all = await this.db.getAll<DemoDailyQuest>("dailyQuests");
    const todayQuests = all.filter(
      (q) => q.profileId === profileId && q.questDate === today
    );
    if (todayQuests.length >= 4) {
      return todayQuests;
    }
    const defaults = createDefaultDailyQuests(profileId, today);
    const existingKeys = new Set(todayQuests.map((q) => q.questKey));
    const missing = defaults.filter((q) => !existingKeys.has(q.questKey));
    if (missing.length > 0) {
      await this.db.putMany("dailyQuests", missing);
    }
    return [...todayQuests, ...missing];
  }

  async listXpHistory(profileId: string): Promise<DemoXpHistoryItem[]> {
    const all = await this.db.getAll<DemoXpHistoryItem>("xpHistory");
    return all
      .filter((item) => item.profileId === profileId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async recordActivity(
    profileId: string,
    eventType: GamificationEventType,
    options?: { bonusXp?: number; eventKey?: string; title?: string }
  ): Promise<GamificationAwardResult> {
    const profile = await this.db.get<DemoFamilySubProfile>("profiles", profileId);
    const baseReward = EVENT_XP_REWARDS[eventType];
    const xpGain = baseReward.xp + Math.max(0, options?.bonusXp ?? 0);
    const dedupEventKey = options?.eventKey?.trim() || null;

    if (dedupEventKey) {
      const existingHistory = await this.db.getAll<DemoXpHistoryItem>("xpHistory");
      const duplicate = existingHistory.some(
        (h) => h.profileId === profileId && h.eventKey === dedupEventKey
      );
      if (duplicate) {
        const currentQuests = await this.ensureDailyQuests(profileId);
        const currentXp = profile?.xp ?? 0;
        const currentStreak = profile
          ? buildStreakOverview(ensureProfileStreakState(profile)).currentStreak
          : 0;
        return {
          xpAdded: 0,
          petXpAdded: 0,
          totalXp: currentXp,
          level: calculateLevelFromXp(currentXp),
          petXp: profile?.petXp ?? 0,
          petLevel: profile?.petLevel ?? 1,
          currentStreak,
          newlyUnlockedAchievements: [],
          updatedQuests: currentQuests,
        };
      }
    }

    const nextXp = (profile?.xp ?? 0) + xpGain;
    const nextLevel = calculateLevelFromXp(nextXp);
    const currentStreak = profile
      ? buildStreakOverview(ensureProfileStreakState(profile)).currentStreak
      : 0;

    if (profile) {
      const updatedProfile: DemoFamilySubProfile = {
        ...profile,
        xp: nextXp,
        level: nextLevel,
        currentStreak,
      };
      await this.db.put("profiles", updatedProfile);
    }

    if (xpGain > 0) {
      const nowIso = new Date().toISOString();
      const historyItem: DemoXpHistoryItem = {
        id: `xp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        profileId,
        eventType,
        eventKey: dedupEventKey ?? `${eventType}:${nowIso}:${Math.random().toString(36).slice(2, 6)}`,
        title: options?.title?.trim() || EVENT_LABELS[eventType] || "Hoạt động học tập",
        xpAdded: xpGain,
        totalXpAfter: nextXp,
        levelAfter: nextLevel,
        createdAt: nowIso,
      };
      await this.db.put("xpHistory", historyItem);
    }

    // Update Daily Quests
    const quests = await this.ensureDailyQuests(profileId);
    const mappedQuestKey = QUEST_MAP[eventType];
    const updatedQuests: DemoDailyQuest[] = [];
    for (const q of quests) {
      if (mappedQuestKey && q.questKey === mappedQuestKey && !q.completed) {
        const nextCount = Math.min(q.targetCount, q.currentCount + 1);
        const completed = nextCount >= q.targetCount;
        const nextQuest: DemoDailyQuest = {
          ...q,
          currentCount: nextCount,
          completed,
        };
        await this.db.put("dailyQuests", nextQuest);
        updatedQuests.push(nextQuest);
      } else {
        updatedQuests.push(q);
      }
    }

    const newlyUnlockedAchievements = await this.syncAchievements(profileId);

    return {
      xpAdded: xpGain,
      petXpAdded: 0,
      totalXp: nextXp,
      level: nextLevel,
      petXp: profile?.petXp ?? 0,
      petLevel: profile?.petLevel ?? 1,
      currentStreak,
      newlyUnlockedAchievements,
      updatedQuests,
    };
  }

  async claimQuestReward(
    profileId: string,
    questId: string
  ): Promise<{ quest: DemoDailyQuest; xpAwarded: number }> {
    const quest = await this.db.get<DemoDailyQuest>("dailyQuests", questId);
    if (!quest || quest.profileId !== profileId) {
      throw new Error("Không tìm thấy nhiệm vụ ngày.");
    }
    if (!quest.completed) {
      throw new Error("Nhiệm vụ chưa hoàn thành để nhận thưởng.");
    }
    if (quest.claimed) {
      return { quest, xpAwarded: 0 };
    }

    const updatedQuest: DemoDailyQuest = { ...quest, claimed: true };
    await this.db.put("dailyQuests", updatedQuest);
    const award = await this.recordActivity(profileId, "quest_claimed", {
      bonusXp: quest.xpReward,
      eventKey: `quest_claimed:${quest.id}`,
      title: `Nhận thưởng nhiệm vụ: ${quest.title}`,
    });
    return { quest: updatedQuest, xpAwarded: award.xpAdded };
  }

  async syncAchievements(
    profileId: string
  ): Promise<Array<{ code: string; title: string; unlockedAt: string }>> {
    const [
      achievements,
      progressRows,
      sessions,
      attempts,
      profile,
    ] = await Promise.all([
      this.db.getAll<DemoAchievementStateEntity>("achievements"),
      this.db.getAll<any>("lessonProgress"),
      this.db.getAll<any>("studySessions"),
      this.db.getAll<any>("assessmentAttempts"),
      this.db.get<DemoFamilySubProfile>("profiles", profileId),
    ]);

    const userAchievements = achievements.filter((a) => a.profileId === profileId);
    const completedLessonsCount = progressRows.filter(
      (p) => p.profileId === profileId && p.status === "COMPLETED"
    ).length;
    const totalStudyMinutes = Math.round(
      sessions
        .filter((s) => s.profileId === profileId)
        .reduce((sum, s) => sum + Number(s.durationSeconds || 0), 0) / 60
    );
    const completedAssessments = attempts.filter(
      (a) => a.profileId === profileId
    ).length;
    const streakDays = profile
      ? buildStreakOverview(ensureProfileStreakState(profile)).currentStreak
      : 0;

    const now = new Date().toISOString();
    const newlyUnlocked: Array<{ code: string; title: string; unlockedAt: string }> = [];

    for (const ach of userAchievements) {
      let currentValue = ach.currentValue;
      if (ach.conditionType === "lessons_completed") {
        currentValue = completedLessonsCount;
      } else if (ach.conditionType === "study_minutes") {
        currentValue = totalStudyMinutes;
      } else if (ach.conditionType === "assessments_completed") {
        currentValue = completedAssessments;
      } else if (ach.conditionType === "streak_days") {
        currentValue = streakDays;
      } else if (ach.conditionType === "xp_earned") {
        currentValue = profile?.xp ?? 0;
      }

      const progressPercent = Math.min(
        100,
        Math.round((currentValue / Math.max(1, ach.conditionThreshold)) * 100)
      );
      const shouldUnlock = currentValue >= ach.conditionThreshold;
      const wasUnlocked = ach.isUnlocked;

      if (
        currentValue !== ach.currentValue ||
        progressPercent !== ach.progressPercent ||
        shouldUnlock !== wasUnlocked
      ) {
        const unlockedAt = wasUnlocked
          ? ach.unlockedAt
          : shouldUnlock
            ? now
            : null;
        await this.db.put("achievements", {
          ...ach,
          currentValue,
          progressPercent,
          isUnlocked: shouldUnlock,
          unlockedAt,
        });
        if (!wasUnlocked && shouldUnlock && unlockedAt) {
          newlyUnlocked.push({
            code: ach.code,
            title: ach.title,
            unlockedAt,
          });
        }
      }
    }

    return newlyUnlocked;
  }
}
