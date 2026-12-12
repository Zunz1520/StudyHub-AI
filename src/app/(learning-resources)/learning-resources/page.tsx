import React, { useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Search,
  ExternalLink,
  Plus,
  Edit2,
  Trash2,
  Loader2,
  AlertCircle,
  ShieldCheck,
  BookMarked,
  ChevronDown,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import { type Profile } from "../../../lib/supabase";
import { apiFetch } from "../../../lib/apiClient";
import { useAuth } from "../../../contexts/AuthContext";
import AuthStateNotice, { isAuthBlockedStatus } from "../../../components/AuthStateNotice";
import { EditorialBadge } from "../../../components/ui/EditorialPrimitives";
import type { LearningResource } from "../../../types/diagnosis";
import AdminResourceModal from "./AdminResourceModal";

interface LearningResourcesPageProps {
  profile: Profile | null;
  onOpenAuth: () => void;
}

const SUBJECT_OPTIONS = [
  { name: "Toán học", short: "Toán", icon: "∑", description: "Đại số, hình học và tư duy toán học" },
  { name: "Vật lý", short: "Vật lí", icon: "⚛", description: "Chuyển động, năng lượng và các định luật vật lí" },
  { name: "Hóa học", short: "Hóa", icon: "⚗", description: "Nguyên tử, liên kết và phản ứng hóa học" },
  { name: "Sinh học", short: "Sinh", icon: "⌘", description: "Tế bào, cơ thể và thế giới sống" },
  { name: "Tin học", short: "Tin", icon: "</>", description: "Thông tin, dữ liệu và tư duy máy tính" },
  { name: "Tiếng Anh", short: "Anh", icon: "文", description: "Từ vựng, ngữ pháp và kỹ năng ngôn ngữ" },
] as const;

const TEXTBOOK_SERIES = "Kết nối tri thức với cuộc sống";
const VERIFIED_HOSTS = ["loigiaihay.com", "vietjack.com"];

type Curriculum = { id: string; title: string; subject: string; grade: number; textbook_series: string };
type KnowledgeNode = {
  id: string;
  code: string;
  title: string;
  node_type: string;
  parent_id: string | null;
  sort_order: number;
  summary?: string | null;
  verification_status?: string;
};
type LessonItem = KnowledgeNode & { resources: LearningResource[] };
type ChapterItem = KnowledgeNode & { lessons: LessonItem[] };

function isSafeVerifiedResource(resource: LearningResource): boolean {
  if (resource.verification_status !== "verified" || resource.pipeline_status !== "LINK_VERIFIED") return false;
  const url = resource.canonical_url || resource.source_url;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\\./, "");
    return parsed.protocol === "https:" && VERIFIED_HOSTS.includes(host);
  } catch {
    return false;
  }
}

