import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Lock,
  ThumbsDown,
  ThumbsUp,
  X,
  ZoomIn,
} from 'lucide-react';
import { ConfirmModal } from './ConfirmModal';
import { SignaturePad } from './SignaturePad';
import { SoieHeaderBanner } from './SoieHeaderBanner';
import {
  getFormAssetsByIds,
  getProductFormById,
  getSavedCustomerReceipt,
  submitCustomerFeedback,
} from '../lib/firestoreService';
import { parseFriendlyError } from '../lib/firebase';
import { downloadSubmissionPdf } from '../lib/pdfExport';
import {
  EMAIL_PATTERN,
  FEEDBACK_REASONS,
  formatOverallStatus,
  formatTimestamp,
  SCHEMA_LIMITS,
  type FormSubmission,
  type OverallDecision,
  type ProductForm,
  type SignatureType,
  type SpecDecision,
} from '../types/models';

interface CustomerFormViewProps {
  formId: string;
  onBackToStudio?: () => void;
}

interface DraftItemAnswer {
  decision: SpecDecision;
  reason: string;
  comment: string;
}

export function CustomerFormView({ formId, onBackToStudio }: CustomerFormViewProps) {
  const [form, setForm] = useState<ProductForm | null>(null);
  const [assets, setAssets] = useState<Record<string, string>>({});
  const [lockedReceipt, setLockedReceipt] = useState<FormSubmission | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Customer input state
  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [tentativeColorCount, setTentativeColorCount] = useState('2');
  const [colorwayNotes, setColorwayNotes] = useState('');
  const [overallStatus, setOverallStatus] = useState<OverallDecision>('approved');
  const [generalComment, setGeneralComment] = useState('');
  const [answers, setAnswers] = useState<Record<string, DraftItemAnswer>>({});
  const [signatureType, setSignatureType] = useState<SignatureType>('drawn');
  const [signatureDataUrl, setSignatureDataUrl] = useState('');
  const [signedName, setSignedName] = useState('');

  const [zoomedImage, setZoomedImage] = useState<{ src: string; title: string } | null>(null);
  const [confirmLockOpen, setConfirmLockOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const fetchedForm = await getProductFormById(formId);
        if (!active) return;
        if (!fetchedForm) {
          setForm(null);
          setLoading(false);
          return;
        }
        setForm(fetchedForm);

        const initialAnswers: Record<string, DraftItemAnswer> = {};
        fetchedForm.specItems.forEach((item) => {
          initialAnswers[item.id] = {
            decision: 'like',
            reason: 'Approved as shown',
            comment: '',
          };
        });
        setAnswers(initialAnswers);

        const existingReceipt = getSavedCustomerReceipt(fetchedForm.id);
        if (existingReceipt) {
          setLockedReceipt(existingReceipt);
        }

        const assetIds = [
          ...fetchedForm.specItems.map((i) => i.assetId).filter(Boolean),
          fetchedForm.referenceAssetId,
        ].filter(Boolean);
        if (assetIds.length > 0) {
          const loadedAssets = await getFormAssetsByIds(fetchedForm.id, assetIds);
          if (active) setAssets(loadedAssets);
        }
      } catch (err) {
        if (active) setError(parseFriendlyError(err));
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, [formId]);

  const updateAnswer = (specId: string, patch: Partial<DraftItemAnswer>) => {
    setAnswers((prev) => ({
      ...prev,
      [specId]: { ...prev[specId], ...patch },
    }));
  };

  const validateBeforeLock = (): string | null => {
    if (!form) return 'Form not loaded.';
    if (!customerName.trim()) return 'Please enter your full name.';
    if (!EMAIL_PATTERN.test(customerEmail.trim())) return 'Please enter a valid email address.';

    const parsedColors = Number(tentativeColorCount);
    if (!Number.isInteger(parsedColors) || parsedColors < 1 || parsedColors > SCHEMA_LIMITS.maxColorCount) {
      return `Please enter how many colours you would like to launch (1 to ${SCHEMA_LIMITS.maxColorCount}).`;
    }

    for (const item of form.specItems) {
      const ans = answers[item.id];
      if (!ans) return `Please review "${item.title}".`;
      if (ans.decision === 'dislike' && !ans.reason.trim()) {
        return `Please specify a reason for disliking "${item.title}".`;
      }
      if (ans.decision === 'dislike' && !ans.comment.trim()) {
        return `Please leave a comment explaining the requested change for "${item.title}".`;
      }
    }

    const finalSignedName = signedName.trim() || customerName.trim();
    if (!finalSignedName) return 'Please enter your full name for sign-off.';
    if (signatureType === 'drawn' && !signatureDataUrl) {
      return 'Please draw your signature in the pad or switch to typed signature.';
    }
    return null;
  };

  const handleOpenLockConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateBeforeLock();
    if (validationError) {
      setError(validationError);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setError(null);
    if (!signedName.trim()) setSignedName(customerName.trim());
    setConfirmLockOpen(true);
  };

  const handleFinalSubmit = async () => {
    if (!form) return;
    setSubmitting(true);
    setError(null);
    try {
      const receipt = await submitCustomerFeedback({
        formId: form.id,
        formOwnerId: form.ownerId,
        customerName,
        customerEmail,
        tentativeColorCount: Number(tentativeColorCount),
        colorwayNotes,
        overallStatus,
        generalComment,
        itemFeedback: form.specItems.map((item) => ({
          specId: item.id,
          specTitle: item.title,
          decision: answers[item.id]?.decision ?? 'like',
          reason: answers[item.id]?.reason ?? '',
          comment: answers[item.id]?.comment ?? '',
        })),
        signatureDataUrl: signatureType === 'drawn' ? signatureDataUrl : '',
        signatureType,
        signedName: signedName.trim() || customerName.trim(),
      });
      setLockedReceipt(receipt);
      setConfirmLockOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      setError(parseFriendlyError(err));
      setConfirmLockOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!form || !lockedReceipt) return;
    setDownloadingPdf(true);
    setError(null);
    try {
      await downloadSubmissionPdf(form, lockedReceipt, assets);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#faf8f7]">
        <SoieHeaderBanner subtitle="Loading product specifications..." />
        <div className="max-w-4xl mx-auto px-6 py-12 space-y-4">
          <div className="h-24 bg-white border border-[#e7e0df] rounded-lg animate-pulse" />
          <div className="h-64 bg-white border border-[#e7e0df] rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="min-h-screen bg-[#faf8f7]">
        <SoieHeaderBanner subtitle="Form unavailable" />
        <main className="max-w-xl mx-auto px-6 py-16 text-center">
          <h2 className="text-2xl font-semibold text-[#363333]" style={{ fontFamily: 'var(--font-display)' }}>
            Product finalisation link not found
          </h2>
          <p className="mt-2 text-sm text-[#6e6767]">
            This link may be incorrect or the form may have been removed by the sender.
          </p>
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="mt-6 px-5 py-2.5 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors"
            >
              Return to Studio
            </button>
          )}
        </main>
      </div>
    );
  }

  // Locked confirmation receipt (cannot edit photos or feedback!)
  if (lockedReceipt) {
    return (
      <div className="min-h-screen bg-[#faf8f7] flex flex-col">
        <SoieHeaderBanner
          subtitle={`PO ${form.poNumber}${form.styleCode ? ` · ${form.styleCode}` : ''}`}
          compact
        />
        <main className="flex-1 max-w-4xl w-full mx-auto px-5 sm:px-6 py-10 space-y-8">
          <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#166534]">
                <CheckCircle2 className="w-5 h-5" />
                Feedback submitted & permanently locked
              </div>
              <h2
                className="text-3xl font-semibold text-[#363333] tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {form.title}
              </h2>
              <p className="text-sm text-[#5b5555]">
                Thank you, {lockedReceipt.customerName}. Your response and digital signature were
                recorded on {formatTimestamp(lockedReceipt.submittedAt, lockedReceipt.submittedAtIso)}.
                Photos and feedback cannot be edited after finalisation.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 shrink-0">
              <button
                type="button"
                disabled={downloadingPdf}
                onClick={handleDownloadPdf}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors disabled:opacity-60 whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                {downloadingPdf ? 'Generating PDF...' : 'Download as PDF'}
              </button>
              {onBackToStudio && (
                <button
                  type="button"
                  onClick={onBackToStudio}
                  className="text-xs font-medium text-[#6e6767] hover:text-[#363333] text-center"
                >
                  Back to creator studio
                </button>
              )}
            </div>
          </section>

          {error && (
            <div className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md">
              {error}
            </div>
          )}

          {/* Summary Strip */}
          <section className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-[#e7e0df] border border-[#e7e0df] rounded-lg overflow-hidden">
            <div className="bg-white p-4">
              <p className="text-xs text-[#6e6767]">PO Number</p>
              <p className="mt-1 text-sm font-mono font-medium text-[#363333]">{form.poNumber}</p>
            </div>
            <div className="bg-white p-4">
              <p className="text-xs text-[#6e6767]">Overall Status</p>
              <p className="mt-1 text-sm font-semibold text-[#363333]">
                {formatOverallStatus(lockedReceipt.overallStatus)}
              </p>
            </div>
            <div className="bg-white p-4">
              <p className="text-xs text-[#6e6767]">Tentative Colours</p>
              <p className="mt-1 text-sm font-semibold text-[#363333] tabular-nums">
                {lockedReceipt.tentativeColorCount}
              </p>
            </div>
            <div className="bg-white p-4">
              <p className="text-xs text-[#6e6767]">Record Status</p>
              <p className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-[#363333]">
                <Lock className="w-3.5 h-3.5 text-[#6e6767]" />
                Locked
              </p>
            </div>
          </section>

          {/* Locked Spec Feedback */}
          <section className="space-y-4">
            {form.specItems.map((item, idx) => {
              const fb = lockedReceipt.itemFeedback.find((f) => f.specId === item.id);
              const imgSrc = item.assetId ? assets[item.assetId] : undefined;
              return (
                <div
                  key={item.id}
                  className="bg-white border border-[#e7e0df] rounded-lg p-5 grid grid-cols-1 md:grid-cols-12 gap-5"
                >
                  <div className="md:col-span-4 aspect-[4/3] bg-[#faf8f7] border border-[#e7e0df] rounded-md overflow-hidden flex items-center justify-center">
                    {imgSrc ? (
                      <img src={imgSrc} alt={item.title} className="w-full h-full object-contain select-none" />
                    ) : (
                      <span className="text-xs text-[#8e8484]">No photo</span>
                    )}
                  </div>
                  <div className="md:col-span-8 space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-[#6e6767]">
                          Item {idx + 1} · {item.category || 'Spec'}
                        </p>
                        <h3 className="text-base font-semibold text-[#363333]">{item.title}</h3>
                      </div>
                      <span
                        className={`text-xs font-semibold shrink-0 ${
                          fb?.decision === 'dislike' ? 'text-[#912018]' : 'text-[#166534]'
                        }`}
                      >
                        {fb?.decision === 'dislike' ? 'Dislike / Changes Requested' : 'Like / Approved'}
                      </span>
                    </div>
                    {item.description && (
                      <p className="text-sm text-[#5b5555]">{item.description}</p>
                    )}
                    <div className="pt-2 border-t border-[#efe9e8] text-sm space-y-1">
                      <p className="text-[#363333]">
                        <span className="font-semibold text-[#6e6767]">Reason: </span>
                        {fb?.reason || '—'}
                      </p>
                      <p className="text-[#363333]">
                        <span className="font-semibold text-[#6e6767]">Comment: </span>
                        {fb?.comment || '—'}
                      </p>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Locked Signature */}
          <section className="bg-white border border-[#e7e0df] rounded-lg p-6 space-y-3">
            <h3 className="text-sm font-semibold text-[#363333]">Digital Sign-Off</h3>
            {lockedReceipt.signatureType === 'drawn' && lockedReceipt.signatureDataUrl ? (
              <div className="inline-block border border-[#e7e0df] rounded-md p-2 bg-[#faf8f7]">
                <img
                  src={lockedReceipt.signatureDataUrl}
                  alt={`Signature of ${lockedReceipt.signedName}`}
                  className="h-20 w-auto object-contain"
                />
              </div>
            ) : (
              <p
                className="text-3xl italic text-[#363333]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {lockedReceipt.signedName}
              </p>
            )}
            <p className="text-xs text-[#6e6767]">
              Signed by {lockedReceipt.signedName} · {lockedReceipt.customerEmail} · Locked ID{' '}
              <span className="font-mono">{lockedReceipt.id}</span>
            </p>
          </section>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#faf8f7] flex flex-col">
      <main className="flex-1 max-w-3xl w-full mx-auto px-5 sm:px-6 py-8 sm:py-10 space-y-5">
        {onBackToStudio && (
          <div>
            <button
              type="button"
              onClick={onBackToStudio}
              className="text-xs font-medium text-[#6e6767] hover:text-[#363333] underline underline-offset-4"
            >
              Preview mode — return to Forms
            </button>
          </div>
        )}

        {/* Full SOIE Header Image Banner (#efa4a9) */}
        <div className="w-full rounded-lg overflow-hidden border border-[#e39399] bg-[#efa4a9] shadow-xs px-8 py-10 sm:py-12 flex items-center justify-center">
          <img
            src="/assets/aistudio/Soie_Logo_b0c116bc.png"
            alt="SOIE SWA"
            referrerPolicy="no-referrer"
            className="h-20 sm:h-28 w-auto object-contain block mx-auto select-none"
            draggable={false}
          />
        </div>

        {/* Read-Only Google-Form Header Card */}
        <section className="bg-white border border-[#e7e0df] rounded-lg overflow-hidden shadow-xs">
          <div className="h-2.5 w-full bg-[#efa4a9]" />
          <div className="p-6 sm:p-8 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div>
                <h2
                  className="text-3xl font-semibold text-[#363333] tracking-tight text-balance"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {form.title}
                </h2>
                {form.styleCode && (
                  <p className="mt-1.5 text-sm font-mono text-[#5b5555]">
                    Style Number: <span className="font-medium text-[#363333]">{form.styleCode}</span>
                  </p>
                )}
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6e6767] shrink-0">
                <Lock className="w-3.5 h-3.5" />
                Read-only specs
              </span>
            </div>

            {form.fabricSummary && (
              <p className="pt-3 border-t border-[#efe9e8] text-sm text-[#4e4848]">
                <span className="font-semibold text-[#363333]">Fabric & Specs: </span>
                {form.fabricSummary}
              </p>
            )}
            {form.launchNotes && (
              <p className="text-sm text-[#4e4848]">
                <span className="font-semibold text-[#363333]">Instructions: </span>
                {form.launchNotes}
              </p>
            )}
          </div>
        </section>

        {form.status === 'closed' ? (
          <section className="bg-white border border-[#e7e0df] rounded-lg p-8 text-center">
            <Lock className="w-6 h-6 text-[#6e6767] mx-auto" />
            <h3 className="mt-3 text-lg font-semibold text-[#363333]">
              This form is closed for new submissions
            </h3>
            <p className="mt-1 text-sm text-[#6e6767]">
              Please contact {form.ownerName} if you need this finalisation link reopened.
            </p>
          </section>
        ) : (
          <form onSubmit={handleOpenLockConfirm} className="space-y-8">
            {error && (
              <div
                className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md"
                role="alert"
              >
                {error}
              </div>
            )}

            {/* 01. Reviewer Details */}
            <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 space-y-5">
              <h3 className="text-base font-semibold text-[#363333]">01. Your Basic Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-medium text-[#363333] mb-1.5" htmlFor="cust-name">
                    Full Name <span className="text-[#9b4b54]">*</span>
                  </label>
                  <input
                    id="cust-name"
                    type="text"
                    required
                    maxLength={SCHEMA_LIMITS.customerNameMax}
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full h-11 px-3.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54] focus:ring-2 focus:ring-[#efa4a9]/40"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-[#363333] mb-1.5" htmlFor="cust-email">
                    Email Address <span className="text-[#9b4b54]">*</span>
                  </label>
                  <input
                    id="cust-email"
                    type="email"
                    required
                    maxLength={SCHEMA_LIMITS.customerEmailMax}
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full h-11 px-3.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54] focus:ring-2 focus:ring-[#efa4a9]/40"
                  />
                </div>
              </div>
            </section>

            {/* 02. Spec Item Review */}
            <section className="space-y-5">
              <div>
                <h3 className="text-base font-semibold text-[#363333]">
                  02. Specification Review ({form.specItems.length} item{form.specItems.length > 1 ? 's' : ''})
                </h3>
                <p className="mt-0.5 text-sm text-[#6e6767]">
                  Select Like or Dislike for each garment photo, specify the reason, and add your comments.
                </p>
              </div>

              {form.specItems.map((item, idx) => {
                const ans = answers[item.id] ?? { decision: 'like' as SpecDecision, reason: '', comment: '' };
                const imgSrc = item.assetId ? assets[item.assetId] : undefined;
                return (
                  <article
                    key={item.id}
                    className="bg-white border border-[#e7e0df] rounded-lg p-5 sm:p-6 grid grid-cols-1 md:grid-cols-12 gap-6 items-start"
                  >
                    <div className="md:col-span-5">
                      <div className="relative bg-[#faf8f7] border border-[#e7e0df] rounded-md overflow-hidden aspect-[4/3] flex items-center justify-center">
                        {imgSrc ? (
                          <>
                            <img
                              src={imgSrc}
                              alt={item.title}
                              draggable={false}
                              className="w-full h-full object-contain select-none"
                            />
                            <button
                              type="button"
                              onClick={() => setZoomedImage({ src: imgSrc, title: item.title })}
                              aria-label={`Zoom ${item.title}`}
                              className="absolute bottom-2 right-2 inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#363333] bg-white/95 border border-[#d8cfce] rounded shadow-xs hover:bg-white transition-colors"
                            >
                              <ZoomIn className="w-3.5 h-3.5" />
                              Zoom
                            </button>
                          </>
                        ) : (
                          <span className="text-xs text-[#8e8484]">No photo attached</span>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-7 space-y-4">
                      <div>
                        <p className="text-xs text-[#6e6767]">
                          Item {idx + 1} · {item.category || 'Specification'}
                        </p>
                        <h4 className="text-lg font-semibold text-[#363333] mt-0.5">
                          {item.title}
                        </h4>
                        {item.description && (
                          <p className="mt-1 text-sm text-[#5b5555] leading-relaxed">
                            {item.description}
                          </p>
                        )}
                        {item.question && (
                          <p className="mt-2 text-sm font-medium text-[#363333]">
                            {item.question}
                          </p>
                        )}
                      </div>

                      {/* Like / Dislike Toggle */}
                      <div className="flex items-center gap-3 flex-wrap">
                        <button
                          type="button"
                          onClick={() =>
                            updateAnswer(item.id, {
                              decision: 'like',
                              reason: ans.decision === 'dislike' ? 'Approved as shown' : ans.reason,
                            })
                          }
                          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                            ans.decision === 'like'
                              ? 'bg-[#ecfdf3] border-[#6ce9a6] text-[#065f46]'
                              : 'bg-white border-[#d8cfce] text-[#5b5555] hover:bg-[#faf8f7]'
                          }`}
                        >
                          <ThumbsUp className="w-4 h-4" />
                          Like / Approve
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateAnswer(item.id, {
                              decision: 'dislike',
                              reason: ans.reason === 'Approved as shown' ? 'Fit / Silhouette' : ans.reason,
                            })
                          }
                          className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                            ans.decision === 'dislike'
                              ? 'bg-[#fef3f2] border-[#fda29b] text-[#912018]'
                              : 'bg-white border-[#d8cfce] text-[#5b5555] hover:bg-[#faf8f7]'
                          }`}
                        >
                          <ThumbsDown className="w-4 h-4" />
                          Dislike / Request Change
                        </button>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[#363333] mb-1">
                          Reason {ans.decision === 'dislike' && <span className="text-[#9b4b54]">*</span>}
                        </label>
                        <select
                          value={ans.reason}
                          onChange={(e) => updateAnswer(item.id, { reason: e.target.value })}
                          className="w-full h-10 px-3 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54]"
                        >
                          <option value="">Select reason...</option>
                          {FEEDBACK_REASONS.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-sm font-medium text-[#363333] mb-1">
                          Comment {ans.decision === 'dislike' && <span className="text-[#9b4b54]">*</span>}
                        </label>
                        <textarea
                          rows={2}
                          maxLength={SCHEMA_LIMITS.itemCommentMax}
                          value={ans.comment}
                          onChange={(e) => updateAnswer(item.id, { comment: e.target.value })}
                          placeholder={
                            ans.decision === 'dislike'
                              ? 'Specify what you would like changed...'
                              : 'Optional comment or note about this item...'
                          }
                          className="w-full px-3 py-2 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54]"
                        />
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>

            {/* 03. Tentative Color Count & Overall Decision */}
            <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 space-y-5">
              <h3 className="text-base font-semibold text-[#363333]">
                03. Launch Colour Count & Overall Status
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label className="block text-sm font-medium text-[#363333] mb-1.5" htmlFor="color-count">
                    How many colours would you like to launch? (Tentative number){' '}
                    <span className="text-[#9b4b54]">*</span>
                  </label>
                  <input
                    id="color-count"
                    type="number"
                    min={1}
                    max={SCHEMA_LIMITS.maxColorCount}
                    required
                    value={tentativeColorCount}
                    onChange={(e) => setTentativeColorCount(e.target.value)}
                    className="w-full h-11 px-3.5 bg-white border border-[#d8cfce] rounded-md text-sm font-mono tabular-nums text-[#363333] focus:outline-none focus:border-[#9b4b54] focus:ring-2 focus:ring-[#efa4a9]/40"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-[#363333] mb-1.5" htmlFor="overall-status">
                    Overall Approval Status <span className="text-[#9b4b54]">*</span>
                  </label>
                  <select
                    id="overall-status"
                    value={overallStatus}
                    onChange={(e) => setOverallStatus(e.target.value as OverallDecision)}
                    className="w-full h-11 px-3.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54] focus:ring-2 focus:ring-[#efa4a9]/40"
                  >
                    <option value="approved">Approved for Manufacturing</option>
                    <option value="approved_with_comments">Approved with Comments</option>
                    <option value="changes_required">Changes Required</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-[#363333] mb-1.5" htmlFor="colorway-notes">
                    Preferred Colour Names / Notes
                  </label>
                  <input
                    id="colorway-notes"
                    type="text"
                    maxLength={SCHEMA_LIMITS.colorwayNotesMax}
                    value={colorwayNotes}
                    onChange={(e) => setColorwayNotes(e.target.value)}
                    placeholder="e.g. Dusty Rose, Ivory, Sage Green"
                    className="w-full h-11 px-3.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-sm font-medium text-[#363333] mb-1.5" htmlFor="general-comment">
                    Overall Feedback / Manufacturing Notes
                  </label>
                  <textarea
                    id="general-comment"
                    rows={3}
                    maxLength={SCHEMA_LIMITS.generalCommentMax}
                    value={generalComment}
                    onChange={(e) => setGeneralComment(e.target.value)}
                    placeholder="Any final notes regarding sizing, packaging, delivery schedule, or bulk production..."
                    className="w-full px-3.5 py-2.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54]"
                  />
                </div>
              </div>
            </section>

            {/* 04. Digital Signature */}
            <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 space-y-5">
              <div>
                <h3 className="text-base font-semibold text-[#363333]">
                  04. Digital Signature & Final Lock
                </h3>
                <p className="mt-0.5 text-sm text-[#6e6767]">
                  Once submitted, your answers and signature are locked permanently and cannot be
                  changed. You will immediately receive a Download as PDF button.
                </p>
              </div>

              <SignaturePad
                signatureType={signatureType}
                onSignatureTypeChange={setSignatureType}
                signedName={signedName}
                onSignedNameChange={setSignedName}
                onSignatureDataChange={setSignatureDataUrl}
              />

              <div className="pt-4 border-t border-[#efe9e8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <p className="text-xs text-[#6e6767] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 shrink-0" />
                  Submission locks automatically after confirmation.
                </p>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-6 py-3 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors disabled:opacity-60 whitespace-nowrap"
                >
                  Submit & Lock Feedback
                </button>
              </div>
            </section>
          </form>
        )}
      </main>

      {/* Photo Zoom Lightbox */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setZoomedImage(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-white rounded-lg overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#e7e0df]">
              <span className="text-sm font-semibold text-[#363333]">{zoomedImage.title}</span>
              <button
                type="button"
                onClick={() => setZoomedImage(null)}
                aria-label="Close zoom preview"
                className="p-1 text-[#6e6767] hover:text-[#363333]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 bg-[#faf8f7] flex items-center justify-center">
              <img
                src={zoomedImage.src}
                alt={zoomedImage.title}
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={confirmLockOpen}
        title="Lock and submit your feedback?"
        description="Once submitted, your specification comments, reasons, tentative colour count, and digital signature will be permanently locked and cannot be edited. You will be able to download a PDF copy immediately."
        confirmLabel="Confirm & Lock Submission"
        busy={submitting}
        onConfirm={handleFinalSubmit}
        onCancel={() => setConfirmLockOpen(false)}
      />
    </div>
  );
}
