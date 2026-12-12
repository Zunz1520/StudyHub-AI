import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Filter,
  FolderOpen,
  Layers,
  PlayCircle,
  Search,
} from "lucide-react";
import type {
  ChapterLessonListItem,
  LearningSubjectsPayload,
  SubjectChaptersPayload,
} from "../../types/learning";
import {
  getGradeScopeBadge,
  GRADE_SCOPE_BANNER_NOTICE,
} from "../../config/curriculumScope";
import { learningApi } from "../../lib/learningApi";
import type { KnowledgeUnitMatch } from "../../data/knowledgeIndex";

interface SubjectExplorerProps {
  subjectsPayload: LearningSubjectsPayload | null;
  selectedCurriculumId: string;
  chaptersPayload: SubjectChaptersPayload | null;
  loadingChapters: boolean;
  onSelectCurriculum: (curriculumId: string) => void;
  onOpenLesson: (lesson: ChapterLessonListItem) => void;
  onOpenLessonById?: (lessonId: string) => void;
  onResumeRecent: () => void;
}

function SubjectCoverImage({
  src,
  alt,
}: {
  src: string | null;
  alt: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="h-28 w-full bg-gradient-to-br from-[#E4EEE9] to-[#F5F3E8] dark:from-[#23382E] dark:to-[#18201B] flex items-center justify-center">
        <BookOpen className="w-7 h-7 text-[#087D60] dark:text-[#55C7A6]" />
      </div>
    );
  }

  return (
    <div className="h-28 w-full overflow-hidden bg-[#F5F3E8] dark:bg-[#141A16]">
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        loading="lazy"
      />
    </div>
  );
}

