import { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, RotateCcw, Search } from 'lucide-react';
import {
  COLOR_OPTIONS,
  COLOR_SWATCHES,
  formatFormDisplayTitle,
  formatTimestamp,
  normalizeDecision,
  type FormSubmission,
  type ProductForm,
} from '../types/models';

interface DashboardInsightsProps {
  entries: Array<{ submission: FormSubmission; form: ProductForm }>;
  userOptions: Array<{ key: string; label: string }>;
  styleOptions: string[];
  selectedUser: string;
  selectedStyle: string;
  onUserChange: (value: string) => void;
  onStyleChange: (value: string) => void;
  onOpenForm: (formId: string) => void;
}

interface StyleLaunchRow {
  styleNo: string;
  yes: number;
  maybe: number;
  no: number;
  total: number;
  colorCounts: Record<string, number>;
  otherCount: number;
  otherSpecs: string[];
}

interface ReviewerRow {
  key: string;
  name: string;
  email: string;
  yes: number;
  maybe: number;
  no: number;
  totalItems: number;
  lastDate: string;
  lastMs: number;
  details: Array<{
    formId: string;
    styleNo: string;
    decision: 'yes' | 'maybe' | 'no';
    justification: string;
    colorCount: number;
    colors: string[];
    otherColor: string;
    remark: string;
  }>;
}

const SHORT_COLOR_LABELS: Record<string, string> = {
  White: 'White',
  Black: 'Black',
  Nude: 'Nude',
  'Light Shade': 'Light',
  'Medium Shade': 'Medium',
  'Dark Shade': 'Dark',
  Melange: 'Melange',
};

