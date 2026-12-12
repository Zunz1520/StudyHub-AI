/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import DashboardPage from "./app/(dashboard)/dashboard/page";
import LearningJourneyPage from "./app/(learning-journey)/learning-journey/page";
import PomodoroPage from "./app/(pomodoro)/pomodoro/page";
import WhiteboardPage from "./app/(whiteboard)/whiteboard/page";
import AIAssistantPage from "./app/(ai-assistant)/ai-assistant/page";
import TodoNotesPage from "./app/(todo)/todo/page";
import CalendarPage from "./app/(calendar)/calendar/page";
import DiagnosisPage from "./app/(diagnosis)/diagnosis/page";
import LearningResourcesPage from "./app/(learning-resources)/learning-resources/page";
import LearningPage from "./app/(learning)/learning/page";
import AdminPage from "./app/(admin)/admin/page";
import PricingPage from "./app/(pricing)/pricing/page";
import DemoLoginScreen from "./components/DemoLoginScreen";
import { localDataProvider } from "./data/LocalDataProvider";
import type { SubscriptionTierId } from "./data/demoTypes";
import { useAuth } from "./contexts/AuthContext";
import {
  Clock,
  Edit2,
  BrainCircuit,
  CheckSquare,
  Calendar,
  LogOut,
  Flame,
  LogIn,
  LayoutDashboard,
  Palette,
  Timer,
  Play,
  BookOpen,
  Youtube,
  Minimize2,
  Maximize2,
  Target,
  FolderTree,
  Search,
  HelpCircle,
  Menu,
  X,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  ShieldCheck,
  BarChart3,
  Award,
  Crown,
  RotateCcw,
  Compass,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import AuthModal from "./components/AuthModal";
import ThemeToggle from "./components/ThemeToggle";
import { EDITORIAL_ASSETS } from "./lib/editorialAssets";

function getYoutubeId(url: string): string {
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11 ? match[2] : "";
}

const BACKGROUNDS = [
  { id: "none", name: "Giấy kem ấm (Mặc định)", url: "" },
  { id: "hero-desk", name: "Bàn học Cổ điển", url: EDITORIAL_ASSETS.studyHero },
  { id: "library-shelf", name: "Kệ sách Thư viện", url: EDITORIAL_ASSETS.studyLibrary },
  { id: "focus-tea", name: "Không gian Tĩnh lặng", url: EDITORIAL_ASSETS.focusStudio },
];

type AppTab =
  | "dashboard"
  | "learning-journey"
  | "learning"
  | "pomodoro"
  | "diagnosis"
  | "whiteboard"
  | "ai-assistant"
  | "todo"
  | "calendar"
  | "learning-resources"
  | "pricing"
  | "admin";

const QUICK_SEARCH_TOPICS: Array<{
  label: string;
  category: string;
  tab: AppTab;
  diagnosisView?: "overview" | "tree";
  query?: string;
}> = [
  { label: "Hành trình học tập · Streak, Nhiệm vụ & XP", category: "Tiến trình", tab: "learning-journey" },
  { label: "Bài học tương tác theo chương trình GDPT 2018", category: "Bài học", tab: "learning" },
  { label: "Động học — Chuyển động thẳng biến đổi đều", category: "Vật lý 10", tab: "diagnosis", diagnosisView: "tree", query: "Động học" },
  { label: "Động lực học — Ba định luật Newton", category: "Vật lý 10", tab: "diagnosis", diagnosisView: "tree", query: "Newton" },
  { label: "Thư viện học liệu bên ngoài (Loigiaihay, VietJack)", category: "Học liệu", tab: "learning-resources" },
  { label: "Công, Năng lượng và Công suất", category: "Vật lý 10", tab: "diagnosis", diagnosisView: "tree", query: "Năng lượng" },
  { label: "Động lượng và Định luật bảo toàn", category: "Vật lý 10", tab: "diagnosis", diagnosisView: "tree", query: "Động lượng" },
  { label: "Chẩn đoán kiến thức tổng quan", category: "Đánh giá", tab: "diagnosis", diagnosisView: "overview" },
  { label: "Phiên tập trung Pomodoro", category: "Học tập", tab: "pomodoro" },
  { label: "Kế hoạch & Danh sách việc cần làm", category: "Kế hoạch", tab: "todo" },
  { label: "Trợ lý học tập AI & Quét tài liệu", category: "AI", tab: "ai-assistant" },
  { label: "Gói học & Hồ sơ Gia đình (Free / Plus / Pro / Family)", category: "Gói học", tab: "pricing" },
];

function resolveRouteFromPathname(pathname: string): {
  tab: AppTab;
  diagnosisView: "overview" | "tree";
  learningLessonId: string | null;
} {
  const clean = pathname.replace(/\/+$/, "") || "/";
  if (clean === "/learning-journey") {
    return { tab: "learning-journey", diagnosisView: "overview", learningLessonId: null };
  }
  if (clean === "/learning") {
    return { tab: "learning", diagnosisView: "overview", learningLessonId: null };
  }
  if (clean.startsWith("/learning/lessons/")) {
    const id = clean.replace("/learning/lessons/", "").trim() || null;
    return { tab: "learning", diagnosisView: "overview", learningLessonId: id };
  }
  if (clean === "/diagnosis/tree") {
    return { tab: "diagnosis", diagnosisView: "tree", learningLessonId: null };
  }
  if (clean === "/diagnosis") {
    return { tab: "diagnosis", diagnosisView: "overview", learningLessonId: null };
  }
  if (clean === "/pomodoro") return { tab: "pomodoro", diagnosisView: "overview", learningLessonId: null };
  if (clean === "/todo") return { tab: "todo", diagnosisView: "overview", learningLessonId: null };
  if (clean === "/calendar") return { tab: "calendar", diagnosisView: "overview", learningLessonId: null };
  if (clean === "/whiteboard") return { tab: "whiteboard", diagnosisView: "overview", learningLessonId: null };
  if (clean === "/ai-assistant") return { tab: "ai-assistant", diagnosisView: "overview", learningLessonId: null };
  if (clean === "/learning-resources") return { tab: "learning-resources", diagnosisView: "overview", learningLessonId: null };
  if (clean === "/pricing") return { tab: "pricing", diagnosisView: "overview", learningLessonId: null };
  if (clean === "/admin" || clean.startsWith("/admin/")) return { tab: "admin", diagnosisView: "overview", learningLessonId: null };
  return { tab: "dashboard", diagnosisView: "overview", learningLessonId: null };
}

function getPathForTab(
  tab: AppTab,
  diagnosisView: "overview" | "tree" = "overview"
): string {
  if (tab === "dashboard") {
    return "/";
  }
  if (tab === "diagnosis") {
    return diagnosisView === "tree" ? "/diagnosis/tree" : "/diagnosis";
  }
  if (tab === "pricing") {
    return "/pricing";
  }
  return `/${tab}`;
}

export default function App() {
  const initialRoute =
    typeof window !== "undefined"
      ? resolveRouteFromPathname(window.location.pathname)
      : {
          tab: "dashboard" as AppTab,
          diagnosisView: "overview" as const,
          learningLessonId: null,
        };

  const [activeTab, setActiveTabState] = useState<AppTab>(initialRoute.tab);
  const [diagnosisView, setDiagnosisViewState] = useState<"overview" | "tree">(
    initialRoute.diagnosisView
  );
  const [learningLessonId, setLearningLessonId] = useState<string | null>(
    initialRoute.learningLessonId
  );
  const [diagnosisInitialSearch, setDiagnosisInitialSearch] = useState<string>("");

  const {
    status: authStatus,
    isReady: authReady,
    isInitializing,
    isProfileLoading,
    hasActiveSession,
    isAuthenticated,
    isDemoMode,
    demoAllowed,
    supabaseConfigured,
    configurationError,
    user,
    profile,
    profileError,
    authSummary,
    isStaff,
    error: authError,
    sessionEpoch,
    signOut,
    resetDemoData,
    updateProfileLocally,
    retryProfile,
    clearError: clearAuthError,
  } = useAuth();

  const [isAuthOpen, setIsAuthOpen] = useState<boolean>(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState<boolean>(false);
  const [isSupportOpen, setIsSupportOpen] = useState<boolean>(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState<boolean>(false);
  const [confirmLogoutOpen, setConfirmLogoutOpen] = useState<boolean>(false);
  const [confirmResetDemoOpen, setConfirmResetDemoOpen] = useState<boolean>(false);
  const [isResettingDemo, setIsResettingDemo] = useState<boolean>(false);
  const [demoTier, setDemoTier] = useState<SubscriptionTierId>("FREE");
  const [isDemoVip2, setIsDemoVip2] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const pendingRedirectRef = useRef<{
    tab: AppTab;
    diagnosisView?: "overview" | "tree";
  } | null>(null);

  const [bgImage, setBgImage] = useState<string>(() => {
    const saved = localStorage.getItem("studyhub_editorial_bg");
    return saved ?? "";
  });

  // Global search state
  const [topSearch, setTopSearch] = useState<string>("");
  const [searchFocused, setSearchFocused] = useState<boolean>(false);

  const navigateToTab = useCallback(
    (
      nextTab: AppTab,
      nextDiagnosisView: "overview" | "tree" = "overview",
      searchPrefill?: string
    ) => {
      setActiveTabState(nextTab);
      if (nextTab === "diagnosis") {
        setDiagnosisViewState(nextDiagnosisView);
        if (typeof searchPrefill === "string") {
          setDiagnosisInitialSearch(searchPrefill);
        }
      }
      setIsMobileSidebarOpen(false);
      setSearchFocused(false);
      if (typeof window !== "undefined") {
        const targetPath = getPathForTab(nextTab, nextDiagnosisView);
        if (window.location.pathname !== targetPath) {
          window.history.pushState(
            { tab: nextTab, diagnosisView: nextDiagnosisView },
            "",
            targetPath
          );
        }
      }
    },
    []
  );

  const openAuthModal = useCallback(
    (intended?: {
      tab: AppTab;
      diagnosisView?: "overview" | "tree";
    }) => {
      if (intended) {
        pendingRedirectRef.current = intended;
      }
      setIsAuthOpen(true);
    },
    []
  );

  const handleDiagnosisViewChange = (nextView: "overview" | "tree") => {
    setDiagnosisViewState(nextView);
    if (typeof window !== "undefined") {
      const targetPath = getPathForTab("diagnosis", nextView);
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ tab: "diagnosis", diagnosisView: nextView }, "", targetPath);
      }
    }
  };

  // Real-time Clock state
  const [timeStr, setTimeStr] = useState<string>("");

  // YouTube player states
  const [youtubeUrl, setYoutubeUrl] = useState<string>(() => {
    return (
      localStorage.getItem("ai_study_hub_yt_url") ??
      "https://www.youtube.com/watch?v=jfKfPfyJRdk"
    );
  });
  const [youtubeVideoId, setYoutubeVideoId] = useState<string>(() => {
    const saved =
      localStorage.getItem("ai_study_hub_yt_url") ??
      "https://www.youtube.com/watch?v=jfKfPfyJRdk";
    return getYoutubeId(saved) || "jfKfPfyJRdk";
  });
  const [youtubePlaying, setYoutubePlaying] = useState<boolean>(false);
  const [isYoutubeModalOpen, setIsYoutubeModalOpen] = useState<boolean>(false);
  const [isYoutubeMinimized, setIsYoutubeMinimized] = useState<boolean>(true);
  const [youtubeInputError, setYoutubeInputError] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setStatusBanner(msg);
    setTimeout(() => {
      setStatusBanner((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleYoutubePlayToggle = (play: boolean) => {
    setYoutubePlaying(play);
  };

  const handleApplyYoutubeUrl = (url: string) => {
    const videoId = getYoutubeId(url);
    if (videoId) {
      setYoutubeInputError(null);
      setYoutubeUrl(url);
      setYoutubeVideoId(videoId);
      localStorage.setItem("ai_study_hub_yt_url", url);
      handleYoutubePlayToggle(true);
      setIsYoutubeModalOpen(false);
    } else {
      setYoutubeInputError(
        "Đường dẫn YouTube chưa hợp lệ. Ví dụ: https://www.youtube.com/watch?v=jfKfPfyJRdk"
      );
    }
  };

  const handleBgChange = (url: string) => {
    setBgImage(url);
    localStorage.setItem("studyhub_editorial_bg", url);
  };

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      const options: Intl.DateTimeFormatOptions = {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
      };
      setTimeStr(now.toLocaleDateString("vi-VN", options));
    };
    updateTime();
    const timer = setInterval(updateTime, 15000);

    const handlePopState = () => {
      const resolved = resolveRouteFromPathname(window.location.pathname);
      setActiveTabState(resolved.tab);
      setDiagnosisViewState(resolved.diagnosisView);
      setLearningLessonId(resolved.learningLessonId);
    };
    window.addEventListener("popstate", handlePopState);

    return () => {
      clearInterval(timer);
      window.removeEventListener("popstate", handlePopState);
    };
  }, []);

  // Single post-login & session-expiry redirect coordinator
  useEffect(() => {
    if (!authReady) return;

    if (authStatus === "SESSION_EXPIRED") {
      setStatusBanner("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục đồng bộ dữ liệu.");
      if (activeTab === "admin") {
        navigateToTab("dashboard", "overview");
      }
      return;
    }

    if (activeTab === "admin" && ((isAuthenticated && !isStaff) || isDemoMode)) {
      navigateToTab("dashboard", "overview");
      showNotice("Tài khoản học viên không có quyền truy cập Trung tâm Quản trị.");
      return;
    }

    if (isAuthenticated && pendingRedirectRef.current) {
      const target = pendingRedirectRef.current;
      pendingRedirectRef.current = null;
      if (target.tab === "admin" && !isStaff) {
        navigateToTab("dashboard", "overview");
        showNotice("Tài khoản học viên không có quyền truy cập Trung tâm Quản trị.");
      } else {
        navigateToTab(target.tab, target.diagnosisView ?? "overview");
      }
    }
  }, [authReady, authStatus, isAuthenticated, isDemoMode, isStaff, activeTab, navigateToTab]);

  useEffect(() => {
    let active = true;
    if (!isDemoMode) {
      setDemoTier("FREE");
      setIsDemoVip2(false);
      return;
    }
    localDataProvider
      .getSubscriptionState()
      .then((sub) => {
        if (active) {
          setDemoTier(sub.effectiveTier ?? sub.activeTier);
          setIsDemoVip2(Boolean(sub.isVip2Active));
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [isDemoMode, activeTab, sessionEpoch, profile?.current_streak]);

  const executeLogout = async () => {
    setConfirmLogoutOpen(false);
    setIsProfileMenuOpen(false);
    pendingRedirectRef.current = null;
    await signOut();
    if (activeTab === "admin") {
      navigateToTab("dashboard", "overview");
    }
    showNotice("Đã đăng xuất khỏi phiên học tập.");
  };

  const executeResetDemo = async () => {
    setIsResettingDemo(true);
    try {
      await resetDemoData();
      setConfirmResetDemoOpen(false);
      setIsProfileMenuOpen(false);
      setDemoTier("FREE");
      setIsDemoVip2(false);
      showNotice("Đã đặt lại toàn bộ dữ liệu Demo về trạng thái ban đầu.");
    } finally {
      setIsResettingDemo(false);
    }
  };

  const filteredSearchSuggestions = useMemo(() => {
    const q = topSearch.trim().toLowerCase();
    if (!q) return QUICK_SEARCH_TOPICS.slice(0, 5);
    return QUICK_SEARCH_TOPICS.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
    );
  }, [topSearch]);

  const handleTopSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = topSearch.trim();
    if (!q) {
      navigateToTab("diagnosis", "tree", "");
      return;
    }
    const matched = filteredSearchSuggestions[0];
    if (matched && matched.tab !== "diagnosis") {
      navigateToTab(matched.tab);
    } else {
      navigateToTab("diagnosis", "tree", q);
    }
  };

  const renderNavItem = (
    label: string,
    icon: React.ReactNode,
    isActive: boolean,
    onClick: () => void
  ) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] transition-colors duration-150 cursor-pointer ${
        isActive
          ? "bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#D5EBE1] font-semibold"
          : "text-[#858579] dark:text-[#9BA59B] hover:bg-[#EAE7DA]/70 dark:hover:bg-[#1E2721] hover:text-[#30342F] dark:hover:text-[#F1EFE6] font-medium"
      }`}
    >
      <span
        className={`shrink-0 ${
          isActive
            ? "text-[#087D60] dark:text-[#55C7A6]"
            : "text-[#858579] dark:text-[#9BA59B]"
        }`}
      >
        {icon}
      </span>
      <span className="truncate">{label}</span>
    </button>
  );

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between p-4">
      <div>
        {/* Brand Header */}
        <div className="flex items-center justify-between gap-2 px-2 pb-5 mb-4 border-b border-[#E7E5DB] dark:border-[#2B3730]">
          <button
            type="button"
            onClick={() => navigateToTab("dashboard")}
            className="flex items-center gap-2.5 text-left cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#087D60] dark:bg-[#17A17D] text-white flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div>
              <h1 className="font-serif text-lg font-semibold tracking-tight text-[#244B3B] dark:text-[#F1EFE6] leading-none">
                StudyHub
              </h1>
              <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] mt-1">
                Không gian Học tập 2.0
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(false)}
            className="lg:hidden p-1.5 rounded-lg text-[#858579] hover:text-[#30342F] cursor-pointer"
            aria-label="Đóng thanh điều hướng"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="space-y-5">
          <div className="space-y-1">
            <span className="block px-3.5 mb-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-[#858579] dark:text-[#9BA59B]">
              Học tập
            </span>
            {renderNavItem(
              "Bảng điều khiển",
              <LayoutDashboard className="w-4 h-4" />,
              activeTab === "dashboard",
              () => navigateToTab("dashboard")
            )}
            {renderNavItem(
              "Hành trình học tập",
              <Compass className="w-4 h-4" />,
              activeTab === "learning-journey",
              () => navigateToTab("learning-journey")
            )}
            {renderNavItem(
              "Bài học tương tác",
              <BookOpen className="w-4 h-4" />,
              activeTab === "learning",
              () => {
                setLearningLessonId(null);
                navigateToTab("learning");
              }
            )}

            {renderNavItem(
              "Chẩn đoán kiến thức",
              <Target className="w-4 h-4" />,
              activeTab === "diagnosis" && diagnosisView === "overview",
              () => navigateToTab("diagnosis", "overview")
            )}
            {renderNavItem(
              "Cây tri thức",
              <FolderTree className="w-4 h-4" />,
              activeTab === "diagnosis" && diagnosisView === "tree",
              () => navigateToTab("diagnosis", "tree")
            )}

            {renderNavItem(
              "Phòng tập trung Pomodoro",
              <Timer className="w-4 h-4" />,
              activeTab === "pomodoro",
              () => navigateToTab("pomodoro")
            )}
          </div>

          <div className="space-y-1">
            <span className="block px-3.5 mb-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-[#858579] dark:text-[#9BA59B]">
              Thư viện & Kế hoạch
            </span>
            {renderNavItem(
              "Thư viện học liệu",
              <BookOpen className="w-4 h-4" />,
              activeTab === "learning-resources",
              () => navigateToTab("learning-resources")
            )}
            {renderNavItem(
              "Kế hoạch & Ghi chú",
              <CheckSquare className="w-4 h-4" />,
              activeTab === "todo",
              () => navigateToTab("todo")
            )}
            {renderNavItem(
              "Lịch học tập",
              <Calendar className="w-4 h-4" />,
              activeTab === "calendar",
              () => navigateToTab("calendar")
            )}
            {renderNavItem(
              "Gói học & Gia đình",
              <Crown className="w-4 h-4" />,
              activeTab === "pricing",
              () => navigateToTab("pricing")
            )}
          </div>

          <div className="space-y-1">
            <span className="block px-3.5 mb-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-[#858579] dark:text-[#9BA59B]">
              Cộng tác & Trợ lý
            </span>
            {renderNavItem(
              "Bảng vẽ cộng tác",
              <Edit2 className="w-4 h-4" />,
              activeTab === "whiteboard",
              () => navigateToTab("whiteboard")
            )}
            {renderNavItem(
              "Trợ lý học tập AI",
              <BrainCircuit className="w-4 h-4" />,
              activeTab === "ai-assistant",
              () => navigateToTab("ai-assistant")
            )}
          </div>

          {isStaff && (
            <div className="space-y-1">
              <span className="block px-3.5 mb-1.5 text-[11px] font-medium uppercase tracking-[0.12em] text-[#858579] dark:text-[#9BA59B]">
                Quản trị & Kiểm duyệt
              </span>
              {renderNavItem(
                "Trung tâm Quản trị",
                <ShieldCheck className="w-4 h-4" />,
                activeTab === "admin",
                () => navigateToTab("admin")
              )}
            </div>
          )}
        </nav>
      </div>

      {/* Sidebar Bottom Card */}
      <div className="pt-4 mt-4 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5">
        {isInitializing || isProfileLoading ? (
          <div className="p-3 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] animate-pulse shrink-0" />
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="h-3 w-24 rounded bg-[#E7E5DB] dark:bg-[#2B3730] animate-pulse" />
              <div className="h-2.5 w-16 rounded bg-[#E7E5DB] dark:bg-[#2B3730] animate-pulse" />
            </div>
          </div>
        ) : authStatus === "CONFIGURATION_ERROR" ? (
          <div className="p-3 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#59322F] text-[11px] font-medium text-[#9E382E] dark:text-[#F0ABA4] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>Lỗi cấu hình Supabase</span>
          </div>
        ) : profile ? (
          <div className="p-3 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/25 overflow-hidden flex items-center justify-center text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1] shrink-0">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.full_name || "Ảnh đại diện học sinh"}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  (profile.full_name || "H")[0]
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6] truncate">
                  {profile.full_name || "Học viên"}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B] truncate">
                  Cấp {profile.level} · {profile.xp} XP
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setConfirmLogoutOpen(true)}
              className="p-1.5 rounded-lg text-[#858579] hover:text-[#9E382E] hover:bg-[#F9E8E6] dark:hover:bg-[#35201E] transition-colors cursor-pointer shrink-0"
              title="Đăng xuất"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : hasActiveSession && user ? (
          <div className="p-3 rounded-xl bg-[#F6EEDF] dark:bg-[#2B2418] border border-[#DFC99B] dark:border-[#4B3D24] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#7A5418] dark:text-[#E9C98E] truncate">
                {user.email || "Đã xác thực"}
              </p>
              <button
                type="button"
                onClick={() => {
                  void retryProfile();
                }}
                className="text-[11px] underline text-[#9A6B21] dark:text-[#E9C98E] cursor-pointer"
              >
                Đồng bộ lại hồ sơ
              </button>
            </div>
            <button
              type="button"
              onClick={() => setConfirmLogoutOpen(true)}
              className="p-1.5 rounded-lg text-[#7A5418] hover:text-[#9E382E] transition-colors cursor-pointer shrink-0"
              title="Đăng xuất"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => openAuthModal()}
            className="w-full py-2.5 px-3.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>
              {authStatus === "SESSION_EXPIRED" ? "Đăng nhập lại" : "Đăng nhập học tập"}
            </span>
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div
      className="flex h-screen w-screen bg-[#F5F3E8] dark:bg-[#141A16] overflow-hidden text-[#30342F] dark:text-[#F1EFE6] font-sans relative transition-colors duration-200 bg-cover bg-center bg-no-repeat"
      style={bgImage ? { backgroundImage: `url(${bgImage})` } : {}}
    >
      {bgImage && (
        <div className="absolute inset-0 bg-[#F5F3E8]/90 dark:bg-[#141A16]/90 backdrop-blur-[2px] z-0 pointer-events-none" />
      )}

      {/* Desktop Sidebar */}
      <aside className="hidden lg:block relative z-20 w-64 h-screen border-r border-[#E7E5DB] dark:border-[#2B3730] bg-[#F3F1E6] dark:bg-[#18201B] shrink-0 overflow-y-auto custom-scrollbar">
        {sidebarContent}
      </aside>

      {/* Mobile Sidebar Drawer */}
      <AnimatePresence>
        {isMobileSidebarOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileSidebarOpen(false)}
              className="fixed inset-0 bg-[#244B3B]/35 dark:bg-black/60"
            />
            <motion.aside
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ duration: 0.2 }}
              className="relative z-10 w-64 h-full bg-[#F3F1E6] dark:bg-[#18201B] border-r border-[#E7E5DB] dark:border-[#2B3730] overflow-y-auto custom-scrollbar"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Main Content Shell */}
      <section className="relative z-10 flex-1 flex flex-col min-w-0 overflow-hidden">
        {/* Topbar */}
        <header className="bg-[#FCFCF9]/95 dark:bg-[#1E2721]/95 border-b border-[#E7E5DB] dark:border-[#2B3730] px-4 sm:px-6 py-3 flex items-center justify-between gap-4 shrink-0 z-30">
          {/* Left: Mobile Menu + Functional Global Search */}
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <button
              type="button"
              onClick={() => setIsMobileSidebarOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[#30342F] dark:text-[#F1EFE6] cursor-pointer"
              aria-label="Mở menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            <form onSubmit={handleTopSearchSubmit} className="relative flex-1">
              <Search className="w-4 h-4 text-[#858579] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={topSearch}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setTopSearch(e.target.value)}
                placeholder="Tìm chuyên đề, môn học hoặc công cụ..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] focus:outline-none focus:border-[#087D60] transition-colors"
              />

              {searchFocused && (
                <div className="absolute left-0 right-0 mt-1.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] shadow-lg overflow-hidden z-50">
                  <div className="px-3 py-1.5 border-b border-[#E7E5DB] dark:border-[#2B3730] text-[10px] font-medium uppercase tracking-wider text-[#858579]">
                    Gợi ý nhanh
                  </div>
                  {filteredSearchSuggestions.length === 0 ? (
                    <button
                      type="submit"
                      className="w-full text-left px-3 py-2.5 text-xs text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] cursor-pointer"
                    >
                      Tìm &ldquo;{topSearch}&rdquo; trong Cây tri thức
                    </button>
                  ) : (
                    filteredSearchSuggestions.map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        onMouseDown={() => {
                          if (item.query) setTopSearch(item.query);
                          navigateToTab(item.tab, item.diagnosisView ?? "overview", item.query ?? "");
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] flex items-center justify-between gap-2 cursor-pointer transition-colors"
                      >
                        <span className="text-[#30342F] dark:text-[#F1EFE6] truncate font-medium">
                          {item.label}
                        </span>
                        <span className="text-[11px] text-[#087D60] dark:text-[#55C7A6] shrink-0">
                          {item.category}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </form>
          </div>

          {/* Right: Editorial Nav Links + Audio + Theme + Profile */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <nav className="hidden md:flex items-center gap-1 mr-1">
              <button
                type="button"
                onClick={() => navigateToTab("dashboard")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === "dashboard"
                    ? "text-[#087D60] dark:text-[#55C7A6] bg-[#E4EEE9] dark:bg-[#23382E]"
                    : "text-[#858579] hover:text-[#30342F] dark:text-[#9BA59B] dark:hover:text-[#F1EFE6]"
                }`}
              >
                Trang chủ
              </button>
              <button
                type="button"
                onClick={() => {
                  setLearningLessonId(null);
                  navigateToTab("learning");
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === "learning"
                    ? "text-[#087D60] dark:text-[#55C7A6] bg-[#E4EEE9] dark:bg-[#23382E]"
                    : "text-[#858579] hover:text-[#30342F] dark:text-[#9BA59B] dark:hover:text-[#F1EFE6]"
                }`}
              >
                Bài học
              </button>
              <button
                type="button"
                onClick={() => navigateToTab("diagnosis", "tree")}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-colors ${
                  activeTab === "diagnosis" && diagnosisView === "tree"
                    ? "text-[#087D60] dark:text-[#55C7A6] bg-[#E4EEE9] dark:bg-[#23382E]"
                    : "text-[#858579] hover:text-[#30342F] dark:text-[#9BA59B] dark:hover:text-[#F1EFE6]"
                }`}
              >
                Khám phá
              </button>
              <button
                type="button"
                onClick={() => setIsSupportOpen(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap text-[#858579] hover:text-[#30342F] dark:text-[#9BA59B] dark:hover:text-[#F1EFE6] cursor-pointer transition-colors inline-flex items-center gap-1"
              >
                <HelpCircle className="w-3.5 h-3.5" />
                <span>Hỗ trợ</span>
              </button>
            </nav>

            {/* Time */}
            <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B] whitespace-nowrap">
              <Clock className="w-3.5 h-3.5 text-[#087D60] dark:text-[#55C7A6]" />
              <span>{timeStr || "--:--"}</span>
            </div>

            {/* YouTube Trigger */}
            <button
              type="button"
              onClick={() => {
                setIsYoutubeModalOpen(true);
                setIsProfileMenuOpen(false);
              }}
              className={`h-9 w-9 rounded-xl border flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                youtubePlaying
                  ? "bg-[#9E382E] border-[#9E382E] text-white"
                  : "bg-[#FCFCF9] dark:bg-[#1E2721] border-[#E7E5DB] dark:border-[#2B3730] text-[#9E382E] hover:bg-[#F9E8E6]"
              }`}
              title="Nhạc nền YouTube"
            >
              <Youtube className="w-4 h-4" />
            </button>

            <ThemeToggle />

            {isDemoMode && profile && (
              <button
                type="button"
                onClick={() => navigateToTab("pricing")}
                className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/25 text-[#244B3B] dark:text-[#D5EBE1] text-xs font-semibold cursor-pointer whitespace-nowrap"
                title="Xem và nâng cấp gói học Demo"
              >
                <Crown className="w-3.5 h-3.5 text-[#087D60]" />
                <span>{isDemoVip2 ? "VIP 2" : `Gói ${demoTier}`}</span>
              </button>
            )}

            {profile && (
              <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#F6EEDF] dark:bg-[#2B2418] border border-[#DFC99B] dark:border-[#4B3D24] text-[#7A5418] dark:text-[#E9C98E] text-xs font-medium font-mono tabular-nums whitespace-nowrap">
                <Flame className="w-3.5 h-3.5 shrink-0" />
                <span>{profile.current_streak} ngày</span>
              </div>
            )}

            {/* Auth CTA or User Avatar & Preferences Menu */}
            {isInitializing || isProfileLoading ? (
              <div className="h-9 px-3 rounded-xl bg-[#F3F1E6] dark:bg-[#253029] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#858579] inline-flex items-center gap-2 shrink-0 whitespace-nowrap">
                <span>Đang tải phiên...</span>
              </div>
            ) : authStatus === "CONFIGURATION_ERROR" ? (
              <span className="h-9 px-3 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#59322F] text-[#9E382E] dark:text-[#F0ABA4] text-xs font-medium inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Lỗi cấu hình</span>
              </span>
            ) : !profile && !hasActiveSession ? (
              <button
                type="button"
                onClick={() => openAuthModal()}
                className="h-9 px-3 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5" />
                <span>
                  {authStatus === "SESSION_EXPIRED" ? "Đăng nhập lại" : "Đăng nhập"}
                </span>
              </button>
            ) : !profile && hasActiveSession ? (
              <button
                type="button"
                onClick={() => {
                  void retryProfile();
                }}
                className="h-9 px-3 rounded-xl bg-[#9A6B21] hover:bg-[#7A5418] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                <AlertCircle className="w-3.5 h-3.5" />
                <span>Đồng bộ lại hồ sơ</span>
              </button>
            ) : (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => {
                    setIsProfileMenuOpen((v) => !v);
                  }}
                  className="h-9 w-9 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/30 overflow-hidden flex items-center justify-center text-xs font-semibold text-[#244B3B] dark:text-[#D5EBE1] cursor-pointer shrink-0"
                  title={profile.full_name || "Tài khoản"}
                >
                  {profile.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt="Avatar học viên"
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  ) : (
                    <span>{(profile.full_name || "H")[0]}</span>
                  )}
                </button>

              <AnimatePresence>
                {isProfileMenuOpen && profile && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="absolute right-0 mt-2 w-64 bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl p-4 shadow-xl z-50 space-y-3"
                  >
                    <div className="border-b border-[#E7E5DB] dark:border-[#2B3730] pb-2.5">
                      <p className="text-xs font-semibold text-[#30342F] dark:text-[#F1EFE6] truncate">
                        {profile.full_name || "Học viên"}
                      </p>
                      <p className="text-[11px] text-[#858579] truncate">
                        {profile.email || "Chế độ ngoại tuyến"}
                      </p>
                    </div>

                    <div className="space-y-1.5">
                      <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#858579]">
                        <Palette className="w-3.5 h-3.5 text-[#087D60]" />
                        <span>Hình nền không gian</span>
                      </label>
                      <select
                        value={BACKGROUNDS.find((b) => b.url === bgImage)?.id || "none"}
                        onChange={(e) => {
                          const selected = BACKGROUNDS.find((b) => b.id === e.target.value);
                          if (selected) handleBgChange(selected.url);
                        }}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none"
                      >
                        {BACKGROUNDS.map((bg) => (
                          <option key={bg.id} value={bg.id}>
                            {bg.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        navigateToTab("pricing");
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-[#E4EEE9] hover:bg-[#d5e6dd] dark:bg-[#23382E] dark:hover:bg-[#2c463a] text-[#244B3B] dark:text-[#D5EBE1] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <Crown className="w-3.5 h-3.5 text-[#087D60]" />
                      <span>
                        Gói học &amp; Gia đình ({isDemoVip2 ? `VIP 2 · ${demoTier}` : demoTier})
                      </span>
                    </button>

                    {isDemoMode && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsProfileMenuOpen(false);
                          setConfirmResetDemoOpen(true);
                        }}
                        className="w-full py-2 px-3 rounded-xl bg-[#F6EEDF] hover:bg-[#efe1c5] dark:bg-[#2B2418] text-[#7A5418] dark:text-[#E9C98E] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>Reset dữ liệu Demo</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        setConfirmLogoutOpen(true);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-[#F9E8E6] hover:bg-[#f4d7d4] text-[#9E382E] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Đăng xuất</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
              </div>
            )}
          </div>
        </header>

        {/* Responsive Primary Tab Strip (always visible on <lg viewports independent of login state) */}
        <nav
          aria-label="Điều hướng chức năng chính StudyHub"
          className="lg:hidden bg-[#F3F1E6] dark:bg-[#18201B] border-b border-[#E7E5DB] dark:border-[#2B3730] px-3 py-2 flex items-center gap-1.5 overflow-x-auto shrink-0"
        >
          {[
            {
              key: "dashboard-overview",
              label: "Bảng điều khiển",
              icon: <LayoutDashboard className="w-3.5 h-3.5" />,
              active: activeTab === "dashboard",
              onClick: () => navigateToTab("dashboard"),
            },
            {
              key: "learning-journey",
              label: "Hành trình",
              icon: <Compass className="w-3.5 h-3.5" />,
              active: activeTab === "learning-journey",
              onClick: () => navigateToTab("learning-journey"),
            },
            {
              key: "learning",
              label: "Bài học tương tác",
              icon: <BookOpen className="w-3.5 h-3.5" />,
              active: activeTab === "learning",
              onClick: () => {
                setLearningLessonId(null);
                navigateToTab("learning");
              },
            },
            {
              key: "diagnosis-overview",
              label: "Chẩn đoán",
              icon: <Target className="w-3.5 h-3.5" />,
              active: activeTab === "diagnosis" && diagnosisView === "overview",
              onClick: () => navigateToTab("diagnosis", "overview"),
            },
            {
              key: "diagnosis-tree",
              label: "Cây tri thức",
              icon: <FolderTree className="w-3.5 h-3.5" />,
              active: activeTab === "diagnosis" && diagnosisView === "tree",
              onClick: () => navigateToTab("diagnosis", "tree"),
            },
            {
              key: "pomodoro",
              label: "Pomodoro",
              icon: <Timer className="w-3.5 h-3.5" />,
              active: activeTab === "pomodoro",
              onClick: () => navigateToTab("pomodoro"),
            },
            {
              key: "learning-resources",
              label: "Học liệu",
              icon: <BookOpen className="w-3.5 h-3.5" />,
              active: activeTab === "learning-resources",
              onClick: () => navigateToTab("learning-resources"),
            },
            {
              key: "todo",
              label: "Kế hoạch",
              icon: <CheckSquare className="w-3.5 h-3.5" />,
              active: activeTab === "todo",
              onClick: () => navigateToTab("todo"),
            },
            {
              key: "calendar",
              label: "Lịch học",
              icon: <Calendar className="w-3.5 h-3.5" />,
              active: activeTab === "calendar",
              onClick: () => navigateToTab("calendar"),
            },
            {
              key: "whiteboard",
              label: "Bảng vẽ",
              icon: <Edit2 className="w-3.5 h-3.5" />,
              active: activeTab === "whiteboard",
              onClick: () => navigateToTab("whiteboard"),
            },
            {
              key: "ai-assistant",
              label: "Trợ lý AI",
              icon: <BrainCircuit className="w-3.5 h-3.5" />,
              active: activeTab === "ai-assistant",
              onClick: () => navigateToTab("ai-assistant"),
            },
            {
              key: "pricing",
              label: "Gói học",
              icon: <Crown className="w-3.5 h-3.5" />,
              active: activeTab === "pricing",
              onClick: () => navigateToTab("pricing"),
            },
            ...(isStaff
              ? [
                  {
                    key: "admin",
                    label: "Quản trị",
                    icon: <ShieldCheck className="w-3.5 h-3.5" />,
                    active: activeTab === "admin",
                    onClick: () => navigateToTab("admin"),
                  },
                ]
              : []),
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={item.onClick}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                item.active
                  ? "bg-[#E4EEE9] dark:bg-[#23382E] text-[#244B3B] dark:text-[#D5EBE1] font-semibold border border-[#087D60]/25"
                  : "text-[#858579] dark:text-[#9BA59B] hover:bg-[#EAE7DA]/70 dark:hover:bg-[#1E2721] hover:text-[#30342F] dark:hover:text-[#F1EFE6]"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        {/* Inline Status Notice & Auth Warnings Banner */}
        <AnimatePresence>
          {statusBanner && (
            <motion.div
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="mx-6 mt-3 px-4 py-2.5 rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] border border-[#087D60]/25 text-xs text-[#244B3B] dark:text-[#D5EBE1] flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#087D60] shrink-0" />
                <span>{statusBanner}</span>
              </div>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="text-[#858579] hover:text-[#30342F] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {authStatus === "CONFIGURATION_ERROR" && (
          <div className="mx-6 mt-3 px-4 py-2.5 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#59322F] text-xs text-[#9E382E] dark:text-[#F0ABA4] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              <strong>Lỗi cấu hình Supabase:</strong>{" "}
              {configurationError ||
                authError ||
                "Vui lòng kiểm tra lại các biến môi trường Supabase trên trình duyệt và máy chủ."}
            </span>
          </div>
        )}

        {authStatus !== "CONFIGURATION_ERROR" && (authError || profileError) && (
          <div className="mx-6 mt-3 px-4 py-2.5 rounded-xl bg-[#F6EEDF] dark:bg-[#2B2418] border border-[#DFC99B] dark:border-[#4B3D24] text-xs text-[#7A5418] dark:text-[#E9C98E] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{authError || profileError}</span>
            </div>
            <div className="flex items-center gap-2">
              {authStatus === "SESSION_EXPIRED" ? (
                <button
                  type="button"
                  onClick={() => openAuthModal()}
                  className="px-2.5 py-1 rounded-lg bg-[#087D60] text-white text-[11px] font-medium cursor-pointer"
                >
                  Đăng nhập lại
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    void retryProfile();
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#9A6B21] text-white text-[11px] font-medium cursor-pointer"
                >
                  Đồng bộ lại
                </button>
              )}
              <button
                type="button"
                onClick={clearAuthError}
                className="text-[#7A5418] hover:opacity-75 cursor-pointer"
                aria-label="Đóng thông báo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Viewport Content */}
        <div className="flex-1 overflow-hidden relative flex flex-col">
          {!isAuthenticated &&
          !isInitializing &&
          !isProfileLoading &&
          activeTab !== "pricing" &&
          !supabaseConfigured &&
          demoAllowed ? (
            <div className="flex-1 overflow-y-auto custom-scrollbar">
              <DemoLoginScreen onOpenSupabaseModal={() => openAuthModal()} />
            </div>
          ) : (
            <AnimatePresence mode="wait">
              {activeTab === "dashboard" ? (
                <motion.div
                  key="dashboard"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 overflow-hidden flex flex-col"
                >
                  <DashboardPage
                    profile={profile}
                    isDemoMode={isDemoMode}
                    sessionEpoch={sessionEpoch}
                    onProfileUpdate={updateProfileLocally}
                    onOpenAuth={() => openAuthModal()}
                    onTabChange={(t, view) => navigateToTab(t, view ?? "overview")}
                    onOpenLesson={(lessonId) => {
                      setLearningLessonId(lessonId);
                      setActiveTabState("learning");
                      if (typeof window !== "undefined") {
                        const nextPath = `/learning/lessons/${lessonId}`;
                        if (window.location.pathname !== nextPath) {
                          window.history.pushState(
                            { tab: "learning", lessonId },
                            "",
                            nextPath
                          );
                        }
                      }
                    }}
                  />
                </motion.div>
              ) : activeTab === "learning-journey" ? (
                <motion.div
                  key="learning-journey"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 overflow-hidden flex flex-col"
                >
                  <LearningJourneyPage
                    profile={profile}
                    isDemoMode={isDemoMode}
                    sessionEpoch={sessionEpoch}
                    onProfileUpdate={updateProfileLocally}
                    onOpenAuth={() => openAuthModal({ tab: "learning-journey" })}
                    onNavigateTab={(t) => navigateToTab(t)}
                  />
                </motion.div>
              ) : activeTab === "learning" ? (
                <motion.div
                  key="learning"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <LearningPage
                    profile={profile}
                    isDemoMode={isDemoMode}
                    sessionEpoch={sessionEpoch}
                    onOpenAuth={() => openAuthModal()}
                    initialLessonId={learningLessonId}
                    onLessonUrlChange={(id) => {
                      setLearningLessonId(id);
                      if (typeof window !== "undefined") {
                        const nextPath = id ? `/learning/lessons/${id}` : "/learning";
                        if (window.location.pathname !== nextPath) {
                          window.history.pushState({ tab: "learning", lessonId: id }, "", nextPath);
                        }
                      }
                    }}
                  />
                </motion.div>
              ) : activeTab === "pomodoro" ? (
                <motion.div
                  key="pomodoro"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 overflow-y-auto"
                >
                  <PomodoroPage
                    profile={profile || undefined}
                    onProfileUpdate={updateProfileLocally}
                    onOpenAuth={() => openAuthModal({ tab: "pomodoro" })}
                  />
                </motion.div>
              ) : activeTab === "diagnosis" ? (
                <motion.div
                  key="diagnosis"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <DiagnosisPage
                    profile={profile}
                    onOpenAuth={() => openAuthModal()}
                    activeView={diagnosisView}
                    onViewChange={handleDiagnosisViewChange}
                    initialSearchQuery={diagnosisInitialSearch}
                    onNavigateLearningPath={() =>
                      navigateToTab("learning")
                    }
                  />
                </motion.div>
              ) : activeTab === "whiteboard" ? (
                <motion.div
                  key="whiteboard"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <WhiteboardPage />
                </motion.div>
              ) : activeTab === "ai-assistant" ? (
                <motion.div
                  key="ai-assistant"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <AIAssistantPage
                    onOpenAuth={() => openAuthModal({ tab: "ai-assistant" })}
                    onNavigatePricing={() => navigateToTab("pricing")}
                    onOpenLesson={(lessonId) => {
                      const cleanId = lessonId.replace(/^node:/, "");
                      setLearningLessonId(cleanId);
                      setActiveTabState("learning");
                      if (typeof window !== "undefined") {
                        window.history.pushState(
                          { tab: "learning", lessonId: cleanId },
                          "",
                          `/learning/lessons/${cleanId}`
                        );
                      }
                    }}
                  />
                </motion.div>
              ) : activeTab === "learning-resources" ? (
                <motion.div
                  key="learning-resources"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <LearningResourcesPage profile={profile} onOpenAuth={() => openAuthModal()} />
                </motion.div>
              ) : activeTab === "pricing" ? (
                <motion.div
                  key="pricing"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 flex flex-col overflow-y-auto custom-scrollbar"
                >
                  <PricingPage />
                </motion.div>
              ) : activeTab === "todo" ? (
                <motion.div
                  key="todo"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <TodoNotesPage
                    onProfileUpdate={updateProfileLocally}
                    onOpenAuth={() => openAuthModal({ tab: "todo" })}
                  />
                </motion.div>
              ) : activeTab === "admin" ? (
                <motion.div
                  key="admin"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <AdminPage
                    authSummary={authSummary}
                    authLoading={!authReady}
                    onOpenAuth={() => openAuthModal({ tab: "admin" })}
                    onReturnDashboard={() => navigateToTab("dashboard")}
                  />
                </motion.div>
              ) : (
                <motion.div
                  key="calendar"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  className="flex-1 flex flex-col overflow-hidden"
                >
                  <CalendarPage onOpenAuth={() => openAuthModal({ tab: "calendar" })} />
                </motion.div>
              )}
            </AnimatePresence>
          )}
        </div>
      </section>

      {/* GLOBAL AUTH MODAL */}
      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => {
          pendingRedirectRef.current = null;
          setIsAuthOpen(false);
        }}
      />

      {/* SUPPORT / GUIDE MODAL */}
      <AnimatePresence>
        {isSupportOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/70">
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="w-full max-w-md bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl p-6 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E7E5DB] dark:border-[#2B3730] pb-3">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#087D60]" />
                  <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                    Hướng dẫn & Hỗ trợ StudyHub
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setIsSupportOpen(false)}
                  className="text-[#858579] hover:text-[#30342F] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 text-xs text-[#30342F] dark:text-[#F1EFE6] leading-relaxed">
                <p>
                  <strong className="font-semibold text-[#087D60]">1. Chẩn đoán kiến thức & Cây tri thức:</strong>{" "}
                  Chọn Cấp học, Lớp, Môn học và Bộ sách Kết nối tri thức để xem bản đồ mục tiêu và kiến thức tiên quyết theo GDPT 2018.
                </p>
                <p>
                  <strong className="font-semibold text-[#087D60]">2. Học tập tập trung:</strong>{" "}
                  Sử dụng Đồng hồ Pomodoro cùng âm thanh tập trung hoặc nhạc nền YouTube để tích lũy XP và duy trì chuỗi ngày học bền vững.
                </p>
                <p>
                  <strong className="font-semibold text-[#087D60]">3. Cộng tác & Trợ lý AI:</strong>{" "}
                  Sử dụng Bảng vẽ cộng tác hoặc Trợ lý AI quét bài tập để giải thích chi tiết từng bước.
                </p>
              </div>
              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setIsSupportOpen(false)}
                  className="px-4 py-2 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium cursor-pointer"
                >
                  Đã hiểu
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* LOGOUT CONFIRM MODAL */}
      <AnimatePresence>
        {confirmLogoutOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/70">
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="w-full max-w-sm bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl p-6 shadow-xl space-y-4"
            >
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Xác nhận đăng xuất
              </h3>
              <p className="text-xs text-[#858579] leading-relaxed">
                Bạn có muốn đăng xuất khỏi tài khoản học tập hiện tại?
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmLogoutOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] cursor-pointer"
                >
                  Ở lại
                </button>
                <button
                  type="button"
                  onClick={executeLogout}
                  className="px-3.5 py-2 rounded-xl bg-[#9E382E] hover:bg-[#822c24] text-white text-xs font-medium cursor-pointer"
                >
                  Đăng xuất
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* RESET DEMO DATA CONFIRM MODAL */}
      <AnimatePresence>
        {confirmResetDemoOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/70">
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="w-full max-w-sm bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl p-6 shadow-xl space-y-4"
            >
              <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                Đặt lại dữ liệu Demo?
              </h3>
              <p className="text-xs text-[#858579] leading-relaxed">
                Thao tác này sẽ xóa toàn bộ bài kiểm tra, ghi chú, kế hoạch, hội thoại AI và gói học đã thay đổi trong phiên Demo và khôi phục dữ liệu mẫu GDPT 2018 ban đầu.
              </p>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  disabled={isResettingDemo}
                  onClick={() => setConfirmResetDemoOpen(false)}
                  className="px-3.5 py-2 rounded-xl border border-[#E7E5DB] dark:border-[#2B3730] text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] hover:bg-[#F5F3E8] cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  disabled={isResettingDemo}
                  onClick={executeResetDemo}
                  className="px-3.5 py-2 rounded-xl bg-[#9A6B21] hover:bg-[#7A5418] text-white text-xs font-medium cursor-pointer disabled:opacity-50"
                >
                  {isResettingDemo ? "Đang đặt lại..." : "Xác nhận Reset"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* YOUTUBE FLOATING PLAYER */}
      {youtubeVideoId && (
        <div
          className={`fixed bottom-4 right-4 z-50 bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl shadow-xl transition-all duration-300 overflow-hidden ${
            isYoutubeMinimized ? "w-72 h-14" : "w-80 h-64"
          } ${youtubePlaying ? "opacity-100 translate-y-0" : "opacity-0 translate-y-10 pointer-events-none"}`}
        >
          <div className="flex items-center justify-between px-3.5 py-2 border-b border-[#E7E5DB] dark:border-[#2B3730] bg-[#F3F1E6] dark:bg-[#18201B]">
            <div className="flex items-center gap-2">
              <Youtube className="w-4 h-4 text-[#9E382E]" />
              <span className="text-[11px] font-semibold text-[#30342F] dark:text-[#F1EFE6] truncate max-w-[140px]">
                Nhạc nền YouTube
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsYoutubeMinimized(!isYoutubeMinimized)}
                className="p-1 rounded hover:bg-[#E7E5DB] text-[#858579] cursor-pointer"
                title={isYoutubeMinimized ? "Hiện video" : "Thu nhỏ"}
              >
                {isYoutubeMinimized ? <Maximize2 className="w-3 h-3" /> : <Minimize2 className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={() => handleYoutubePlayToggle(false)}
                className="px-1.5 py-0.5 rounded text-[#9E382E] hover:bg-[#F9E8E6] text-[11px] font-semibold cursor-pointer"
              >
                Tắt
              </button>
            </div>
          </div>

          <div className="relative w-full h-[calc(100%-36px)] bg-black">
            {isYoutubeMinimized && (
              <div className="absolute inset-0 flex items-center justify-between px-4 bg-[#FCFCF9] dark:bg-[#1E2721]">
                <div className="flex flex-col min-w-0">
                  <span className="text-[10px] text-[#087D60] font-medium">Đang phát nền</span>
                  <span className="text-xs text-[#30342F] dark:text-[#F1EFE6] truncate max-w-[190px]">
                    {youtubeUrl}
                  </span>
                </div>
              </div>
            )}

            <iframe
              src={`https://www.youtube.com/embed/${youtubeVideoId}?autoplay=1&enablejsapi=1&loop=1&playlist=${youtubeVideoId}`}
              title="YouTube Music Player"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              className={`w-full h-full border-none ${
                isYoutubeMinimized ? "opacity-0 pointer-events-none absolute -z-10" : ""
              }`}
            />
          </div>
        </div>
      )}

      {/* YOUTUBE MUSIC MODAL */}
      <AnimatePresence>
        {isYoutubeModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#244B3B]/35 dark:bg-black/70">
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              className="w-full max-w-md bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] rounded-2xl p-6 shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-[#E7E5DB] dark:border-[#2B3730] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-[#F9E8E6] rounded-xl text-[#9E382E]">
                    <Youtube className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-serif text-base font-semibold text-[#30342F] dark:text-[#F1EFE6]">
                      Nhạc nền YouTube tùy chỉnh
                    </h3>
                    <p className="text-[11px] text-[#858579]">
                      Dán đường dẫn YouTube nhẹ nhàng để nghe trong khi học
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsYoutubeModalOpen(false)}
                  className="text-xs text-[#858579] hover:text-[#30342F] p-1 cursor-pointer"
                >
                  Đóng
                </button>
              </div>

              {youtubeInputError && (
                <div className="p-3 rounded-xl bg-[#F9E8E6] border border-[#E8C5C0] text-[#9E382E] text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{youtubeInputError}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#30342F] dark:text-[#F1EFE6] mb-1.5">
                  Địa chỉ video YouTube
                </label>
                <input
                  type="text"
                  placeholder="https://www.youtube.com/watch?v=..."
                  defaultValue={youtubeUrl}
                  id="youtube-url-input"
                  className="w-full px-3.5 py-2.5 bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] rounded-xl text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] outline-none focus:border-[#087D60] font-mono"
                />
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const inputEl = document.getElementById("youtube-url-input") as HTMLInputElement;
                    if (inputEl) handleApplyYoutubeUrl(inputEl.value);
                  }}
                  className="flex-1 py-2.5 bg-[#087D60] hover:bg-[#244B3B] text-white font-medium text-xs rounded-xl transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Phát nhạc ngay</span>
                </button>

                {youtubePlaying && (
                  <button
                    type="button"
                    onClick={() => {
                      handleYoutubePlayToggle(false);
                      setIsYoutubeModalOpen(false);
                    }}
                    className="px-4 py-2.5 bg-[#F3F1E6] hover:bg-[#E7E5DB] text-[#9E382E] font-medium text-xs rounded-xl cursor-pointer"
                  >
                    Tạm dừng
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
