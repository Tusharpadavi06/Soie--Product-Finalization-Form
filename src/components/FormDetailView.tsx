import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Lock,
  Mail,
  Trash2,
} from 'lucide-react';
import { ConfirmModal } from './ConfirmModal';
import {
  deleteProductForm,
  deleteSubmission,
  getFormAssetsByIds,
  listFormSubmissions,
  updateFormSpreadsheetId,
  updateFormStatus,
} from '../lib/firestoreService';
import { parseFriendlyError } from '../lib/firebase';
import { downloadSubmissionPdf, downloadSubmissionsCsv } from '../lib/pdfExport';
import {
  DEFAULT_GOOGLE_SHEET_ID,
  formatOverallStatus,
  formatTimestamp,
  type FormSubmission,
  type ProductForm,
} from '../types/models';

interface FormDetailViewProps {
  form: ProductForm;
  ownerId: string;
  onBack: () => void;
  onFormUpdated: (form: ProductForm) => void;
  onFormDeleted: (formId: string) => void;
  onOpenCustomerPreview: (formId: string) => void;
}

export function FormDetailView({
  form,
  ownerId,
  onBack,
  onFormUpdated,
  onFormDeleted,
  onOpenCustomerPreview,
}: FormDetailViewProps) {
  const [submissions, setSubmissions] = useState<FormSubmission[]>([]);
  const [assets, setAssets] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [sheetInput, setSheetInput] = useState(form.spreadsheetId || DEFAULT_GOOGLE_SHEET_ID);
  const [savingSheet, setSavingSheet] = useState(false);
  const [sheetSavedMsg, setSheetSavedMsg] = useState<string | null>(null);
  const [expandedSubId, setExpandedSubId] = useState<string | null>(null);
  const [confirmDeleteForm, setConfirmDeleteForm] = useState(false);
  const [pendingDeleteSub, setPendingDeleteSub] = useState<FormSubmission | null>(null);
  const [busyAction, setBusyAction] = useState(false);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);

  const shareUrl = `${window.location.origin}${window.location.pathname}?form=${form.id}`;

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const assetIds = [
          ...form.specItems.map((i) => i.assetId).filter(Boolean),
          form.referenceAssetId,
        ].filter(Boolean);
        const [subsData, assetData] = await Promise.all([
          listFormSubmissions(form.id, ownerId),
          getFormAssetsByIds(form.id, assetIds),
        ]);
        if (!active) return;
        setSubmissions(subsData);
        setAssets(assetData);
        if (subsData.length > 0) setExpandedSubId(subsData[0].id);
      } catch (err) {
        if (!active) return;
        setError(parseFriendlyError(err));
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [form.id, ownerId, form.specItems, form.referenceAssetId]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Could not copy automatically. Select and copy the link manually.');
    }
  };

  const handleToggleStatus = async () => {
    const nextStatus = form.status === 'active' ? 'closed' : 'active';
    setBusyAction(true);
    setError(null);
    try {
      await updateFormStatus(form.id, nextStatus);
      onFormUpdated({ ...form, status: nextStatus });
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveSheetId = async () => {
    setSavingSheet(true);
    setSheetSavedMsg(null);
    setError(null);
    try {
      await updateFormSpreadsheetId(form.id, sheetInput);
      const cleaned = sheetInput.trim();
      onFormUpdated({ ...form, spreadsheetId: cleaned });
      setSheetSavedMsg('Google Sheet ID saved.');
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setSavingSheet(false);
    }
  };

  const handleDeleteForm = async () => {
    setBusyAction(true);
    try {
      await deleteProductForm(form);
      setConfirmDeleteForm(false);
      onFormDeleted(form.id);
    } catch (err) {
      setError(parseFriendlyError(err));
      setBusyAction(false);
    }
  };

  const handleDeleteSubmission = async () => {
    if (!pendingDeleteSub) return;
    setBusyAction(true);
    try {
      await deleteSubmission(form.id, pendingDeleteSub.id);
      setSubmissions((prev) => prev.filter((s) => s.id !== pendingDeleteSub.id));
      setPendingDeleteSub(null);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setBusyAction(false);
    }
  };

  const handlePdf = async (sub: FormSubmission) => {
    setDownloadingPdfId(sub.id);
    setError(null);
    try {
      await downloadSubmissionPdf(form, sub, assets);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const emailHref = `mailto:?subject=${encodeURIComponent(
    `SOIE Product Finalisation Form — PO ${form.poNumber}`,
  )}&body=${encodeURIComponent(
    `Please review the garment specifications for "${form.title}" (PO: ${form.poNumber}), leave your feedback and digital signature using this read-only link:\n\n${shareUrl}\n\nNote: Once submitted, feedback will be locked and available as a PDF download.`,
  )}`;

  const effectiveSheetId = form.spreadsheetId || DEFAULT_GOOGLE_SHEET_ID;

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4 border-b border-[#e7e0df] pb-5">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6e6767] hover:text-[#363333] mb-2 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            All forms
          </button>
          <h2
            className="text-3xl font-semibold text-[#363333] tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {form.title}
          </h2>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6e6767]">
            <span className="font-mono text-[#363333]">
              {form.styleCode ? `Style ${form.styleCode}` : `Ref ${form.poNumber}`}
            </span>
            {form.season && (
              <>
                <span aria-hidden="true">·</span>
                <span>{form.season}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className={form.status === 'active' ? 'text-[#166534] font-medium' : 'text-[#912018] font-medium'}>
              {form.status === 'active' ? 'Link active' : 'Link closed'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => onOpenCustomerPreview(form.id)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-4 h-4" />
            Open Customer View
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={handleToggleStatus}
            className="px-3.5 py-2 text-sm font-medium text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
          >
            {form.status === 'active' ? 'Close Link' : 'Reopen Link'}
          </button>
          <button
            type="button"
            onClick={() => setConfirmDeleteForm(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium text-[#912018] bg-white border border-[#fecdca] hover:bg-[#fef3f2] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <Trash2 className="w-4 h-4" />
            Delete
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md" role="alert">
          {error}
        </div>
      )}

      {/* Shareable Link Panel */}
      <section className="bg-[#fcf4f5] border border-[#ecc9cd] rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-semibold text-[#363333]">
              Shareable Customer Link (Read-Only Specs)
            </h3>
            <p className="mt-1 text-xs text-[#5b5555]">
              Send this link to your customer. They can only review photos, enter feedback and
              digital signature, submit once to lock it, and download a PDF.
            </p>
            <div className="mt-3 flex items-center gap-2 bg-white border border-[#e3c2c5] rounded-md px-3 py-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                onFocus={(e) => e.target.select()}
                className="flex-1 min-w-0 bg-transparent text-xs font-mono text-[#363333] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Link Copied' : 'Copy Link'}
            </button>
            <a
              href={emailHref}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Mail className="w-4 h-4" />
              Email Link
            </a>
          </div>
        </div>
      </section>

      {/* Google Sheet Linkage */}
      <section className="bg-white border border-[#e7e0df] rounded-lg p-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="flex-1 max-w-2xl">
            <div className="flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#166534]" />
              <h3 className="text-sm font-semibold text-[#363333]">Linked Google Sheet</h3>
            </div>
            <p className="mt-1 text-xs text-[#6e6767]">
              Target spreadsheet ID saved for this form. Direct one-click Google Sheets sync unlocks
              once Google Sheets access is confirmed on your account.
            </p>
            <div className="mt-3 flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={sheetInput}
                onChange={(e) => {
                  setSheetInput(e.target.value);
                  setSheetSavedMsg(null);
                }}
                placeholder="Paste Google Sheet ID or URL"
                className="flex-1 h-10 px-3 bg-white border border-[#d8cfce] rounded-md text-xs font-mono text-[#363333] focus:outline-none focus:border-[#9b4b54]"
              />
              <button
                type="button"
                disabled={savingSheet}
                onClick={handleSaveSheetId}
                className="px-4 py-2 h-10 text-xs font-semibold text-[#363333] bg-[#f4efef] hover:bg-[#eae3e3] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {savingSheet ? 'Saving...' : 'Save Sheet ID'}
              </button>
            </div>
            {sheetSavedMsg && <p className="mt-1.5 text-xs text-[#166534]">{sheetSavedMsg}</p>}
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <a
              href={`https://docs.google.com/spreadsheets/d/${effectiveSheetId}/edit`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Open Sheet
            </a>
            <button
              type="button"
              disabled={submissions.length === 0}
              onClick={() => downloadSubmissionsCsv(form, submissions)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </div>
      </section>

      {/* Locked Submissions */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-[#363333]">
            Submitted & Locked Feedback ({submissions.length})
          </h3>
        </div>

        {loading ? (
          <div className="bg-white border border-[#e7e0df] rounded-lg p-6 space-y-3">
            <div className="h-5 w-1/3 bg-[#f2ecec] rounded animate-pulse" />
            <div className="h-4 w-1/2 bg-[#f2ecec] rounded animate-pulse" />
          </div>
        ) : submissions.length === 0 ? (
          <div className="bg-white border border-[#e7e0df] rounded-lg p-8 text-center">
            <p className="text-sm font-medium text-[#363333]">No submissions yet</p>
            <p className="mt-1 text-sm text-[#6e6767]">
              Copy the shareable link above and send it to your customer to collect signed feedback.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {submissions.map((sub) => {
              const isOpen = expandedSubId === sub.id;
              return (
                <div
                  key={sub.id}
                  className="bg-white border border-[#e7e0df] rounded-lg overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setExpandedSubId(isOpen ? null : sub.id)}
                    className="w-full px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-left hover:bg-[#fcfafa] transition-colors"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[#363333]">
                          {sub.customerName}
                        </span>
                        <span aria-hidden="true" className="text-[#c9bebe]">·</span>
                        <span className="text-xs text-[#6e6767]">{sub.customerEmail}</span>
                      </div>
                      <div className="mt-1 flex items-center gap-2 text-xs text-[#6e6767] flex-wrap">
                        <span
                          className={`font-medium ${
                            sub.overallStatus === 'approved'
                              ? 'text-[#166534]'
                              : sub.overallStatus === 'changes_required'
                                ? 'text-[#912018]'
                                : 'text-[#92400e]'
                          }`}
                        >
                          {formatOverallStatus(sub.overallStatus)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {sub.tentativeColorCount} tentative colour(s)
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{formatTimestamp(sub.submittedAt, sub.submittedAtIso)}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 shrink-0">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6e6767]">
                        <Lock className="w-3.5 h-3.5" />
                        Locked
                      </span>
                      <span className="text-xs font-semibold text-[#9b4b54]">
                        {isOpen ? 'Hide' : 'View'}
                      </span>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="px-5 pb-5 pt-4 border-t border-[#e7e0df] space-y-5 bg-[#faf8f7]/60">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="text-xs text-[#6e6767]">
                          Signed as <span className="font-semibold text-[#363333]">{sub.signedName}</span>
                          {sub.colorwayNotes && (
                            <>
                              <span aria-hidden="true" className="mx-2">·</span>
                              <span>Colorway note: {sub.colorwayNotes}</span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={downloadingPdfId === sub.id}
                            onClick={() => handlePdf(sub)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors disabled:opacity-60 whitespace-nowrap shrink-0"
                          >
                            <Download className="w-3.5 h-3.5" />
                            {downloadingPdfId === sub.id ? 'Preparing PDF...' : 'Download PDF'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteSub(sub)}
                            className="px-3 py-2 text-xs font-medium text-[#912018] hover:underline whitespace-nowrap shrink-0"
                          >
                            Remove
                          </button>
                        </div>
                      </div>

                      {sub.generalComment && (
                        <div className="text-sm text-[#363333]">
                          <span className="text-xs font-semibold text-[#6e6767] block mb-0.5">
                            General Comment
                          </span>
                          {sub.generalComment}
                        </div>
                      )}

                      <div className="overflow-x-auto border border-[#e7e0df] rounded-md bg-white">
                        <table className="w-full text-sm text-left">
                          <thead>
                            <tr className="border-b border-[#e7e0df] bg-[#faf8f7] text-xs font-semibold text-[#6e6767]">
                              <th className="py-2.5 px-4">Style No.</th>
                              <th className="py-2.5 px-3">Approved</th>
                              <th className="py-2.5 px-3">Justification</th>
                              <th className="py-2.5 px-3">Colors</th>
                              <th className="py-2.5 px-4">Remark</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#efe9e8]">
                            {sub.itemFeedback.map((fb) => {
                              const isYes = fb.decision === 'yes' || fb.decision === 'like';
                              const list = Array.isArray(fb.colors) ? [...fb.colors] : [];
                              if (fb.otherColor) list.push(`Other: ${fb.otherColor}`);
                              return (
                                <tr key={fb.specId}>
                                  <td className="py-3 px-4 font-mono font-semibold text-[#363333] whitespace-nowrap">
                                    {fb.styleNo || fb.specTitle}
                                  </td>
                                  <td className="py-3 px-3 whitespace-nowrap">
                                    <span
                                      className={`text-xs font-bold ${
                                        isYes ? 'text-[#166534]' : 'text-[#912018]'
                                      }`}
                                    >
                                      {isYes ? 'Yes' : 'No'}
                                    </span>
                                  </td>
                                  <td className="py-3 px-3 text-[#5b5555]">
                                    {fb.justification || fb.reason || '—'}
                                  </td>
                                  <td className="py-3 px-3 text-xs text-[#5b5555]">
                                    {isYes
                                      ? `${fb.colorCount ?? 0}${list.length > 0 ? ` — ${list.join(', ')}` : ''}`
                                      : '—'}
                                  </td>
                                  <td className="py-3 px-4 text-[#5b5555]">
                                    {fb.remark || fb.comment || '—'}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div>
                        <span className="block text-xs font-semibold text-[#6e6767] mb-2">
                          Digital Signature
                        </span>
                        {sub.signatureType === 'drawn' && sub.signatureDataUrl ? (
                          <div className="inline-block bg-white border border-[#e7e0df] rounded-md p-2">
                            <img
                              src={sub.signatureDataUrl}
                              alt={`Signature of ${sub.signedName}`}
                              className="h-16 w-auto object-contain"
                            />
                          </div>
                        ) : (
                          <p
                            className="inline-block px-4 py-2 bg-white border border-[#e7e0df] rounded-md text-2xl italic text-[#363333]"
                            style={{ fontFamily: 'var(--font-display)' }}
                          >
                            {sub.signedName}
                          </p>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Read-Only Spec Gallery Preview */}
      <section className="space-y-4">
        <h3 className="text-base font-semibold text-[#363333]">
          Specification Items in This Form ({form.specItems.length})
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {form.specItems.map((item, idx) => (
            <div
              key={item.id}
              className="bg-white border border-[#e7e0df] rounded-lg overflow-hidden flex flex-col"
            >
              <div className="aspect-[4/3] bg-[#faf8f7] flex items-center justify-center border-b border-[#e7e0df]">
                {item.assetId && assets[item.assetId] ? (
                  <img
                    src={assets[item.assetId]}
                    alt={item.title}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="text-xs text-[#8e8484]">No photo uploaded</span>
                )}
              </div>
              <div className="p-4 space-y-1.5 flex-1">
                <p className="text-xs text-[#6e6767]">
                  Item {idx + 1} · {item.category || 'Spec'}
                </p>
                <p className="text-sm font-semibold text-[#363333]">{item.title}</p>
                {item.description && (
                  <p className="text-xs text-[#5b5555] leading-relaxed">{item.description}</p>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      <ConfirmModal
        open={confirmDeleteForm}
        title="Delete this product finalisation form?"
        description={`This will permanently delete "${form.title}" (PO ${form.poNumber}), its uploaded garment photos, and ${submissions.length} locked submission(s).`}
        confirmLabel="Delete Form"
        destructive
        busy={busyAction}
        onConfirm={handleDeleteForm}
        onCancel={() => setConfirmDeleteForm(false)}
      />

      <ConfirmModal
        open={pendingDeleteSub !== null}
        title="Remove this submission?"
        description={`Remove the record submitted by ${pendingDeleteSub?.customerName || 'this reviewer'}? This cannot be undone.`}
        confirmLabel="Remove Submission"
        destructive
        busy={busyAction}
        onConfirm={handleDeleteSubmission}
        onCancel={() => setPendingDeleteSub(null)}
      />
    </div>
  );
}
