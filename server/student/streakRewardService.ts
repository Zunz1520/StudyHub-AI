import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminServiceClient } from "../middleware/auth";
import {
  computeStreakFromQualifiedActivityTimestamps,
  createEmptyVip2RewardState,
  isQualifyingStudyActivity,
  MIN_QUALIFYING_STUDY_SECONDS,
  resolveValidTimeZone,
  type QualifyingStudyActivityType,
  type StreakOverviewPayload,
  type StreakVip2GrantHistoryItem,
  type StreakVip2RewardState,
} from "../../src/lib/streakRewardEngine";

interface LearningActivityRow {
  id?: string;
  event_type: string;
  duration_seconds?: number | null;
  dedup_key?: string | null;
  occurred_at: string;
  metadata?: Record<string, unknown> | null;
}

function reconstructVip2StateFromRows(rows: LearningActivityRow[]): StreakVip2RewardState {
  const grants: StreakVip2GrantHistoryItem[] = [];

  for (const row of rows) {
    const meta = row.metadata;
    if (!meta || meta.rewardType !== "STREAK_VIP_2") continue;
    const milestoneDays = Number(meta.milestoneDays ?? 0);
    const streakEpoch = Number(meta.streakEpoch ?? 1);
    const periodStartDate =
      typeof meta.periodStartDate === "string" ? meta.periodStartDate : null;
    const periodEndDate =
      typeof meta.periodEndDate === "string" ? meta.periodEndDate : null;
    const grantedAt =
      typeof meta.grantedAt === "string" ? meta.grantedAt : row.occurred_at;

    if (!milestoneDays || !periodStartDate || !periodEndDate) continue;

    grants.push({
      id: typeof meta.id === "string" ? meta.id : String(row.id ?? row.dedup_key ?? grantedAt),
      milestoneDays,
      streakEpoch,
      durationDays: 15,
      grantedAt,
      periodStartDate,
      periodEndDate,
      stacked: Boolean(meta.stacked),
    });
  }

  if (grants.length === 0) {
    return createEmptyVip2RewardState();
  }

  const asc = [...grants].sort((a, b) => a.grantedAt.localeCompare(b.grantedAt));
  const latest = asc[asc.length - 1];

  // Trace contiguous stacked window start date
  let windowStart = asc[0].periodStartDate;
  for (let i = 1; i < asc.length; i++) {
    if (!asc[i].stacked) {
      windowStart = asc[i].periodStartDate;
    }
  }

  return {
    rewardTier: "VIP_2",
    mappedSubscriptionTier: "PRO",
    activeStartDate: windowStart,
    activeEndDate: latest.periodEndDate,
    grantedMilestoneKeys: asc.map((g) => `${g.streakEpoch}:${g.milestoneDays}`),
    history: [...asc].reverse(),
  };
}

function extractQualifyingActivities(rows: LearningActivityRow[]): Array<{
  activityType: QualifyingStudyActivityType;
  activityId?: string | null;
  durationSeconds?: number;
  occurredAt: string;
}> {
  const result: Array<{
    activityType: QualifyingStudyActivityType;
    activityId?: string | null;
    durationSeconds?: number;
    occurredAt: string;
  }> = [];

  for (const row of rows) {
    const occurredAt = String(row.occurred_at ?? "");
    if (!occurredAt) continue;

    if (row.event_type === "lesson_completed") {
      result.push({
        activityType: "lesson_completed",
        activityId: row.dedup_key ?? row.id ?? null,
        occurredAt,
      });
    } else if (
      row.event_type === "assessment_completed" ||
      row.event_type === "practice_completed"
    ) {
      result.push({
        activityType: "quiz_completed",
        activityId: row.dedup_key ?? row.id ?? null,
        durationSeconds: Number(row.duration_seconds ?? 0),
        occurredAt,
      });
    } else if (row.event_type === "study_session_completed") {
      const durationSeconds = Number(row.duration_seconds ?? 0);
      if (durationSeconds >= MIN_QUALIFYING_STUDY_SECONDS) {
        const sessionType = row.metadata?.session_type;
        result.push({
          activityType:
            sessionType === "pomodoro"
              ? "pomodoro_completed"
              : "verified_study_session",
          activityId: row.dedup_key ?? row.id ?? null,
          durationSeconds,
          occurredAt,
        });
      }
    }
  }

  return result;
}

