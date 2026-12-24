import { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, FileSpreadsheet, Link2, Mail, X } from 'lucide-react';
import { saveUserPreference } from '../lib/firestoreService';
import { parseFriendlyError } from '../lib/firebase';
import {
  DEFAULT_GOOGLE_SHEET_ID,
  extractSpreadsheetId,
  formatFormDisplayTitle,
  type ProductForm,
} from '../types/models';

interface SettingsModalProps {
  open: boolean;
  ownerId: string;
  defaultSpreadsheetId: string;
  forms: ProductForm[];
  focusFormId?: string | null;
  onDefaultSheetSaved: (sheetId: string) => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  ownerId,
  defaultSpreadsheetId,
  forms,
  focusFormId,
  onDefaultSheetSaved,
  onClose,
}: SettingsModalProps) {
  const [sheetInput, setSheetInput] = useState(defaultSpreadsheetId || DEFAULT_GOOGLE_SHEET_ID);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedDashboard, setCopiedDashboard] = useState(false);

  useEffect(() => {
    if (open) {
      setSheetInput(defaultSpreadsheetId || DEFAULT_GOOGLE_SHEET_ID);
      setSavedMsg(null);
      setError(null);
    }
  }, [open, defaultSpreadsheetId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSaveSheet = async () => {
    setSaving(true);
    setSavedMsg(null);
    setError(null);
    try {
      const cleaned = extractSpreadsheetId(sheetInput) || DEFAULT_GOOGLE_SHEET_ID;
      await saveUserPreference(ownerId, cleaned, '');
      setSheetInput(cleaned);
      onDefaultSheetSaved(cleaned);
      setSavedMsg('Google Sheet ID saved.');
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setSaving(false);
    }
  };

  const dashboardUrl = `${window.location.origin}${window.location.pathname}`;
  const dashboardEmailHref = `mailto:?subject=${encodeURIComponent(
    'SOIE Product Selection Form — Main Dashboard',
  )}&body=${encodeURIComponent(
    `Hi,\n\nHere is the link to the SOIE Product Selection Form main dashboard where you can view feedback summary, style-wise approvals, color counts, and manage forms:\n\n${dashboardUrl}\n\nNote: For external buyers/customers, please share the individual read-only customer form link instead.`,
  )}`;

  const handleCopyDashboard = async () => {
    try {
      await navigator.clipboard.writeText(dashboardUrl);
      setCopiedDashboard(true);
      setTimeout(() => setCopiedDashboard(false), 2000);
    } catch {
      setError('Could not copy automatically. Select and copy the link manually.');
    }
  };

  const getShareUrl = (formId: string) =>
    `${dashboardUrl}?form=${formId}`;

  const handleCopy = async (formId: string) => {
    try {
      await navigator.clipboard.writeText(getShareUrl(formId));
      setCopiedId(formId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Could not copy automatically. Select and copy the link manually.');
    }
  };

  const effectiveSheetId = extractSpreadsheetId(sheetInput) || DEFAULT_GOOGLE_SHEET_ID;

  // Show focused form first if opened while viewing a form
  const orderedForms = focusFormId
    ? [
        ...forms.filter((f) => f.id === focusFormId),
        ...forms.filter((f) => f.id !== focusFormId),
      ]
    : forms;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#363333]/45 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] flex flex-col bg-white border border-[#e7e0df] rounded-xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#e7e0df] bg-[#faf8f7] flex items-center justify-between gap-4">
          <div>
            <h2
              id="settings-modal-title"
              className="text-xl font-bold text-[#363333]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Settings &amp; Share Links
            </h2>
            <p className="text-xs text-[#6e6767] mt-0.5">
              Manage your linked Google Sheet and copy customer links for any form.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="p-2 text-[#6e6767] hover:text-[#363333] hover:bg-[#efe9e8] rounded-md transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 overflow-y-auto">
          {error && (
            <div
              className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md"
              role="alert"
            >
              {error}
            </div>
          )}

          {/* Main Dashboard Link (Internal Team) */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#9b4b54]" />
              <h3 className="text-sm font-bold text-[#363333]">Main Dashboard Link (Team)</h3>
            </div>
            <p className="text-xs text-[#6e6767]">
              Share with internal team members to view insights and manage forms. Do not send this
              link to external buyers — use the customer form links below for them.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={dashboardUrl}
                onFocus={(e) => e.target.select()}
                className="flex-1 h-10 px-3 bg-[#faf8f7] border border-[#e3d9d8] rounded-md text-xs font-mono text-[#363333] focus:outline-none"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyDashboard}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors whitespace-nowrap"
                >
                  {copiedDashboard ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedDashboard ? 'Copied' : 'Copy Link'}
                </button>
                <a
                  href={dashboardEmailHref}
                  className="inline-flex items-center gap-1.5 h-10 px-3.5 text-xs font-medium text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5" />
                  Email
                </a>
              </div>
            </div>
          </section>

          <hr className="border-[#efe9e8]" />

          {/* Linked Google Sheet */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#166534]" />
                <h3 className="text-sm font-bold text-[#363333]">Linked Google Sheet</h3>
              </div>
              <a
                href={`https://docs.google.com/spreadsheets/d/${effectiveSheetId}/edit`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#9b4b54] hover:text-[#833d45]"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Open Sheet
              </a>
            </div>
            <p className="text-xs text-[#6e6767]">
              Target spreadsheet ID saved for your forms. Use CSV export or connect your Apps Script
              Web App URL to append rows automatically.
            </p>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={sheetInput}
                onChange={(e) => {
                  setSheetInput(e.target.value);
                  setSavedMsg(null);
                }}
                placeholder="Paste Google Sheet ID or URL"
                className="flex-1 h-10 px-3 bg-white border border-[#d8cfce] rounded-md text-xs font-mono text-[#363333] focus:outline-none focus:border-[#9b4b54]"
              />
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveSheet}
                className="px-4 h-10 text-xs font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {saving ? 'Saving...' : 'Save Sheet ID'}
              </button>
            </div>
            {savedMsg && <p className="text-xs font-medium text-[#166534]">{savedMsg}</p>}
          </section>

          <hr className="border-[#efe9e8]" />

          {/* Shareable Customer Links */}
          <section className="space-y-3">
            <div className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-[#9b4b54]" />
              <h3 className="text-sm font-bold text-[#363333]">
                Shareable Customer Links (Read-Only Specs)
              </h3>
            </div>
            <p className="text-xs text-[#6e6767]">
              External reviewers only see product photos, questions, and digital signature—never
              settings, links, or analytics charts.
            </p>

            {orderedForms.length === 0 ? (
              <div className="px-4 py-6 text-center text-sm text-[#6e6767] bg-[#faf8f7] border border-[#e7e0df] rounded-lg">
                No forms created yet. Create a form to generate a shareable customer link.
              </div>
            ) : (
              <div className="space-y-3">
                {orderedForms.map((f) => {
                  const shareUrl = getShareUrl(f.id);
                  const isFocused = f.id === focusFormId;
                  const displayTitle = formatFormDisplayTitle(f);
                  const emailHref = `mailto:?subject=${encodeURIComponent(
                    `SOIE Product Finalisation Form — ${displayTitle}`,
                  )}&body=${encodeURIComponent(
                    `Please review the garment specifications for "${displayTitle}", submit your launch approval feedback and digital signature using this read-only link:\n\n${shareUrl}\n\nNote: Once submitted, your feedback will be locked and available as a PDF download.`,
                  )}`;
                  return (
                    <div
                      key={f.id}
                      className={`p-4 rounded-lg border space-y-2.5 ${
                        isFocused
                          ? 'bg-[#fcf4f5] border-[#ecc9cd]'
                          : 'bg-[#faf8f7] border-[#e7e0df]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-[#363333] truncate">{displayTitle}</p>
                          <p className="text-[11px] text-[#6e6767] font-mono">
                            {f.specItems.length} item(s) ·{' '}
                            <span
                              className={
                                f.status === 'active'
                                  ? 'text-[#166534] font-semibold'
                                  : 'text-[#912018] font-semibold'
                              }
                            >
                              {f.status === 'active' ? 'Active' : 'Closed'}
                            </span>
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleCopy(f.id)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors whitespace-nowrap"
                          >
                            {copiedId === f.id ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            {copiedId === f.id ? 'Copied' : 'Copy Link'}
                          </button>
                          <a
                            href={emailHref}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap"
                          >
                            <Mail className="w-3.5 h-3.5" />
                            Email
                          </a>
                        </div>
                      </div>
                      <input
                        type="text"
                        readOnly
                        value={shareUrl}
                        onFocus={(e) => e.target.select()}
                        className="w-full px-3 py-1.5 bg-white border border-[#e3d9d8] rounded text-xs font-mono text-[#363333] focus:outline-none"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
