import { useMemo, useState } from 'react';
import { COLOR_OPTIONS, type FormSubmission, type ProductForm } from '../types/models';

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

  const styleOptions = useMemo(() => {
    const names = new Set<string>();
    form.specItems.forEach((s) => names.add(s.title));
    submissions.forEach((sub) =>
      sub.itemFeedback.forEach((fb) => names.add(fb.styleNo || fb.specTitle)),
    );
    return Array.from(names).filter(Boolean);
  }, [form.specItems, submissions]);

  const stats = useMemo(() => {
    let yesCount = 0;
    let noCount = 0;
    const colorCounts = new Map<string, number>();
    COLOR_OPTIONS.forEach((c) => colorCounts.set(c, 0));
    colorCounts.set('Other', 0);

    const launchCountBuckets = new Map<string, number>();
    let totalApprovedColors = 0;
    let approvedWithCount = 0;

    const whyYes: JustificationEntry[] = [];
    const whyNo: JustificationEntry[] = [];

    const reviewerSet = new Set<string>();
    const otherColorDetails: string[] = [];

    submissions.forEach((sub) => {
      sub.itemFeedback.forEach((fb, idx) => {
        const styleNo = fb.styleNo || fb.specTitle || 'Untitled';
        if (selectedStyle !== 'all' && styleNo !== selectedStyle) return;

        reviewerSet.add(sub.id);
        const isYes = fb.decision === 'yes' || fb.decision === 'like';
        const justification = (fb.justification || fb.reason || '').trim();
        const remark = (fb.remark || fb.comment || '').trim();
        const colors = Array.isArray(fb.colors) ? fb.colors : [];
        const otherColor = (fb.otherColor || '').trim();
        const colorCount = Number(fb.colorCount) || 0;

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

        if (isYes) {
          yesCount += 1;
          whyYes.push(entry);

          if (colorCount > 0) {
            totalApprovedColors += colorCount;
            approvedWithCount += 1;
            const bucket = colorCount >= 5 ? '5+' : String(colorCount);
            launchCountBuckets.set(bucket, (launchCountBuckets.get(bucket) ?? 0) + 1);
          }

          colors.forEach((c) => {
            colorCounts.set(c, (colorCounts.get(c) ?? 0) + 1);
          });
          if (otherColor) {
            colorCounts.set('Other', (colorCounts.get('Other') ?? 0) + 1);
            otherColorDetails.push(otherColor);
          }
        } else {
          noCount += 1;
          whyNo.push(entry);
        }
      });
    });

    const totalItems = yesCount + noCount;
    const yesPct = totalItems > 0 ? Math.round((yesCount / totalItems) * 100) : 0;
    const noPct = totalItems > 0 ? 100 - yesPct : 0;
    const avgColors =
      approvedWithCount > 0 ? (totalApprovedColors / approvedWithCount).toFixed(1) : '0';

    const colorRows = Array.from(colorCounts.entries()).map(([name, count]) => ({
      name,
      count,
    }));
    const maxColorCount = Math.max(1, ...colorRows.map((r) => r.count));

    const bucketOrder = ['1', '2', '3', '4', '5+'];
    const bucketRows = bucketOrder
      .map((label) => ({ label, count: launchCountBuckets.get(label) ?? 0 }))
      .filter((b) => b.count > 0);
    const maxBucketCount = Math.max(1, ...bucketRows.map((b) => b.count));

    return {
      reviewerCount: reviewerSet.size,
      totalItems,
      yesCount,
      noCount,
      yesPct,
      noPct,
      avgColors,
      colorRows,
      maxColorCount,
      bucketRows,
      maxBucketCount,
      otherColorDetails,
      whyYes,
      whyNo,
    };
  }, [submissions, selectedStyle]);

  // SVG Donut geometry
  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  const yesArc = stats.totalItems > 0 ? (stats.yesCount / stats.totalItems) * circumference : 0;
  const noArc = stats.totalItems > 0 ? (stats.noCount / stats.totalItems) * circumference : 0;

  if (submissions.length === 0) {
    return (
      <section className="bg-white border border-[#e7e0df] rounded-lg p-8 text-center">
        <h3 className="text-sm font-bold text-[#363333]">Approval &amp; Colorway Summary</h3>
        <p className="mt-1.5 text-sm text-[#6e6767]">
          Charts for Yes/No launch approval, tentative color counts, and &ldquo;Why Yes / Why No&rdquo;
          reasons will appear here as soon as customers submit feedback.
        </p>
      </section>
    );
  }

  return (
    <section className="space-y-5">
      {/* Header + Style Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-[#363333]">
            Feedback Summary &amp; Charts
          </h3>
          <p className="text-xs text-[#6e6767]">
            Visible only in your workspace — hidden from external customer links.
          </p>
        </div>

        {styleOptions.length > 1 && (
          <div className="flex items-center gap-2 flex-wrap">
            <label htmlFor="analytics-style-filter" className="text-xs font-semibold text-[#6e6767]">
              Style:
            </label>
            <select
              id="analytics-style-filter"
              value={selectedStyle}
              onChange={(e) => setSelectedStyle(e.target.value)}
              className="h-9 px-3 bg-white border border-[#d8cfce] rounded-md text-xs font-semibold text-[#363333] focus:outline-none focus:border-[#9b4b54]"
            >
              <option value="all">All Styles ({styleOptions.length})</option>
              {styleOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#e7e0df] border border-[#e7e0df] rounded-lg overflow-hidden">
        <div className="bg-white px-5 py-4">
          <p className="text-xs font-medium text-[#6e6767]">Reviewers</p>
          <p className="mt-1 text-2xl font-bold text-[#363333] tabular-nums">
            {stats.reviewerCount}
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs font-medium text-[#6e6767]">Approved (Yes)</p>
          <p className="mt-1 text-2xl font-bold text-[#166534] tabular-nums">
            {stats.yesCount}{' '}
            <span className="text-xs font-semibold text-[#6e6767]">({stats.yesPct}%)</span>
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs font-medium text-[#6e6767]">Hold / Reject (No)</p>
          <p className="mt-1 text-2xl font-bold text-[#912018] tabular-nums">
            {stats.noCount}{' '}
            <span className="text-xs font-semibold text-[#6e6767]">({stats.noPct}%)</span>
          </p>
        </div>
        <div className="bg-white px-5 py-4">
          <p className="text-xs font-medium text-[#6e6767]">Avg. Colors to Launch</p>
          <p className="mt-1 text-2xl font-bold text-[#363333] tabular-nums">
            {stats.avgColors}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Donut Chart: Approve for Launch (Yes / No) */}
        <div className="lg:col-span-5 bg-white border border-[#e7e0df] rounded-lg p-6 flex flex-col justify-between gap-5">
          <div>
            <h4 className="text-sm font-bold text-[#363333]">
              Do you approve this product for launch?
            </h4>
            <p className="text-xs text-[#6e6767] mt-0.5">
              Yes vs No across {stats.totalItems} product response(s)
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6 my-2">
            <div className="relative w-36 h-36 shrink-0">
              <svg viewBox="0 0 144 144" className="w-full h-full -rotate-90">
                <circle
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke="#f2ecec"
                  strokeWidth="18"
                />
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
                {stats.noCount > 0 && (
                  <circle
                    cx="72"
                    cy="72"
                    r={radius}
                    fill="none"
                    stroke="#b42318"
                    strokeWidth="18"
                    strokeDasharray={`${noArc} ${circumference}`}
                    strokeDashoffset={`${-yesArc}`}
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-bold text-[#363333] tabular-nums">
                  {stats.yesPct}%
                </span>
                <span className="text-[11px] font-semibold text-[#166534]">Approved</span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-3 h-3 rounded-sm bg-[#166534] shrink-0" />
                  <span className="font-semibold text-[#363333] truncate">Yes (Launch)</span>
                </div>
                <span className="font-mono font-bold text-[#166534] tabular-nums whitespace-nowrap">
                  {stats.yesCount} ({stats.yesPct}%)
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-3 h-3 rounded-sm bg-[#b42318] shrink-0" />
                  <span className="font-semibold text-[#363333] truncate">No (Hold / Reject)</span>
                </div>
                <span className="font-mono font-bold text-[#912018] tabular-nums whitespace-nowrap">
                  {stats.noCount} ({stats.noPct}%)
                </span>
              </div>
            </div>
          </div>

          {stats.bucketRows.length > 0 && (
            <div className="pt-4 border-t border-[#efe9e8] space-y-2.5">
              <p className="text-xs font-bold text-[#363333]">
                Initial Color Count Selected (by responses)
              </p>
              <div className="space-y-1.5">
                {stats.bucketRows.map((b) => (
                  <div key={b.label} className="flex items-center gap-2.5 text-xs">
                    <span className="w-16 font-semibold text-[#5b5555] shrink-0">
                      {b.label} color{b.label === '1' ? '' : 's'}
                    </span>
                    <div className="flex-1 h-2.5 bg-[#f2ecec] rounded overflow-hidden">
                      <div
                        className="h-full bg-[#9b4b54] rounded transition-all"
                        style={{ width: `${(b.count / stats.maxBucketCount) * 100}%` }}
                      />
                    </div>
                    <span className="w-8 text-right font-mono font-bold text-[#363333] tabular-nums">
                      {b.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Horizontal Bar Chart: Tentative Colorways Counting */}
        <div className="lg:col-span-7 bg-white border border-[#e7e0df] rounded-lg p-6 flex flex-col justify-between gap-4">
          <div>
            <h4 className="text-sm font-bold text-[#363333]">
              Tentative Colorways Selected (User Counts)
            </h4>
            <p className="text-xs text-[#6e6767] mt-0.5">
              Number of approved responses selecting each colorway
            </p>
          </div>

          {stats.yesCount === 0 ? (
            <div className="flex-1 flex items-center justify-center text-sm text-[#6e6767] py-8">
              No approved (&ldquo;Yes&rdquo;) responses yet to count tentative colorways.
            </div>
          ) : (
            <div className="space-y-3 my-auto">
              {stats.colorRows.map((row) => (
                <div key={row.name} className="flex items-center gap-3 text-xs">
                  <span className="w-28 font-semibold text-[#363333] shrink-0">
                    {row.name}
                  </span>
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

      {/* Why Yes / Why No Summary Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Why Yes */}
        <div className="bg-white border border-[#cfe5d5] rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 bg-[#f2f9f4] border-b border-[#cfe5d5] flex items-center justify-between">
            <h4 className="text-sm font-bold text-[#166534]">
              Why Yes? — Approved Summary
            </h4>
            <span className="text-xs font-mono font-bold text-[#166534] tabular-nums">
              {stats.whyYes.length}
            </span>
          </div>
          {stats.whyYes.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#6e6767]">No &ldquo;Yes&rdquo; justifications recorded.</p>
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
                    <p className="text-sm text-[#363333] leading-snug">
                      {entry.justification || '—'}
                    </p>
                    {(entry.colorCount > 0 || colorList.length > 0) && (
                      <p className="text-xs text-[#5b5555]">
                        <span className="font-semibold">Colors ({entry.colorCount}):</span>{' '}
                        {colorList.join(', ') || '—'}
                      </p>
                    )}
                    {entry.remark && (
                      <p className="text-xs text-[#6e6767]">
                        <span className="font-semibold">Remark:</span> {entry.remark}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Why No */}
        <div className="bg-white border border-[#f5d0ce] rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 bg-[#fef3f2] border-b border-[#f5d0ce] flex items-center justify-between">
            <h4 className="text-sm font-bold text-[#912018]">
              Why No? — Hold / Reject Summary
            </h4>
            <span className="text-xs font-mono font-bold text-[#912018] tabular-nums">
              {stats.whyNo.length}
            </span>
          </div>
          {stats.whyNo.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#6e6767]">No &ldquo;No&rdquo; justifications recorded.</p>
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
                  <p className="text-sm text-[#363333] leading-snug">
                    {entry.justification || '—'}
                  </p>
                  {entry.remark && (
                    <p className="text-xs text-[#6e6767]">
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