export default function SubjectExplorer({
  subjectsPayload,
  selectedCurriculumId,
  chaptersPayload,
  loadingChapters,
  onSelectCurriculum,
  onOpenLesson,
  onOpenLessonById,
  onResumeRecent,
}: SubjectExplorerProps) {
  const [selectedSubject, setSelectedSubject] = useState<string>("");
  const [selectedGrade, setSelectedGrade] = useState<string>("all");
  const [selectedChapterId, setSelectedChapterId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [collapsedChapters, setCollapsedChapters] = useState<Record<string, boolean>>({});
  const [expandedLessons, setExpandedLessons] = useState<Record<string, boolean>>({});
  const [globalMatches, setGlobalMatches] = useState<KnowledgeUnitMatch[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState<boolean>(false);

  const subjects = subjectsPayload?.subjects ?? [];
  const curricula = subjectsPayload?.curricula ?? [];
  const resumeLesson = subjectsPayload?.resumeLesson ?? null;

  const availableGrades = useMemo(() => {
    const gradeSet = new Set<number>();
    for (const c of curricula) {
      gradeSet.add(c.grade);
    }
    return Array.from(gradeSet).sort((a, b) => b - a);
  }, [curricula]);

  const activeSubjectGroup = useMemo(() => {
    if (selectedSubject) {
      return subjects.find((s) => s.subject === selectedSubject) ?? subjects[0];
    }
    const curr = curricula.find((c) => c.id === selectedCurriculumId);
    if (curr) {
      return subjects.find((s) => s.subject === curr.subject) ?? subjects[0];
    }
    return subjects[0];
  }, [curricula, selectedCurriculumId, selectedSubject, subjects]);

  const visibleSubjectGrades = useMemo(() => {
    if (!activeSubjectGroup) return [];
    if (selectedGrade === "all") return activeSubjectGroup.grades;
    const gradeNum = Number(selectedGrade);
    return activeSubjectGroup.grades.filter((g) => g.grade === gradeNum);
  }, [activeSubjectGroup, selectedGrade]);

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (trimmed.length < 2) {
      setGlobalMatches([]);
      setSearchingGlobal(false);
      return;
    }

    let cancelled = false;
    setSearchingGlobal(true);
    const timer = setTimeout(() => {
      learningApi
        .searchKnowledgeHub({
          query: trimmed,
          subject: selectedSubject || undefined,
          grade: selectedGrade !== "all" ? Number(selectedGrade) : undefined,
        })
        .then((matches) => {
          if (!cancelled) {
            setGlobalMatches(matches.slice(0, 5));
          }
        })
        .catch(() => {
          if (!cancelled) setGlobalMatches([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingGlobal(false);
        });
    }, 180);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchQuery, selectedGrade, selectedSubject]);

  const filteredChapters = useMemo(() => {
    const chapters = chaptersPayload?.chapters ?? [];
    const q = searchQuery.trim().toLowerCase();
    return chapters
      .filter((ch) => selectedChapterId === "all" || ch.id === selectedChapterId)
      .map((ch) => {
        if (!q) return ch;
        return {
          ...ch,
          lessons: ch.lessons.filter((l) => {
            const topicText = (l.topics ?? [])
              .map(
                (t) =>
                  `${t.code} ${t.title} ${t.summary ?? ""} ${(t.knowledgeUnits ?? [])
                    .map((ku) => `${ku.title} ${ku.summary} ${ku.keyConcepts.join(" ")} ${ku.formulas.join(" ")}`)
                    .join(" ")}`
              )
              .join(" ");
            return `${l.code} ${l.title} ${l.summary ?? ""} ${topicText}`
              .toLowerCase()
              .includes(q);
          }),
        };
      })
      .filter((ch) => !q || ch.lessons.length > 0);
  }, [chaptersPayload, searchQuery, selectedChapterId]);

  const toggleChapter = (chapterId: string) => {
    setCollapsedChapters((prev) => ({
      ...prev,
      [chapterId]: !prev[chapterId],
    }));
  };

  const toggleLessonTree = (lessonKey: string) => {
    setExpandedLessons((prev) => ({
      ...prev,
      [lessonKey]: !prev[lessonKey],
    }));
  };

  const statusLabel = (status: ChapterLessonListItem["progressStatus"]) => {
    if (status === "COMPLETED") return "Đã hoàn thành";
    if (status === "IN_PROGRESS") return "Đang học";
    return "Chưa học";
  };

  const handleOpenSearchResult = (match: KnowledgeUnitMatch) => {
    if (onOpenLessonById) {
      onOpenLessonById(match.lessonId);
      return;
    }
    const targetLesson = (chaptersPayload?.chapters ?? [])
      .flatMap((c) => c.lessons)
      .find((l) => l.lessonId === match.lessonId || l.knowledgeNodeId === match.lessonId);
    if (targetLesson) {
      onOpenLesson(targetLesson);
    }
  };

  return (
    <div className="space-y-6">
      {/* Resume Recent Lesson Card */}
      {resumeLesson && (
        <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#087D60]/35 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
              Tiếp tục bài học gần đây
            </div>
            <h3 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
              {resumeLesson.title}
            </h3>
            <p className="text-xs text-[#858579] dark:text-[#9BA59B] font-mono tabular-nums">
              {resumeLesson.subject}
              {resumeLesson.grade ? ` · Lớp ${resumeLesson.grade}` : ""} · Tiến độ{" "}
              {resumeLesson.progressPercent}%
            </p>
          </div>
          <button
            type="button"
            onClick={onResumeRecent}
            className="px-4 py-2.5 rounded-xl bg-[#087D60] hover:bg-[#244B3B] text-white text-xs font-medium inline-flex items-center gap-2 shrink-0 cursor-pointer transition-colors whitespace-nowrap"
          >
            <PlayCircle className="w-4 h-4" />
            <span>Học tiếp bài này</span>
          </button>
        </div>
      )}

      {/* Grade 10 Scope Lock Notice Banner */}
      <div className="rounded-2xl bg-[#E4EEE9]/55 dark:bg-[#23382E]/40 border border-[#087D60]/25 p-4 flex items-start gap-3 text-xs text-[#244B3B] dark:text-[#D5EBE1]">
        <AlertCircle className="w-4 h-4 text-[#087D60] dark:text-[#55C7A6] shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="text-xs font-semibold text-[#087D60] dark:text-[#55C7A6]">
            Phạm vi Trọng tâm Demo 2.0: Khối 10 (THPT GDPT 2018) · Đang hỗ trợ đầy đủ 6 môn
          </div>
          <p className="text-[11px] leading-relaxed text-[#30342F]/90 dark:text-[#F1EFE6]/90">
            {GRADE_SCOPE_BANNER_NOTICE}
          </p>
        </div>
      </div>

      {/* Global Knowledge Hub Search Bar + Filters */}
      <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#858579] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm nhanh bài học, chủ đề, công thức hoặc đơn vị kiến thức (VD: định luật Newton, liên kết ion, Python)..."
              className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] placeholder-[#858579] outline-none focus:border-[#087D60]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Filter className="w-4 h-4 text-[#858579] shrink-0 hidden sm:block" />
            <select
              aria-label="Lọc theo khối lớp"
              value={selectedGrade}
              onChange={(e) => {
                const nextGrade = e.target.value;
                setSelectedGrade(nextGrade);
                setSelectedChapterId("all");
                if (nextGrade !== "all" && activeSubjectGroup) {
                  const gradeGroup = activeSubjectGroup.grades.find(
                    (g) => String(g.grade) === nextGrade
                  );
                  if (gradeGroup?.curricula[0]) {
                    onSelectCurriculum(gradeGroup.curricula[0].id);
                  }
                }
              }}
              className="px-3 py-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
            >
              <option value="all">Tất cả khối lớp</option>
              {availableGrades.map((g) => (
                <option key={g} value={String(g)}>
                  Lớp {g} {g === 10 ? "(Trọng tâm)" : ""}
                </option>
              ))}
            </select>

            <select
              aria-label="Lọc theo môn học"
              value={selectedSubject || activeSubjectGroup?.subject || ""}
              onChange={(e) => {
                const subName = e.target.value;
                setSelectedSubject(subName);
                setSelectedChapterId("all");
                const subGroup = subjects.find((s) => s.subject === subName);
                const matchingGrade =
                  selectedGrade !== "all"
                    ? subGroup?.grades.find((g) => String(g.grade) === selectedGrade)
                    : subGroup?.grades[0];
                const firstCurr = matchingGrade?.curricula[0] ?? subGroup?.grades[0]?.curricula[0];
                if (firstCurr) onSelectCurriculum(firstCurr.id);
              }}
              className="px-3 py-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60]"
            >
              {subjects.map((s) => (
                <option key={s.subject} value={s.subject}>
                  {s.subject}
                </option>
              ))}
            </select>

            {chaptersPayload && (
              <select
                aria-label="Lọc theo chương"
                value={selectedChapterId}
                onChange={(e) => setSelectedChapterId(e.target.value)}
                className="px-3 py-2.5 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#30342F] dark:text-[#F1EFE6] outline-none focus:border-[#087D60] max-w-[240px]"
              >
                <option value="all">
                  Tất cả các chương ({chaptersPayload.chapters.length})
                </option>
                {chaptersPayload.chapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.code} · {ch.title}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Instant Knowledge Unit Search Results across all subjects */}
        {searchQuery.trim().length >= 2 && (
          <div className="pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[#087D60] dark:text-[#55C7A6]">
              {searchingGlobal
                ? "Đang tìm đơn vị kiến thức liên quan..."
                : `Đơn vị kiến thức phù hợp (${globalMatches.length})`}
            </div>
            {!searchingGlobal && globalMatches.length === 0 ? (
              <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
                Không tìm thấy đơn vị kiến thức khớp với từ khóa "{searchQuery.trim()}".
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {globalMatches.map((match) => (
                  <button
                    key={match.id}
                    type="button"
                    onClick={() => handleOpenSearchResult(match)}
                    className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60] text-left transition-colors cursor-pointer space-y-1"
                  >
                    <div className="text-[11px] font-mono tabular-nums text-[#087D60] dark:text-[#55C7A6] truncate">
                      {match.subject} · Lớp {match.grade} · {match.lessonCode}
                    </div>
                    <div className="font-serif text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
                      {match.title}
                    </div>
                    <div className="text-[11px] text-[#858579] dark:text-[#9BA59B] line-clamp-2">
                      {match.summary}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Subject Catalog Grid */}
      <div className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-serif text-lg font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
              Khám phá Môn học & Cây Tri thức
            </h2>
            <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
              Cấu trúc phân cấp: Chương trình → Khối lớp → Môn học → Chương → Bài học (10 phần) → Chủ đề & Đơn vị kiến thức
            </p>
          </div>
        </div>

        {subjects.length === 0 ? (
          <div className="p-6 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-center text-xs text-[#858579] dark:text-[#9BA59B]">
            Chưa có chương trình học nào được kích hoạt trong cơ sở dữ liệu.
          </div>
        ) : (
          <div className="space-y-5">
            {/* Visual 6-Subject Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {subjects.map((sub) => {
                const isActive = activeSubjectGroup?.subject === sub.subject;
                return (
                  <button
                    key={sub.subject}
                    type="button"
                    onClick={() => {
                      setSelectedSubject(sub.subject);
                      setSelectedChapterId("all");
                      const matchingGrade =
                        selectedGrade !== "all"
                          ? sub.grades.find((g) => String(g.grade) === selectedGrade)
                          : sub.grades[0];
                      const firstCurr =
                        matchingGrade?.curricula[0] ?? sub.grades[0]?.curricula[0];
                      if (firstCurr) onSelectCurriculum(firstCurr.id);
                    }}
                    className={`group rounded-2xl border overflow-hidden text-left transition-all cursor-pointer flex flex-col ${
                      isActive
                        ? "bg-[#E4EEE9]/55 dark:bg-[#23382E]/85 border-[#087D60] ring-1 ring-[#087D60]/40"
                        : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/50"
                    }`}
                  >
                    <SubjectCoverImage src={sub.thumbnailUrl} alt={sub.subject} />
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                            {sub.subject}
                          </h3>
                          <span className="text-xs font-mono tabular-nums font-semibold text-[#087D60] dark:text-[#55C7A6]">
                            {sub.progressPercent}%
                          </span>
                        </div>
                        <p className="text-xs text-[#858579] dark:text-[#9BA59B] line-clamp-2 leading-relaxed">
                          {sub.description}
                        </p>
                      </div>

                      <div className="space-y-2 pt-1">
                        <div className="w-full h-1.5 rounded-full bg-[#E7E5DB] dark:bg-[#2B3730] overflow-hidden">
                          <div
                            className="h-full bg-[#087D60] transition-all duration-300"
                            style={{ width: `${sub.progressPercent}%` }}
                          />
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
                          {sub.totalChapters} chương · {sub.completedLessonsCount}/{sub.totalLessons} bài xong
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Grade & Curriculum Selector for active subject */}
            {activeSubjectGroup && visibleSubjectGrades.length > 0 && (
              <div className="pt-2 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B]">
                  Chương trình theo khối lớp · {activeSubjectGroup.subject}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleSubjectGrades.flatMap((g) =>
                    g.curricula.map((curr) => {
                      const isSelected = curr.id === selectedCurriculumId;
                      return (
                        <button
                          key={curr.id}
                          type="button"
                          onClick={() => {
                            setSelectedChapterId("all");
                            onSelectCurriculum(curr.id);
                          }}
                          className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer space-y-1.5 ${
                            isSelected
                              ? "bg-[#E4EEE9]/70 dark:bg-[#23382E] border-[#087D60]"
                              : "bg-[#F5F3E8] dark:bg-[#141A16] border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60]/50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
                            <span className="truncate">
                              Lớp {curr.grade} · {curr.textbookSeries} · {getGradeScopeBadge(curr.grade)}
                            </span>
                            <span className="text-[#087D60] dark:text-[#55C7A6] font-semibold shrink-0">
                              {curr.progressPercent}%
                            </span>
                          </div>
                          <div className="font-serif text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                            {curr.title}
                          </div>
                          <div className="text-[11px] text-[#858579] dark:text-[#9BA59B] font-mono tabular-nums">
                            {curr.chapterCount} chương · {curr.completedLessonsCount}/{curr.lessonCount} bài hoàn thành
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Chapter → Lesson → Topic → Knowledge Unit Hierarchy Tree */}
      {chaptersPayload && (
        <div className="space-y-4">
          {loadingChapters ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-32 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] animate-pulse"
                />
              ))}
            </div>
          ) : filteredChapters.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-center space-y-2">
              <FolderOpen className="w-6 h-6 text-[#858579] mx-auto" />
              <p className="text-xs text-[#858579] dark:text-[#9BA59B]">
                Không tìm thấy chương hoặc bài học phù hợp với bộ lọc hiện tại.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredChapters.map((chapter) => {
                const isCollapsed = Boolean(collapsedChapters[chapter.id]);
                return (
                  <div
                    key={chapter.id}
                    className="rounded-2xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => toggleChapter(chapter.id)}
                      className="w-full p-4 sm:p-5 text-left border-b border-[#E7E5DB] dark:border-[#2B3730] flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F5F3E8]/50 dark:hover:bg-[#141A16]/50 transition-colors cursor-pointer"
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        {isCollapsed ? (
                          <ChevronRight className="w-4 h-4 text-[#087D60] mt-1 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#087D60] mt-1 shrink-0" />
                        )}
                        <div className="space-y-1 min-w-0">
                          <div className="text-[11px] font-mono tabular-nums text-[#087D60] dark:text-[#55C7A6]">
                            {chapter.code} · {chapter.completedLessonsCount}/{chapter.lessonsCount} bài hoàn thành ·{" "}
                            {chapter.publishedLessonsCount} bài đã xuất bản
                          </div>
                          <h3 className="font-serif text-base font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                            {chapter.title}
                          </h3>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 pl-6 sm:pl-0">
                        <div className="w-28 h-2 rounded-full bg-[#F5F3E8] dark:bg-[#141A16] overflow-hidden">
                          <div
                            className="h-full bg-[#087D60]"
                            style={{ width: `${chapter.progressPercent}%` }}
                          />
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-[#244B3B] dark:text-[#D5EBE1]">
                          {chapter.progressPercent}%
                        </span>
                      </div>
                    </button>

                    {!isCollapsed && (
                      <div className="divide-y divide-[#E7E5DB] dark:divide-[#2B3730]">
                        {chapter.lessons.length === 0 ? (
                          <div className="p-4 text-xs text-[#858579] dark:text-[#9BA59B]">
                            Chưa có bài học nào trong chương này.
                          </div>
                        ) : (
                          chapter.lessons.map((lesson) => {
                            const topics = lesson.topics ?? [];
                            const lessonKey = lesson.knowledgeNodeId;
                            const isTreeExpanded = Boolean(expandedLessons[lessonKey]);
                            const sectionCount = lesson.sectionCount ?? 10;
                            const kuCount = lesson.knowledgeUnitsCount ?? 0;

                            return (
                              <div key={lessonKey} className="bg-transparent">
                                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F5F3E8]/50 dark:hover:bg-[#141A16]/50 transition-colors">
                                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                                    {topics.length > 0 ? (
                                      <button
                                        type="button"
                                        aria-label={
                                          isTreeExpanded
                                            ? "Thu gọn chủ đề con"
                                            : "Mở rộng chủ đề con và đơn vị kiến thức"
                                        }
                                        onClick={() => toggleLessonTree(lessonKey)}
                                        className="p-1 mt-0.5 rounded-lg hover:bg-[#E4EEE9] dark:hover:bg-[#23382E] text-[#087D60] cursor-pointer shrink-0"
                                      >
                                        {isTreeExpanded ? (
                                          <ChevronDown className="w-4 h-4" />
                                        ) : (
                                          <ChevronRight className="w-4 h-4" />
                                        )}
                                      </button>
                                    ) : (
                                      <span className="w-6 shrink-0" />
                                    )}

                                    <button
                                      type="button"
                                      onClick={() => onOpenLesson(lesson)}
                                      className="text-left space-y-1 min-w-0 flex-1 cursor-pointer"
                                    >
                                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
                                        <span>{lesson.code}</span>
                                        <span>·</span>
                                        <span className="inline-flex items-center gap-1">
                                          <Clock className="w-3 h-3" />
                                          {lesson.estimatedMinutes} phút
                                        </span>
                                        <span>·</span>
                                        <span>{sectionCount} phần</span>
                                        {topics.length > 0 && (
                                          <>
                                            <span>·</span>
                                            <span>{topics.length} chủ đề</span>
                                          </>
                                        )}
                                        {kuCount > 0 && (
                                          <>
                                            <span>·</span>
                                            <span>{kuCount} đơn vị kiến thức</span>
                                          </>
                                        )}
                                      </div>

                                      <div className="font-serif text-sm font-semibold text-[#244B3B] dark:text-[#F1EFE6] truncate">
                                        {lesson.title}
                                      </div>

                                      {lesson.summary && (
                                        <p className="text-xs text-[#858579] dark:text-[#9BA59B] line-clamp-1">
                                          {lesson.summary}
                                        </p>
                                      )}
                                    </button>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => onOpenLesson(lesson)}
                                    className="flex items-center gap-3 shrink-0 pl-8 sm:pl-0 cursor-pointer text-right"
                                  >
                                    <div>
                                      <div className="inline-flex items-center gap-1 text-xs font-medium text-[#244B3B] dark:text-[#D5EBE1]">
                                        {lesson.progressStatus === "COMPLETED" ? (
                                          <CheckCircle2 className="w-3.5 h-3.5 text-[#087D60]" />
                                        ) : (
                                          <BookOpen className="w-3.5 h-3.5 text-[#858579]" />
                                        )}
                                        <span>{statusLabel(lesson.progressStatus)}</span>
                                      </div>
                                      <div className="text-[11px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
                                        {lesson.progressPercent}% · {lesson.totalStudyMinutes} phút học
                                      </div>
                                    </div>
                                    <ArrowRight className="w-4 h-4 text-[#087D60]" />
                                  </button>
                                </div>

                                {/* Expandable Topic -> Knowledge Unit Subtree */}
                                {isTreeExpanded && topics.length > 0 && (
                                  <div className="px-4 pb-4 pl-11 space-y-2">
                                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#858579] flex items-center gap-1.5">
                                      <Layers className="w-3.5 h-3.5 text-[#087D60]" />
                                      <span>Chủ đề & Đơn vị kiến thức trong bài</span>
                                    </div>
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                                      {topics.map((topic) => (
                                        <div
                                          key={topic.id}
                                          className="p-3 rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] space-y-1.5"
                                        >
                                          <div className="text-[11px] font-mono text-[#087D60] dark:text-[#55C7A6]">
                                            {topic.code}
                                          </div>
                                          <div className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6]">
                                            {topic.title}
                                          </div>
                                          {topic.summary && (
                                            <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] line-clamp-2">
                                              {topic.summary}
                                            </p>
                                          )}
                                          {topic.knowledgeUnits &&
                                            topic.knowledgeUnits.length > 0 && (
                                              <div className="pt-1 border-t border-[#E7E5DB] dark:border-[#2B3730] space-y-1">
                                                {topic.knowledgeUnits.map((ku) => (
                                                  <div
                                                    key={ku.id}
                                                    className="text-[11px] text-[#30342F] dark:text-[#E5E3DA]"
                                                  >
                                                    <span className="font-medium text-[#087D60] dark:text-[#55C7A6]">
                                                      • {ku.title}:
                                                    </span>{" "}
                                                    <span>{ku.summary}</span>
                                                  </div>
                                                ))}
                                              </div>
                                            )}
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
