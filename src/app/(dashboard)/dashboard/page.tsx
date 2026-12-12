import React, { useMemo } from "react";
import { ArrowRight, BookOpen, Compass, LogIn, Sparkles } from "lucide-react";
import { Profile } from "../../../lib/supabase";
import { useAuth } from "../../../contexts/AuthContext";
import { isAuthBlockedStatus } from "../../../components/AuthStateNotice";

interface DashboardPageProps {
  profile: Profile | null;
  isDemoMode?: boolean;
  sessionEpoch?: number;
  onProfileUpdate?: (updated: Profile) => void;
  onOpenAuth: () => void;
  onTabChange: (
    tab:
      | "learning"
      | "learning-journey"
      | "pomodoro"
      | "diagnosis"
      | "whiteboard"
      | "ai-assistant"
      | "todo"
      | "calendar"
      | "pricing"
      | "admin",
    diagnosisView?: "overview" | "tree"
  ) => void;
  onOpenLesson?: (lessonOrNodeId: string) => void;
}

export default function DashboardPage({
  profile: profileProp,
  isDemoMode: isDemoModeProp,
  onOpenAuth,
  onTabChange,
}: DashboardPageProps) {
  const {
    status: authStatus,
    profile: ctxProfile,
    isDemoMode: ctxIsDemoMode,
  } = useAuth();
  const profile = profileProp ?? ctxProfile;
  const isDemoMode = isDemoModeProp ?? ctxIsDemoMode;

  const isUserLoggedIn = Boolean(
    profile && profile.id !== "offline-user" && !isAuthBlockedStatus(authStatus)
  );

  const greetingTimeLabel = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Chào buổi sáng";
    if (hour < 18) return "Chào buổi chiều";
    return "Chào buổi tối";
  }, []);

  const todayFormatted = useMemo(() => {
    return new Date().toLocaleDateString("vi-VN", {
      weekday: "long",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }, []);

  const displayName = profile?.full_name?.trim() || "Học viên StudyHub";
  const userGrade = profile?.grade || 10;

  return (
    <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-8 max-w-4xl mx-auto w-full pb-16 custom-scrollbar">
      {/* XIN CHÀO (GREETING ONLY) */}
      <section className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-7 sm:p-10 space-y-6">
        <div className="flex flex-wrap items-center gap-5">
          <div className="w-16 h-16 rounded-2xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/30 overflow-hidden flex items-center justify-center text-xl font-semibold text-[#244B3B] dark:text-[#D5EBE1] shrink-0">
            {profile?.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={displayName}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span>{displayName.charAt(0).toUpperCase()}</span>
            )}
          </div>

          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.1em] text-[#087D60] dark:text-[#55C7A6]">
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>
                {greetingTimeLabel} · {todayFormatted}
              </span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#30342F] dark:text-[#F1EFE6] tracking-tight">
              Xin chào, {displayName}!
            </h1>
            <p className="text-xs sm:text-sm text-[#858579] dark:text-[#9BA59B]">
              {isDemoMode
                ? `Lớp ${userGrade} · Chương trình GDPT 2018 · Chế độ Demo cục bộ`
                : isUserLoggedIn
                  ? `Lớp ${userGrade} · Chương trình GDPT 2018 · Tài khoản Supabase đã đồng bộ`
                  : "Đăng nhập hoặc trải nghiệm Demo để đồng bộ tiến độ học tập cá nhân."}
            </p>
          </div>
        </div>

        <div className="pt-5 border-t border-[#E7E5DB] dark:border-[#2B3730] flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onTabChange("learning")}
              className="px-4 py-2.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <BookOpen className="w-4 h-4" />
              <span>Mở Kho tri thức & Bài học</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onTabChange("learning-journey")}
              className="px-4 py-2.5 rounded-xl bg-[#F3F1E6] dark:bg-[#18201B] hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] border border-[#E7E5DB] dark:border-[#2B3730] text-[#244B3B] dark:text-[#D5EBE1] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Compass className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6]" />
              <span>Xem Hành trình học tập</span>
            </button>
          </div>

          {!isDemoMode && !isUserLoggedIn && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2.5 rounded-xl border border-[#087D60]/40 text-[#087D60] dark:text-[#55C7A6] hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Đăng nhập tài khoản</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
