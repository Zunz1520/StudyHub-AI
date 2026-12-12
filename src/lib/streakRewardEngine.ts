export type SubscriptionTierValue = "FREE" | "PLUS" | "PRO" | "FAMILY";

export type QualifyingStudyActivityType =
  | "lesson_completed"
  | "quiz_completed"
  | "pomodoro_completed"
  | "verified_study_session";

export type StreakMaintenanceStatus =
  | "not_started"
  | "maintained_today"
  | "pending_today"
  | "broken";

export interface StreakVip2GrantHistoryItem {
  id: string;
  milestoneDays: number;
  streakEpoch: number;
  durationDays: 15;
  grantedAt: string;
  periodStartDate: string;
  periodEndDate: string;
  stacked: boolean;
}

export interface StreakVip2RewardState {
  rewardTier: "VIP_2";
  mappedSubscriptionTier: "PRO";
  activeStartDate: string | null;
  activeEndDate: string | null;
  grantedMilestoneKeys: string[];
  history: StreakVip2GrantHistoryItem[];
}

export interface UserStreakStorageState {
  userId: string;
  currentStreak: number;
  longestStreak: number;
  lastStudyDate: string | null;
  studiedDates: string[];
  streakEpoch: number;
  processedActivityIds: string[];
  vip2Reward: StreakVip2RewardState;
  updatedAt: string;
}

export interface StreakOverviewPayload {
  userId: string;
  timeZone: string;
  todayLocalDate: string;
  currentStreak: number;
  longestStreak: number;
  lastStudyDate: string | null;
  studiedDates: string[];
  studiedToday: boolean;
  maintenanceStatus: StreakMaintenanceStatus;
  cycleProgressDays: number;
  cycleTargetDays: 30;
  nextMilestoneDays: number;
  daysUntilNextMilestone: number;
  justReachedMilestone: number | null;
  milestoneMessage: string;
  vip2: {
    isActive: boolean;
    rewardTier: "VIP_2";
    mappedSubscriptionTier: "PRO";
    startDate: string | null;
    endDate: string | null;
    remainingMs: number;
    remainingDays: number;
    remainingHours: number;
    remainingLabel: string;
    grantedMilestones: number[];
    history: StreakVip2GrantHistoryItem[];
  };
}

export interface RecordQualifyingStudyInput {
  activityType: QualifyingStudyActivityType;
  activityId?: string | null;
  durationSeconds?: number;
  occurredAt?: Date | string | number;
  timeZone?: string | null;
}

export interface RecordQualifyingStudyResult {
  qualified: boolean;
  deduplicated: boolean;
  streakIncremented: boolean;
  activityLocalDate: string;
  newlyGrantedVip2: StreakVip2GrantHistoryItem | null;
  state: UserStreakStorageState;
  overview: StreakOverviewPayload;
}

export const STREAK_MILESTONE_INTERVAL_DAYS = 30;
export const VIP2_REWARD_DURATION_DAYS = 15;
export const MIN_QUALIFYING_STUDY_SECONDS = 300; // 5 minutes for Pomodoro/study sessions
const DAY_MS = 86_400_000;

const TIER_RANK: Record<SubscriptionTierValue, number> = {
  FREE: 0,
  PLUS: 1,
  PRO: 2,
  FAMILY: 3,
};

export function resolveValidTimeZone(preferred?: string | null): string {
  const candidates = [
    preferred?.trim(),
    (() => {
      try {
        return Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        return undefined;
      }
    })(),
    "Asia/Ho_Chi_Minh",
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      new Intl.DateTimeFormat("en-CA", { timeZone: candidate });
      return candidate;
    } catch {
      // Ignore invalid timezone identifier
    }
  }
  return "Asia/Ho_Chi_Minh";
}

