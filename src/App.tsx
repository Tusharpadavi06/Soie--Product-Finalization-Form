import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Pencil,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmModal } from './components/ConfirmModal';
import { CustomerFormView } from './components/CustomerFormView';
import { DashboardInsights, type DecisionFilter } from './components/DashboardInsights';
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
  deleteSubmission,
  getUserPreference,
  listOwnerForms,
  listFormSubmissions,
  updateFormStatus,
} from './lib/firestoreService';
import {
  DEFAULT_GOOGLE_SHEET_ID,
  formatFormDisplayTitle,
  formatTimestamp,
  normalizeDecision,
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
  const [stylesModalForm, setStylesModalForm] = useState<ProductForm | null>(null);
  const [pendingDeleteSubmission, setPendingDeleteSubmission] = useState<{
    submission: FormSubmission;
    form: ProductForm;
  } | null>(null);
  const [deletingSubmission, setDeletingSubmission] = useState(false);
  const [togglingStatusId, setTogglingStatusId] = useState<string | null>(null);
  const [insightUserFilter, setInsightUserFilter] = useState('all');
  const [insightTitleFilter, setInsightTitleFilter] = useState('all');
  const [insightStyleFilter, setInsightStyleFilter] = useState('all');
  const [insightDecisionFilter, setInsightDecisionFilter] = useState<DecisionFilter>('all');

  const getAllStyleNumbers = (f: ProductForm): string[] =>
    Array.from(new Set(f.specItems.map((s) => s.title.trim()).filter(Boolean)));

  const getFormDisplayTitle = (f: ProductForm): string => formatFormDisplayTitle(f);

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

  const handleConfirmDeleteSubmission = async () => {
    if (!pendingDeleteSubmission) return;
    setDeletingSubmission(true);
    setError(null);
    try {
      const { submission, form } = pendingDeleteSubmission;
      await deleteSubmission(form.id, submission.id);
      setAllSubmissions((prev) =>
        prev.filter((entry) => entry.submission.id !== submission.id),
      );
      setSubmissionCounts((prev) => ({
        ...prev,
        [form.id]: Math.max(0, (prev[form.id] ?? 1) - 1),
      }));
      setPendingDeleteSubmission(null);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setDeletingSubmission(false);
    }
  };

  const handleToggleFormStatus = async (form: ProductForm) => {
    const nextStatus = form.status === 'active' ? 'closed' : 'active';
    setTogglingStatusId(form.id);
    setError(null);
    try {
      await updateFormStatus(form.id, nextStatus);
      setForms((prev) =>
        prev.map((f) => (f.id === form.id ? { ...f, status: nextStatus } : f)),
      );
      setAllSubmissions((prev) =>
        prev.map((entry) =>
          entry.form.id === form.id
            ? { ...entry, form: { ...entry.form, status: nextStatus } }
            : entry,
        ),
      );
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setTogglingStatusId(null);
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

  const userOptions = useMemo(() => {
    const map = new Map<string, string>();
    allSubmissions.forEach(({ submission }) => {
      const key = (submission.customerEmail || submission.customerName).trim().toLowerCase();
      if (!key) return;
      const label = submission.customerName?.trim() || submission.customerEmail?.trim() || 'Anonymous';
      if (!map.has(key)) map.set(key, label);
    });
    return Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [allSubmissions]);

  const titleOptions = useMemo(() => {
    const set = new Set<string>();
    forms.forEach((f) => {
      const t = formatFormDisplayTitle(f).trim();
      if (t) set.add(t);
    });
    allSubmissions.forEach(({ form }) => {
      const t = formatFormDisplayTitle(form).trim();
      if (t) set.add(t);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [forms, allSubmissions]);

  const styleOptions = useMemo(() => {
    const set = new Set<string>();
    forms.forEach((f) => {
      if (insightTitleFilter !== 'all' && formatFormDisplayTitle(f).trim() !== insightTitleFilter) {
        return;
      }
      f.specItems.forEach((item) => {
        const s = item.title.trim();
        if (s) set.add(s);
      });
    });
    allSubmissions.forEach(({ submission, form }) => {
      if (
        insightTitleFilter !== 'all' &&
        formatFormDisplayTitle(form).trim() !== insightTitleFilter
      ) {
        return;
      }
      submission.itemFeedback.forEach((fb) => {
        const s = (fb.styleNo || fb.specTitle || '').trim();
        if (s) set.add(s);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [forms, allSubmissions, insightTitleFilter]);

  const feedbackSummary = useMemo(() => {
    let yesItems = 0;
    let maybeItems = 0;
    let noItems = 0;
    let matchedSubmissions = 0;

    allSubmissions.forEach(({ submission, form }) => {
      const reviewerKey = (submission.customerEmail || submission.customerName).trim().toLowerCase();
      if (insightUserFilter !== 'all' && reviewerKey !== insightUserFilter) return;

      if (
        insightTitleFilter !== 'all' &&
        formatFormDisplayTitle(form).trim() !== insightTitleFilter
      ) {
        return;
      }

      const relevant = submission.itemFeedback.filter((fb) => {
        if (insightStyleFilter === 'all') return true;
        const styleNo = (fb.styleNo || fb.specTitle || 'Untitled').trim();
        return styleNo === insightStyleFilter;
      });
      if (relevant.length === 0) return;

      const decisionMatched = relevant.some(
        (fb) => insightDecisionFilter === 'all' || normalizeDecision(fb.decision) === insightDecisionFilter,
      );
      if (decisionMatched) matchedSubmissions += 1;

      relevant.forEach((fb) => {
        const d = normalizeDecision(fb.decision);
        if (d === 'yes') yesItems += 1;
        else if (d === 'maybe') maybeItems += 1;
        else noItems += 1;
      });
    });

    const totalItems = yesItems + maybeItems + noItems;
    const approvalRate = totalItems > 0 ? Math.round((yesItems / totalItems) * 100) : 0;
    const maybeRate = totalItems > 0 ? Math.round((maybeItems / totalItems) * 100) : 0;
    const noRate = totalItems > 0 ? Math.round((noItems / totalItems) * 100) : 0;

    return {
      totalItems,
      matchedSubmissions,
      yesItems,
      maybeItems,
      noItems,
      approvalRate,
      maybeRate,
      noRate,
    };
  }, [allSubmissions, insightUserFilter, insightTitleFilter, insightStyleFilter, insightDecisionFilter]);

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
      {/* Header image at the very top — nothing above it */}
      <SoieHeaderBanner compact />

      {/* Navigation bar BELOW header image — no duplicate logo */}
      <nav className="bg-white border-b border-[#e7e0df]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-12 sm:h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 sm:gap-6 text-sm font-semibold text-[#6e6767]">
            <button
              type="button"
              onClick={() => {
                setSelectedFormId(null);
                setView('dashboard');
              }}
              className={`hover:text-[#363333] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view === 'dashboard' || view === 'detail'
                  ? 'text-[#9b4b54] border-[#9b4b54]'
                  : 'border-transparent'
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
              className={`hover:text-[#363333] transition-colors whitespace-nowrap shrink-0 py-1 border-b-2 ${
                view === 'create'
                  ? 'text-[#9b4b54] border-[#9b4b54]'
                  : 'border-transparent'
              }`}
            >
              New Form
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Settings className="w-3.5 h-3.5 text-[#6e6767]" />
              Settings
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingForm(null);
                setView('create');
              }}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Form
            </button>
          </div>
        </div>
      </nav>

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

            {/* Compact Medium-Width 5-Card KPI Row (Yes, Maybe & No separated) */}
            <section className="max-w-4xl grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="bg-white border border-[#e7e0df] rounded-lg px-4 py-3 flex items-baseline justify-between gap-2 shadow-2xs">
                <div>
                  <p className="text-[11px] font-bold text-[#363333]">Total Forms</p>
                  <p className="text-[11px] text-[#9c9292] tabular-nums">
                    {activeFormCount} active
                  </p>
                </div>
                <p className="text-xl font-bold text-[#363333] tabular-nums">{forms.length}</p>
              </div>
              <div className="bg-white border border-[#e7e0df] rounded-lg px-4 py-3 flex items-baseline justify-between gap-2 shadow-2xs">
                <div>
                  <p className="text-[11px] font-bold text-[#363333]">Feedback</p>
                  <p className="text-[11px] text-[#9c9292] tabular-nums">
                    {feedbackSummary.totalItems} items
                  </p>
                </div>
                <p className="text-xl font-bold text-[#363333] tabular-nums">
                  {insightUserFilter === 'all' &&
                  insightTitleFilter === 'all' &&
                  insightStyleFilter === 'all' &&
                  insightDecisionFilter === 'all'
                    ? totalSubmissions
                    : feedbackSummary.matchedSubmissions}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  setInsightDecisionFilter((prev) => (prev === 'yes' ? 'all' : 'yes'))
                }
                className={`text-left bg-white border rounded-lg px-4 py-3 flex items-baseline justify-between gap-2 shadow-2xs transition-all ${
                  insightDecisionFilter === 'yes'
                    ? 'border-[#166534] ring-2 ring-[#86efac]/60 bg-[#f0fdf4]'
                    : 'border-[#e7e0df] hover:border-[#86efac]'
                }`}
              >
                <div>
                  <p className="text-[11px] font-bold text-[#166534]">Yes</p>
                  <p className="text-[11px] text-[#6e6767] tabular-nums">
                    {feedbackSummary.approvalRate}%
                  </p>
                </div>
                <p className="text-xl font-bold text-[#166534] tabular-nums">
                  {feedbackSummary.yesItems}
                </p>
              </button>
              <button
                type="button"
                onClick={() =>
                  setInsightDecisionFilter((prev) => (prev === 'maybe' ? 'all' : 'maybe'))
                }
                className={`text-left bg-white border rounded-lg px-4 py-3 flex items-baseline justify-between gap-2 shadow-2xs transition-all ${
                  insightDecisionFilter === 'maybe'
                    ? 'border-[#b45309] ring-2 ring-[#fcd34d]/60 bg-[#fffbeb]'
                    : 'border-[#e7e0df] hover:border-[#fcd34d]'
                }`}
              >
                <div>
                  <p className="text-[11px] font-bold text-[#92400e]">Maybe</p>
                  <p className="text-[11px] text-[#6e6767] tabular-nums">
                    {feedbackSummary.maybeRate}%
                  </p>
                </div>
                <p className="text-xl font-bold text-[#92400e] tabular-nums">
                  {feedbackSummary.maybeItems}
                </p>
              </button>
              <button
                type="button"
                onClick={() =>
                  setInsightDecisionFilter((prev) => (prev === 'no' ? 'all' : 'no'))
                }
                className={`text-left bg-white border rounded-lg px-4 py-3 flex items-baseline justify-between gap-2 shadow-2xs transition-all ${
                  insightDecisionFilter === 'no'
                    ? 'border-[#912018] ring-2 ring-[#fca5a5]/60 bg-[#fef3f2]'
                    : 'border-[#e7e0df] hover:border-[#fca5a5]'
                }`}
              >
                <div>
                  <p className="text-[11px] font-bold text-[#912018]">No</p>
                  <p className="text-[11px] text-[#6e6767] tabular-nums">
                    {feedbackSummary.noRate}%
                  </p>
                </div>
                <p className="text-xl font-bold text-[#912018] tabular-nums">
                  {feedbackSummary.noItems}
                </p>
              </button>
            </section>

            {/* Full Insights Dashboard: Filterable by User, Title, Style & Donut Color */}
            <DashboardInsights
              entries={allSubmissions}
              userOptions={userOptions}
              titleOptions={titleOptions}
              styleOptions={styleOptions}
              selectedUser={insightUserFilter}
              selectedTitle={insightTitleFilter}
              selectedStyle={insightStyleFilter}
              selectedDecision={insightDecisionFilter}
              onUserChange={setInsightUserFilter}
              onTitleChange={(nextTitle) => {
                setInsightTitleFilter(nextTitle);
                setInsightStyleFilter('all');
              }}
              onStyleChange={setInsightStyleFilter}
              onDecisionChange={setInsightDecisionFilter}
              onDeleteSubmission={(entry) => setPendingDeleteSubmission(entry)}
              onOpenForm={(formId) => {
                setSelectedFormId(formId);
                setView('detail');
              }}
            />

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
                      ? 'Create your first Product Selection Form'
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
                        <tr className="border-b-2 border-[#d8cfce] bg-[#f4efef] text-xs font-bold text-[#363333]">
                          <th className="py-3.5 px-5 font-bold">Product / Style Title</th>
                          <th className="py-3.5 px-4 font-bold">Style Number</th>
                          <th className="py-3.5 px-4 text-right font-bold">Specs</th>
                          <th className="py-3.5 px-4 text-right font-bold">Submissions</th>
                          <th className="py-3.5 px-4 font-bold">Status</th>
                          <th className="py-3.5 px-5 text-right font-bold">Actions</th>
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
                              <td className="py-3.5 px-4 align-middle">
                                <button
                                  type="button"
                                  onClick={() => setStylesModalForm(f)}
                                  title="Click to view all style numbers"
                                  className="inline-flex items-center justify-center min-w-[34px] h-7 px-2.5 rounded-md bg-[#fcf4f5] border border-[#e8c6ca] hover:bg-[#efa4a9]/35 font-mono text-xs font-bold text-[#9b4b54] tabular-nums transition-colors"
                                >
                                  {allStyles.length || f.specItems.length}
                                </button>
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums text-[#5b5555] align-middle">
                                {f.specItems.length}
                              </td>
                              <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-[#363333] align-top">
                                {submissionCounts[f.id] ?? 0}
                              </td>
                              <td className="py-3.5 px-4 whitespace-nowrap align-top">
                                <button
                                  type="button"
                                  disabled={togglingStatusId === f.id}
                                  onClick={() => handleToggleFormStatus(f)}
                                  title={
                                    f.status === 'active'
                                      ? 'Click to mark as Closed'
                                      : 'Click to reopen as Active'
                                  }
                                  className={`inline-flex items-center px-2.5 py-0.5 rounded border text-xs font-semibold transition-colors disabled:opacity-60 ${
                                    f.status === 'active'
                                      ? 'bg-[#f0fdf4] text-[#166534] border-[#bbf7d0] hover:bg-[#dcfce7]'
                                      : 'bg-[#fef3f2] text-[#912018] border-[#fecaca] hover:bg-[#fee4e2]'
                                  }`}
                                >
                                  {togglingStatusId === f.id
                                    ? 'Updating...'
                                    : f.status === 'active'
                                      ? 'Active'
                                      : 'Closed'}
                                </button>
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
        forms={forms}
        focusFormId={view === 'detail' ? selectedFormId : null}
        onClose={() => setSettingsOpen(false)}
      />

      <ConfirmModal
        open={pendingDeleteForm !== null}
        title="Delete this form?"
        description={
          pendingDeleteForm
            ? `This will permanently delete "${getFormDisplayTitle(pendingDeleteForm)}", its photos, and ${submissionCounts[pendingDeleteForm.id] ?? 0} submission(s). This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Form"
        destructive
        busy={deletingForm}
        onConfirm={handleConfirmDeleteForm}
        onCancel={() => setPendingDeleteForm(null)}
      />

      <ConfirmModal
        open={pendingDeleteSubmission !== null}
        title="Delete this feedback?"
        description={
          pendingDeleteSubmission
            ? `This will permanently delete the feedback submitted by "${pendingDeleteSubmission.submission.customerName}" for "${getFormDisplayTitle(pendingDeleteSubmission.form)}". This cannot be undone.`
            : ''
        }
        confirmLabel="Delete Feedback"
        destructive
        busy={deletingSubmission}
        onConfirm={handleConfirmDeleteSubmission}
        onCancel={() => setPendingDeleteSubmission(null)}
      />

      {/* Style Numbers Detail Modal */}
      {stylesModalForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#363333]/45 p-4"
          onClick={() => setStylesModalForm(null)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="styles-modal-title"
        >
          <div
            className="w-full max-w-lg max-h-[82vh] flex flex-col bg-white border border-[#e7e0df] rounded-xl shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-[#e7e0df] bg-[#faf8f7] flex items-center justify-between gap-3">
              <div>
                <h3
                  id="styles-modal-title"
                  className="text-lg font-bold text-[#363333]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {getFormDisplayTitle(stylesModalForm)} — Style Numbers ({stylesModalForm.specItems.length})
                </h3>
                <p className="text-xs text-[#6e6767]">All styles included in this form</p>
              </div>
              <button
                type="button"
                onClick={() => setStylesModalForm(null)}
                aria-label="Close style numbers"
                className="p-1.5 text-[#6e6767] hover:text-[#363333] hover:bg-[#efe9e8] rounded-md"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {stylesModalForm.specItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="flex items-start gap-2.5 px-3 py-2.5 bg-[#faf8f7] border border-[#e7e0df] rounded-lg"
                  >
                    <span className="text-[11px] font-mono font-semibold text-[#8e8484] mt-0.5 tabular-nums w-5 shrink-0">
                      {idx + 1}.
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-mono font-bold text-[#363333] break-words">
                        {item.title}
                      </p>
                      {item.description && (
                        <p className="text-[11px] text-[#6e6767] truncate mt-0.5">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
