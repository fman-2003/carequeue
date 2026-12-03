"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";

interface Props {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  /** Shown before "Page x of y", e.g. "801 appointments". Stays when there is only one page. */
  summary?: React.ReactNode;
}

export default function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  summary,
}: Props) {
  if (totalPages <= 1) {
    return summary ? (
      <p className="mt-4 text-[13px] text-muted-foreground" aria-live="polite">
        {summary}
      </p>
    ) : null;
  }

  /**
   * Generate page numbers to show.
   * We show max 5 page buttons at a time with
   * ellipsis for large page counts.
   * e.g. [1] ... [4] [5] [6] ... [20]
   */
  function getPageNumbers(): (number | "ellipsis")[] {
    const pages: (number | "ellipsis")[] = [];

    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }

    pages.push(1);

    if (currentPage > 3) pages.push("ellipsis");

    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);

    for (let i = start; i <= end; i++) pages.push(i);

    if (currentPage < totalPages - 2) pages.push("ellipsis");

    pages.push(totalPages);

    return pages;
  }

  return (
    <nav aria-label="Pages" className="mt-4 flex flex-col items-center justify-between gap-3 sm:flex-row">
      <p className="text-[13px] text-muted-foreground" aria-live="polite">
        {summary && <>{summary} · </>}Page {currentPage} of {totalPages}
      </p>
      <div className="flex items-center gap-1">
        <Button variant="outline" size="sm" onClick={() => onPageChange(currentPage - 1)} disabled={currentPage === 1} aria-label="Previous page">
          <ChevronLeft /> <span className="hidden sm:inline">Previous</span>
        </Button>
        {getPageNumbers().map((page, i) =>
          page === "ellipsis" ? (
            <span key={`ellipsis-${i}`} className="px-1.5 text-muted-foreground" aria-hidden="true">
              …
            </span>
          ) : (
            <Button
              key={page}
              variant={currentPage === page ? "default" : "ghost"}
              size="icon-sm"
              onClick={() => onPageChange(page)}
              aria-label={`Page ${page}`}
              aria-current={currentPage === page ? "page" : undefined}
              className="font-mono tabular-nums"
            >
              {page}
            </Button>
          ),
        )}
        <Button variant="outline" size="sm" onClick={() => onPageChange(currentPage + 1)} disabled={currentPage === totalPages} aria-label="Next page">
          <span className="hidden sm:inline">Next</span> <ChevronRight />
        </Button>
      </div>
    </nav>
  );
}