export function DashboardInsights({
  entries,
  userOptions,
  styleOptions,
  selectedUser,
  selectedStyle,
  onUserChange,
  onStyleChange,
  onOpenForm,
}: DashboardInsightsProps) {
  const [reviewerSearch, setReviewerSearch] = useState('');
  const [expandedReviewer, setExpandedReviewer] = useState<string | null>(null);

  const hasActiveFilters = selectedUser !== 'all' || selectedStyle !== 'all';

  const { totals, styleRows, reviewerRows, filteredEntries } = useMemo(() => {
    let yes = 0;
    let maybe = 0;
    let no = 0;

    const styleMap = new Map<string, StyleLaunchRow>();
    const reviewerMap = new Map<string, ReviewerRow>();
    const matchingEntries: Array<{
      submission: FormSubmission;
      form: ProductForm;
      yes: number;
      maybe: number;
      no: number;
    }> = [];

    entries.forEach(({ submission, form }) => {
      const reviewerKey = (submission.customerEmail || submission.customerName).trim().toLowerCase();
      if (selectedUser !== 'all' && reviewerKey !== selectedUser) return;

      const relevantItems = submission.itemFeedback.filter((fb) => {
        if (selectedStyle === 'all') return true;
        const styleNo = (fb.styleNo || fb.specTitle || 'Untitled').trim();
        return styleNo === selectedStyle;
      });
      if (relevantItems.length === 0) return;

      const subMs = submission.submittedAt?.toMillis?.() ?? 0;
      const subDate = formatTimestamp(submission.submittedAt, submission.submittedAtIso);
      let entryYes = 0;
      let entryMaybe = 0;
      let entryNo = 0;

      if (!reviewerMap.has(reviewerKey)) {
        reviewerMap.set(reviewerKey, {
          key: reviewerKey,
          name: submission.customerName || 'Anonymous',
          email: submission.customerEmail || '',
          yes: 0,
          maybe: 0,
          no: 0,
          totalItems: 0,
          lastDate: subDate,
          lastMs: subMs,
          details: [],
        });
      }
      const rRow = reviewerMap.get(reviewerKey)!;
      if (subMs > rRow.lastMs) {
        rRow.lastMs = subMs;
        rRow.lastDate = subDate;
      }

      relevantItems.forEach((fb) => {
        const styleNo = (fb.styleNo || fb.specTitle || 'Untitled').trim();
        const decision = normalizeDecision(fb.decision);

        if (decision === 'yes') {
          yes += 1;
          entryYes += 1;
        } else if (decision === 'maybe') {
          maybe += 1;
          entryMaybe += 1;
        } else {
          no += 1;
          entryNo += 1;
        }

        if (!styleMap.has(styleNo)) {
          const initialColors: Record<string, number> = {};
          COLOR_OPTIONS.forEach((c) => {
            initialColors[c] = 0;
          });
          styleMap.set(styleNo, {
            styleNo,
            yes: 0,
            maybe: 0,
            no: 0,
            total: 0,
            colorCounts: initialColors,
            otherCount: 0,
            otherSpecs: [],
          });
        }
        const sRow = styleMap.get(styleNo)!;
        sRow[decision] += 1;
        sRow.total += 1;

        const colors = Array.isArray(fb.colors) ? fb.colors : [];
        const otherColor = (fb.otherColor || '').trim();
        if (decision === 'yes') {
          colors.forEach((c) => {
            if (sRow.colorCounts[c] !== undefined) sRow.colorCounts[c] += 1;
          });
          if (otherColor) {
            sRow.otherCount += 1;
            if (!sRow.otherSpecs.includes(otherColor)) sRow.otherSpecs.push(otherColor);
          }
        }

        rRow[decision] += 1;
        rRow.totalItems += 1;
        rRow.details.push({
          formId: form.id,
          styleNo,
          decision,
          justification: (fb.justification || fb.reason || '').trim(),
          colorCount: Number(fb.colorCount) || 0,
          colors,
          otherColor,
          remark: (fb.remark || fb.comment || '').trim(),
        });
      });

      matchingEntries.push({
        submission,
        form,
        yes: entryYes,
        maybe: entryMaybe,
        no: entryNo,
      });
    });

    const totalItems = yes + maybe + no;
    return {
      totals: {
        yes,
        maybe,
        no,
        totalItems,
        yesPct: totalItems > 0 ? Math.round((yes / totalItems) * 100) : 0,
        maybePct: totalItems > 0 ? Math.round((maybe / totalItems) * 100) : 0,
        noPct: totalItems > 0 ? Math.round((no / totalItems) * 100) : 0,
      },
      styleRows: Array.from(styleMap.values()).sort((a, b) => b.total - a.total || a.styleNo.localeCompare(b.styleNo)),
      reviewerRows: Array.from(reviewerMap.values()).sort((a, b) => b.lastMs - a.lastMs),
      filteredEntries: matchingEntries,
    };
  }, [entries, selectedUser, selectedStyle]);

  const filteredReviewers = useMemo(() => {
    const q = reviewerSearch.trim().toLowerCase();
    if (!q) return reviewerRows;
    return reviewerRows.filter(
      (r) => r.name.toLowerCase().includes(q) || r.email.toLowerCase().includes(q),
    );
  }, [reviewerRows, reviewerSearch]);

  // SVG Donut geometry
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const yesArc = totals.totalItems > 0 ? (totals.yes / totals.totalItems) * circumference : 0;
  const maybeArc = totals.totalItems > 0 ? (totals.maybe / totals.totalItems) * circumference : 0;
  const noArc = totals.totalItems > 0 ? (totals.no / totals.totalItems) * circumference : 0;

  if (entries.length === 0) {
    return (
      <section className="bg-white border border-[#e7e0df] rounded-xl p-10 text-center shadow-2xs">
        <h2 className="text-base font-bold text-[#363333]">Approval Insights Dashboard</h2>
        <p className="mt-1.5 text-sm text-[#6e6767] max-w-lg mx-auto">
          Once customers submit feedback, style-wise <strong>Yes / Maybe / No</strong> charts,
          tentative color counts, and reviewer-wise insights will appear here automatically.
        </p>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Insights Filter Bar: Name of User & Product Style */}
      <section className="bg-white border border-[#e7e0df] rounded-xl px-4 sm:px-5 py-3.5 shadow-2xs flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-2xl">
          <div>
            <label
              htmlFor="filter-user"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#6e6767] mb-1"
            >
              Name of User
            </label>
            <select
              id="filter-user"
              value={selectedUser}
              onChange={(e) => onUserChange(e.target.value)}
              className="w-full h-9 px-3 bg-[#faf8f7] border border-[#d8cfce] rounded-lg text-xs font-medium text-[#363333] focus:bg-white focus:outline-none focus:border-[#9b4b54]"
            >
              <option value="all">All Users ({userOptions.length})</option>
              {userOptions.map((u) => (
                <option key={u.key} value={u.key}>
                  {u.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="filter-style"
              className="block text-[11px] font-bold uppercase tracking-wider text-[#6e6767] mb-1"
            >
              Product Style
            </label>
            <select
              id="filter-style"
              value={selectedStyle}
              onChange={(e) => onStyleChange(e.target.value)}
              className="w-full h-9 px-3 bg-[#faf8f7] border border-[#d8cfce] rounded-lg text-xs font-mono font-medium text-[#363333] focus:bg-white focus:outline-none focus:border-[#9b4b54]"
            >
              <option value="all">All Styles ({styleOptions.length})</option>
              {styleOptions.map((style) => (
                <option key={style} value={style}>
                  {style}
                </option>
              ))}
            </select>
          </div>
        </div>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={() => {
              onUserChange('all');
              onStyleChange('all');
            }}
            className="inline-flex items-center justify-center gap-1.5 h-9 px-3.5 text-xs font-semibold text-[#9b4b54] bg-[#fcf4f5] border border-[#ecc9cd] hover:bg-[#efa4a9]/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Clear Filters
          </button>
        )}
      </section>

      {filteredEntries.length === 0 ? (
        <section className="bg-white border border-[#e7e0df] rounded-xl p-10 text-center shadow-2xs">
          <h2 className="text-sm font-bold text-[#363333]">No matching feedback found</h2>
          <p className="mt-1 text-xs text-[#6e6767]">
            Try selecting a different user or product style, or clear filters to view all insights.
          </p>
        </section>
      ) : (
      <>
      {/* Row 1: Overall Yes/Maybe/No Donut + Style-wise Launch Decision Chart Table */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        {/* Overall Donut */}
        <div className="lg:col-span-4 bg-white border border-[#e7e0df] rounded-xl p-6 flex flex-col justify-between gap-5 shadow-2xs">
          <div>
            <h2 className="text-sm font-bold text-[#363333]">Feedback Summary</h2>
            <p className="text-xs text-[#6e6767] mt-0.5">
              {hasActiveFilters
                ? 'Filtered overview across selected user / style'
                : 'Overview across all submitted customer approvals'}
            </p>
          </div>

          <div className="flex items-center justify-center">
            <div className="relative w-36 h-36">
              <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90">
                <circle cx="66" cy="66" r={radius} fill="none" stroke="#f2ecec" strokeWidth="16" />
                {totals.yes > 0 && (
                  <circle
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke="#166534"
                    strokeWidth="16"
                    strokeDasharray={`${yesArc} ${circumference}`}
                    strokeDashoffset="0"
                  />
                )}
                {totals.maybe > 0 && (
                  <circle
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke="#d97706"
                    strokeWidth="16"
                    strokeDasharray={`${maybeArc} ${circumference}`}
                    strokeDashoffset={`${-yesArc}`}
                  />
                )}
                {totals.no > 0 && (
                  <circle
                    cx="66"
                    cy="66"
                    r={radius}
                    fill="none"
                    stroke="#b42318"
                    strokeWidth="16"
                    strokeDasharray={`${noArc} ${circumference}`}
                    strokeDashoffset={`${-(yesArc + maybeArc)}`}
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-[#363333] tabular-nums">
                  {totals.yesPct}%
                </span>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#166534]">
                  Yes
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2 text-xs pt-2 border-t border-[#efe9e8]">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-semibold text-[#166534]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#166534]" />
                Yes (Can be launched as-is)
              </span>
              <span className="font-mono font-bold text-[#363333] tabular-nums">
                {totals.yes} ({totals.yesPct}%)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-semibold text-[#92400e]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#d97706]" />
                Maybe
              </span>
              <span className="font-mono font-bold text-[#363333] tabular-nums">
                {totals.maybe} ({totals.maybePct}%)
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-2 font-semibold text-[#912018]">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#b42318]" />
                No (Hold / Reject)
              </span>
              <span className="font-mono font-bold text-[#363333] tabular-nums">
                {totals.no} ({totals.noPct}%)
              </span>
            </div>
          </div>
        </div>

        {/* 1) Style-wise Product for Launch Table */}
        <div className="lg:col-span-8 bg-white border border-[#e7e0df] rounded-xl overflow-hidden flex flex-col shadow-2xs">
          <div className="px-6 py-4 border-b border-[#efe9e8] flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-[#363333]">
                1) Product for Launch — Style-Wise Breakdown
              </h2>
              <p className="text-xs text-[#6e6767] mt-0.5">
                Yes, Maybe &amp; No counts for every Style No.
              </p>
            </div>
            <span className="text-xs font-mono font-semibold text-[#6e6767] tabular-nums">
              {styleRows.length} style{styleRows.length === 1 ? '' : 's'}
            </span>
          </div>

          <div className="overflow-x-auto flex-1">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-[#efe9e8] bg-[#faf8f7] text-xs font-bold text-[#6e6767]">
                  <th className="py-2.5 px-5">Style No.</th>
                  <th className="py-2.5 px-3 text-center text-[#166534]">Yes</th>
                  <th className="py-2.5 px-3 text-center text-[#92400e]">Maybe</th>
                  <th className="py-2.5 px-3 text-center text-[#912018]">No</th>
                  <th className="py-2.5 px-4 min-w-[140px]">Breakdown</th>
                  <th className="py-2.5 px-5 text-right">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe9e8]">
                {styleRows.map((row) => (
                  <tr key={row.styleNo} className="hover:bg-[#fcfafa]">
                    <td className="py-3 px-5 font-mono text-xs font-bold text-[#363333] whitespace-nowrap">
                      {row.styleNo}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs font-bold text-[#166534] tabular-nums">
                      {row.yes}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs font-bold text-[#92400e] tabular-nums">
                      {row.maybe}
                    </td>
                    <td className="py-3 px-3 text-center font-mono text-xs font-bold text-[#912018] tabular-nums">
                      {row.no}
                    </td>
                    <td className="py-3 px-4">
                      <div className="h-3 w-full bg-[#f2ecec] rounded overflow-hidden flex">
                        {row.yes > 0 && (
                          <div
                            className="h-full bg-[#166534]"
                            style={{ width: `${(row.yes / row.total) * 100}%` }}
                            title={`Yes: ${row.yes}`}
                          />
                        )}
                        {row.maybe > 0 && (
                          <div
                            className="h-full bg-[#d97706]"
                            style={{ width: `${(row.maybe / row.total) * 100}%` }}
                            title={`Maybe: ${row.maybe}`}
                          />
                        )}
                        {row.no > 0 && (
                          <div
                            className="h-full bg-[#b42318]"
                            style={{ width: `${(row.no / row.total) * 100}%` }}
                            title={`No: ${row.no}`}
                          />
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-xs font-semibold text-[#5b5555] tabular-nums">
                      {row.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Row 2: 2) Tentative Color Counts — Style-Wise Matrix */}
      <section className="bg-white border border-[#e7e0df] rounded-xl overflow-hidden shadow-2xs">
        <div className="px-6 py-4 border-b border-[#efe9e8]">
          <h2 className="text-sm font-bold text-[#363333]">
            2) Tentative Color Counts — Style-Wise
          </h2>
          <p className="text-xs text-[#6e6767] mt-0.5">
            How many approved (&ldquo;Yes&rdquo;) responses picked each colorway for each style.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#efe9e8] bg-[#faf8f7] font-bold text-[#5b5555]">
                <th className="py-3 px-5">Style No.</th>
                {COLOR_OPTIONS.map((c) => (
                  <th key={c} className="py-3 px-2.5 text-center whitespace-nowrap">
                    <div className="inline-flex flex-col items-center gap-1">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-[#c9bebe]"
                        style={{ background: COLOR_SWATCHES[c] }}
                      />
                      <span>{SHORT_COLOR_LABELS[c] || c}</span>
                    </div>
                  </th>
                ))}
                <th className="py-3 px-3 text-center whitespace-nowrap">Other</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efe9e8]">
              {styleRows.map((row) => (
                <tr key={row.styleNo} className="hover:bg-[#fcfafa]">
                  <td className="py-3 px-5 font-mono font-bold text-[#363333] whitespace-nowrap">
                    {row.styleNo}
                  </td>
                  {COLOR_OPTIONS.map((c) => {
                    const cnt = row.colorCounts[c] ?? 0;
                    return (
                      <td key={c} className="py-3 px-2.5 text-center tabular-nums font-mono">
                        {cnt > 0 ? (
                          <span className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded bg-[#fcf4f5] border border-[#ecc9cd] text-[#9b4b54] font-bold">
                            {cnt}
                          </span>
                        ) : (
                          <span className="text-[#c9bebe]">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="py-3 px-3 text-center tabular-nums font-mono">
                    {row.otherCount > 0 ? (
                      <span
                        title={row.otherSpecs.join(', ')}
                        className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded bg-[#faf8f7] border border-[#d8cfce] text-[#363333] font-bold"
                      >
                        {row.otherCount}
                      </span>
                    ) : (
                      <span className="text-[#c9bebe]">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Recent Feedback */}
      <section className="bg-white border border-[#e7e0df] rounded-xl overflow-hidden shadow-2xs">
        <div className="px-6 py-4 border-b border-[#efe9e8] flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#363333]">Recent Feedback</h2>
            <p className="text-xs text-[#6e6767] mt-0.5">
              Latest submitted and locked customer reviews
            </p>
          </div>
          <span className="text-xs font-mono font-semibold text-[#6e6767] tabular-nums">
            {filteredEntries.length} total
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="border-b border-[#efe9e8] bg-[#faf8f7] text-xs font-bold text-[#6e6767]">
                <th className="py-2.5 px-5">Customer</th>
                <th className="py-2.5 px-3">Form</th>
                <th className="py-2.5 px-3">Yes / Maybe / No</th>
                <th className="py-2.5 px-5 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efe9e8]">
              {filteredEntries.slice(0, 6).map(({ submission, form, yes: y, maybe: m, no: n }) => (
                <tr
                  key={submission.id}
                  onClick={() => onOpenForm(form.id)}
                  className="hover:bg-[#fcfafa] cursor-pointer transition-colors"
                >
                  <td className="py-3 px-5">
                    <p className="font-semibold text-[#363333]">{submission.customerName}</p>
                    <p className="text-[11px] text-[#8e8484]">{submission.customerEmail}</p>
                  </td>
                  <td className="py-3 px-3 text-xs font-semibold text-[#5b5555]">
                    {formatFormDisplayTitle(form)}
                  </td>
                  <td className="py-3 px-3 whitespace-nowrap text-xs font-mono font-bold tabular-nums">
                    <span className="text-[#166534]">{y} Yes</span>
                    <span className="text-[#c9bebe] mx-1.5">·</span>
                    <span className="text-[#92400e]">{m} Maybe</span>
                    <span className="text-[#c9bebe] mx-1.5">·</span>
                    <span className="text-[#912018]">{n} No</span>
                  </td>
                  <td className="py-3 px-5 text-right text-xs text-[#6e6767] whitespace-nowrap">
                    {formatTimestamp(submission.submittedAt, submission.submittedAtIso)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Row 3: 3) Reviewer-Wise Insights (Name-Wise) */}
      <section className="bg-white border border-[#e7e0df] rounded-xl overflow-hidden shadow-2xs">
        <div className="px-6 py-4 border-b border-[#efe9e8] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#363333]">
              3) Reviewer-Wise Insights (Name-Wise)
            </h2>
            <p className="text-xs text-[#6e6767] mt-0.5">
              Click any reviewer to inspect their Yes / Maybe / No choices, justifications, and remarks.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-[#8e8484] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={reviewerSearch}
              onChange={(e) => setReviewerSearch(e.target.value)}
              placeholder="Search reviewer name..."
              className="w-full h-9 pl-8 pr-3 bg-[#faf8f7] border border-[#d8cfce] rounded-lg text-xs text-[#363333] focus:bg-white focus:outline-none focus:border-[#9b4b54]"
            />
          </div>
        </div>

        <div className="divide-y divide-[#efe9e8]">
          {filteredReviewers.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-[#6e6767]">
              No reviewers match &ldquo;{reviewerSearch}&rdquo;.
            </p>
          ) : (
            filteredReviewers.map((r) => {
              const isOpen = expandedReviewer === r.key;
              return (
                <div key={r.key}>
                  <button
                    type="button"
                    onClick={() => setExpandedReviewer(isOpen ? null : r.key)}
                    className="w-full px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-[#fcfafa] transition-colors"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#363333]">{r.name}</p>
                      <p className="text-xs text-[#6e6767] truncate">
                        {r.email} · {r.lastDate}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                      <span className="px-2.5 py-1 rounded border bg-[#f0fdf4] border-[#bbf7d0] text-[#166534] text-xs font-mono font-bold tabular-nums">
                        {r.yes} Yes
                      </span>
                      <span className="px-2.5 py-1 rounded border bg-[#fffbeb] border-[#fde68a] text-[#92400e] text-xs font-mono font-bold tabular-nums">
                        {r.maybe} Maybe
                      </span>
                      <span className="px-2.5 py-1 rounded border bg-[#fef3f2] border-[#fecaca] text-[#912018] text-xs font-mono font-bold tabular-nums">
                        {r.no} No
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-[#6e6767] ml-1" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#6e6767] ml-1" />
                      )}
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-6 pb-5 pt-2 bg-[#faf8f7] border-t border-[#efe9e8]">
                      <div className="overflow-x-auto bg-white border border-[#e7e0df] rounded-lg">
                        <table className="w-full text-xs text-left">
                          <thead>
                            <tr className="border-b border-[#efe9e8] bg-[#faf8f7] font-bold text-[#6e6767]">
                              <th className="py-2.5 px-4">Style No.</th>
                              <th className="py-2.5 px-3">Decision</th>
                              <th className="py-2.5 px-3">Justification</th>
                              <th className="py-2.5 px-3">Colors</th>
                              <th className="py-2.5 px-4">Remark</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#efe9e8]">
                            {r.details.map((d, i) => {
                              const cList = [...d.colors];
                              if (d.otherColor) cList.push(`Other: ${d.otherColor}`);
                              return (
                                <tr key={`${d.styleNo}_${i}`} className="hover:bg-[#fcfafa]">
                                  <td className="py-2.5 px-4 font-mono font-bold whitespace-nowrap">
                                    <button
                                      type="button"
                                      onClick={() => onOpenForm(d.formId)}
                                      className="text-[#9b4b54] hover:underline"
                                    >
                                      {d.styleNo}
                                    </button>
                                  </td>
                                  <td className="py-2.5 px-3 whitespace-nowrap">
                                    <span
                                      className={`font-bold ${
                                        d.decision === 'yes'
                                          ? 'text-[#166534]'
                                          : d.decision === 'maybe'
                                            ? 'text-[#92400e]'
                                            : 'text-[#912018]'
                                      }`}
                                    >
                                      {d.decision === 'yes'
                                        ? 'Yes'
                                        : d.decision === 'maybe'
                                          ? 'Maybe'
                                          : 'No'}
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3 text-[#363333]">
                                    {d.justification || '—'}
                                  </td>
                                  <td className="py-2.5 px-3 text-[#5b5555]">
                                    {d.decision === 'yes'
                                      ? `${d.colorCount}${cList.length > 0 ? ` — ${cList.join(', ')}` : ''}`
                                      : '—'}
                                  </td>
                                  <td className="py-2.5 px-4 text-[#5b5555]">
                                    {d.remark || '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
      </>
      )}
    </div>
  );
}
