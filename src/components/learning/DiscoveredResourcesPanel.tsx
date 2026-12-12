import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  BookOpen,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
} from "lucide-react";
import {
  discoverLessonResources,
  type DiscoveredResourceItem,
  type ResourceDiscoveryResponse,
} from "../../lib/resourceDiscoveryApi";

interface DiscoveredResourcesPanelProps {
  subject: string;
  grade: number;
  textbookSeries?: string | null;
  chapter?: string | null;
  lessonTitle: string;
  topic?: string | null;
  lessonId?: string | null;
  compact?: boolean;
}

export default function DiscoveredResourcesPanel({
  subject,
  grade,
  textbookSeries,
  chapter,
  lessonTitle,
  topic,
  lessonId,
  compact = false,
}: DiscoveredResourcesPanelProps) {
  const [loading, setLoading] = useState<boolean>(true);
  const [result, setResult] = useState<ResourceDiscoveryResponse | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const runDiscovery = useCallback(
    async (forceRefresh = false, signal?: AbortSignal) => {
      if (!subject || !grade || !lessonTitle) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorMessage(null);
      try {
        const data = await discoverLessonResources(
          {
            subject,
            grade,
            textbookSeries,
            chapter,
            lessonTitle,
            topic,
            lessonId,
            forceRefresh,
          },
          signal
        );
        if (!signal?.aborted) {
          setResult(data);
        }
      } catch (err: unknown) {
        if (
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError")
        ) {
          return;
        }
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "Không thể tự động tìm tài liệu cho bài học này."
        );
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [subject, grade, textbookSeries, chapter, lessonTitle, topic, lessonId]
  );

  useEffect(() => {
    const controller = new AbortController();
    runDiscovery(false, controller.signal);
    return () => controller.abort();
  }, [runDiscovery]);

  const items: DiscoveredResourceItem[] = result?.resources ?? [];

  return (
    <div
      className={
        compact
          ? "space-y-2.5"
          : "rounded-xl bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] p-4 space-y-3"
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#858579] dark:text-[#9BA59B] flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#087D60] shrink-0" />
            <span className="truncate">
              Tài liệu đối chiếu (Loigiaihay & VietJack)
            </span>
          </h3>
          {!compact && (
            <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] mt-0.5">
              Đường dẫn gốc đã được xác minh tự động theo đúng môn, lớp và bộ sách.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => runDiscovery(true)}
          disabled={loading}
          className="px-2.5 py-1 rounded-lg bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-[11px] font-medium text-[#244B3B] dark:text-[#D5EBE1] hover:border-[#087D60] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 shrink-0"
          title="Tìm lại đường dẫn mới nhất"
        >
          {loading ? (
            <Loader2 className="w-3 h-3 animate-spin text-[#087D60]" />
          ) : (
            <RefreshCw className="w-3 h-3 text-[#087D60]" />
          )}
          <span>{loading ? "Đang tìm..." : "Tìm lại"}</span>
        </button>
      </div>

      {loading ? (
        <div className="py-4 px-3 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] flex items-center gap-2.5 text-xs text-[#858579] dark:text-[#9BA59B]">
          <Loader2 className="w-4 h-4 animate-spin text-[#087D60] shrink-0" />
          <span>
            Đang tự động tìm & xác minh đường dẫn gốc từ Loigiaihay và VietJack...
          </span>
        </div>
      ) : errorMessage ? (
        <div className="p-3 rounded-xl bg-[#F9E8E6] dark:bg-[#35201E] border border-[#E8C5C0] dark:border-[#6A352E] text-xs text-[#9E382E] dark:text-[#F0ABA4] flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      ) : items.length === 0 ? (
        <div className="p-3.5 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] text-xs text-[#858579] dark:text-[#9BA59B] flex items-start gap-2">
          <BookOpen className="w-4 h-4 shrink-0 mt-0.5 text-[#858579]" />
          <span>
            {result?.message ||
              "Chưa tìm thấy đường dẫn bài học phù hợp trên Loigiaihay hoặc VietJack cho bài học này."}
          </span>
        </div>
      ) : (
        <div className={compact ? "space-y-2" : "grid grid-cols-1 md:grid-cols-2 gap-2.5"}>
          {items.map((item) => (
            <a
              key={item.id}
              href={item.url}
              target="_blank"
              rel="noopener noreferrer"
              className="group p-3 rounded-xl bg-[#FCFCF9] dark:bg-[#1E2721] border border-[#E7E5DB] dark:border-[#2B3730] hover:border-[#087D60] transition-colors flex flex-col justify-between gap-2 text-left"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-[#E4EEE9] dark:bg-[#23382E] text-[10px] font-semibold text-[#244B3B] dark:text-[#D5EBE1] shrink-0">
                      {item.sourceName}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-[#F5F3E8] dark:bg-[#141A16] border border-[#E7E5DB] dark:border-[#2B3730] text-[10px] font-medium text-[#858579] dark:text-[#9BA59B] shrink-0">
                      {item.resourceType}
                    </span>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5 text-[#858579] group-hover:text-[#087D60] shrink-0" />
                </div>

                <div className="text-xs font-semibold text-[#244B3B] dark:text-[#F1EFE6] group-hover:text-[#087D60] dark:group-hover:text-[#55C7A6] line-clamp-2 leading-snug">
                  {item.title}
                </div>

                {!compact && item.snippet && (
                  <p className="text-[11px] text-[#858579] dark:text-[#9BA59B] line-clamp-2 leading-relaxed">
                    {item.snippet}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[#E7E5DB]/70 dark:border-[#2B3730]/70 text-[10px] font-mono tabular-nums text-[#858579] dark:text-[#9BA59B]">
                <span className="truncate">{item.domain}</span>
                {item.textbookSeries && (
                  <span className="truncate text-[#087D60] dark:text-[#55C7A6]">
                    {item.textbookSeries}
                  </span>
                )}
              </div>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
