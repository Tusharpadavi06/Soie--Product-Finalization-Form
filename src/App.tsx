import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  Copy,
  ExternalLink,
  FileSpreadsheet,
  LogOut,
  Plus,
  Search,
} from 'lucide-react';
import { CustomerFormView } from './components/CustomerFormView';
import { FormBuilderView } from './components/FormBuilderView';
import { FormDetailView } from './components/FormDetailView';
import { SignedOutLanding } from './components/SignedOutLanding';
import { SoieHeaderBanner } from './components/SoieHeaderBanner';
import {
  parseFriendlyError,
  signInWithGoogle,
  signOutUser,
  subscribeToAuth,
  testConnection,
} from './lib/firebase';
import {
  getUserPreference,
  listOwnerForms,
  listFormSubmissions,
  saveUserPreference,
} from './lib/firestoreService';
import {
  DEFAULT_GOOGLE_SHEET_ID,
  formatTimestamp,
  type ProductForm,
} from './types/models';

type StudioView = 'dashboard' | 'create' | 'detail';
type StatusFilter = 'all' | 'active' | 'closed';

export default function App() {
  const initialFormParam = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('form');
  }, []);

  const [customerFormId, setCustomerFormId] = useState<string | null>(initialFormParam);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const [view, setView] = useState<StudioView>('dashboard');
  const [forms, setForms] = useState<ProductForm[]>([]);
  const [submissionCounts, setSubmissionCounts] = useState<Record<string, number>>({});
  const [selectedFormId, setSelectedFormId] = useState<string | null>(null);
  const [loadingForms, setLoadingForms] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [defaultSheetId, setDefaultSheetId] = useState(DEFAULT_GOOGLE_SHEET_ID);
  const [editingSheetId, setEditingSheetId] = useState(DEFAULT_GOOGLE_SHEET_ID);
  const [savingDefaultSheet, setSavingDefaultSheet] = useState(false);
  const [defaultSheetMsg, setDefaultSheetMsg] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    testConnection();
    const unsub = subscribeToAuth((currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user || customerFormId) return;
    let active = true;
    const loadWorkspace = async () => {
      setLoadingForms(true);
      setError(null);
      try {
        const [ownedForms, prefs] = await Promise.all([
          listOwnerForms(user.uid),
          getUserPreference(user.uid),
        ]);
        if (!active) return;
        setForms(ownedForms);
        const sheetId = prefs.defaultSpreadsheetId || DEFAULT_GOOGLE_SHEET_ID;
        setDefaultSheetId(sheetId);
        setEditingSheetId(sheetId);

        const counts: Record<string, number> = {};
        await Promise.all(
          ownedForms.slice(0, 20).map(async (f) => {
            try {
              const subs = await listFormSubmissions(f.id, user.uid);
              counts[f.id] = subs.length;
            } catch {
              counts[f.id] = 0;
            }
          }),
        );
        if (active) setSubmissionCounts(counts);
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
  }, [authReady, user, customerFormId]);

  const handleSignIn = async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthNotice(parseFriendlyError(err));
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOutUser();
    setForms([]);
    setSelectedFormId(null);
    setView('dashboard');
  };

  const handleSaveDefaultSheet = async () => {
    if (!user) return;
    setSavingDefaultSheet(true);
    setDefaultSheetMsg(null);
    setError(null);
    try {
      await saveUserPreference(user.uid, editingSheetId, '');
      const clean = editingSheetId.trim() || DEFAULT_GOOGLE_SHEET_ID;
      setDefaultSheetId(clean);
      setDefaultSheetMsg('Default Google Sheet ID saved.');
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setSavingDefaultSheet(false);
    }
  };

  const handleCopyShareLink = async (formId: string) => {
    const url = `${window.location.origin}${window.location.pathname}?form=${formId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(formId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Could not copy automatically. Open the form to copy the share link.');
    }
  };

  const openCustomerPreview = (formId: string) => {
    window.history.pushState({}, '', `${window.location.pathname}?form=${formId}`);
    setCustomerFormId(formId);
  };

  const exitCustomerPreview = () => {
    window.history.pushState({}, '', window.location.pathname);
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
        f.season.toLowerCase().includes(q)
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

  const selectedForm = useMemo(
    () => forms.find((f) => f.id === selectedFormId) ?? null,
    [forms, selectedFormId],
  );

  // Public customer link route (no sign-in required!)
  if (customerFormId) {
    return (
      <CustomerFormView
        formId={customerFormId}
        onBackToStudio={user ? exitCustomerPreview : undefined}
      />
    );
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#faf8f7] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-[#efa4a9] border-t-[#9b4b54] animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <SignedOutLanding
        onSignIn={handleSignIn}
        isSigningIn={isSigningIn}
        notice={authNotice}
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
            className="text-xl font-semibold tracking-wider text-[#363333] whitespace-nowrap shrink-0"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            SOIE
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
              onClick={() => setView('create')}
              className={`hover:text-[#363333] transition-colors whitespace-nowrap shrink-0 ${
                view === 'create' ? 'text-[#363333]' : ''
              }`}
            >
              New Form
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="inline-flex items-center gap-1.5 hover:text-[#363333] transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </nav>

          <button
            type="button"
            onClick={() => setView('create')}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Create Form
          </button>
        </div>
      </header>

      {/* #efa4a9 Brand Header Banner */}
      <SoieHeaderBanner
        compact
        subtitle={`Signed in as ${user.displayName || user.email || 'Creator'}`}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 sm:py-10">
        {view === 'create' ? (
          <FormBuilderView
            ownerId={user.uid}
            ownerName={user.displayName || user.email || 'SOIE Team'}
            defaultSpreadsheetId={defaultSheetId}
            onCreated={(created) => {
              setForms((prev) => [created, ...prev]);
              setSubmissionCounts((prev) => ({ ...prev, [created.id]: 0 }));
              setSelectedFormId(created.id);
              setView('detail');
            }}
            onCancel={() => setView('dashboard')}
          />
        ) : view === 'detail' && selectedForm ? (
          <FormDetailView
            form={selectedForm}
            ownerId={user.uid}
            onBack={() => {
              setSelectedFormId(null);
              setView('dashboard');
            }}
            onFormUpdated={(updated) => {
              setForms((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
            }}
            onFormDeleted={(deletedId) => {
              setForms((prev) => prev.filter((f) => f.id !== deletedId));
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

            {/* KPI Summary Row */}
            <section className="grid grid-cols-1 sm:grid-cols-3 gap-px bg-[#e7e0df] border border-[#e7e0df] rounded-lg overflow-hidden">
              <div className="bg-white px-6 py-5">
                <p className="text-xs font-medium text-[#6e6767]">Total Forms</p>
                <p className="mt-1.5 text-3xl font-semibold text-[#363333] tabular-nums">
                  {forms.length}
                </p>
              </div>
              <div className="bg-white px-6 py-5">
                <p className="text-xs font-medium text-[#6e6767]">Active Share Links</p>
                <p className="mt-1.5 text-3xl font-semibold text-[#363333] tabular-nums">
                  {activeFormCount}
                </p>
              </div>
              <div className="bg-white px-6 py-5">
                <p className="text-xs font-medium text-[#6e6767]">Locked Submissions</p>
                <p className="mt-1.5 text-3xl font-semibold text-[#363333] tabular-nums">
                  {totalSubmissions}
                </p>
              </div>
            </section>

            {/* Default Google Sheet Configuration */}
            <section className="bg-white border border-[#e7e0df] rounded-lg p-5 sm:p-6">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
                <div className="flex-1 max-w-2xl">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-[#166534]" />
                    <h2 className="text-sm font-semibold text-[#363333]">
                      Default Google Sheet for Feedback
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-[#6e6767]">
                    New forms automatically link to this Sheet ID. Once you confirm Google Sheets
                    permission, direct row saving will activate alongside CSV export.
                  </p>
                  <div className="mt-3 flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="text"
                      value={editingSheetId}
                      onChange={(e) => {
                        setEditingSheetId(e.target.value);
                        setDefaultSheetMsg(null);
                      }}
                      placeholder="Paste Sheet ID or URL"
                      className="flex-1 h-10 px-3 bg-white border border-[#d8cfce] rounded-md text-xs font-mono text-[#363333] focus:outline-none focus:border-[#9b4b54]"
                    />
                    <button
                      type="button"
                      disabled={savingDefaultSheet}
                      onClick={handleSaveDefaultSheet}
                      className="px-4 h-10 text-xs font-semibold text-[#363333] bg-[#f4efef] hover:bg-[#eae3e3] rounded-md transition-colors whitespace-nowrap shrink-0"
                    >
                      {savingDefaultSheet ? 'Saving...' : 'Save Default Sheet'}
                    </button>
                  </div>
                  {defaultSheetMsg && (
                    <p className="mt-1.5 text-xs text-[#166534]">{defaultSheetMsg}</p>
                  )}
                </div>

                <a
                  href={`https://docs.google.com/spreadsheets/d/${defaultSheetId}/edit`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Linked Sheet
                </a>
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
                    placeholder="Search by PO number, style code, or title..."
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
                      ? 'Upload garment photos and PO details to generate a read-only shareable link for customer sign-off and PDF download.'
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
                        {filteredForms.map((f) => (
                          <tr key={f.id} className="hover:bg-[#fcfafa] transition-colors">
                            <td className="py-3.5 px-5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedFormId(f.id);
                                  setView('detail');
                                }}
                                className="font-semibold text-[#363333] hover:text-[#9b4b54] text-left transition-colors"
                              >
                                {f.title}
                              </button>
                              <div className="text-xs text-[#6e6767] mt-0.5">
                                {formatTimestamp(f.createdAt)}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-mono text-xs text-[#363333] whitespace-nowrap">
                              {f.styleCode || f.poNumber || '—'}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums text-[#5b5555]">
                              {f.specItems.length}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular-nums font-semibold text-[#363333]">
                              {submissionCounts[f.id] ?? 0}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span
                                className={`text-xs font-semibold ${
                                  f.status === 'active' ? 'text-[#166534]' : 'text-[#912018]'
                                }`}
                              >
                                {f.status === 'active' ? 'Active' : 'Closed'}
                              </span>
                            </td>
                            <td className="py-3.5 px-5 text-right whitespace-nowrap">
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
                                    setSelectedFormId(f.id);
                                    setView('detail');
                                  }}
                                  className="text-xs font-medium text-[#5b5555] hover:text-[#363333]"
                                >
                                  Manage
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
