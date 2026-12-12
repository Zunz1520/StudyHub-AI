import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  Award,
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Clock,
  Crown,
  Flame,
  History,
  Sparkles,
  Square,
  Trophy,
  UserCheck,
} from "lucide-react";
import { dbService, Profile } from "../../../lib/supabase";
import { useAuth } from "../../../contexts/AuthContext";
import { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import { studentApi } from "../../../lib/studentApi";
import { localDataProvider } from "../../../data/LocalDataProvider";
import { supabaseDataProvider } from "../../../data/SupabaseDataProvider";
import {
  addDaysToLocalDateKey,
  formatLocalDateKey,
  type StreakOverviewPayload,
} from "../../../lib/streakRewardEngine";
import type {
  DemoDailyQuest,
  DemoSubscriptionState,
  DemoXpHistoryItem,
} from "../../../data/demoTypes";
import type {
  DailyGoalStatus,
  StudentDashboardOverviewPayload,
} from "../../../types/student";

interface LearningJourneyPageProps {
  profile: Profile | null;
  isDemoMode?: boolean;
  sessionEpoch?: number;
  onProfileUpdate: (updated: Profile) => void;
  onOpenAuth: () => void;
  onNavigateTab: (
    tab: "todo" | "pricing" | "learning" | "pomodoro"
  ) => void;
}

function formatViDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function formatViDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function getShortWeekdayLabel(dateKey: string): string {
  const [y, m, d] = dateKey.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay();
  return day === 0 ? "CN" : `T${day + 1}`;
}

export default function LearningJourneyPage({
  profile: profileProp,
  isDemoMode: isDemoModeProp,
  sessionEpoch: sessionEpochProp,
  onProfileUpdate,
  onOpenAuth,
  onNavigateTab,
}: LearningJourneyPageProps) {
  const {
    status: authStatus,
    profile: ctxProfile,
    isDemoMode: ctxIsDemoMode,
    sessionEpoch: ctxSessionEpoch,
    refreshDemoProfile,
  } = useAuth();

  const profile = profileProp ?? ctxProfile;
  const isDemoMode = isDemoModeProp ?? ctxIsDemoMode;
  const sessionEpoch = sessionEpochProp ?? ctxSessionEpoch;

  const [notif, setNotif] = useState<{
    text: string;
    type: "success" | "info";
  } | null>(null);

  const showNotif = useCallback(
    (text: string, type: "success" | "info" = "success") => {
      setNotif({ text, type });
      setTimeout(() => {
        setNotif((prev) => (prev?.text === text ? null : prev));
      }, 3600);
    },
    []
  );

  const [isCheckedIn, setIsCheckedIn] = useState(false);
  const [calendarView, setCalendarView] = useState<"week" | "month">("week");
  const [overview, setOverview] = useState<StudentDashboardOverviewPayload | null>(null);
  const [streakOverview, setStreakOverview] = useState<StreakOverviewPayload | null>(null);
  const [dailyQuests, setDailyQuests] = useState<DemoDailyQuest[]>([]);
  const [xpHistory, setXpHistory] = useState<DemoXpHistoryItem[]>([]);
  const [xpSummary, setXpSummary] = useState<{
    totalXp: number;
    level: number;
    xpPerLevel: number;
  }>({
    totalXp: profile?.xp ?? 0,
    level: Math.max(1, Math.floor((profile?.xp ?? 0) / 180) + 1),
    xpPerLevel: 180,
  });
  const [subscriptionState, setSubscriptionState] = useState<DemoSubscriptionState | null>(null);
  const [claimingQuestId, setClaimingQuestId] = useState<string | null>(null);

  const isUserLoggedIn = Boolean(
    profile && profile.id !== "offline-user" && !isAuthBlockedStatus(authStatus)
  );
  const canQueryBackend = Boolean(
    authStatus === "AUTHENTICATED" && isUserLoggedIn
  );

  useEffect(() => {
    if (!isUserLoggedIn || !profile?.id) return;
    if (isDemoMode) {
      const todayKey = `studyhub_demo_checkin_${profile.id}`;
      const todayDate = formatLocalDateKey(new Date());
      setIsCheckedIn(localStorage.getItem(todayKey) === todayDate);
      return;
    }
    const lastCheckIn = localStorage.getItem(`ai_study_last_checkin_${profile.id}`);
    setIsCheckedIn(lastCheckIn === new Date().toDateString());
  }, [isDemoMode, isUserLoggedIn, profile?.id]);

  const loadJourneyData = useCallback(async () => {
    try {
      if (isDemoMode) {
        const [quests, sub, streak, xpData] = await Promise.all([
          localDataProvider.listDailyQuests(),
          localDataProvider.getSubscriptionState(),
          localDataProvider.getStreakOverview(),
          localDataProvider.listXpHistory(),
        ]);
        setDailyQuests(quests);
        setSubscriptionState(sub);
        setStreakOverview(streak);
        setXpHistory(xpData.items);
        setXpSummary({
          totalXp: xpData.totalXp,
          level: xpData.level,
          xpPerLevel: xpData.xpPerLevel,
        });
        setOverview(null);
        return;
      }

      if (canQueryBackend) {
        const [dashData, streak, sub, xpData] = await Promise.all([
          studentApi.getDashboardOverview().catch(() => null),
          studentApi.getStreakOverview().catch(() => null),
          supabaseDataProvider.getSubscriptionState().catch(() => null),
          studentApi.getXpHistory().catch(() => null),
        ]);
        setOverview(dashData);
        if (streak) setStreakOverview(streak);
        if (sub) setSubscriptionState(sub);
        if (xpData) {
          setXpHistory(xpData.items);
          setXpSummary({
            totalXp: xpData.totalXp,
            level: xpData.level,
            xpPerLevel: xpData.xpPerLevel,
          });
        }
      } else {
        setOverview(null);
        setStreakOverview(null);
        setSubscriptionState(null);
        setXpHistory([]);
      }
    } catch {
      // Non-fatal fallback
    }
  }, [canQueryBackend, isDemoMode]);

  useEffect(() => {
    loadJourneyData();
  }, [loadJourneyData, sessionEpoch]);

  const handleCheckIn = async () => {
    if (!profile || !isUserLoggedIn) return;
    const todayStr = new Date().toDateString();
    if (isCheckedIn) {
      showNotif("Bạn đã điểm danh nhận XP hôm nay rồi.", "info");
      return;
    }

    try {
      if (isDemoMode) {
        const res = await localDataProvider.performDemoCheckIn();
        await Promise.all([refreshDemoProfile(), loadJourneyData()]);
        setIsCheckedIn(true);
        showNotif(
          res.alreadyCheckedInToday
            ? "Bạn đã điểm danh nhận XP hôm nay rồi."
            : "Điểm danh thành công! +15 XP (hoàn thành bài học hoặc phiên tập trung >= 5 phút để tăng Streak)."
        );
        return;
      }

      const { updatedProfile, alreadyCheckedInToday } =
        await dbService.recordProfileActivity("daily_checkin");
      if (updatedProfile) {
        onProfileUpdate(updatedProfile);
      }
      localStorage.setItem(`ai_study_last_checkin_${profile.id}`, todayStr);
      setIsCheckedIn(true);
      await loadJourneyData();
      showNotif(
        alreadyCheckedInToday
          ? "Bạn đã điểm danh nhận XP hôm nay rồi."
          : "Điểm danh thành công! +15 XP."
      );
    } catch (err) {
      showNotif(
        err instanceof Error ? err.message : "Đã xảy ra lỗi khi đồng bộ điểm danh.",
        "info"
      );
    }
  };

  const handleClaimQuest = async (questId: string) => {
    if (!isDemoMode || claimingQuestId) return;
    setClaimingQuestId(questId);
    try {
      const res = await localDataProvider.claimDailyQuest(questId);
      await Promise.all([loadJourneyData(), refreshDemoProfile()]);
      if (res.xpAwarded > 0) {
        showNotif(`Đã nhận thưởng nhiệm vụ ngày +${res.xpAwarded} XP!`);
      }
    } catch (err: any) {
      showNotif(err?.message || "Không thể nhận thưởng nhiệm vụ.", "info");
    } finally {
      setClaimingQuestId(null);
    }
  };

  const handleToggleGoalStatus = async (goalId: string, nextStatus: DailyGoalStatus) => {
    try {
      await studentApi.updateDailyGoal(goalId, { status: nextStatus });
      await loadJourneyData();
      if (nextStatus === "COMPLETED") {
        showNotif("Đã hoàn thành nhiệm vụ học tập.");
      }
    } catch (err: any) {
      showNotif(err?.message || "Không thể cập nhật nhiệm vụ.", "info");
    }
  };

  const studiedDateSet = useMemo(
    () => new Set(streakOverview?.studiedDates ?? []),
    [streakOverview?.studiedDates]
  );

  const todayLocalKey =
    streakOverview?.todayLocalDate ?? formatLocalDateKey(new Date());

  const recent7Days = useMemo(() => {
    return Array.from({ length: 7 }, (_, idx) => {
      const dateKey = addDaysToLocalDateKey(todayLocalKey, idx - 6);
      const dayNumber = Number(dateKey.slice(8, 10));
      return {
        dateKey,
        dayNumber,
        weekday: getShortWeekdayLabel(dateKey),
        isToday: dateKey === todayLocalKey,
        completed: studiedDateSet.has(dateKey),
      };
    });
  }, [studiedDateSet, todayLocalKey]);

  const monthGrid = useMemo(() => {
    const [yearStr, monthStr] = todayLocalKey.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const firstDay = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7;

    const cells: Array<{
      key: string;
      dayNumber: number | null;
      dateKey: string | null;
      isToday: boolean;
      completed: boolean;
    }> = [];

    for (let i = 0; i < startOffset; i++) {
      cells.push({
        key: `pad-${i}`,
        dayNumber: null,
        dateKey: null,
        isToday: false,
        completed: false,
      });
    }

    for (let d = 1; d <= daysInMonth; d++) {
      const dateKey = `${yearStr}-${monthStr}-${String(d).padStart(2, "0")}`;
      cells.push({
        key: dateKey,
        dayNumber: d,
        dateKey,
        isToday: dateKey === todayLocalKey,
        completed: studiedDateSet.has(dateKey),
      });
    }

    return {
      monthLabel: `Tháng ${month}/${year}`,
      cells,
    };
  }, [studiedDateSet, todayLocalKey]);

  const totalXp = profile?.xp ?? xpSummary.totalXp ?? 0;
  const xpPerLevel = xpSummary.xpPerLevel || 180;
  const currentLevel = Math.max(1, Math.floor(totalXp / xpPerLevel) + 1);
  const xpIntoCurrentLevel = totalXp % xpPerLevel;
  const xpProgressPercent = Math.round((xpIntoCurrentLevel / xpPerLevel) * 100);
  const xpRemainingToNextLevel = xpPerLevel - xpIntoCurrentLevel;

  const currentStreak =
    streakOverview?.currentStreak ?? (isDemoMode ? profile?.current_streak ?? 0 : 0);
  const longestStreak = streakOverview?.longestStreak ?? currentStreak;
  const cycleProgress =
    streakOverview?.cycleProgressDays ??
    (currentStreak > 0 ? currentStreak % 30 || 30 : 0);
  const cyclePercent = Math.min(100, Math.round((cycleProgress / 30) * 100));

  const maintenanceLabel =
    streakOverview?.maintenanceStatus === "maintained_today"
      ? "Đã duy trì hôm nay"
      : streakOverview?.maintenanceStatus === "pending_today"
        ? "Chờ hoạt động học hôm nay"
        : streakOverview?.maintenanceStatus === "broken"
          ? "Chuỗi trước đã gián đoạn"
          : "Chưa bắt đầu chuỗi học";

  const todayTasks = overview?.todayTasks ?? [];
  const purchasedTier =
    subscriptionState?.purchasedTier ?? subscriptionState?.activeTier ?? "FREE";
  const isVip2Active = Boolean(
    streakOverview?.vip2?.isActive || subscriptionState?.isVip2Active
  );
  const vip2StartDate =
    streakOverview?.vip2?.startDate ?? subscriptionState?.vip2StartDate ?? null;
  const vip2EndDate =
    streakOverview?.vip2?.endDate ?? subscriptionState?.vip2EndDate ?? null;
  const vip2RemainingLabel = streakOverview?.vip2?.isActive
    ? streakOverview.vip2.remainingLabel
    : subscriptionState?.vip2RemainingLabel ?? "Chưa kích hoạt";
  const vip2History = streakOverview?.vip2?.history ?? [];

  return (
    <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6 space-y-6 max-w-5xl mx-auto w-full pb-16 custom-scrollbar">
      {notif && (
        <div
          role="status"
          className={`fixed top-16 right-6 z-50 px-4 py-2.5 rounded-xl border text-xs font-medium ${
            notif.type === "success"
              ? "bg-[#E4EEE9] border-[#087D60]/30 text-[#244B3B]"
              : "bg-[#FCFCF9] border-[#E7E5DB] text-[#30342F]"
          }`}
        >
          {notif.text}
        </div>
      )}

      <header className="space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#087D60] dark:text-[#55C7A6]">
          StudyHub 2.0 · Tiến trình & Động lực
        </p>
        <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#244B3B] dark:text-[#F1EFE6] tracking-tight">
          Hành trình học tập
        </h1>
        <p className="text-xs sm:text-sm text-[#858579] dark:text-[#9BA59B]">
          Theo dõi chuỗi ngày học thực chất, nhiệm vụ hằng ngày, tích lũy XP và phần thưởng VIP 2.
        </p>
      </header>

      {/* A. STREAK – CHUỖI NGÀY HỌC */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#F6EEDF] dark:bg-[#2B2418] border border-[#DFC99B] flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5 text-[#B47B2B]" />
            </div>
            <div>
              <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                Streak – Chuỗi ngày học
              </h2>
              <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
                {maintenanceLabel} · Múi giờ {streakOverview?.timeZone ?? "Asia/Ho_Chi_Minh"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-5 text-right">
            <div>
              <div className="text-[11px] text-[#858579]">Chuỗi hiện tại</div>
              <div className="font-mono tabular-nums text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                {currentStreak} ngày
              </div>
            </div>
            <div className="h-8 w-px bg-[#E7E5DB] dark:bg-[#2B3730]" />
            <div>
              <div className="text-[11px] text-[#858579] inline-flex items-center gap-1">
                <Trophy className="w-3 h-3 text-[#B47B2B]" />
                <span>Kỷ lục</span>
              </div>
              <div className="font-mono tabular-nums text-lg font-semibold text-[#7A5418] dark:text-[#E9C98E]">
                {longestStreak} ngày
              </div>
            </div>
          </div>
        </div>

        {streakOverview?.justReachedMilestone && (
          <div className="p-3.5 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/40 text-xs text-[#244B3B] dark:text-[#D5EBE1] flex items-center gap-2.5">
            <Crown className="w-4 h-4 text-[#087D60] shrink-0" />
            <span className="font-medium">{streakOverview.milestoneMessage}</span>
          </div>
        )}

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-[#30342F] dark:text-[#E5E3DA]">
              {streakOverview?.milestoneMessage ??
                "Học liên tiếp 30 ngày để nhận 15 ngày VIP 2!"}
            </span>
            <span className="font-mono tabular-nums text-xs font-semibold text-[#087D60] dark:text-[#55C7A6]">
              {cycleProgress}/30 ngày
            </span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#E7E5DB] dark:bg-[#2B3730] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#087D60] transition-all duration-300"
              style={{ width: `${cyclePercent}%` }}
            />
          </div>
          <p className="text-[11px] text-[#858579]">
            Chỉ ghi nhận Streak khi hoàn thành bài học, nộp bài kiểm tra/trắc nghiệm hoặc phiên tập trung Pomodoro từ 5 phút trở lên.
          </p>
        </div>

        <div className="space-y-3 pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Lịch sử học tập theo ngày
            </span>
            <div className="inline-flex items-center gap-1 rounded-lg bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setCalendarView("week")}
                className={`px-2.5 py-1 rounded-md font-medium cursor-pointer transition-colors ${
                  calendarView === "week"
                    ? "bg-[#244B3B] text-white"
                    : "text-[#858579] hover:text-[#244B3B]"
                }`}
              >
                7 ngày
              </button>
              <button
                type="button"
                onClick={() => setCalendarView("month")}
                className={`px-2.5 py-1 rounded-md font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  calendarView === "month"
                    ? "bg-[#244B3B] text-white"
                    : "text-[#858579] hover:text-[#244B3B]"
                }`}
              >
                <CalendarDays className="w-3 h-3" />
                <span>Tháng</span>
              </button>
            </div>
          </div>

          {calendarView === "week" ? (
            <div className="grid grid-cols-7 gap-2">
              {recent7Days.map((day) => (
                <div
                  key={day.dateKey}
                  title={day.dateKey}
                  className={`rounded-xl py-2.5 px-1 flex flex-col items-center justify-center gap-1 border text-center ${
                    day.completed
                      ? "bg-[#E4EEE9] dark:bg-[#23382E] border-[#087D60]/40 text-[#244B3B] dark:text-[#D5EBE1]"
                      : day.isToday
                        ? "bg-[#F5F3E8] dark:bg-[#141A16] border-[#B47B2B]/60 text-[#30342F] dark:text-[#F1EFE6]"
                        : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#858579]"
                  }`}
                >
                  <span className="text-[10px] font-semibold uppercase">
                    {day.weekday}
                  </span>
                  <span className="text-xs font-mono tabular-nums font-semibold">
                    {day.dayNumber}
                  </span>
                  {day.completed ? (
                    <Flame className="w-3.5 h-3.5 text-[#B47B2B]" />
                  ) : (
                    <span className="w-3.5 h-3.5 rounded-full border border-dashed border-[#858579]/50" />
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-medium text-[#858579]">
                <span>{monthGrid.monthLabel}</span>
                <span className="font-mono tabular-nums">
                  {
                    Array.from(studiedDateSet).filter((d) =>
                      d.startsWith(todayLocalKey.slice(0, 7))
                    ).length
                  }{" "}
                  ngày đã học trong tháng
                </span>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-[#858579]">
                {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((w) => (
                  <div key={w} className="py-1">
                    {w}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-1">
                {monthGrid.cells.map((cell) =>
                  cell.dayNumber === null ? (
                    <div key={cell.key} className="h-8" />
                  ) : (
                    <div
                      key={cell.key}
                      title={cell.dateKey ?? undefined}
                      className={`h-8 rounded-lg border flex items-center justify-center text-[11px] font-mono tabular-nums ${
                        cell.completed
                          ? "bg-[#087D60] border-[#087D60] text-white font-semibold"
                          : cell.isToday
                            ? "bg-[#F5F3E8] dark:bg-[#141A16] border-[#B47B2B] text-[#7A5418] dark:text-[#E9C98E] font-semibold"
                            : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] text-[#858579]"
                      }`}
                    >
                      {cell.dayNumber}
                    </div>
                  )
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* B. NHIỆM VỤ & ĐIỂM DANH XP */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-6 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              Nhiệm vụ
            </h2>
            <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
              Đồng bộ trực tiếp với hoạt động học thật · Điểm danh nhận XP không thay thế Streak.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={handleCheckIn}
              disabled={!isUserLoggedIn || isCheckedIn}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                isCheckedIn
                  ? "bg-[#F3F1E6] dark:bg-[#18201B] text-[#858579] border border-[#E7E5DB] dark:border-[#2B3730] cursor-not-allowed"
                  : "bg-[#087D60] hover:bg-[#244B3B] text-white"
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>{isCheckedIn ? "Đã điểm danh hôm nay" : "Điểm danh nhận +15 XP"}</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab("todo")}
              className="text-xs font-medium text-[#087D60] dark:text-[#55C7A6] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Mở Kế hoạch (Todo)</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {isDemoMode && dailyQuests.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            {dailyQuests.map((q) => (
              <div
                key={q.id}
                className="p-4 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                      {q.title}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums font-semibold text-[#087D60] dark:text-[#55C7A6]">
                      +{q.xpReward} XP
                    </span>
                  </div>
                  <p className="text-[11px] text-[#858579] leading-relaxed">
                    {q.description}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] font-mono tabular-nums text-[#858579]">
                    Tiến độ: {q.currentCount}/{q.targetCount}
                  </span>
                  {q.claimed ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#087D60] dark:text-[#55C7A6]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Đã nhận</span>
                    </span>
                  ) : q.completed ? (
                    <button
                      type="button"
                      disabled={claimingQuestId === q.id}
                      onClick={() => handleClaimQuest(q.id)}
                      className="px-2.5 py-1 rounded-lg bg-[#087D60] hover:bg-[#244B3B] text-white text-[11px] font-semibold cursor-pointer"
                    >
                      {claimingQuestId === q.id ? "Đang nhận..." : "Nhận XP"}
                    </button>
                  ) : (
                    <span className="text-[11px] text-[#858579]">Đang thực hiện</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {!isDemoMode && canQueryBackend && todayTasks.length > 0 && (
          <ul className="space-y-2 pt-1">
            {todayTasks.map((goal) => {
              const isDone = goal.status === "COMPLETED";
              return (
                <li
                  key={goal.id}
                  className="p-3.5 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F5F3E8] dark:bg-[#141A16] flex items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleGoalStatus(goal.id, isDone ? "PENDING" : "COMPLETED")
                    }
                    className="flex items-start gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    {isDone ? (
                      <CheckSquare className="w-4 h-4 text-[#087D60] mt-0.5 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-[#858579] mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <span
                        className={`block text-xs sm:text-sm font-medium truncate ${
                          isDone
                            ? "line-through text-[#858579]"
                            : "text-[#30342F] dark:text-[#F1EFE6]"
                        }`}
                      >
                        {goal.title}
                      </span>
                      <span className="block text-[11px] text-[#858579] font-mono tabular-nums">
                        {goal.subject} · {goal.targetMinutes} phút
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {!isDemoMode && !canQueryBackend && (
          <div className="p-4 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-center space-y-2">
            <p className="text-xs text-[#858579]">
              Đăng nhập tài khoản Supabase để đồng bộ nhiệm vụ và lịch sử XP từ máy chủ.
            </p>
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium cursor-pointer"
            >
              Đăng nhập tài khoản
            </button>
          </div>
        )}
      </section>

      {/* C. EXP / XP VÀ CẤP ĐỘ */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-6 sm:p-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/25 flex items-center justify-center shrink-0">
              <Award className="w-5 h-5 text-[#087D60] dark:text-[#55C7A6]" />
            </div>
            <div>
              <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                EXP / XP và cấp độ
              </h2>
              <p className="text-xs text-[#858579] dark:text-[#9BA59B] font-mono tabular-nums">
                Cấp {currentLevel} · {totalXp} XP tích lũy · Chống cộng trùng theo mã hoạt động
              </p>
            </div>
          </div>

          <div className="text-right font-mono tabular-nums">
            <div className="text-xs text-[#858579]">Còn thiếu để lên Cấp {currentLevel + 1}</div>
            <div className="text-sm font-semibold text-[#087D60] dark:text-[#55C7A6]">
              {xpRemainingToNextLevel} XP
            </div>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#858579]">
            <span>
              Tiến độ Cấp {currentLevel}: {xpIntoCurrentLevel}/{xpPerLevel} XP
            </span>
            <span>{xpProgressPercent}%</span>
          </div>
          <div className="h-2.5 w-full rounded-full bg-[#E7E5DB] dark:bg-[#2B3730] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#087D60] transition-all duration-300"
              style={{ width: `${xpProgressPercent}%` }}
            />
          </div>
        </div>

        <div className="pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
            <History className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" />
            <span>Lịch sử nhận XP</span>
          </div>

          {xpHistory.length === 0 ? (
            <p className="text-xs text-[#858579] py-2">
              Chưa có lịch sử cộng XP được ghi nhận. Hoàn thành bài học, làm bài kiểm tra hoặc phiên Pomodoro để bắt đầu tích lũy.
            </p>
          ) : (
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
              {xpHistory.map((item) => (
                <div
                  key={item.id}
                  className="px-3.5 py-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-[#858579] font-mono tabular-nums inline-flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      <span>{formatViDateTime(item.createdAt)}</span>
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums font-semibold text-[#087D60] dark:text-[#55C7A6] shrink-0">
                    +{item.xpAdded} XP
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* D. THÚ CƯNG ĐỒNG HÀNH (STATIC COMING SOON ONLY) */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-6 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3.5 max-w-2xl">
            <div className="w-11 h-11 rounded-xl bg-[#F6EEDF] dark:bg-[#2B2418] border border-[#DFC99B] flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-[#B47B2B]" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <h2 className="font-serif text-lg sm:text-xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                  Thú cưng đồng hành
                </h2>
                <span className="text-xs font-mono font-semibold uppercase tracking-[0.08em] text-[#9A6B21] dark:text-[#E9C98E]">
                  Coming Soon
                </span>
              </div>
              <p className="text-xs text-[#858579] dark:text-[#9BA59B] leading-relaxed">
                Tính năng bạn đồng hành học tập thế hệ mới đang được phát triển để gắn kết trực tiếp với mục tiêu môn học và chuỗi ngày học dài hạn. Phiên bản hiện tại tạm ẩn tương tác nuôi thú cưng để tập trung vào chất lượng học tập cốt lõi.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* E. PHẦN THƯỞNG VIP 2 */}
      <section className="rounded-2xl border border-[#087D60]/30 bg-[#FCFCF9] dark:bg-[#1E2721] p-6 sm:p-7 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
              <Crown className="w-4 h-4" />
              <span>Phần thưởng VIP 2 · Mốc 30 / 60 / 90 ngày Streak</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                {isVip2Active
                  ? "Đang kích hoạt StudyHub VIP 2"
                  : `Gói hiện tại: StudyHub ${purchasedTier}`}
              </h2>
              <span className="text-xs font-mono tabular-nums font-semibold text-[#087D60] dark:text-[#55C7A6]">
                {vip2RemainingLabel}
              </span>
            </div>
            <p className="text-xs text-[#858579] dark:text-[#9BA59B] max-w-xl leading-relaxed">
              Mỗi chu kỳ duy trì Streak đủ 30 ngày liên tiếp (30, 60, 90...) hệ thống tự động tặng 15 ngày VIP 2 (tương đương gói Pro), cộng dồn thời hạn nếu đang hiệu lực và luôn bảo toàn gói nền đã mua.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigateTab("pricing")}
            className="px-5 py-3 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <Crown className="w-4 h-4" />
            <span>Gói học & Gia hạn</span>
          </button>
        </div>

        {isVip2Active && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#E7E5DB] dark:border-[#2B3730] text-xs">
            <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
              <div className="text-[11px] text-[#858579]">Ngày bắt đầu VIP 2</div>
              <div className="font-mono tabular-nums font-semibold text-[#244B3B] dark:text-[#F1EFE6] mt-0.5">
                {formatViDate(vip2StartDate)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
              <div className="text-[11px] text-[#858579]">Ngày hết hạn dự kiến</div>
              <div className="font-mono tabular-nums font-semibold text-[#244B3B] dark:text-[#F1EFE6] mt-0.5">
                {formatViDate(vip2EndDate)}
              </div>
            </div>
            <div className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730]">
              <div className="text-[11px] text-[#858579]">Gói nền được bảo toàn</div>
              <div className="font-mono font-semibold text-[#087D60] dark:text-[#55C7A6] mt-0.5">
                StudyHub {purchasedTier}
              </div>
            </div>
          </div>
        )}

        {vip2History.length > 0 && (
          <div className="pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2">
            <div className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6]">
              Lịch sử nhận thưởng VIP 2
            </div>
            <div className="space-y-1.5">
              {vip2History.map((item) => (
                <div
                  key={item.id}
                  className="px-3.5 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <span className="font-medium text-[#244B3B] dark:text-[#D5EBE1]">
                    Mốc {item.milestoneDays} ngày Streak · +{item.durationDays} ngày VIP 2{" "}
                    {item.stacked ? "(Cộng dồn)" : ""}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-[#858579]">
                    {formatViDate(item.periodStartDate)} → {formatViDate(item.periodEndDate)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
