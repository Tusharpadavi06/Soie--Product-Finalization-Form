import { useEffect, useState } from 'react';
import { Check, Copy, Link2, Mail, X } from 'lucide-react';
import { formatFormDisplayTitle, type ProductForm } from '../types/models';

interface SettingsModalProps {
  open: boolean;
  forms: ProductForm[];
  focusFormId?: string | null;
  onClose: () => void;
}

export function SettingsModal({
  open,
  forms,
  focusFormId,
  onClose,
}: SettingsModalProps) {
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const getShareUrl = (formId: string) =>
    `${window.location.origin}${window.location.pathname}?form=${formId}`;

  const handleCopy = async (formId: string) => {
    try {
      await navigator.clipboard.writeText(getShareUrl(formId));
      setCopiedId(formId);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      setError('Could not copy automatically. Select and copy the link manually.');
    }
  };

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
              Share Customer Links
            </h2>
            <p className="text-xs text-[#6e6767] mt-0.5">
              Copy or email read-only customer review links for any form.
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

        <div className="p-6 space-y-5 overflow-y-auto">
          {error && (
            <div
              className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md"
              role="alert"
            >
              {error}
            </div>
          )}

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
                    `SOIE Product Selection Form — ${displayTitle}`,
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