async function fetchUserActivityRows(
  client: SupabaseClient,
  userId: string
): Promise<LearningActivityRow[]> {
  try {
    const query = client
      .from("learning_activity_events")
      .select("id, event_type, duration_seconds, dedup_key, occurred_at, metadata")
      .eq("user_id", userId);

    const ordered =
      typeof (query as any).order === "function"
        ? (query as any).order("occurred_at", { ascending: true })
        : query;

    const { data, error } = await ordered;
    if (error || !Array.isArray(data)) {
      return [];
    }
    return data as LearningActivityRow[];
  } catch {
    return [];
  }
}

export async function getUserStreakOverview(
  supabase: SupabaseClient,
  userId: string,
  options: { timeZone?: string | null; now?: Date } = {}
): Promise<StreakOverviewPayload> {
  const now = options.now ?? new Date();
  const tz = resolveValidTimeZone(options.timeZone);
  const rows = await fetchUserActivityRows(supabase, userId);

  const persistedVip2 = reconstructVip2StateFromRows(rows);
  const activities = extractQualifyingActivities(rows);

  const { overview } = computeStreakFromQualifiedActivityTimestamps(
    userId,
    activities,
    persistedVip2,
    now,
    tz,
    { autoGrantMilestones: false }
  );

  return overview;
}

export async function syncUserStreakAndVip2(
  supabase: SupabaseClient,
  userId: string,
  input: {
    activityType: QualifyingStudyActivityType | string;
    activityId?: string | null;
    durationSeconds?: number;
    occurredAt?: Date | string;
    timeZone?: string | null;
    serviceClientOverride?: SupabaseClient | null;
  }
): Promise<{
  overview: StreakOverviewPayload;
  newlyGrantedVip2: StreakVip2GrantHistoryItem | null;
}> {
  const now =
    input.occurredAt instanceof Date
      ? input.occurredAt
      : input.occurredAt
        ? new Date(input.occurredAt)
        : new Date();
  const tz = resolveValidTimeZone(input.timeZone);

  if (
    !isQualifyingStudyActivity({
      activityType: input.activityType,
      durationSeconds: input.durationSeconds,
    })
  ) {
    const overview = await getUserStreakOverview(supabase, userId, {
      timeZone: tz,
      now,
    });
    return { overview, newlyGrantedVip2: null };
  }

  const rows = await fetchUserActivityRows(supabase, userId);
  const persistedVip2 = reconstructVip2StateFromRows(rows);
  const persistedKeys = new Set(persistedVip2.grantedMilestoneKeys);
  const activities = extractQualifyingActivities(rows);

  const { state, overview } = computeStreakFromQualifiedActivityTimestamps(
    userId,
    activities,
    persistedVip2,
    now,
    tz,
    { autoGrantMilestones: true }
  );

  let newlyGrantedVip2: StreakVip2GrantHistoryItem | null = null;
  const unpersistedGrants = state.vip2Reward.history.filter(
    (g) => !persistedKeys.has(`${g.streakEpoch}:${g.milestoneDays}`)
  );

  if (unpersistedGrants.length > 0) {
    const newest = unpersistedGrants[0];
    const dedupKey = `vip2-reward:${newest.streakEpoch}:${newest.milestoneDays}`;
    try {
      await supabase.from("learning_activity_events").upsert(
        {
          user_id: userId,
          event_type: "goal_completed",
          subject: null,
          curriculum_id: null,
          knowledge_node_id: null,
          reference_id: null,
          duration_seconds: 0,
          dedup_key: dedupKey,
          occurred_at: newest.grantedAt,
          metadata: {
            rewardType: "STREAK_VIP_2",
            title: `Nhận thưởng ${newest.durationDays} ngày VIP 2 (Streak ${newest.milestoneDays} ngày)`,
            id: newest.id,
            milestoneDays: newest.milestoneDays,
            streakEpoch: newest.streakEpoch,
            durationDays: newest.durationDays,
            grantedAt: newest.grantedAt,
            periodStartDate: newest.periodStartDate,
            periodEndDate: newest.periodEndDate,
            stacked: newest.stacked,
          },
        },
        { onConflict: "user_id,dedup_key", ignoreDuplicates: true }
      );
      newlyGrantedVip2 = newest;
    } catch {
      // Non-blocking audit persistence
    }
  }

  // Sync profiles.current_streak via service role when available
  try {
    const adminClient = input.serviceClientOverride ?? createAdminServiceClient();
    if (adminClient) {
      await adminClient
        .from("profiles")
        .update({ current_streak: overview.currentStreak })
        .eq("id", userId);
    }
  } catch {
    // Non-blocking profile sync
  }

  return {
    overview,
    newlyGrantedVip2,
  };
}
