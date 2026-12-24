import { useMemo, useState } from 'react';
import {
  COLOR_OPTIONS,
  COLOR_SWATCHES,
  normalizeDecision,
  type FormSubmission,
  type ProductForm,
} from '../types/models';

interface FeedbackAnalyticsProps {
  form: ProductForm;
  submissions: FormSubmission[];
}

interface JustificationEntry {
  key: string;
  styleNo: string;
  customerName: string;
  justification: string;
  remark: string;
  colorCount: number;
  colors: string[];
  otherColor: string;
}

export function FeedbackAnalytics({ form, submissions }: FeedbackAnalyticsProps) {
  const [selectedStyle, setSelectedStyle] = useState<string>('all');
  const [selectedReviewer, setSelectedReviewer] = useState<string>('all');

  const styleOptions = useMemo(() => {
    const names = new Set<string>();
    form.specItems.forEach((s) => names.add(s.title));
    submissions.forEach((sub) =>
      sub.itemFeedback.forEach((fb) => names.add(fb.styleNo || fb.specTitle)),
    );
    return Array.from(names).filter(Boolean);
  }, [form.specItems, submissions]);

  const reviewerOptions = useMemo(() => {
    const names = new Set<string>();
    submissions.forEach((sub) => {
      if (sub.customerName) names.add(sub.customerName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [submissions]);

  const stats = useMemo(() => {
    let yesCount = 0;
    let maybeCount = 0;
    let noCount = 0;

    const colorCounts = new Map<string, number>();
    COLOR_OPTIONS.forEach((c) => colorCounts.set(c, 0));
    colorCounts.set('Other', 0);

    const styleCounts = new Map<
      string,
      { styleNo: string; yes: number; maybe: number; no: number; total: number }
    >();

    const whyYes: JustificationEntry[] = [];
    const whyMaybe: JustificationEntry[] = [];
    const whyNo: JustificationEntry[] = [];

    const reviewerSet = new Set<string>();
    const otherColorDetails: string[] = [];

    submissions.forEach((sub) => {
      if (selectedReviewer !== 'all' && sub.customerName !== selectedReviewer) return;

      sub.itemFeedback.forEach((fb, idx) => {
        const styleNo = fb.styleNo || fb.specTitle || 'Untitled';
        if (selectedStyle !== 'all' && styleNo !== selectedStyle) return;

        reviewerSet.add(sub.id);
        const decision = normalizeDecision(fb.decision);
        const justification = (fb.justification || fb.reason || '').trim();
        const remark = (fb.remark || fb.comment || '').trim();
        const colors = Array.isArray(fb.colors) ? fb.colors : [];
        const otherColor = (fb.otherColor || '').trim();
        const colorCount = Number(fb.colorCount) || 0;

        if (!styleCounts.has(styleNo)) {
          styleCounts.set(styleNo, { styleNo, yes: 0, maybe: 0, no: 0, total: 0 });
        }
        const st = styleCounts.get(styleNo)!;
        st[decision] += 1;
        st.total += 1;

        const entry: JustificationEntry = {
          key: `${sub.id}_${fb.specId}_${idx}`,
          styleNo,
          customerName: sub.customerName,
          justification,
          remark,
          colorCount,
          colors,
          otherColor,
        };

        if (decision === 'yes') {
          yesCount += 1;
          whyYes.push(entry);
          colors.forEach((c) => {
            colorCounts.set(c, (colorCounts.get(c) ?? 0) + 1);
          });
          if (otherColor) {
            colorCounts.set('Other', (colorCounts.get('Other') ?? 0) + 1);
            otherColorDetails.push(otherColor);
          }
        } else if (decision === 'maybe') {
          maybeCount += 1;
          whyMaybe.push(entry);
        } else {
          noCount += 1;
          whyNo.push(entry);
        }
      });
    });

    const totalItems = yesCount + maybeCount + noCount;
    const yesPct = totalItems > 0 ? Math.round((yesCount / totalItems) * 100) : 0;
    const maybePct = totalItems > 0 ? Math.round((maybeCount / totalItems) * 100) : 0;
    const noPct = totalItems > 0 ? Math.max(0, 100 - yesPct - maybePct) : 0;

    const colorRows = Array.from(colorCounts.entries()).map(([name, count]) => ({
      name,
      count,
    }));
    const maxColorCount = Math.max(1, ...colorRows.map((r) => r.count));

    return {
      reviewerCount: reviewerSet.size,
      totalItems,
      yesCount,
      maybeCount,
      noCount,
      yesPct,
      maybePct,
      noPct,
      colorRows,
      maxColorCount,
      otherColorDetails,
      styleRows: Array.from(styleCounts.values()),
      whyYes,
      whyMaybe,
      whyNo,
    };
  }, [submissions, selectedStyle, selectedReviewer]);

  // SVG Donut geometry
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const yesArc = stats.totalItems > 0 ? (stats.yesCount / stats.totalItems) * circumference : 0;
  const maybeArc = stats.totalItems > 0 ? (stats.maybeCount / stats.totalItems) * circumference : 0;
  const noArc = stats.totalItems > 0 ? (stats.noCount / stats.totalItems) * circumference : 0;

  if (submissions.length === 0) {
    return (
      <section className="bg-white border border-[#e7e0df] rounded-xl p-8 text-center">
        <h3 className="text-sm font-bold text-[#363333]">Approval &amp; Colorway Summary</h3>
        <p className="mt-1.5 text-sm text-[#6e6767]">
          Charts for Yes / Maybe / No launch approval, tentative color counts, and &ldquo;Why Yes /
          Why Maybe / Why No&rdquo; reasons will appear here once customers submit feedback.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      {/* Header + Style & Reviewer Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#363333]">
            Feedback Summary &amp; Charts
          </h3>
          <p className="text-xs text-[#6e6767]">
            Visible only in your workspace — hidden from external customer links.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          {styleOptions.length > 1 && (
            <select
              aria-label="Filter by style"
              value={selectedStyle}
              onChange={(e) => setSelectedStyle(e.target.value)}
              className="h-9 px-3 bg-white border border-[#d8cfce] rounded-lg text-xs font-semibold text-[#363333] focus:outline-none focus:border-[#9b4b54]"
            >
              <option value="all">All Styles ({styleOptions.length})</option>
              {styleOptions.map((st) => (
                <option key={st} value={st}>
                  Style {st}
                </option>
              ))}
            </select>
          )}
          {reviewerOptions.length > 1 && (
            <select
              aria-label="Filter by reviewer"
              value={selectedReviewer}
              onChange={(e) => setSelectedReviewer(e.target.value)}
              className="h-9 px-3 bg-white border border-[#d8cfce] rounded-lg text-xs font-semibold text-[#363333] focus:outline-none focus:border-[#9b4b54]"
            >
              <option value="all">All Reviewers ({reviewerOptions.length})</option>
              {reviewerOptions.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#e7e0df] border border-[#e7e0df] rounded-xl overflow-hidden shadow-2xs">
        <div className="bg-white px-5 py-4">
          <p className="text-xs font-medium text-[#6e6767]">Reviewers</p>
          <p className="mt-1 text-2xl font-bold text-[#363333] tabular-nums">
            {stats.reviewerCount}
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs font-medium text-[#6e6767]">Yes (Can launch)</p>
          <p className="mt-1 text-2xl font-bold text-[#166534] tabular-nums">
            {stats.yesCount}{' '}
            <span className="text-xs font-semibold text-[#6e6767]">({stats.yesPct}%)</span>
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs font-medium text-[#6e6767]">Maybe</p>
          <p className="mt-1 text-2xl font-bold text-[#92400e] tabular-nums">
            {stats.maybeCount}{' '}
            <span className="text-xs font-semibold text-[#6e6767]">({stats.maybePct}%)</span>
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs font-medium text-[#6e6767]">No (Hold / Reject)</p>
          <p className="mt-1 text-2xl font-bold text-[#912018] tabular-nums">
            {stats.noCount}{' '}
            <span className="text-xs font-semibold text-[#6e6767]">({stats.noPct}%)</span>
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Donut Chart: Yes / Maybe / No */}
        <div className="lg:col-span-5 bg-white border border-[#e7e0df] rounded-xl p-6 flex flex-col justify-between gap-5 shadow-2xs">
          <div>
            <h4 className="text-sm font-bold text-[#363333]">
              Do you approve this product for launch?
            </h4>
            <p className="text-xs text-[#6e6767] mt-0.5">
              Yes / Maybe / No across {stats.totalItems} product response(s)
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6 my-2">
            <div className="relative w-36 h-36 shrink-0">
              <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90">
                <circle cx="72" cy="72" r={radius} fill="none" stroke="#f2ecec" strokeWidth="18" />
                {stats.yesCount > 0 && (
                  <circle
                    cx="72"
                    cy="72"
                    r={radius}
                    fill="none"
                    stroke="#166534"
                    strokeWidth="18"
                    strokeDasharray={`${yesArc} ${circumference}`}
                    strokeDashoffset="0"
                  />
                )}
                {stats.maybeCount > 0 && (
                  <circle
                    cx="72"
                    cy="72"
                    r={radius}
                    fill="none"
                    stroke="#d97706"
                    strokeWidth="18"
                    strokeDasharray={`${maybeArc} ${circumference}`}
                    strokeDashoffset={`${-yesArc}`}
                  />
                )}
                {stats.noCount > 0 && (
                  <circle
                    cx="72"
                    cy="72"
                    r={radius}
                    fill="none"
                    stroke="#b42318"
                    strokeWidth="18"
                    strokeDasharray={`${noArc} ${circumference}`}
                    strokeDashoffset={`${-(yesArc + maybeArc)}`}
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-[#363333] tabular-nums">
                  {stats.yesPct}%
                </span>
                <span className="text-[11px] font-semibold text-[#166534]">Yes</span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-3 h-3 rounded-sm bg-[#166534] shrink-0" />
                  <span className="font-semibold text-[#363333]">Yes (Launch as-is)</span>
                </div>
                <span className="font-mono font-bold text-[#166534] tabular-nums whitespace-nowrap">
                  {stats.yesCount} ({stats.yesPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-3 h-3 rounded-sm bg-[#d97706] shrink-0" />
                  <span className="font-semibold text-[#363333]">Maybe</span>
                </div>
                <span className="font-mono font-bold text-[#92400e] tabular-nums whitespace-nowrap">
                  {stats.maybeCount} ({stats.maybePct}%)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-3 h-3 rounded-sm bg-[#b42318] shrink-0" />
                  <span className="font-semibold text-[#363333]">No (Hold / Reject)</span>
                </div>
                <span className="font-mono font-bold text-[#912018] tabular-nums whitespace-nowrap">
                  {stats.noCount} ({stats.noPct}%)
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Horizontal Bar Chart: Tentative Colorways Counting */}
        <div className="lg:col-span-7 bg-white border border-[#e7e0df] rounded-xl p-6 flex flex-col justify-between gap-4 shadow-2xs">
          <div>
            <h4 className="text-sm font-bold text-[#363333]">
              Tentative Colorways Selected (User Counts)
            </h4>
            <p className="text-xs text-[#6e6767] mt-0.5">
              Number of &ldquo;Yes&rdquo; approvals selecting each colorway
            </p>
          </div>

          {stats.yesCount === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-[#6e6767] py-8">
              No &ldquo;Yes&rdquo; approvals yet to count tentative colorways.
            </div>
          ) : (
            <div className="space-y-3 my-auto">
              {stats.colorRows.map((row) => (
                <div key={row.name} className="flex items-center gap-3 text-xs">
                  <div className="w-32 flex items-center gap-2 shrink-0">
                    {row.name !== 'Other' ? (
                      <span
                        className="w-3 h-3 rounded-full border border-[#c9bebe] shrink-0"
                        style={{ background: COLOR_SWATCHES[row.name] }}
                      />
                    ) : (
                      <span className="w-3 h-3 rounded-full border border-dashed border-[#9b4b54] shrink-0" />
                    )}
                    <span className="font-semibold text-[#363333] truncate">{row.name}</span>
                  </div>
                  <div className="flex-1 h-5 bg-[#f5f0f0] rounded overflow-hidden flex items-center">
                    {row.count > 0 && (
                      <div
                        className="h-full bg-[#efa4a9] border-r-2 border-[#9b4b54] transition-all"
                        style={{ width: `${(row.count / stats.maxColorCount) * 100}%` }}
                      />
                    )}
                  </div>
                  <span className="w-16 text-right font-mono font-bold text-[#363333] tabular-nums shrink-0">
                    {row.count} user{row.count === 1 ? '' : 's'}
                  </span>
                </div>
              ))}
            </div>
          )}

          {stats.otherColorDetails.length > 0 && (
            <div className="pt-3 border-t border-[#efe9e8] text-xs text-[#5b5555]">
              <span className="font-bold text-[#363333]">Other colors specified: </span>
              {stats.otherColorDetails.join(', ')}
            </div>
          )}
        </div>
      </div>

      {/* Style-Wise Yes / Maybe / No mini table inside form detail */}
      {selectedStyle === 'all' && stats.styleRows.length > 1 && (
        <div className="bg-white border border-[#e7e0df] rounded-xl overflow-hidden shadow-2xs">
          <div className="px-6 py-3.5 border-b border-[#efe9e8]">
            <h4 className="text-sm font-bold text-[#363333]">Style-Wise Yes / Maybe / No</h4>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-[#efe9e8] bg-[#faf8f7] font-bold text-[#6e6767]">
                  <th className="py-2.5 px-5">Style No.</th>
                  <th className="py-2.5 px-3 text-center text-[#166534]">Yes</th>
                  <th className="py-2.5 px-3 text-center text-[#92400e]">Maybe</th>
                  <th className="py-2.5 px-3 text-center text-[#912018]">No</th>
                  <th className="py-2.5 px-5 min-w-[160px]">Distribution</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#efe9e8]">
                {stats.styleRows.map((row) => (
                  <tr key={row.styleNo}>
                    <td className="py-2.5 px-5 font-mono font-bold text-[#363333]">{row.styleNo}</td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-[#166534]">
                      {row.yes}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-[#92400e]">
                      {row.maybe}
                    </td>
                    <td className="py-2.5 px-3 text-center font-mono font-bold text-[#912018]">
                      {row.no}
                    </td>
                    <td className="py-2.5 px-5">
                      <div className="h-2.5 w-full bg-[#f2ecec] rounded overflow-hidden flex">
                        {row.yes > 0 && (
                          <div
                            className="h-full bg-[#166534]"
                            style={{ width: `${(row.yes / row.total) * 100}%` }}
                          />
                        )}
                        {row.maybe > 0 && (
                          <div
                            className="h-full bg-[#d97706]"
                            style={{ width: `${(row.maybe / row.total) * 100}%` }}
                          />
                        )}
                        {row.no > 0 && (
                          <div
                            className="h-full bg-[#b42318]"
                            style={{ width: `${(row.no / row.total) * 100}%` }}
                          />
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Why Yes / Why Maybe / Why No Summary Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Why Yes */}
        <div className="bg-white border border-[#cfe5d5] rounded-xl overflow-hidden flex flex-col shadow-2xs">
          <div className="px-5 py-3.5 bg-[#f2f9f4] border-b border-[#cfe5d5] flex items-center justify-between">
            <h4 className="text-sm font-bold text-[#166534]">Why Yes?</h4>
            <span className="text-xs font-mono font-bold text-[#166534] tabular-nums">
              {stats.whyYes.length}
            </span>
          </div>
          {stats.whyYes.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#6e6767]">No &ldquo;Yes&rdquo; justifications.</p>
          ) : (
            <ul className="divide-y divide-[#ebf3ed] max-h-80 overflow-y-auto">
              {stats.whyYes.map((entry) => {
                const colorList = [...entry.colors];
                if (entry.otherColor) colorList.push(`Other: ${entry.otherColor}`);
                return (
                  <li key={entry.key} className="px-5 py-3.5 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[#363333]">{entry.customerName}</span>
                      <span className="font-mono font-semibold text-[#166534]">
                        {entry.styleNo}
                      </span>
                    </div>
                    <p className="text-xs text-[#363333] leading-relaxed">
                      {entry.justification || '—'}
                    </p>
                    {(entry.colorCount > 0 || colorList.length > 0) && (
                      <p className="text-[11px] text-[#5b5555]">
                        <span className="font-semibold">Colors ({entry.colorCount}):</span>{' '}
                        {colorList.join(', ') || '—'}
                      </p>
                    )}
                    {entry.remark && (
                      <p className="text-[11px] text-[#6e6767]">
                        <span className="font-semibold">Remark:</span> {entry.remark}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Why Maybe */}
        <div className="bg-white border border-[#f5d99c] rounded-xl overflow-hidden flex flex-col shadow-2xs">
          <div className="px-5 py-3.5 bg-[#fffbeb] border-b border-[#f5d99c] flex items-center justify-between">
            <h4 className="text-sm font-bold text-[#92400e]">Why Maybe?</h4>
            <span className="text-xs font-mono font-bold text-[#92400e] tabular-nums">
              {stats.whyMaybe.length}
            </span>
          </div>
          {stats.whyMaybe.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#6e6767]">No &ldquo;Maybe&rdquo; justifications.</p>
          ) : (
            <ul className="divide-y divide-[#f8edd1] max-h-80 overflow-y-auto">
              {stats.whyMaybe.map((entry) => (
                <li key={entry.key} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#363333]">{entry.customerName}</span>
                    <span className="font-mono font-semibold text-[#92400e]">
                      {entry.styleNo}
                    </span>
                  </div>
                  <p className="text-xs text-[#363333] leading-relaxed">
                    {entry.justification || '—'}
                  </p>
                  {entry.remark && (
                    <p className="text-[11px] text-[#6e6767]">
                      <span className="font-semibold">Remark:</span> {entry.remark}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Why No */}
        <div className="bg-white border border-[#f5d0ce] rounded-xl overflow-hidden flex flex-col shadow-2xs">
          <div className="px-5 py-3.5 bg-[#fef3f2] border-b border-[#f5d0ce] flex items-center justify-between">
            <h4 className="text-sm font-bold text-[#912018]">Why No?</h4>
            <span className="text-xs font-mono font-bold text-[#912018] tabular-nums">
              {stats.whyNo.length}
            </span>
          </div>
          {stats.whyNo.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#6e6767]">No &ldquo;No&rdquo; justifications.</p>
          ) : (
            <ul className="divide-y divide-[#f8e6e5] max-h-80 overflow-y-auto">
              {stats.whyNo.map((entry) => (
                <li key={entry.key} className="px-5 py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-[#363333]">{entry.customerName}</span>
                    <span className="font-mono font-semibold text-[#912018]">
                      {entry.styleNo}
                    </span>
                  </div>
                  <p className="text-xs text-[#363333] leading-relaxed">
                    {entry.justification || '—'}
                  </p>
                  {entry.remark && (
                    <p className="text-[11px] text-[#6e6767]">
                      <span className="font-semibold">Remark:</span> {entry.remark}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
