import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  Lock,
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
  COLOR_OPTIONS,
  EMAIL_PATTERN,
  formatTimestamp,
  SCHEMA_LIMITS,
  type FormSubmission,
  type OverallDecision,
  type ProductForm,
  type SignatureType,
} from '../types/models';

interface CustomerFormViewProps {
  formId: string;
  onBackToStudio?: () => void;
}

interface DraftLaunchAnswer {
  decision: 'yes' | 'no' | '';
  justification: string;
  colorCount: string;
  colors: string[];
  otherChecked: boolean;
  otherColor: string;
  remark: string;
}

function emptyAnswer(): DraftLaunchAnswer {
  return {
    decision: '',
    justification: '',
    colorCount: '',
    colors: [],
    otherChecked: false,
    otherColor: '',
    remark: '',
  };
}

export function CustomerFormView({ formId, onBackToStudio }: CustomerFormViewProps) {
  const [form, setForm] = useState<ProductForm | null>(null);
  const [assets, setAssets] = useState<Record<string, string>>({});
  const [lockedReceipt, setLockedReceipt] = useState<FormSubmission | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Page index: 0 = Name & Email, 1..N = Product items, N+1 = Summary & Digital Sign-Off
  const [pageIndex, setPageIndex] = useState(0);

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [answers, setAnswers] = useState<Record<string, DraftLaunchAnswer>>({});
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

        const initial: Record<string, DraftLaunchAnswer> = {};
        fetchedForm.specItems.forEach((item) => {
          initial[item.id] = emptyAnswer();
        });
        setAnswers(initial);

        const existingReceipt = getSavedCustomerReceipt(fetchedForm.id);
        if (existingReceipt) setLockedReceipt(existingReceipt);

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

  const updateAnswer = (specId: string, patch: Partial<DraftLaunchAnswer>) => {
    setAnswers((prev) => ({
      ...prev,
      [specId]: { ...(prev[specId] ?? emptyAnswer()), ...patch },
    }));
  };

  const toggleColor = (specId: string, color: string) => {
    const current = answers[specId]?.colors ?? [];
    const next = current.includes(color)
      ? current.filter((c) => c !== color)
      : [...current, color];
    updateAnswer(specId, { colors: next });
  };

  const validateCurrentPage = (): string | null => {
    if (!form) return 'Form not loaded.';
    if (pageIndex === 0) {
      if (!customerName.trim()) return 'Please enter your Full Name.';
      if (!EMAIL_PATTERN.test(customerEmail.trim())) return 'Please enter a valid Email Address.';
      return null;
    }

    if (pageIndex >= 1 && pageIndex <= form.specItems.length) {
      const item = form.specItems[pageIndex - 1];
      const ans = answers[item.id] ?? emptyAnswer();
      if (ans.decision !== 'yes' && ans.decision !== 'no') {
        return 'Please select Yes or No for launch approval.';
      }
      if (!ans.justification.trim()) {
        return ans.decision === 'yes'
          ? 'Please enter Justification (Why Yes?).'
          : 'Please enter Justification (Why No?).';
      }
      if (ans.decision === 'yes') {
        const count = Number(ans.colorCount);
        if (!Number.isInteger(count) || count < 1 || count > SCHEMA_LIMITS.maxColorCount) {
          return 'Please enter how many colors to launch initially (1 to 100).';
        }
        if (ans.colors.length === 0 && !ans.otherChecked) {
          return 'Please tick at least one Color Selection option.';
        }
        if (ans.otherChecked && !ans.otherColor.trim()) {
          return 'Please specify the Other color.';
        }
      }
      return null;
    }

    return null;
  };

  const handleNext = () => {
    const msg = validateCurrentPage();
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    if (form && pageIndex === form.specItems.length && !signedName.trim()) {
      setSignedName(customerName.trim());
    }
    setPageIndex((p) => p + 1);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBack = () => {
    setError(null);
    setPageIndex((p) => Math.max(0, p - 1));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenConfirm = () => {
    const finalName = signedName.trim() || customerName.trim();
    if (!finalName) {
      setError('Please enter your full name for sign-off.');
      return;
    }
    if (signatureType === 'drawn' && !signatureDataUrl) {
      setError('Please draw your signature or switch to typed signature.');
      return;
    }
    setError(null);
    setConfirmLockOpen(true);
  };

  const handleFinalSubmit = async () => {
    if (!form) return;
    setSubmitting(true);
    setError(null);
    try {
      const itemFeedback = form.specItems.map((item) => {
        const ans = answers[item.id] ?? emptyAnswer();
        const isYes = ans.decision === 'yes';
        const colorCount = isYes ? Number(ans.colorCount) || 1 : 0;
        return {
          specId: item.id,
          specTitle: item.title,
          styleNo: item.title,
          description: item.description,
          decision: isYes ? ('yes' as const) : ('no' as const),
          justification: ans.justification.trim(),
          colorCount,
          colors: isYes ? ans.colors : [],
          otherColor: isYes && ans.otherChecked ? ans.otherColor.trim() : '',
          remark: ans.remark.trim(),
          reason: ans.justification.trim().slice(0, SCHEMA_LIMITS.itemReasonMax),
          comment: ans.remark.trim(),
        };
      });

      const yesCount = itemFeedback.filter((i) => i.decision === 'yes').length;
      const overallStatus: OverallDecision =
        yesCount === itemFeedback.length
          ? 'approved'
          : yesCount === 0
            ? 'changes_required'
            : 'approved_with_comments';

      const maxColors = itemFeedback.reduce(
        (max, i) => (i.decision === 'yes' && (i.colorCount ?? 0) > max ? (i.colorCount ?? 0) : max),
        1,
      );

      const receipt = await submitCustomerFeedback({
        formId: form.id,
        formOwnerId: form.ownerId,
        customerName,
        customerEmail,
        tentativeColorCount: Math.max(1, Math.min(SCHEMA_LIMITS.maxColorCount, maxColors)),
        colorwayNotes: '',
        overallStatus,
        generalComment: '',
        itemFeedback,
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
        <SoieHeaderBanner compact subtitle="Loading form..." />
        <div className="max-w-3xl mx-auto px-6 py-12 space-y-4">
          <div className="h-32 bg-white border border-[#e7e0df] rounded-lg animate-pulse" />
          <div className="h-64 bg-white border border-[#e7e0df] rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="min-h-screen bg-[#faf8f7]">
        <SoieHeaderBanner compact subtitle="Form unavailable" />
        <main className="max-w-xl mx-auto px-6 py-16 text-center">
          <h2 className="text-2xl font-bold text-[#363333]" style={{ fontFamily: 'var(--font-display)' }}>
            Product finalisation link not found
          </h2>
          <p className="mt-2 text-sm text-[#6e6767]">
            This link may be incorrect or removed.
          </p>
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="mt-6 px-5 py-2.5 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md"
            >
              Return to Forms
            </button>
          )}
        </main>
      </div>
    );
  }

  // Locked confirmation receipt screen
  if (lockedReceipt) {
    return (
      <div className="min-h-screen bg-[#faf8f7] flex flex-col">
        <main className="flex-1 max-w-3xl w-full mx-auto px-5 sm:px-6 py-8 sm:py-10 space-y-5">
          <div className="w-full rounded-lg overflow-hidden border border-[#e39399] bg-[#efa4a9] shadow-xs px-8 py-8 flex items-center justify-center">
            <img
              src="/assets/aistudio/Soie_Logo_b0c116bc.png"
              alt="SOIE SWA"
              referrerPolicy="no-referrer"
              className="h-16 sm:h-20 w-auto object-contain block mx-auto select-none"
              draggable={false}
            />
          </div>

          <section className="bg-white border border-[#e7e0df] rounded-lg overflow-hidden shadow-xs">
            <div className="h-2.5 w-full bg-[#efa4a9]" />
            <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-sm font-semibold text-[#166534]">
                  <CheckCircle2 className="w-5 h-5" />
                  Submitted & permanently locked
                </div>
                <h2
                  className="text-2xl sm:text-3xl font-bold text-[#363333]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {form.title}
                </h2>
                <p className="text-sm text-[#5b5555]">
                  Thank you, {lockedReceipt.customerName}. Recorded on{' '}
                  {formatTimestamp(lockedReceipt.submittedAt, lockedReceipt.submittedAtIso)}.
                </p>
              </div>

              <div className="flex flex-col gap-2 shrink-0">
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md disabled:opacity-60 whitespace-nowrap"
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
                    Back to Forms
                  </button>
                )}
              </div>
            </div>
          </section>

          {error && (
            <div className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md">
              {error}
            </div>
          )}

          {form.specItems.map((item, idx) => {
            const fb = lockedReceipt.itemFeedback.find((f) => f.specId === item.id);
            const imgSrc = item.assetId ? assets[item.assetId] : undefined;
            const isYes = fb?.decision === 'yes' || fb?.decision === 'like';
            const colorList = Array.isArray(fb?.colors) ? [...fb.colors] : [];
            if (fb?.otherColor) colorList.push(`Other: ${fb.otherColor}`);
            return (
              <div
                key={item.id}
                className="bg-white border border-[#e7e0df] rounded-lg p-5 sm:p-6 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs text-[#6e6767]">Product {idx + 1}</p>
                    <h3 className="text-base font-bold text-[#363333]">
                      Style {item.title}
                    </h3>
                    {item.description && (
                      <p className="text-sm text-[#5b5555] mt-0.5">{item.description}</p>
                    )}
                  </div>
                  <span
                    className={`text-xs font-bold shrink-0 ${
                      isYes ? 'text-[#166534]' : 'text-[#912018]'
                    }`}
                  >
                    {isYes ? 'Yes — Launch' : 'No — Hold / Reject'}
                  </span>
                </div>

                {imgSrc && (
                  <div className="bg-[#faf8f7] border border-[#e7e0df] rounded-md p-2 max-w-xs">
                    <img src={imgSrc} alt={item.title} className="w-full max-h-48 object-contain" />
                  </div>
                )}

                <div className="pt-3 border-t border-[#efe9e8] text-sm space-y-1.5 text-[#363333]">
                  <p>
                    <span className="font-bold">Justification: </span>
                    {fb?.justification || fb?.reason || '—'}
                  </p>
                  {isYes && (
                    <>
                      <p>
                        <span className="font-bold">Colors to launch initially: </span>
                        {fb?.colorCount ?? '—'}
                      </p>
                      <p>
                        <span className="font-bold">Colors selected: </span>
                        {colorList.length > 0 ? colorList.join(', ') : '—'}
                      </p>
                    </>
                  )}
                  {(fb?.remark || fb?.comment) && (
                    <p>
                      <span className="font-bold">Remark: </span>
                      {fb.remark || fb.comment}
                    </p>
                  )}
                </div>
              </div>
            );
          })}

          <section className="bg-white border border-[#e7e0df] rounded-lg p-6 space-y-2">
            <h3 className="text-sm font-bold text-[#363333]">Digital Signature</h3>
            {lockedReceipt.signatureType === 'drawn' && lockedReceipt.signatureDataUrl ? (
              <div className="inline-block bg-[#faf8f7] border border-[#e7e0df] rounded-md p-2">
                <img src={lockedReceipt.signatureDataUrl} alt={lockedReceipt.signedName} className="h-16 w-auto" />
              </div>
            ) : (
              <p className="text-3xl italic text-[#363333]" style={{ fontFamily: 'var(--font-display)' }}>
                {lockedReceipt.signedName}
              </p>
            )}
            <p className="text-xs text-[#6e6767]">
              Signed by {lockedReceipt.signedName} · {lockedReceipt.customerEmail}
            </p>
          </section>
        </main>
      </div>
    );
  }

  const totalPages = form.specItems.length + 2; // Page 0 (Details) + N Items + Last Page (Sign-off)
  const isIntroPage = pageIndex === 0;
  const isSignOffPage = pageIndex === form.specItems.length + 1;
  const activeItem = !isIntroPage && !isSignOffPage ? form.specItems[pageIndex - 1] : null;
  const activeAns = activeItem ? (answers[activeItem.id] ?? emptyAnswer()) : null;
  const progressPercent = Math.round(((pageIndex + 1) / totalPages) * 100);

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

        {/* Seamless #efa4a9 SOIE Header Image Banner */}
        <div className="w-full rounded-lg overflow-hidden border border-[#e39399] bg-[#efa4a9] shadow-xs px-8 py-8 sm:py-10 flex items-center justify-center">
          <img
            src="/assets/aistudio/Soie_Logo_b0c116bc.png"
            alt="SOIE SWA"
            referrerPolicy="no-referrer"
            className="h-16 sm:h-24 w-auto object-contain block mx-auto select-none"
            draggable={false}
          />
        </div>

        {/* Form Title & Progress Bar */}
        <section className="bg-white border border-[#e7e0df] rounded-lg overflow-hidden shadow-xs">
          <div className="h-2.5 w-full bg-[#efa4a9]" />
          <div className="px-6 py-5 sm:px-8 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <h1
                className="text-2xl sm:text-3xl font-bold text-[#363333] tracking-tight"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {form.title}
              </h1>
              <span className="text-xs font-mono font-medium text-[#6e6767] tabular-nums shrink-0">
                Page {pageIndex + 1} / {totalPages}
              </span>
            </div>
            <div className="h-1.5 w-full bg-[#f2ecec] rounded overflow-hidden">
              <div
                className="h-full bg-[#9b4b54] transition-all duration-200"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </section>

        {form.status === 'closed' ? (
          <section className="bg-white border border-[#e7e0df] rounded-lg p-8 text-center">
            <Lock className="w-6 h-6 text-[#6e6767] mx-auto" />
            <h3 className="mt-3 text-lg font-bold text-[#363333]">
              This form is closed for new submissions
            </h3>
          </section>
        ) : (
          <>
            {error && (
              <div
                className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md"
                role="alert"
              >
                {error}
              </div>
            )}

            {/* PAGE 0: Reviewer Name & Email */}
            {isIntroPage && (
              <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 space-y-5 shadow-xs">
                <div>
                  <h2 className="text-base font-bold text-[#363333]">Your Details</h2>
                  <p className="mt-1 text-sm text-[#6e6767]">
                    {form.specItems.length} product{form.specItems.length > 1 ? 's' : ''} to review
                    (one per page).
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label htmlFor="cust-name" className="block text-sm font-bold text-[#363333] mb-1.5">
                      Name <span className="text-[#9b4b54]">*</span>
                    </label>
                    <input
                      id="cust-name"
                      type="text"
                      required
                      maxLength={SCHEMA_LIMITS.customerNameMax}
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Enter your full name"
                      className="w-full h-11 px-3.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54] focus:ring-2 focus:ring-[#efa4a9]/40"
                    />
                  </div>
                  <div>
                    <label htmlFor="cust-email" className="block text-sm font-bold text-[#363333] mb-1.5">
                      Email <span className="text-[#9b4b54]">*</span>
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
            )}

            {/* PAGES 1..N: Single Garment Photo / Item Review */}
            {activeItem && activeAns && (
              <div className="space-y-5">
                {/* Read-Only Product Card */}
                <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 space-y-4 shadow-xs">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs font-mono text-[#6e6767]">
                        Product {pageIndex} of {form.specItems.length}
                      </p>
                      <h2 className="text-xl font-bold text-[#363333] mt-0.5">
                        Style No.: {activeItem.title}
                      </h2>
                      {activeItem.description && (
                        <p className="mt-1.5 text-sm text-[#5b5555] leading-relaxed">
                          {activeItem.description}
                        </p>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs text-[#6e6767] shrink-0">
                      <Lock className="w-3.5 h-3.5" />
                      Read-only
                    </span>
                  </div>

                  {activeItem.assetId && assets[activeItem.assetId] && (
                    <div className="relative bg-[#faf8f7] border border-[#e7e0df] rounded-lg overflow-hidden flex items-center justify-center p-2">
                      <img
                        src={assets[activeItem.assetId]}
                        alt={activeItem.title}
                        draggable={false}
                        className="w-full max-h-[420px] object-contain select-none"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setZoomedImage({
                            src: assets[activeItem.assetId],
                            title: `Style ${activeItem.title}`,
                          })
                        }
                        className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#363333] bg-white/95 border border-[#d8cfce] rounded shadow-xs hover:bg-white"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        Zoom
                      </button>
                    </div>
                  )}
                </section>

                {/* Question 1: Launch Approval */}
                <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 space-y-5 shadow-xs">
                  <div>
                    <h3 className="text-base font-bold text-[#363333]">
                      1) Do you approve this product for launch?{' '}
                      <span className="text-[#9b4b54]">*</span>
                    </h3>
                    <p className="mt-0.5 text-xs text-[#6e6767]">
                      Tick one and fill in the matching justification.
                    </p>
                  </div>

                  <div className="space-y-3">
                    <label
                      className={`flex items-center gap-3 p-4 rounded-md border cursor-pointer transition-colors ${
                        activeAns.decision === 'yes'
                          ? 'bg-[#ecfdf3] border-[#6ce9a6]'
                          : 'bg-white border-[#d8cfce] hover:bg-[#faf8f7]'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`approve_${activeItem.id}`}
                        checked={activeAns.decision === 'yes'}
                        onChange={() => updateAnswer(activeItem.id, { decision: 'yes' })}
                        className="w-4 h-4 accent-[#166534]"
                      />
                      <span className="text-sm font-semibold text-[#363333]">
                        Yes (Ready to launch as-is)
                      </span>
                    </label>

                    {activeAns.decision === 'yes' && (
                      <div className="pl-4 sm:pl-7 space-y-1.5">
                        <label className="block text-sm font-bold text-[#166534]">
                          Justification (Why Yes?): <span className="text-[#9b4b54]">*</span>
                        </label>
                        <textarea
                          rows={2}
                          maxLength={SCHEMA_LIMITS.itemCommentMax}
                          value={activeAns.justification}
                          onChange={(e) =>
                            updateAnswer(activeItem.id, { justification: e.target.value })
                          }
                          placeholder="Write your reason for approving this product..."
                          className="w-full px-3.5 py-2.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#166534]"
                        />
                      </div>
                    )}

                    <label
                      className={`flex items-center gap-3 p-4 rounded-md border cursor-pointer transition-colors ${
                        activeAns.decision === 'no'
                          ? 'bg-[#fef3f2] border-[#fda29b]'
                          : 'bg-white border-[#d8cfce] hover:bg-[#faf8f7]'
                      }`}
                    >
                      <input
                        type="radio"
                        name={`approve_${activeItem.id}`}
                        checked={activeAns.decision === 'no'}
                        onChange={() => updateAnswer(activeItem.id, { decision: 'no' })}
                        className="w-4 h-4 accent-[#b42318]"
                      />
                      <span className="text-sm font-semibold text-[#363333]">
                        No (Hold / Reject)
                      </span>
                    </label>

                    {activeAns.decision === 'no' && (
                      <div className="pl-4 sm:pl-7 space-y-1.5">
                        <label className="block text-sm font-bold text-[#912018]">
                          Justification (Why No?): <span className="text-[#9b4b54]">*</span>
                        </label>
                        <textarea
                          rows={2}
                          maxLength={SCHEMA_LIMITS.itemCommentMax}
                          value={activeAns.justification}
                          onChange={(e) =>
                            updateAnswer(activeItem.id, { justification: e.target.value })
                          }
                          placeholder="Write your reason for holding or rejecting this product..."
                          className="w-full px-3.5 py-2.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#b42318]"
                        />
                      </div>
                    )}
                  </div>
                </section>

                {/* Question 2: Tentative Colorways (shown ONLY if approved = Yes) */}
                {activeAns.decision === 'yes' && (
                  <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 space-y-5 shadow-xs">
                    <div>
                      <h3 className="text-base font-bold text-[#363333]">
                        2) Tentative Colorways to Launch
                      </h3>
                      <p className="mt-0.5 text-xs text-[#6e6767]">
                        Fill only if approved.
                      </p>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-[#363333] mb-1.5">
                        How many colors should we launch initially?{' '}
                        <span className="text-[#9b4b54]">*</span>
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={SCHEMA_LIMITS.maxColorCount}
                        value={activeAns.colorCount}
                        onChange={(e) => updateAnswer(activeItem.id, { colorCount: e.target.value })}
                        placeholder="e.g. 3"
                        className="w-full sm:w-44 h-11 px-3.5 bg-white border border-[#d8cfce] rounded-md text-sm font-mono tabular-nums text-[#363333] focus:outline-none focus:border-[#9b4b54]"
                      />
                    </div>

                    <div className="space-y-3">
                      <span className="block text-sm font-bold text-[#363333]">
                        Color Selection (Tick all applicable):{' '}
                        <span className="text-[#9b4b54]">*</span>
                      </span>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {COLOR_OPTIONS.map((color) => {
                          const checked = activeAns.colors.includes(color);
                          return (
                            <label
                              key={color}
                              className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md border cursor-pointer text-sm transition-colors ${
                                checked
                                  ? 'bg-[#fcf4f5] border-[#d9949b] text-[#363333] font-semibold'
                                  : 'bg-white border-[#d8cfce] text-[#5b5555] hover:bg-[#faf8f7]'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleColor(activeItem.id, color)}
                                className="w-4 h-4 accent-[#9b4b54]"
                              />
                              <span>{color}</span>
                            </label>
                          );
                        })}

                        <label
                          className={`flex items-center gap-2.5 px-3 py-2.5 rounded-md border cursor-pointer text-sm transition-colors ${
                            activeAns.otherChecked
                              ? 'bg-[#fcf4f5] border-[#d9949b] text-[#363333] font-semibold'
                              : 'bg-white border-[#d8cfce] text-[#5b5555] hover:bg-[#faf8f7]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={activeAns.otherChecked}
                            onChange={(e) =>
                              updateAnswer(activeItem.id, {
                                otherChecked: e.target.checked,
                                otherColor: e.target.checked ? activeAns.otherColor : '',
                              })
                            }
                            className="w-4 h-4 accent-[#9b4b54]"
                          />
                          <span>Other</span>
                        </label>
                      </div>

                      {activeAns.otherChecked && (
                        <div className="pt-1">
                          <label className="block text-sm font-bold text-[#363333] mb-1">
                            Other (Specify): <span className="text-[#9b4b54]">*</span>
                          </label>
                          <input
                            type="text"
                            maxLength={200}
                            value={activeAns.otherColor}
                            onChange={(e) =>
                              updateAnswer(activeItem.id, { otherColor: e.target.value })
                            }
                            placeholder="Enter custom color name(s)"
                            className="w-full h-11 px-3.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54]"
                          />
                        </div>
                      )}
                    </div>
                  </section>
                )}

                {/* Remark field (available for both Yes and No) */}
                {activeAns.decision !== '' && (
                  <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 shadow-xs">
                    <label className="block text-sm font-bold text-[#363333] mb-1.5">
                      Remark
                    </label>
                    <textarea
                      rows={2}
                      maxLength={SCHEMA_LIMITS.itemCommentMax}
                      value={activeAns.remark}
                      onChange={(e) => updateAnswer(activeItem.id, { remark: e.target.value })}
                      placeholder="Optional remark for this product..."
                      className="w-full px-3.5 py-2.5 bg-white border border-[#d8cfce] rounded-md text-sm text-[#363333] focus:outline-none focus:border-[#9b4b54]"
                    />
                  </section>
                )}
              </div>
            )}

            {/* FINAL PAGE: Summary & Digital Sign-Off */}
            {isSignOffPage && (
              <div className="space-y-5">
                <section className="bg-white border border-[#e7e0df] rounded-lg overflow-hidden shadow-xs">
                  <div className="px-6 py-4 border-b border-[#efe9e8]">
                    <h2 className="text-base font-bold text-[#363333]">Review Summary</h2>
                    <p className="text-xs text-[#6e6767] mt-0.5">
                      {customerName} · {customerEmail}
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-[#efe9e8] bg-[#faf8f7] text-xs font-bold text-[#6e6767]">
                          <th className="py-2.5 px-5">Style No.</th>
                          <th className="py-2.5 px-3">Approved</th>
                          <th className="py-2.5 px-3">Justification</th>
                          <th className="py-2.5 px-5">Colors</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#efe9e8]">
                        {form.specItems.map((item) => {
                          const ans = answers[item.id] ?? emptyAnswer();
                          const list = [...ans.colors];
                          if (ans.otherChecked && ans.otherColor) {
                            list.push(`Other: ${ans.otherColor}`);
                          }
                          return (
                            <tr key={item.id}>
                              <td className="py-3 px-5 font-mono font-bold text-[#363333]">
                                {item.title}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <span
                                  className={`text-xs font-bold ${
                                    ans.decision === 'yes' ? 'text-[#166534]' : 'text-[#912018]'
                                  }`}
                                >
                                  {ans.decision === 'yes' ? 'Yes' : 'No'}
                                </span>
                              </td>
                              <td className="py-3 px-3 text-xs text-[#5b5555]">
                                {ans.justification}
                              </td>
                              <td className="py-3 px-5 text-xs text-[#5b5555]">
                                {ans.decision === 'yes'
                                  ? `${ans.colorCount} (${list.join(', ')})`
                                  : '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-8 space-y-4 shadow-xs">
                  <div>
                    <h2 className="text-base font-bold text-[#363333]">Digital Signature & Lock</h2>
                    <p className="text-xs text-[#6e6767] mt-0.5">
                      Once submitted, your answers and signature are locked permanently.
                    </p>
                  </div>
                  <SignaturePad
                    signatureType={signatureType}
                    onSignatureTypeChange={setSignatureType}
                    signedName={signedName}
                    onSignedNameChange={setSignedName}
                    onSignatureDataChange={setSignatureDataUrl}
                  />
                </section>
              </div>
            )}

            {/* Multi-page Back / Next / Submit Bar */}
            <div className="flex items-center justify-between gap-4 pt-2 pb-10">
              {pageIndex > 0 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-sm font-medium text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Back
                </button>
              ) : (
                <span />
              )}

              {!isSignOffPage ? (
                <button
                  type="button"
                  onClick={handleNext}
                  className="inline-flex items-center gap-1.5 px-6 py-2.5 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors"
                >
                  Next
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleOpenConfirm}
                  className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  Submit & Lock Feedback
                </button>
              )}
            </div>
          </>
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
              <span className="text-sm font-bold text-[#363333]">{zoomedImage.title}</span>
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
        description="Once submitted, your answers, color selections, remarks, and digital signature will be permanently locked and cannot be edited. You can download a PDF copy right after."
        confirmLabel="Confirm & Lock"
        busy={submitting}
        onConfirm={handleFinalSubmit}
        onCancel={() => setConfirmLockOpen(false)}
      />
    </div>
  );
}