export function formatLocalDateKey(
  input: Date | number | string = new Date(),
  timeZone?: string | null
): string {
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) {
    throw new Error("Ngày giờ không hợp lệ.");
  }

  if (timeZone) {
    const tz = resolveValidTimeZone(timeZone);
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(d);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const day = parts.find((p) => p.type === "day")?.value;
    if (y && m && day) {
      return `${y}-${m}-${day}`;
    }
  }

  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseLocalDateKeyToUtcMs(dateKey: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey.trim());
  if (!match) {
    throw new Error(`Invalid local date key: ${dateKey}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Date.UTC(year, month - 1, day);
}

export function diffLocalDateKeys(earlierKey: string, laterKey: string): number {
  const a = parseLocalDateKeyToUtcMs(earlierKey);
  const b = parseLocalDateKeyToUtcMs(laterKey);
  return Math.round((b - a) / DAY_MS);
}

export function addDaysToLocalDateKey(dateKey: string, deltaDays: number): string {
  const baseMs = parseLocalDateKeyToUtcMs(dateKey);
  return new Date(baseMs + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

export function createEmptyVip2RewardState(): StreakVip2RewardState {
  return {
    rewardTier: "VIP_2",
    mappedSubscriptionTier: "PRO",
    activeStartDate: null,
    activeEndDate: null,
    grantedMilestoneKeys: [],
    history: [],
  };
}

export function createInitialUserStreakState(
  userId: string,
  now: Date = new Date()
): UserStreakStorageState {
  return {
    userId,
    currentStreak: 0,
    longestStreak: 0,
    lastStudyDate: null,
    studiedDates: [],
    streakEpoch: 1,
    processedActivityIds: [],
    vip2Reward: createEmptyVip2RewardState(),
    updatedAt: now.toISOString(),
  };
}

export function isQualifyingStudyActivity(input: {
  activityType: string;
  durationSeconds?: number;
}): boolean {
  if (
    input.activityType === "lesson_completed" ||
    input.activityType === "quiz_completed"
  ) {
    return true;
  }

  if (
    input.activityType === "pomodoro_completed" ||
    input.activityType === "verified_study_session"
  ) {
    const secs = Number(input.durationSeconds ?? 0);
    return Number.isFinite(secs) && secs >= MIN_QUALIFYING_STUDY_SECONDS;
  }

  return false;
}

export function formatRemainingDurationVi(remainingMs: number): string {
  if (remainingMs <= 0) return "Đã hết hạn";
  const totalHours = Math.floor(remainingMs / 3_600_000);
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;
  if (days > 0 && hours > 0) {
    return `Còn ${days} ngày ${hours} giờ`;
  }
  if (days > 0) {
    return `Còn ${days} ngày`;
  }
  const mins = Math.max(1, Math.floor(remainingMs / 60_000));
  return hours > 0 ? `Còn ${hours} giờ` : `Còn ${mins} phút`;
}

export function buildStreakOverview(
  state: UserStreakStorageState,
  now: Date = new Date(),
  timeZone?: string | null
): StreakOverviewPayload {
  const tz = resolveValidTimeZone(timeZone);
  const todayLocalDate = formatLocalDateKey(now, tz);
  const uniqueDates = Array.from(new Set(state.studiedDates)).sort();

  let effectiveCurrentStreak = 0;
  let maintenanceStatus: StreakMaintenanceStatus = "not_started";
  let studiedToday = false;

  if (state.lastStudyDate) {
    const gap = diffLocalDateKeys(state.lastStudyDate, todayLocalDate);
    if (gap <= 0) {
      effectiveCurrentStreak = Math.max(0, state.currentStreak);
      studiedToday = true;
      maintenanceStatus = effectiveCurrentStreak > 0 ? "maintained_today" : "not_started";
    } else if (gap === 1) {
      effectiveCurrentStreak = Math.max(0, state.currentStreak);
      maintenanceStatus = effectiveCurrentStreak > 0 ? "pending_today" : "not_started";
    } else {
      effectiveCurrentStreak = 0;
      maintenanceStatus = "broken";
    }
  }

  const longestStreak = Math.max(state.longestStreak, effectiveCurrentStreak);

  const reachedExactMilestone =
    effectiveCurrentStreak >= STREAK_MILESTONE_INTERVAL_DAYS &&
    effectiveCurrentStreak % STREAK_MILESTONE_INTERVAL_DAYS === 0;

  const justReachedMilestone =
    reachedExactMilestone && studiedToday ? effectiveCurrentStreak : null;

  const nextMilestoneDays =
    effectiveCurrentStreak === 0
      ? STREAK_MILESTONE_INTERVAL_DAYS
      : reachedExactMilestone
        ? effectiveCurrentStreak + STREAK_MILESTONE_INTERVAL_DAYS
        : (Math.floor(effectiveCurrentStreak / STREAK_MILESTONE_INTERVAL_DAYS) + 1) *
          STREAK_MILESTONE_INTERVAL_DAYS;

  const cycleProgressDays =
    effectiveCurrentStreak === 0
      ? 0
      : reachedExactMilestone
        ? STREAK_MILESTONE_INTERVAL_DAYS
        : effectiveCurrentStreak % STREAK_MILESTONE_INTERVAL_DAYS;

  const daysUntilNextMilestone =
    effectiveCurrentStreak === 0
      ? STREAK_MILESTONE_INTERVAL_DAYS
      : reachedExactMilestone
        ? 0
        : STREAK_MILESTONE_INTERVAL_DAYS - cycleProgressDays;

  const milestoneMessage = justReachedMilestone
    ? `Chúc mừng! Bạn đã đạt cột mốc ${justReachedMilestone} ngày liên tiếp và nhận ${VIP2_REWARD_DURATION_DAYS} ngày VIP 2!`
    : daysUntilNextMilestone === STREAK_MILESTONE_INTERVAL_DAYS
      ? `Học liên tiếp ${STREAK_MILESTONE_INTERVAL_DAYS} ngày để nhận ${VIP2_REWARD_DURATION_DAYS} ngày VIP 2!`
      : `Bạn còn ${daysUntilNextMilestone} ngày nữa để nhận ${VIP2_REWARD_DURATION_DAYS} ngày VIP 2!`;

  const vip2EndMs = state.vip2Reward.activeEndDate
    ? Date.parse(state.vip2Reward.activeEndDate)
    : 0;
  const nowMs = now.getTime();
  const isVip2Active = Number.isFinite(vip2EndMs) && vip2EndMs > nowMs;
  const remainingMs = isVip2Active ? vip2EndMs - nowMs : 0;
  const remainingDays = isVip2Active ? Math.floor(remainingMs / DAY_MS) : 0;
  const remainingHours = isVip2Active
    ? Math.floor((remainingMs % DAY_MS) / 3_600_000)
    : 0;

  const grantedMilestones = Array.from(
    new Set(state.vip2Reward.history.map((h) => h.milestoneDays))
  ).sort((a, b) => a - b);

  return {
    userId: state.userId,
    timeZone: tz,
    todayLocalDate,
    currentStreak: effectiveCurrentStreak,
    longestStreak,
    lastStudyDate: state.lastStudyDate,
    studiedDates: uniqueDates,
    studiedToday,
    maintenanceStatus,
    cycleProgressDays,
    cycleTargetDays: STREAK_MILESTONE_INTERVAL_DAYS,
    nextMilestoneDays,
    daysUntilNextMilestone,
    justReachedMilestone,
    milestoneMessage,
    vip2: {
      isActive: isVip2Active,
      rewardTier: "VIP_2",
      mappedSubscriptionTier: "PRO",
      startDate: isVip2Active ? state.vip2Reward.activeStartDate : null,
      endDate: isVip2Active ? state.vip2Reward.activeEndDate : null,
      remainingMs,
      remainingDays,
      remainingHours,
      remainingLabel: isVip2Active
        ? formatRemainingDurationVi(remainingMs)
        : "Chưa kích hoạt",
      grantedMilestones,
      history: [...state.vip2Reward.history].sort((a, b) =>
        b.grantedAt.localeCompare(a.grantedAt)
      ),
    },
  };
}

export function grantVip2MilestoneReward(
  vip2Reward: StreakVip2RewardState,
  params: {
    milestoneDays: number;
    streakEpoch: number;
    grantedAt: Date;
  }
): {
  updated: StreakVip2RewardState;
  grantedItem: StreakVip2GrantHistoryItem | null;
} {
  const milestoneKey = `${params.streakEpoch}:${params.milestoneDays}`;
  if (vip2Reward.grantedMilestoneKeys.includes(milestoneKey)) {
    return { updated: vip2Reward, grantedItem: null };
  }

  const nowMs = params.grantedAt.getTime();
  const existingEndMs = vip2Reward.activeEndDate
    ? Date.parse(vip2Reward.activeEndDate)
    : 0;
  const isCurrentlyActive = Number.isFinite(existingEndMs) && existingEndMs > nowMs;

  const periodStartMs = isCurrentlyActive ? existingEndMs : nowMs;
  const periodEndMs = periodStartMs + VIP2_REWARD_DURATION_DAYS * DAY_MS;

  const activeStartDate =
    isCurrentlyActive && vip2Reward.activeStartDate
      ? vip2Reward.activeStartDate
      : new Date(nowMs).toISOString();
  const activeEndDate = new Date(periodEndMs).toISOString();

  const grantedItem: StreakVip2GrantHistoryItem = {
    id: `vip2-${params.streakEpoch}-${params.milestoneDays}-${nowMs}`,
    milestoneDays: params.milestoneDays,
    streakEpoch: params.streakEpoch,
    durationDays: VIP2_REWARD_DURATION_DAYS,
    grantedAt: new Date(nowMs).toISOString(),
    periodStartDate: new Date(periodStartMs).toISOString(),
    periodEndDate: activeEndDate,
    stacked: isCurrentlyActive,
  };

  return {
    grantedItem,
    updated: {
      rewardTier: "VIP_2",
      mappedSubscriptionTier: "PRO",
      activeStartDate,
      activeEndDate,
      grantedMilestoneKeys: [...vip2Reward.grantedMilestoneKeys, milestoneKey],
      history: [grantedItem, ...vip2Reward.history].slice(0, 30),
    },
  };
}

export function recordQualifyingStudyActivity(
  currentState: UserStreakStorageState,
  input: RecordQualifyingStudyInput
): RecordQualifyingStudyResult {
  const occurredAt =
    input.occurredAt instanceof Date
      ? input.occurredAt
      : input.occurredAt !== undefined
        ? new Date(input.occurredAt)
        : new Date();
  const tz = resolveValidTimeZone(input.timeZone);
  const activityLocalDate = formatLocalDateKey(occurredAt, tz);

  if (!isQualifyingStudyActivity(input)) {
    return {
      qualified: false,
      deduplicated: false,
      streakIncremented: false,
      activityLocalDate,
      newlyGrantedVip2: null,
      state: currentState,
      overview: buildStreakOverview(currentState, occurredAt, tz),
    };
  }

  const activityId = input.activityId?.trim() || null;
  if (activityId && currentState.processedActivityIds.includes(activityId)) {
    return {
      qualified: true,
      deduplicated: true,
      streakIncremented: false,
      activityLocalDate,
      newlyGrantedVip2: null,
      state: currentState,
      overview: buildStreakOverview(currentState, occurredAt, tz),
    };
  }

  const studiedSet = new Set(currentState.studiedDates);
  studiedSet.add(activityLocalDate);
  const nextStudiedDates = Array.from(studiedSet).sort();

  let nextCurrentStreak = currentState.currentStreak;
  let nextStreakEpoch = Math.max(1, currentState.streakEpoch || 1);
  let nextLastStudyDate = currentState.lastStudyDate;
  let streakIncremented = false;

  if (!currentState.lastStudyDate) {
    nextCurrentStreak = 1;
    nextLastStudyDate = activityLocalDate;
    streakIncremented = true;
  } else {
    const gap = diffLocalDateKeys(currentState.lastStudyDate, activityLocalDate);
    if (gap === 0) {
      // Same local day: do not increment streak again
      streakIncremented = false;
      nextLastStudyDate = currentState.lastStudyDate;
    } else if (gap === 1) {
      nextCurrentStreak = Math.max(0, currentState.currentStreak) + 1;
      nextLastStudyDate = activityLocalDate;
      streakIncremented = true;
    } else if (gap > 1) {
      // Missed >= 1 full local day: reset current streak and start a new epoch
      nextCurrentStreak = 1;
      nextStreakEpoch += 1;
      nextLastStudyDate = activityLocalDate;
      streakIncremented = true;
    } else {
      // Historical event earlier than lastStudyDate: record date without altering forward head streak
      streakIncremented = false;
    }
  }

  const nextLongestStreak = Math.max(currentState.longestStreak, nextCurrentStreak);
  let nextVip2Reward = currentState.vip2Reward;
  let newlyGrantedVip2: StreakVip2GrantHistoryItem | null = null;

  if (
    streakIncremented &&
    nextCurrentStreak >= STREAK_MILESTONE_INTERVAL_DAYS &&
    nextCurrentStreak % STREAK_MILESTONE_INTERVAL_DAYS === 0
  ) {
    const granted = grantVip2MilestoneReward(currentState.vip2Reward, {
      milestoneDays: nextCurrentStreak,
      streakEpoch: nextStreakEpoch,
      grantedAt: occurredAt,
    });
    nextVip2Reward = granted.updated;
    newlyGrantedVip2 = granted.grantedItem;
  }

  const nextProcessedIds = activityId
    ? [...currentState.processedActivityIds, activityId].slice(-200)
    : currentState.processedActivityIds;

  const nextState: UserStreakStorageState = {
    userId: currentState.userId,
    currentStreak: nextCurrentStreak,
    longestStreak: nextLongestStreak,
    lastStudyDate: nextLastStudyDate,
    studiedDates: nextStudiedDates,
    streakEpoch: nextStreakEpoch,
    processedActivityIds: nextProcessedIds,
    vip2Reward: nextVip2Reward,
    updatedAt: occurredAt.toISOString(),
  };

  return {
    qualified: true,
    deduplicated: false,
    streakIncremented,
    activityLocalDate,
    newlyGrantedVip2,
    state: nextState,
    overview: buildStreakOverview(nextState, occurredAt, tz),
  };
}

export function resolveEffectiveSubscription<T extends SubscriptionTierValue>(
  purchasedTier: T,
  vip2Reward: StreakVip2RewardState | null | undefined,
  now: Date = new Date()
): {
  purchasedTier: T;
  effectiveTier: SubscriptionTierValue;
  isVip2Active: boolean;
  vip2StartDate: string | null;
  vip2EndDate: string | null;
  remainingMs: number;
  remainingLabel: string;
  displayBadgeLabel: string;
} {
  const endMs = vip2Reward?.activeEndDate ? Date.parse(vip2Reward.activeEndDate) : 0;
  const nowMs = now.getTime();
  const isVip2Active = Boolean(Number.isFinite(endMs) && endMs > nowMs);
  const remainingMs = isVip2Active ? endMs - nowMs : 0;

  const effectiveTier: SubscriptionTierValue =
    isVip2Active && TIER_RANK.PRO > TIER_RANK[purchasedTier]
      ? "PRO"
      : purchasedTier;

  const displayBadgeLabel = isVip2Active
    ? purchasedTier === "FAMILY"
      ? "FAMILY + VIP 2"
      : "VIP 2"
    : purchasedTier;

  return {
    purchasedTier,
    effectiveTier,
    isVip2Active,
    vip2StartDate: isVip2Active ? vip2Reward?.activeStartDate ?? null : null,
    vip2EndDate: isVip2Active ? vip2Reward?.activeEndDate ?? null : null,
    remainingMs,
    remainingLabel: isVip2Active
      ? formatRemainingDurationVi(remainingMs)
      : "Không hoạt động",
    displayBadgeLabel,
  };
}

export function computeStreakFromQualifiedActivityTimestamps(
  userId: string,
  activities: Array<{
    activityType: QualifyingStudyActivityType;
    activityId?: string | null;
    durationSeconds?: number;
    occurredAt: string;
  }>,
  existingVip2Reward?: StreakVip2RewardState | null,
  now: Date = new Date(),
  timeZone?: string | null,
  options?: { autoGrantMilestones?: boolean }
): {
  state: UserStreakStorageState;
  overview: StreakOverviewPayload;
} {
  const tz = resolveValidTimeZone(timeZone);
  const autoGrantMilestones = options?.autoGrantMilestones ?? true;
  const sorted = [...activities].sort((a, b) =>
    a.occurredAt.localeCompare(b.occurredAt)
  );

  let state = createInitialUserStreakState(userId, now);
  if (existingVip2Reward) {
    state.vip2Reward = existingVip2Reward;
  }

  for (const act of sorted) {
    const res = recordQualifyingStudyActivity(state, {
      activityType: act.activityType,
      activityId: act.activityId,
      durationSeconds: act.durationSeconds,
      occurredAt: act.occurredAt,
      timeZone: tz,
    });
    state = res.state;
    if (!autoGrantMilestones && existingVip2Reward) {
      state = {
        ...state,
        vip2Reward: existingVip2Reward,
      };
    } else if (!autoGrantMilestones && !existingVip2Reward) {
      state = {
        ...state,
        vip2Reward: createEmptyVip2RewardState(),
      };
    }
  }

  return {
    state,
    overview: buildStreakOverview(state, now, tz),
  };
}
