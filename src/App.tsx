import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from './components/ConfirmModal';
import { CustomerFormView } from './components/CustomerFormView';
import { FormBuilderView } from './components/FormBuilderView';
import { FormDetailView } from './components/FormDetailView';
import { SettingsModal } from './components/SettingsModal';
import { SoieHeaderBanner } from './components/SoieHeaderBanner';
import {
  parseFriendlyError,
  testConnection,
} from './lib/firebase';
import {
  deleteProductForm,
  getUserPreference,
  listOwnerForms,
  listFormSubmissions,
} from './lib/firestoreService';
import {
  COLOR_OPTIONS,
  DEFAULT_GOOGLE_SHEET_ID,
  formatTimestamp,
  type FormSubmission,
  type ProductForm,
} from './types/models';

const WORKSPACE_OWNER_ID = 'soie_workspace';
const WORKSPACE_OWNER_NAME = 'SOIE';

type StudioView = 'dashboard' | 'create' | 'detail';
type StatusFilter = 'all' | 'active' | 'closed';

export default function App() {
  const initialFormParam = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('form');
  }, []);

  const [customerFormId, setCustomerFormId] = useState<string | null>(initialFormParam);
  const [isStudioPreview, setIsStudioPreview] = useState(false);
  const [view, setView] = useState<StudioView>('dashboard');
  const [forms, setForms] = useState<ProductForm[]>([]);
  const [submissionCounts, setSubmissionCounts] = useState<Record<string, number>>({});
  const [allSubmissions, setAllSubmissions] = useState<
    Array<{ submission: FormSubmission; form: ProductForm }>
  >([]);
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [loadingForms, setLoadingForms] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [defaultSheetId, setDefaultSheetId] = useState(DEFAULT_GOOGLE_SHEET_ID);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [editingForm, setEditingForm] = useState<ProductForm | null>(null);
  const [pendingDeleteForm, setPendingDeleteForm] = useState<ProductForm | null>(null);
  const [deletingForm, setDeletingForm] = useState(false);

  const getAllStyleNumbers = (f: ProductForm): string[] =>
    Array.from(new Set(f.specItems.map((s) => s.title.trim()).filter(Boolean)));

  const getFormDisplayTitle = (f: ProductForm): string => {
    const count = f.specItems.length;
    if (count > 1 && /\(\+\d+ more\)$/i.test(f.title)) {
      return `${count} Styles Review`;
    }
    return f.title;
  };

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    if (customerFormId) return;
    let active = true;
    const loadWorkspace = async () => {
      setLoadingForms(true);
      setError(null);
      try {
        const [ownedForms, prefs] = await Promise.all([
          listOwnerForms(WORKSPACE_OWNER_ID),
          getUserPreference(WORKSPACE_OWNER_ID).catch(() => ({
            userId: WORKSPACE_OWNER_ID,
            defaultSpreadsheetId: DEFAULT_GOOGLE_SHEET_ID,
            sheetTabName: '',
            updatedAt: null,
          })),
        ]);
        if (!active) return;
        setForms(ownedForms);
        setDefaultSheetId(prefs.defaultSpreadsheetId || DEFAULT_GOOGLE_SHEET_ID);

        const counts: Record<string, number> = {};
        const collected: Array<{ submission: FormSubmission; form: ProductForm }> = [];
        await Promise.all(
          ownedForms.slice(0, 20).map(async (f) => {
            try {
              const subs = await listFormSubmissions(f.id, WORKSPACE_OWNER_ID);
              counts[f.id] = subs.length;
              subs.forEach((submission) => collected.push({ submission, form: f }));
            } catch {
              counts[f.id] = 0;
            }
          }),
        );
        collected.sort(
          (a, b) =>
            (b.submission.submittedAt?.toMillis?.() ?? 0) -
            (a.submission.submittedAt?.toMillis?.() ?? 0),
        );
        if (active) {
          setSubmissionCounts(counts);
          setAllSubmissions(collected);
        }
      } catch (err) {
        if (active) setError(parseFriendlyError(err));
      } finally {
        if (active) setLoadingForms(false);
      }
    };
    loadWorkspace();
    return () => {
      active = false;
    };
  }, [customerFormId]);

  const handleCopyShareLink = async (formId: string) => {
    const url = `${window.location.origin}${window.location.pathname}?form=${formId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(formId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Could not copy automatically. Open Settings to copy the share link.');
    }
  };

  const handleConfirmDeleteForm = async () => {
    if (!pendingDeleteForm) return;
    setDeletingForm(true);
    setError(null);
    try {
      await deleteProductForm(pendingDeleteForm);
      const deletedId = pendingDeleteForm.id;
      try {
        localStorage.removeItem(`soie_locked_${deletedId}`);
      } catch {
        // Ignore storage errors safely
      }
      setForms((prev) => prev.filter((f) => f.id !== deletedId));
      setSubmissionCounts((prev) => {
        const next = { ...prev };
        delete next[deletedId];
        return next;
      });
      setAllSubmissions((prev) => prev.filter((entry) => entry.form.id !== deletedId));
      if (selectedFormId === deletedId) {
        setSelectedFormId(null);
        setView('dashboard');
      }
      setPendingDeleteForm(null);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setDeletingForm(false);
    }
  };

  const openCustomerPreview = (formId: string) => {
    window.history.pushState({}, '', `${window.location.pathname}?form=${formId}`);
    setIsStudioPreview(true);
    setCustomerFormId(formId);
  };

  const exitCustomerPreview = () => {
    window.history.pushState({}, '', window.location.pathname);
    setIsStudioPreview(false);
    setCustomerFormId(null);
  };

  const filteredForms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return forms.filter((f) => {
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (!q) return true;
      return (
        f.title.toLowerCase().includes(q) ||
        f.poNumber.toLowerCase().includes(q) ||
        f.styleCode.toLowerCase().includes(q) ||
        f.season.toLowerCase().includes(q) ||
        f.specItems.some((s) => s.title.toLowerCase().includes(q))
      );
    });
  }, [forms, searchTerm, statusFilter]);

  const totalSubmissions = useMemo(
    () => Object.values(submissionCounts).reduce((sum, n) => sum + n, 0),
    [submissionCounts],
  );

  const activeFormCount = useMemo(
    () => forms.filter((f) => f.status === 'active').length,
    [forms],
  );

  const feedbackSummary = useMemo(() => {
    let yesItems = 0;
    let noItems = 0;
    let approvedColorTotal = 0;
    let approvedWithCount = 0;
    const colorCounts = new Map<string, number>();
    COLOR_OPTIONS.forEach((c) => colorCounts.set(c, 0));
    colorCounts.set('Other', 0);

    allSubmissions.forEach(({ submission }) => {
      submission.itemFeedback.forEach((fb) => {
        const isYes = fb.decision === 'yes' || fb.decision === 'like';
        if (isYes) {
          yesItems += 1;
          const cc = Number(fb.colorCount) || 0;
          if (cc > 0) {
            approvedColorTotal += cc;
            approvedWithCount += 1;
          }
          if (Array.isArray(fb.colors)) {
            fb.colors.forEach((c) => colorCounts.set(c, (colorCounts.get(c) ?? 0) + 1));
          }
          if (fb.otherColor?.trim()) {
            colorCounts.set('Other', (colorCounts.get('Other') ?? 0) + 1);
          }
        } else {
          noItems += 1;
        }
      });
    });

    const totalItems = yesItems + noItems;
    const approvalRate = totalItems > 0 ? Math.round((yesItems / totalItems) * 100) : 0;
    const avgColors =
      approvedWithCount > 0 ? (approvedColorTotal / approvedWithCount).toFixed(1) : '0';
    const topColors = Array.from(colorCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count);
    const maxColor = Math.max(1, ...topColors.map((c) => c.count));

    return {
      total: allSubmissions.length,
      totalItems,
      yesItems,
      noItems,
      approvalRate,
      avgColors,
      topColors,
      maxColor,
    };
  }, [allSubmissions]);

  const selectedForm = useMemo(
    () => forms.find((f) => f.id === selectedFormId) ?? null,
    [forms, selectedFormId],
  );

  // Public customer link route
  if (customerFormId) {
    return (
      <CustomerFormView
        formId={customerFormId}
        onBackToStudio={isStudioPreview ? exitCustomerPreview : undefined}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#faf8f7] flex flex-col">
      {/* Top 3-Zone Bar */}
      <header className="bg-white border-b border-[#e7e0df]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => {
              setSelectedFormId(null);
              setView('dashboard');
            }}
            aria-label="SOIE"
            className="flex items-center shrink-0"
          >
            <img
              src="/assets/aistudio/Soie_Logo_b0c116bc.png"
              alt="SOIE SWA"
              referrerPolicy="no-referrer"
              className="h-7 sm:h-8 w-auto object-contain select-none"
              draggable={false}
            />
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#6e6767]">
            <button
              type="button"
              onClick={() => {
                setSelectedFormId(null);
                setView('dashboard');
              }}
              className={`hover:text-[#363333] transition-colors whitespace-nowrap shrink-0 ${
                view === 'dashboard' ? 'text-[#363333]' : ''
              }`}
            >
              Forms
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingForm(null);
                setView('create');
              }}
              className={`hover:text-[#363333] transition-colors whitespace-nowrap shrink-0 ${
                view === 'create' && !editingForm ? 'text-[#363333]' : ''
              }`}
            >
              New Form
            </button>
          </nav>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Settings className="w-4 h-4 text-[#6e6767]" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingForm(null);
                setView('create');
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Create Form
            </button>
          </div>
        </div>
      </header>

      {/* Hide duplicate compact banner on New Form so the full Google-Form header image stands out */}
      {view !== 'create' && <SoieHeaderBanner compact />}

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 sm:py-10">
        {view === 'create' ? (
          <FormBuilderView
            ownerId={WORKSPACE_OWNER_ID}
            ownerName={WORKSPACE_OWNER_NAME}
            defaultSpreadsheetId={defaultSheetId}
            editingForm={editingForm}
            onSaved={(saved, isEdit) => {
              if (isEdit) {
                setForms((prev) => prev.map((f) => (f.id === saved.id ? saved : f)));
                setAllSubmissions((prev) =>
                  prev.map((entry) =>
                    entry.form.id === saved.id ? { ...entry, form: saved } : entry,
                  ),
                );
              } else {
                setForms((prev) => [saved, ...prev]);
                setSubmissionCounts((prev) => ({ ...prev, [saved.id]: 0 }));
              }
              setEditingForm(null);
              setSelectedFormId(saved.id);
              setView('detail');
            }}
            onCancel={() => {
              const returnToDetail = Boolean(editingForm);
              setEditingForm(null);
              setView(returnToDetail && selectedFormId ? 'detail' : 'dashboard');
            }}
          />
        ) : view === 'detail' && selectedForm ? (
          <FormDetailView
            form={selectedForm}
            ownerId={WORKSPACE_OWNER_ID}
            onBack={() => {
              setSelectedFormId(null);
              setView('dashboard');
            }}
            onEditForm={(formToEdit) => {
              setEditingForm(formToEdit);
              setSelectedFormId(formToEdit.id);
              setView('create');
            }}
            onFormUpdated={(updated) => {
              setForms((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
            }}
            onFormDeleted={(deletedId) => {
              setForms((prev) => prev.filter((f) => f.id !== deletedId));
              setAllSubmissions((prev) => prev.filter((entry) => entry.form.id !== deletedId));
              setSelectedFormId(null);
              setView('dashboard');
            }}
            onOpenCustomerPreview={openCustomerPreview}
          />
        ) : (
          <div className="space-y-8">
            {error && (
              <div
                className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md"
                role="alert"
              >
                {error}
              </div>
            )}

            {/* Feedback Summary Dashboard */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-[#e7e0df] border border-[#e7e0df] rounded-lg overflow-hidden">
              <div className="bg-white px-5 py-5">
                <p className="text-xs font-medium text-[#6e6767]">Total Forms</p>
                <p className="mt-1.5 text-3xl font-semibold text-[#363333] tabular-nums">
                  {forms.length}
                </p>
              </div>
              <div className="bg-white px-5 py-5">
                <p className="text-xs font-medium text-[#6e6767]">Active Links</p>
                <p className="mt-1.5 text-3xl font-semibold text-[#363333] tabular-nums">
                  {activeFormCount}
                </p>
              </div>
              <div className="bg-white px-5 py-5">
                <p className="text-xs font-medium text-[#6e6767]">Total Feedback</p>
                <p className="mt-1.5 text-3xl font-semibold text-[#363333] tabular-nums">
                  {totalSubmissions}
                </p>
              </div>
              <div className="bg-white px-5 py-5">
                <p className="text-xs font-medium text-[#6e6767]">Approval Rate</p>
                <p className="mt-1.5 text-3xl font-semibold text-[#363333] tabular-nums">
                  {feedbackSummary.approvalRate}%
                </p>
              </div>
            </section>

            {/* Decision Breakdown & Recent Feedback */}
            <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-5 bg-white border border-[#e7e0df] rounded-lg p-6 flex flex-col justify-between gap-5">
                <div>
                  <h2 className="text-sm font-semibold text-[#363333]">Feedback Summary</h2>
                  <p className="mt-0.5 text-xs text-[#6e6767]">
                    Overview across all submitted customer approvals
                  </p>
                </div>

                {feedbackSummary.totalItems === 0 ? (
                  <p className="text-sm text-[#6e6767] py-4">
                    No feedback submitted yet. Share a form link from Settings to see approval trends
                    here.
                  </p>
                ) : (
                  <div className="space-y-4">
                    <div className="h-3.5 w-full rounded bg-[#f2ecec] overflow-hidden flex">
                      {feedbackSummary.yesItems > 0 && (
                        <div
                          className="h-full bg-[#166534]"
                          style={{
                            width: `${(feedbackSummary.yesItems / feedbackSummary.totalItems) * 100}%`,
                          }}
                        />
                      )}
                      {feedbackSummary.noItems > 0 && (
                        <div
                          className="h-full bg-[#b42318]"
                          style={{
                            width: `${(feedbackSummary.noItems / feedbackSummary.totalItems) * 100}%`,
                          }}
                        />
                      )}
                    </div>

                    <div className="space-y-2 text-sm">
                      <div className="flex items-center justify-between">
                        <span className="text-[#166534] font-semibold">Yes — Ready to launch</span>
                        <span className="font-mono tabular-nums text-[#363333] font-bold">
                          {feedbackSummary.yesItems}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#912018] font-semibold">No — Hold / Reject</span>
                        <span className="font-mono tabular-nums text-[#363333] font-bold">
                          {feedbackSummary.noItems}
                        </span>
                      </div>
                    </div>

                    {feedbackSummary.topColors.length > 0 && (
                      <div className="pt-3 border-t border-[#efe9e8] space-y-2">
                        <p className="text-xs font-bold text-[#363333]">
                          Tentative Colors Counted
                        </p>
                        <div className="space-y-1.5">
                          {feedbackSummary.topColors.slice(0, 5).map((c) => (
                            <div key={c.name} className="flex items-center gap-2.5 text-xs">
                              <span className="w-24 font-medium text-[#5b5555] truncate shrink-0">
                                {c.name}
                              </span>
                              <div className="flex-1 h-2 bg-[#f5f0f0] rounded overflow-hidden">
                                <div
                                  className="h-full bg-[#efa4a9] border-r border-[#9b4b54]"
                                  style={{ width: `${(c.count / feedbackSummary.maxColor) * 100}%` }}
                                />
                              </div>
                              <span className="w-7 text-right font-mono font-semibold text-[#363333] tabular-nums">
                                {c.count}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="lg:col-span-7 bg-white border border-[#e7e0df] rounded-lg overflow-hidden flex flex-col">
                <div className="px-6 py-4 border-b border-[#efe9e8]">
                  <h2 className="text-sm font-semibold text-[#363333]">Recent Feedback</h2>
                </div>
                {allSubmissions.length === 0 ? (
                  <div className="flex-1 px-6 py-10 text-center text-sm text-[#6e6767] flex items-center justify-center">
                    Customer responses will appear here once submitted and locked.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-[#efe9e8] bg-[#faf8f7] text-xs font-semibold text-[#6e6767]">
                          <th className="py-2.5 px-5">Customer</th>
                          <th className="py-2.5 px-3">Style</th>
                          <th className="py-2.5 px-3">Decision</th>
                          <th className="py-2.5 px-3 text-right">Colours</th>
                          <th className="py-2.5 px-5 text-right">Date</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#efe9e8]">
                        {allSubmissions.slice(0, 6).map(({ submission, form: f }) => {
                          const yesCnt = submission.itemFeedback.filter(
                            (fb) => fb.decision === 'yes' || fb.decision === 'like',
                          ).length;
                          const noCnt = submission.itemFeedback.length - yesCnt;
                          return (
                            <tr
                              key={submission.id}
                              onClick={() => {
                                setSelectedFormId(f.id);
                                setView('detail');
                              }}
                              className="hover:bg-[#fcfafa] cursor-pointer transition-colors"
                            >
                              <td className="py-3 px-5">
                                <span className="font-medium text-[#363333]">
                                  {submission.customerName}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-xs text-[#5b5555]">
                                {f.styleCode || f.title}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap text-xs font-semibold">
                                {yesCnt > 0 && noCnt === 0 ? (
                                  <span className="text-[#166534]">Yes ({yesCnt})</span>
                                ) : noCnt > 0 && yesCnt === 0 ? (
                                  <span className="text-[#912018]">No ({noCnt})</span>
                                ) : (
                                  <span>
                                    <span className="text-[#166534]">{yesCnt} Yes</span>
                                    <span className="text-[#c9bebe] mx-1">·</span>
                                    <span className="text-[#912018]">{noCnt} No</span>
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-3 text-right font-mono tabular-nums text-[#363333]">
                                {yesCnt > 0 ? submission.tentativeColorCount : '—'}
                              </td>
                              <td className="py-3 px-5 text-right text-xs text-[#6e6767] whitespace-nowrap">
                                {formatTimestamp(submission.submittedAt, submission.submittedAtIso)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>

            {/* Search & Filter Toolbar */}
            <section className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-[#8e8484] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by style number or title..."
                    className="w-full h-10 pl-9 pr-3 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] placeholder:text-[#8e8484] focus:outline-none focus:border-[#9b4b54]"
                  />
                </div>

                <div className="inline-flex items-center p-1 bg-[#f0eaea] rounded-md border border-[#e7e0df]">
                  {(['all', 'active', 'closed'] as StatusFilter[]).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setStatusFilter(tab)}
                      className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors capitalize whitespace-nowrap shrink-0 ${
                        statusFilter === tab
                          ? 'bg-white text-[#363333] shadow-xs'
                          : 'text-[#6e6767] hover:text-[#363333]'
                      }`}
                    >
                      {tab === 'all' ? 'All Forms' : tab === 'active' ? 'Active' : 'Closed'}
                    </button>
                  ))}
                </div>
              </div>

              {loadingForms ? (
                <div className="bg-white border border-[#e7e0df] rounded-lg divide-y divide-[#efe9e8]">
                  {[1, 2, 3].map((row) => (
                    <div key={row} className="p-5 flex justify-between items-center">
                      <div className="space-y-2 w-1/2">
                        <div className="h-4 w-2/3 bg-[#f2ecec] rounded animate-pulse" />
                        <div className="h-3 w-1/3 bg-[#f2ecec] rounded animate-pulse" />
                      </div>
                      <div className="h-8 w-24 bg-[#f2ecec] rounded animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : filteredForms.length === 0 ? (
                <div className="bg-white border border-[#e7e0df] rounded-lg p-12 text-center">
                  <h3
                    className="text-2xl font-semibold text-[#363333]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {forms.length === 0
                      ? 'Create your first Product Finalisation Form'
                      : 'No forms match your search'}
                  </h3>
                  <p className="mt-2 text-sm text-[#6e6767] max-w-md mx-auto">
                    {forms.length === 0
                      ? 'Upload garment photos and style details to generate a shareable feedback link.'
                      : 'Try clearing the search query or switching the status filter.'}
                  </p>
                  {forms.length === 0 && (
                    <button
                      type="button"
                      onClick={() => setView('create')}
                      className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors"
                    >
                      <Plus className="w-4 h-4" />
                      Create New Form
                    </button>
                  )}
                </div>
              ) : (
                <div className="bg-white border border-[#e7e0df] rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-[#e7e0df] bg-[#faf8f7] text-xs font-semibold text-[#6e6767]">
                          <th className="py-3 px-5">Product / Style Title</th>
                          <th className="py-3 px-4">Style Number</th>
                          <th className="py-3 px-4 text-right">Specs</th>
                          <th className="py-3 px-4 text-right">Submissions</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#efe9e8]">
                        {filteredForms.map((f) => {
                          const allStyles = getAllStyleNumbers(f);
                          const displayTitle = getFormDisplayTitle(f);
                          return (
                            <tr key={f.id} className="hover:bg-[#fcfafa] transition-colors">
                              <td className="py-3.5 px-5 align-top">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedFormId(f.id);
                                    setView('detail');
                                  }}
                                  className="font-semibold text-[#363333] hover:text-[#9b4b54] text-left transition-colors"
                                >
                                  {displayTitle}
                                </button>
                                <div className="text-xs text-[#6e6767] mt-0.5">
                                  {formatTimestamp(f.createdAt)}
                                </div>
                              </td>
                              <td className="py-3.5 px-4 font-mono text-xs text-[#363333] align-top max-w-[260px]">
                                <div className="break-words leading-relaxed">
                                  {allStyles.length > 0 ? allStyles.join(', ') : f.styleCode || f.poNumber || '—'}
                                </div>
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums text-[#5b5555] align-top">
                                {f.specItems.length}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-[#363333] align-top">
                                {submissionCounts[f.id] ?? 0}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap align-top">
                                <span
                                  className={`text-xs font-semibold ${
                                    f.status === 'active' ? 'text-[#166534]' : 'text-[#912018]'
                                  }`}
                                >
                                  {f.status === 'active' ? 'Active' : 'Closed'}
                                </span>
                              </td>
                              <td className="py-3.5 px-5 text-right whitespace-nowrap align-top">
                                <div className="inline-flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => handleCopyShareLink(f.id)}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#9b4b54] hover:text-[#833d45] transition-colors"
                                  >
                                    {copiedId === f.id ? (
                                      <Check className="w-3.5 h-3.5" />
                                    ) : (
                                      <Copy className="w-3.5 h-3.5" />
                                    )}
                                    {copiedId === f.id ? 'Copied' : 'Copy Link'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingForm(f);
                                      setSelectedFormId(f.id);
                                      setView('create');
                                    }}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#363333] hover:text-[#9b4b54] transition-colors"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedFormId(f.id);
                                      setView('detail');
                                    }}
                                    className="text-xs font-medium text-[#5b5555] hover:text-[#363333]"
                                  >
                                    Manage
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setPendingDeleteForm(f)}
                                    aria-label={`Delete ${displayTitle}`}
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#912018] hover:text-[#7a1b14] transition-colors"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <SettingsModal
        open={settingsOpen}
        ownerId={WORKSPACE_OWNER_ID}
        defaultSpreadsheetId={defaultSheetId}
        forms={forms}
        focusFormId={view === 'detail' ? selectedFormId : null}
        onDefaultSheetSaved={(sheetId) => setDefaultSheetId(sheetId)}
        onClose={() => setSettingsOpen(false)}
      />

      <ConfirmModal
        open={pendingDeleteForm !== null}
        title="Delete this form?"
        description={
          pendingDeleteForm
            ? `This will permanently delete "${pendingDeleteForm.title}", its photos, and ${submissionCounts[pendingDeleteForm.id] ?? 0} submission(s). This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Form"
        destructive
        busy={deletingForm}
        onConfirm={handleConfirmDeleteForm}
        onCancel={() => setPendingDeleteForm(null)}
      />
    </div>
  );
}