export default function LearningResourcesPage({ onOpenAuth }: LearningResourcesPageProps) {
  const {
    status: authStatus,
    mode: authMode,
    isDemoMode,
    supabaseConfigured,
    appRole,
    authzVerified,
    sessionEpoch,
  } = useAuth();

  const [subject, setSubject] = useState<string>("Toán học");
  const [searchQuery, setSearchQuery] = useState("");
  const [curriculum, setCurriculum] = useState<Curriculum | null>(null);
  const [chapters, setChapters] = useState<ChapterItem[]>([]);
  const [resources, setResources] = useState<LearningResource[]>([]);
  const [lessonsList, setLessonsList] = useState<Array<{ id: string; code: string; title: string; subject?: string; grade?: number }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedChapter, setExpandedChapter] = useState<string | null>(null);
  const [adminModalResource, setAdminModalResource] = useState<LearningResource | null | undefined>(undefined);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const isAuthBlocked =
    authStatus === "INITIALIZING" ||
    authStatus === "CONFIGURATION_ERROR" ||
    authMode === "misconfigured" ||
    authStatus === "PROFILE_LOADING" ||
    authStatus === "PROFILE_ERROR" ||
    (supabaseConfigured && !isDemoMode && isAuthBlockedStatus(authStatus));

  const canManage =
    authStatus === "AUTHENTICATED" &&
    authzVerified &&
    !isDemoMode &&
    supabaseConfigured &&
    (appRole === "admin" || appRole === "super_admin" || appRole === "content_manager");

  const loadLibrary = async () => {
    if (isAuthBlocked) {
      setLoading(false);
      setChapters([]);
      setResources([]);
      return;
    }
    setLoading(true);
    setError(null);
    if (isDemoMode || !supabaseConfigured) {
      setCurriculum(null);
      setChapters([]);
      setResources([]);
      setLessonsList([]);
      setError("Thư viện chương trình chính thức cần phiên đăng nhập Supabase đã xác thực. Chế độ Demo không sử dụng dữ liệu mẫu để giả lập mục lục SGK.");
      setLoading(false);
      return;
    }
    try {
      const query = new URLSearchParams({
        subject,
        grade: "10",
        textbook_series: TEXTBOOK_SERIES,
      });
      const [curriculaResponse, resourcesResponse] = await Promise.all([
        apiFetch<{ curricula: Curriculum[] }>(`/api/diagnosis/curricula?${query.toString()}`, { requireAuth: true }),
        apiFetch<{ resources: LearningResource[] }>(`/api/learning-resources?${query.toString()}`, { requireAuth: true }),
      ]);

      const matchingCurriculum = (curriculaResponse.curricula || []).find(
        (item) => item.grade === 10 && item.subject === subject && item.textbook_series === TEXTBOOK_SERIES
      );
      const verifiedResources = (resourcesResponse.resources || []).filter(isSafeVerifiedResource);
      setResources(verifiedResources);

      if (!matchingCurriculum) {
        setCurriculum(null);
        setChapters([]);
        setLessonsList([]);
        setExpandedChapter(null);
        return;
      }

      setCurriculum(matchingCurriculum);
      const nodeResponse = await apiFetch<{ nodes: KnowledgeNode[] }>(
        `/api/diagnosis/knowledge-nodes?curriculum_id=${encodeURIComponent(matchingCurriculum.id)}`,
        { requireAuth: true }
      );
      const nodes = nodeResponse.nodes || [];
      const chapterNodes = nodes
        .filter((node) => node.node_type === "chapter")
        .sort((a, b) => a.sort_order - b.sort_order);
      const lessonNodes = nodes.filter((node) => node.node_type === "lesson");
      const mappedChapters = chapterNodes.map((chapter) => ({
        ...chapter,
        lessons: lessonNodes
          .filter((lesson) => lesson.parent_id === chapter.id)
          .sort((a, b) => a.sort_order - b.sort_order)
          .map((lesson) => ({
            ...lesson,
            resources: verifiedResources.filter((resource) => resource.lesson_id === lesson.id),
          })),
      }));
      setChapters(mappedChapters);
      setLessonsList(lessonNodes.map((lesson) => ({
        id: lesson.id,
        code: lesson.code,
        title: lesson.title,
        subject,
        grade: 10,
      })));
      setExpandedChapter((current) => current && mappedChapters.some((chapter) => chapter.id === current)
        ? current
        : mappedChapters[0]?.id ?? null);
    } catch (err: any) {
      setError(err?.message || "Không thể tải thư viện học liệu. Vui lòng thử lại.");
      setCurriculum(null);
      setChapters([]);
      setResources([]);
      setLessonsList([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setAdminModalResource(undefined);
    setConfirmDeleteId(null);
    loadLibrary();
    // loadLibrary is intentionally rerun only when the selected subject/session changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [subject, sessionEpoch, isAuthBlocked]);

  const visibleChapters = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("vi");
    if (!q) return chapters;
    return chapters.map((chapter) => ({
      ...chapter,
      lessons: chapter.lessons.filter((lesson) =>
        [lesson.title, lesson.code, lesson.summary || ""].join(" ").toLocaleLowerCase("vi").includes(q)
      ),
    })).filter((chapter) =>
      chapter.title.toLocaleLowerCase("vi").includes(q) || chapter.lessons.length > 0
    );
  }, [chapters, searchQuery]);

  const totalLessons = chapters.reduce((sum, chapter) => sum + chapter.lessons.length, 0);
  const totalLinks = chapters.reduce((sum, chapter) =>
    sum + chapter.lessons.reduce((lessonSum, lesson) => lessonSum + lesson.resources.length, 0), 0);

  const handleDeleteResource = async (id: string) => {
    try {
      await apiFetch(`/api/learning-resources/${encodeURIComponent(id)}`, {
        method: "DELETE",
        requireAuth: true,
      });
      setConfirmDeleteId(null);
      await loadLibrary();
    } catch (err: any) {
      setError(err?.message || "Không thể xóa liên kết học liệu.");
      setConfirmDeleteId(null);
    }
  };

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#F5F3E8] dark:bg-[#141A16] p-4 sm:p-6 lg:p-8 custom-scrollbar">
      <div className="mx-auto w-full max-w-7xl space-y-6">
        <header className="rounded-3xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-3xl space-y-3">
              <EditorialBadge tone="sage">STUDYHUB KNOWLEDGE LIBRARY · LỚP 10</EditorialBadge>
              <h1 className="font-serif text-3xl sm:text-4xl font-semibold tracking-tight text-[#30342F] dark:text-[#F1EFE6]">
                Thư viện học liệu
              </h1>
              <p className="text-sm leading-6 text-[#858579] dark:text-[#9BA59B]">
                Tra cứu chương trình Kết nối tri thức lớp 10 và mở tài liệu tham khảo từ các nguồn đã được StudyHub kiểm tra.
                Thư viện chỉ lưu thông tin bài học và đường dẫn nguồn, không sao chép nội dung bên thứ ba.
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E4EEE9] dark:bg-[#23382E] px-3 py-1.5 text-xs text-[#244B3B] dark:text-[#BCE2D1]">
                  <ShieldCheck className="h-3.5 w-3.5" /> Chỉ URL đã xác minh
                </span>
                <span className="rounded-full bg-[#F3F1E6] dark:bg-[#18201B] px-3 py-1.5 text-xs text-[#858579]">
                  Không gọi AI khi tra cứu
                </span>
              </div>
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => setAdminModalResource(null)}
                className="inline-flex items-center gap-2 rounded-xl bg-[#087D60] px-4 py-3 text-sm font-medium text-white transition hover:bg-[#06664F]"
              >
                <Plus className="h-4 w-4" /> Thêm liên kết
              </button>
            )}
          </div>
        </header>

        {isAuthBlocked ? (
          <AuthStateNotice
            onOpenAuth={onOpenAuth}
            title="Thư viện học liệu"
            unauthenticatedMessage="Vui lòng đăng nhập để xem danh mục bài học và tài liệu tham khảo."
          />
        ) : (
          <>
            <section className="rounded-3xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#F3F1E6] dark:bg-[#18201B] p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#858579]">Chương trình đang hỗ trợ</p>
                  <h2 className="mt-1 text-lg font-semibold text-[#30342F] dark:text-[#F1EFE6]">Lớp 10 · {TEXTBOOK_SERIES}</h2>
                </div>
                <span className="rounded-xl border border-[#D9D6C9] dark:border-[#34443A] bg-[#FCFCF9] dark:bg-[#1E2721] px-3 py-2 text-xs text-[#686D63] dark:text-[#B4B9AE]">
                  GDPT 2018
                </span>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2">
                {SUBJECT_OPTIONS.map((item) => {
                  const active = subject === item.name;
                  return (
                    <button
                      key={item.name}
                      type="button"
                      onClick={() => setSubject(item.name)}
                      aria-pressed={active}
                      className={`rounded-2xl border p-3 text-left transition ${active
                        ? "border-[#087D60] bg-[#E4EEE9] dark:bg-[#23382E] shadow-sm"
                        : "border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] hover:border-[#A8B8AC]"}`}
                    >
                      <span className={`flex h-9 w-9 items-center justify-center rounded-xl text-sm font-semibold ${active ? "bg-[#087D60] text-white" : "bg-[#F3F1E6] dark:bg-[#18201B] text-[#68766C] dark:text-[#BCE2D1]"}`}>
                        {item.icon}
                      </span>
                      <span className="mt-3 block text-sm font-semibold text-[#30342F] dark:text-[#F1EFE6]">{item.name}</span>
                      <span className="mt-1 block text-[10px] leading-4 text-[#858579] dark:text-[#9BA59B]">{item.description}</span>
                    </button>
                  );
                })}
              </div>

              <div className="relative">
                <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#858579]" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={`Tìm chương, tên bài hoặc mã bài trong môn ${subject}...`}
                  className="w-full rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] py-3 pl-11 pr-4 text-sm text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
                />
              </div>
            </section>

            <section className="grid grid-cols-3 gap-3">
              <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-4">
                <p className="text-xs text-[#858579]">Chương</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-[#30342F] dark:text-[#F1EFE6]">{chapters.length}</p>
              </div>
              <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-4">
                <p className="text-xs text-[#858579]">Bài học</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-[#30342F] dark:text-[#F1EFE6]">{totalLessons}</p>
              </div>
              <div className="rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-4">
                <p className="text-xs text-[#858579]">Liên kết đạt chuẩn</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-[#087D60] dark:text-[#55C7A6]">{totalLinks}</p>
              </div>
            </section>

            {loading ? (
              <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] py-20">
                <Loader2 className="h-8 w-8 animate-spin text-[#087D60]" />
                <p className="text-sm text-[#858579]">Đang tải danh mục bài học từ StudyHub...</p>
              </div>
            ) : error ? (
              <div className="flex items-center gap-3 rounded-2xl border border-[#E8C5C0] bg-[#F9E8E6] p-5 text-sm text-[#9E382E]">
                <AlertCircle className="h-5 w-5 shrink-0" /> {error}
                <button type="button" onClick={loadLibrary} className="ml-auto inline-flex items-center gap-1 rounded-lg bg-white/70 px-3 py-2 text-xs">
                  <RefreshCw className="h-3.5 w-3.5" /> Thử lại
                </button>
              </div>
            ) : !curriculum ? (
              <div className="rounded-3xl border border-dashed border-[#CFCDBF] dark:border-[#34443A] bg-[#FCFCF9] dark:bg-[#1E2721] px-6 py-16 text-center">
                <BookMarked className="mx-auto h-10 w-10 text-[#9A9A8C]" />
                <h3 className="mt-4 font-serif text-xl font-semibold text-[#30342F] dark:text-[#F1EFE6]">Danh mục {subject} đang được chuẩn bị</h3>
                <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-[#858579] dark:text-[#9BA59B]">
                  Chưa có metadata chương trình lớp 10 · {TEXTBOOK_SERIES} trong cơ sở dữ liệu. StudyHub không tự tạo tên bài hoặc đường dẫn. Danh mục sẽ xuất hiện sau khi dữ liệu chương trình được nhập và duyệt.
                </p>
              </div>
            ) : visibleChapters.length === 0 ? (
              <div className="rounded-3xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721] p-12 text-center text-sm text-[#858579]">
                Không tìm thấy chương hoặc bài học phù hợp với từ khóa.
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 px-1">
                  <div>
                    <h3 className="font-serif text-xl font-semibold text-[#30342F] dark:text-[#F1EFE6]">{subject} · Mục lục bài học</h3>
                    <p className="mt-1 text-xs text-[#858579]">{curriculum.title}</p>
                  </div>
                  <span className="text-xs text-[#858579]">{visibleChapters.length} chương</span>
                </div>
                {visibleChapters.map((chapter) => {
                  const isExpanded = expandedChapter === chapter.id;
                  return (
                    <article key={chapter.id} className="overflow-hidden rounded-2xl border border-[#E7E5DB] dark:border-[#2B3730] bg-[#FCFCF9] dark:bg-[#1E2721]">
                      <button
                        type="button"
                        onClick={() => setExpandedChapter(isExpanded ? null : chapter.id)}
                        aria-expanded={isExpanded}
                        className="flex w-full items-center gap-3 p-4 sm:p-5 text-left"
                      >
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E4EEE9] dark:bg-[#23382E] text-[#087D60] dark:text-[#55C7A6]">
                          <BookOpen className="h-5 w-5" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-semibold text-[#30342F] dark:text-[#F1EFE6]">{chapter.title}</span>
                          <span className="mt-1 block text-xs text-[#858579]">{chapter.lessons.length} bài học trong chương</span>
                        </span>
                        {isExpanded ? <ChevronDown className="h-4 w-4 text-[#858579]" /> : <ChevronRight className="h-4 w-4 text-[#858579]" />}
                      </button>
                      {isExpanded && (
                        <div className="border-t border-[#E7E5DB] dark:border-[#2B3730] divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                          {chapter.lessons.length === 0 ? (
                            <p className="p-5 text-xs text-[#858579]">Chương này chưa có bài học phù hợp với bộ lọc.</p>
                          ) : chapter.lessons.map((lesson) => (
                            <div key={lesson.id} className="p-4 sm:px-5 sm:py-4">
                              <div className="flex flex-wrap items-start justify-between gap-3">
                                <div className="min-w-0 flex-1">
                                  <p className="text-[10px] font-mono text-[#087D60] dark:text-[#55C7A6]">{lesson.code}</p>
                                  <h4 className="mt-1 text-sm font-semibold text-[#30342F] dark:text-[#F1EFE6]">{lesson.title}</h4>
                                  {lesson.summary && <p className="mt-1 text-xs leading-5 text-[#858579] dark:text-[#9BA59B]">{lesson.summary}</p>}
                                </div>
                                <EditorialBadge tone={lesson.resources.length ? "sage" : "amber"}>
                                  {lesson.resources.length ? `${lesson.resources.length} nguồn` : "Chưa có URL"}
                                </EditorialBadge>
                              </div>
                              {lesson.resources.length > 0 ? (
                                <div className="mt-3 flex flex-wrap gap-2">
                                  {lesson.resources.map((resource) => (
                                    <div key={resource.id} className="inline-flex items-center gap-1.5 rounded-xl border border-[#D9E5DC] dark:border-[#34443A] bg-[#F3F8F4] dark:bg-[#18271F] px-3 py-2">
                                      <ShieldCheck className="h-3.5 w-3.5 text-[#087D60]" />
                                      <span className="text-xs font-medium text-[#315B48] dark:text-[#BCE2D1]">{resource.source_name}</span>
                                      <a
                                        href={resource.canonical_url || resource.source_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label={`Mở tài liệu ${resource.source_name} cho ${lesson.title}`}
                                        className="ml-1 inline-flex items-center gap-1 text-xs font-semibold text-[#087D60] hover:underline"
                                      >
                                        Mở bài <ExternalLink className="h-3 w-3" />
                                      </a>
                                      {canManage && (
                                        <>
                                          <button type="button" onClick={() => setAdminModalResource(resource)} title="Sửa liên kết" className="ml-1 text-[#858579] hover:text-[#087D60]">
                                            <Edit2 className="h-3.5 w-3.5" />
                                          </button>
                                          <button type="button" onClick={() => setConfirmDeleteId(resource.id)} title="Xóa liên kết" className="text-[#858579] hover:text-[#9E382E]">
                                            <Trash2 className="h-3.5 w-3.5" />
                                          </button>
                                        </>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <p className="mt-3 text-[11px] text-[#96968A]">Chưa có nguồn tham khảo được xác minh. Không hiển thị liên kết dự đoán.</p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}

        {confirmDeleteId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="w-full max-w-sm space-y-4 rounded-2xl border border-[#E7E5DB] bg-[#FCFCF9] p-6 text-center shadow-xl">
              <Trash2 className="mx-auto h-8 w-8 text-[#9E382E]" />
              <h3 className="font-serif text-lg font-semibold text-[#30342F]">Xóa liên kết học liệu?</h3>
              <p className="text-xs text-[#858579]">Liên kết này sẽ bị gỡ khỏi thư viện StudyHub.</p>
              <div className="flex justify-center gap-2">
                <button type="button" onClick={() => setConfirmDeleteId(null)} className="rounded-xl bg-[#F3F1E6] px-4 py-2 text-xs">Hủy</button>
                <button type="button" onClick={() => handleDeleteResource(confirmDeleteId)} className="rounded-xl bg-[#9E382E] px-4 py-2 text-xs text-white">Xác nhận xóa</button>
              </div>
            </div>
          </div>
        )}

        {adminModalResource !== undefined && (
          <AdminResourceModal
            resource={adminModalResource}
            lessonsList={lessonsList}
            onClose={() => setAdminModalResource(undefined)}
            onSaved={loadLibrary}
          />
        )}
      </div>
    </div>
  );
}
