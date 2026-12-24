import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Download,
  HelpCircle,
  Lock,
  Pencil,
  X,
  XCircle,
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
  COLOR_SWATCHES,
  EMAIL_PATTERN,
  formatFormDisplayTitle,
  formatTimestamp,
  normalizeDecision,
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

type DraftDecision = 'yes' | 'maybe' | 'no' | '';

interface DraftLaunchAnswer {
  decision: DraftDecision;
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

function decisionPillClasses(decision: DraftDecision | string) {
  if (decision === 'yes' || decision === 'like') {
    return 'bg-[#f0fdf4] text-[#166534] border-[#bbf7d0]';
  }
  if (decision === 'maybe') {
    return 'bg-[#fffbeb] text-[#92400e] border-[#fde68a]';
  }
  return 'bg-[#fef3f2] text-[#912018] border-[#fecaca]';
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
      if (ans.decision !== 'yes' && ans.decision !== 'maybe' && ans.decision !== 'no') {
        return 'Please select Yes, Maybe, or No for launch approval.';
      }
      if (!ans.justification.trim()) {
        if (ans.decision === 'yes') return 'Please enter Justification (Why Yes?).';
        if (ans.decision === 'maybe') return 'Please enter Justification (Why Maybe?).';
        return 'Please enter Justification (Why No?).';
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

  const handleJumpToProduct = (targetIndex: number) => {
    setError(null);
    setPageIndex(targetIndex);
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
        const decision: 'yes' | 'maybe' | 'no' =
          ans.decision === 'maybe' ? 'maybe' : ans.decision === 'no' ? 'no' : 'yes';
        const isYes = decision === 'yes';
        const colorCount = isYes ? Number(ans.colorCount) || 1 : 0;
        return {
          specId: item.id,
          specTitle: item.title,
          styleNo: item.title,
          description: item.description,
          decision,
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
      const noCount = itemFeedback.filter((i) => i.decision === 'no').length;
      const overallStatus: OverallDecision =
        yesCount === itemFeedback.length
          ? 'approved'
          : noCount === itemFeedback.length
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
        <SoieHeaderBanner compact subtitle="Loading product review..." />
        <div className="max-w-4xl mx-auto px-6 py-12 space-y-4">
          <div className="h-28 bg-white border border-[#e7e0df] rounded-xl animate-pulse" />
          <div className="h-80 bg-white border border-[#e7e0df] rounded-xl animate-pulse" />
        </div>
      </div>
    );
  }

  if (!form) {
    return (
      <div className="min-h-screen bg-[#faf8f7]">
        <SoieHeaderBanner compact subtitle="Form unavailable" />
        <main className="max-w-xl mx-auto px-6 py-16 text-center">
          <h2 className="text-3xl font-bold text-[#363333]" style={{ fontFamily: 'var(--font-display)' }}>
            Product review link not found
          </h2>
          <p className="mt-2 text-sm text-[#6e6767]">
            This link may be incorrect or removed by the SOIE team.
          </p>
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="mt-6 px-5 py-2.5 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-lg"
            >
              Return to Forms
            </button>
          )}
        </main>
      </div>
    );
  }

  const displayTitle = formatFormDisplayTitle(form);

  // Locked confirmation receipt screen
  if (lockedReceipt) {
    const yesTotal = lockedReceipt.itemFeedback.filter((f) => normalizeDecision(f.decision) === 'yes').length;
    const maybeTotal = lockedReceipt.itemFeedback.filter((f) => normalizeDecision(f.decision) === 'maybe').length;
    const noTotal = lockedReceipt.itemFeedback.filter((f) => normalizeDecision(f.decision) === 'no').length;

    return (
      <div className="min-h-screen bg-[#f7f3f2] flex flex-col">
        <div className="w-full bg-[#efa4a9] border-b border-[#e39399]">
          <div className="max-w-4xl mx-auto px-6 py-6 flex items-center justify-center">
            <img
              src="/assets/aistudio/Soie_Logo_b0c116bc.png"
              alt="SOIE SWA"
              referrerPolicy="no-referrer"
              className="h-14 sm:h-16 w-auto object-contain select-none"
              draggable={false}
            />
          </div>
        </div>

        <main className="flex-1 max-w-4xl w-full mx-auto px-5 sm:px-6 py-8 sm:py-10 space-y-6">
          <section className="bg-white border border-[#e7e0df] rounded-xl overflow-hidden shadow-sm">
            <div className="h-2 bg-[#166534]" />
            <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#166534]">
                  <CheckCircle2 className="w-4 h-4" />
                  Submitted &amp; Permanently Locked
                </div>
                <h2
                  className="text-3xl font-bold text-[#363333]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  Thank you, {lockedReceipt.customerName}
                </h2>
                <p className="text-sm text-[#5b5555]">
                  Your product finalisation feedback for <strong>{displayTitle}</strong> was locked on{' '}
                  {formatTimestamp(lockedReceipt.submittedAt, lockedReceipt.submittedAtIso)}.
                </p>
              </div>

              <div className="flex flex-col gap-2 shrink-0">
                <button
                  type="button"
                  disabled={downloadingPdf}
                  onClick={handleDownloadPdf}
                  className="inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-lg disabled:opacity-60 shadow-xs whitespace-nowrap"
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

            <div className="grid grid-cols-3 border-t border-[#efe9e8] divide-x divide-[#efe9e8] bg-[#faf8f7]">
              <div className="py-3.5 px-4 text-center">
                <p className="text-xl font-bold text-[#166534] tabular-nums">{yesTotal}</p>
                <p className="text-[11px] font-semibold text-[#5b5555]">Yes</p>
              </div>
              <div className="py-3.5 px-4 text-center">
                <p className="text-xl font-bold text-[#92400e] tabular-nums">{maybeTotal}</p>
                <p className="text-[11px] font-semibold text-[#5b5555]">Maybe</p>
              </div>
              <div className="py-3.5 px-4 text-center">
                <p className="text-xl font-bold text-[#912018] tabular-nums">{noTotal}</p>
                <p className="text-[11px] font-semibold text-[#5b5555]">No</p>
              </div>
            </div>
          </section>

          {error && (
            <div className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-lg">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {form.specItems.map((item, idx) => {
              const fb = lockedReceipt.itemFeedback.find((f) => f.specId === item.id);
              const imgSrc = item.assetId ? assets[item.assetId] : undefined;
              const norm = normalizeDecision(fb?.decision);
              const colorList = Array.isArray(fb?.colors) ? [...fb.colors] : [];
              if (fb?.otherColor) colorList.push(`Other: ${fb.otherColor}`);
              return (
                <div
                  key={item.id}
                  className="bg-white border border-[#e7e0df] rounded-xl p-5 space-y-3.5 shadow-2xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-mono text-[#8e8484]">Product {idx + 1}</p>
                      <h3 className="text-base font-bold text-[#363333] font-mono">
                        {item.title}
                      </h3>
                    </div>
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded border shrink-0 ${decisionPillClasses(
                        norm,
                      )}`}
                    >
                      {norm === 'yes' ? 'Yes' : norm === 'maybe' ? 'Maybe' : 'No'}
                    </span>
                  </div>

                  {imgSrc && (
                    <div className="bg-[#faf8f7] border border-[#efe9e8] rounded-lg p-2 flex items-center justify-center h-40">
                      <img src={imgSrc} alt={item.title} className="max-h-full w-auto object-contain" />
                    </div>
                  )}

                  <div className="pt-2.5 border-t border-[#efe9e8] text-xs space-y-1.5 text-[#363333]">
                    <p className="leading-relaxed">
                      <span className="font-bold text-[#5b5555]">Justification: </span>
                      {fb?.justification || fb?.reason || '—'}
                    </p>
                    {norm === 'yes' && (
                      <p>
                        <span className="font-bold text-[#5b5555]">Colorways ({fb?.colorCount ?? 0}): </span>
                        {colorList.length > 0 ? colorList.join(', ') : '—'}
                      </p>
                    )}
                    {(fb?.remark || fb?.comment) && (
                      <p>
                        <span className="font-bold text-[#5b5555]">Remark: </span>
                        {fb.remark || fb.comment}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          <section className="bg-white border border-[#e7e0df] rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[#363333]">Digital Sign-Off</h3>
              <p className="text-xs text-[#6e6767]">
                Signed by {lockedReceipt.signedName} · {lockedReceipt.customerEmail}
              </p>
            </div>
            {lockedReceipt.signatureType === 'drawn' && lockedReceipt.signatureDataUrl ? (
              <div className="inline-block bg-[#faf8f7] border border-[#e7e0df] rounded-lg px-3 py-2">
                <img src={lockedReceipt.signatureDataUrl} alt={lockedReceipt.signedName} className="h-14 w-auto" />
              </div>
            ) : (
              <p className="text-3xl italic text-[#363333]" style={{ fontFamily: 'var(--font-display)' }}>
                {lockedReceipt.signedName}
              </p>
            )}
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

  const summaryCounts = form.specItems.reduce(
    (acc, item) => {
      const d = answers[item.id]?.decision;
      if (d === 'yes') acc.yes += 1;
      else if (d === 'maybe') acc.maybe += 1;
      else if (d === 'no') acc.no += 1;
      return acc;
    },
    { yes: 0, maybe: 0, no: 0 },
  );

  return (
    <div className="min-h-screen bg-[#f7f3f2] flex flex-col">
      {/* Polished SOIE Brand Masthead */}
      <header className="bg-[#efa4a9] border-b border-[#e39399]">
        <div className="max-w-5xl mx-auto px-5 sm:px-6 py-5 sm:py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/assets/aistudio/Soie_Logo_b0c116bc.png"
              alt="SOIE SWA"
              referrerPolicy="no-referrer"
              className="h-10 sm:h-12 w-auto object-contain select-none"
              draggable={false}
            />
            <div className="h-8 w-px bg-[#363333]/20 hidden sm:block" />
            <div className="hidden sm:block">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#363333]/75">
                Product Finalisation
              </p>
              <p className="text-sm font-bold text-[#363333]">{displayTitle}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-center">
            {onBackToStudio && (
              <button
                type="button"
                onClick={onBackToStudio}
                className="text-xs font-semibold text-[#363333] bg-white/75 hover:bg-white px-3 py-1.5 rounded-md border border-[#363333]/15 transition-colors"
              >
                Return to Forms
              </button>
            )}
            <div className="text-right">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#363333]/70">
                Progress
              </p>
              <p className="text-sm font-mono font-bold text-[#363333] tabular-nums">
                {progressPercent}%
              </p>
            </div>
          </div>
        </div>
        <div className="h-1 w-full bg-white/40">
          <div
            className="h-full bg-[#363333] transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </header>

      {/* Stepper Bar */}
      <div className="bg-white border-b border-[#e7e0df]">
        <div className="max-w-5xl mx-auto px-5 sm:px-6 py-3 flex items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 sm:gap-5 overflow-x-auto">
            <span
              className={`font-semibold whitespace-nowrap ${
                isIntroPage ? 'text-[#9b4b54]' : 'text-[#166534]'
              }`}
            >
              01 Reviewer Details
            </span>
            <span className="text-[#d8cfce]">/</span>
            <span
              className={`font-semibold whitespace-nowrap ${
                !isIntroPage && !isSignOffPage
                  ? 'text-[#9b4b54]'
                  : isSignOffPage
                    ? 'text-[#166534]'
                    : 'text-[#8e8484]'
              }`}
            >
              02 Product Review ({Math.max(0, Math.min(pageIndex, form.specItems.length))}/
              {form.specItems.length})
            </span>
            <span className="text-[#d8cfce]">/</span>
            <span
              className={`font-semibold whitespace-nowrap ${
                isSignOffPage ? 'text-[#9b4b54]' : 'text-[#8e8484]'
              }`}
            >
              03 Sign &amp; Lock
            </span>
          </div>

          <span className="font-mono text-[11px] font-semibold text-[#6e6767] tabular-nums shrink-0 hidden sm:inline">
            Page {pageIndex + 1} of {totalPages}
          </span>
        </div>
      </div>

      <main className="flex-1 max-w-5xl w-full mx-auto px-5 sm:px-6 py-7 sm:py-10 space-y-6">
        {form.status === 'closed' ? (
          <section className="max-w-xl mx-auto bg-white border border-[#e7e0df] rounded-xl p-10 text-center shadow-sm">
            <div className="w-12 h-12 mx-auto rounded-full bg-[#faf8f7] border border-[#e7e0df] flex items-center justify-center">
              <Lock className="w-5 h-5 text-[#6e6767]" />
            </div>
            <h3
              className="mt-4 text-2xl font-bold text-[#363333]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              This form is closed for new submissions
            </h3>
            <p className="mt-1.5 text-sm text-[#6e6767]">
              Please contact the SOIE team if you need access to review these styles.
            </p>
          </section>
        ) : (
          <>
            {error && (
              <div
                className="px-4 py-3 text-sm font-medium text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-lg"
                role="alert"
              >
                {error}
              </div>
            )}

            {/* PAGE 0: Elegant Welcome & Reviewer Info */}
            {isIntroPage && (
              <section className="bg-white border border-[#e7e0df] rounded-xl overflow-hidden shadow-sm grid grid-cols-1 lg:grid-cols-12">
                <div className="lg:col-span-5 bg-[#fcf4f5] border-b lg:border-b-0 lg:border-r border-[#efd3d6] p-7 sm:p-9 flex flex-col justify-between gap-6">
                  <div className="space-y-3">
                    <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#9b4b54]">
                      Buyer Approval Brief
                    </p>
                    <h1
                      className="text-3xl sm:text-4xl font-bold text-[#363333] leading-tight"
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {displayTitle}
                    </h1>
                    <p className="text-sm text-[#5b5555] leading-relaxed">
                      Review each garment style one page at a time, mark your launch decision
                      (<strong>Yes</strong>, <strong>Maybe</strong>, or <strong>No</strong>), and
                      digitally sign to lock your approval record.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-4 border-t border-[#ebd0d3]">
                    <div>
                      <p className="text-2xl font-bold text-[#363333] tabular-nums">
                        {form.specItems.length}
                      </p>
                      <p className="text-xs font-medium text-[#6e6767]">Styles to review</p>
                    </div>
                    <div>
                      <p className="text-2xl font-bold text-[#363333]">PDF</p>
                      <p className="text-xs font-medium text-[#6e6767]">Instant record</p>
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-7 p-7 sm:p-9 flex flex-col justify-center space-y-6">
                  <div>
                    <h2 className="text-lg font-bold text-[#363333]">Enter your details to begin</h2>
                    <p className="mt-1 text-xs text-[#6e6767]">
                      Your name and email will appear on the final locked approval record.
                    </p>
                  </div>

                  <div className="space-y-4">
                    <div>
                      <label htmlFor="cust-name" className="block text-sm font-bold text-[#363333] mb-1.5">
                        Full Name <span className="text-[#9b4b54]">*</span>
                      </label>
                      <input
                        id="cust-name"
                        type="text"
                        required
                        maxLength={SCHEMA_LIMITS.customerNameMax}
                        value={customerName}
                        onChange={(e) => setCustomerName(e.target.value)}
                        placeholder="Enter your full name"
                        className="w-full h-12 px-4 bg-[#faf8f7] border border-[#d8cfce] rounded-lg text-sm text-[#363333] focus:bg-white focus:outline-none focus:border-[#9b4b54] focus:ring-2 focus:ring-[#efa4a9]/35 transition-all"
                      />
                    </div>
                    <div>
                      <label htmlFor="cust-email" className="block text-sm font-bold text-[#363333] mb-1.5">
                        Email Address <span className="text-[#9b4b54]">*</span>
                      </label>
                      <input
                        id="cust-email"
                        type="email"
                        required
                        maxLength={SCHEMA_LIMITS.customerEmailMax}
                        value={customerEmail}
                        onChange={(e) => setCustomerEmail(e.target.value)}
                        placeholder="name@company.com"
                        className="w-full h-12 px-4 bg-[#faf8f7] border border-[#d8cfce] rounded-lg text-sm text-[#363333] focus:bg-white focus:outline-none focus:border-[#9b4b54] focus:ring-2 focus:ring-[#efa4a9]/35 transition-all"
                      />
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* PAGES 1..N: Two-Column Editorial Lookbook Review */}
            {activeItem && activeAns && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* LEFT: Sticky Read-Only Garment Photo Card */}
                <section className="lg:col-span-5 lg:sticky lg:top-6 bg-white border border-[#e7e0df] rounded-xl overflow-hidden shadow-sm">
                  <div className="px-5 py-4 border-b border-[#efe9e8] flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#9b4b54]">
                        Style {pageIndex} of {form.specItems.length}
                      </p>
                      <h2 className="text-xl font-bold text-[#363333] font-mono truncate">
                        {activeItem.title}
                      </h2>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#6e6767] bg-[#faf8f7] border border-[#e7e0df] rounded shrink-0">
                      <Lock className="w-3 h-3" />
                      Read-only
                    </span>
                  </div>

                  {activeItem.assetId && assets[activeItem.assetId] ? (
                    <div className="relative bg-[#faf8f7] p-3 flex items-center justify-center min-h-[280px]">
                      <img
                        src={assets[activeItem.assetId]}
                        alt={activeItem.title}
                        draggable={false}
                        className="w-full max-h-[420px] object-contain select-none rounded-md"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setZoomedImage({
                            src: assets[activeItem.assetId],
                            title: `Style ${activeItem.title}`,
                          })
                        }
                        className="absolute bottom-5 right-5 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#363333] bg-white/95 border border-[#d8cfce] rounded-lg shadow-sm hover:bg-white transition-colors"
                      >
                        <ZoomIn className="w-3.5 h-3.5" />
                        Zoom
                      </button>
                    </div>
                  ) : (
                    <div className="bg-[#faf8f7] h-64 flex items-center justify-center text-xs text-[#8e8484]">
                      No garment photo attached
                    </div>
                  )}

                  {activeItem.description && (
                    <div className="px-5 py-4 border-t border-[#efe9e8] bg-white">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#6e6767] mb-1">
                        Description
                      </p>
                      <p className="text-sm text-[#363333] leading-relaxed">
                        {activeItem.description}
                      </p>
                    </div>
                  )}
                </section>

                {/* RIGHT: Questions Panel */}
                <div className="lg:col-span-7 space-y-5">
                  {/* Question 1: Yes / Maybe / No */}
                  <section className="bg-white border border-[#e7e0df] rounded-xl p-6 sm:p-7 space-y-5 shadow-sm">
                    <div>
                      <h3 className="text-base font-bold text-[#363333]">
                        1) Do you approve this product for launch?{' '}
                        <span className="text-[#9b4b54]">*</span>
                      </h3>
                      <p className="mt-0.5 text-xs text-[#6e6767]">
                        Select one option and enter the matching justification.
                      </p>
                    </div>

                    <div className="space-y-3">
                      {/* YES */}
                      <div className="space-y-2.5">
                        <label
                          className={`flex items-center justify-between gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                            activeAns.decision === 'yes'
                              ? 'bg-[#f0fdf4] border-[#166534] shadow-2xs'
                              : 'bg-white border-[#e7e0df] hover:border-[#b7d9c0] hover:bg-[#faf8f7]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name={`approve_${activeItem.id}`}
                              checked={activeAns.decision === 'yes'}
                              onChange={() => updateAnswer(activeItem.id, { decision: 'yes' })}
                              className="w-4 h-4 accent-[#166534]"
                            />
                            <span className="text-sm font-bold text-[#363333]">
                              Yes (Can be launched as-is)
                            </span>
                          </div>
                          <CheckCircle2
                            className={`w-5 h-5 shrink-0 ${
                              activeAns.decision === 'yes' ? 'text-[#166534]' : 'text-[#d8cfce]'
                            }`}
                          />
                        </label>

                        {activeAns.decision === 'yes' && (
                          <div className="pl-3 sm:pl-6 space-y-1.5">
                            <label className="block text-xs font-bold text-[#166534] uppercase tracking-wide">
                              Justification (Why Yes?) <span className="text-[#9b4b54]">*</span>
                            </label>
                            <textarea
                              rows={2}
                              maxLength={SCHEMA_LIMITS.itemCommentMax}
                              value={activeAns.justification}
                              onChange={(e) =>
                                updateAnswer(activeItem.id, { justification: e.target.value })
                              }
                              placeholder="Share why this style can be launched as-is..."
                              className="w-full px-3.5 py-2.5 bg-[#f7fdf9] border border-[#b7dfc4] rounded-lg text-sm text-[#363333] focus:bg-white focus:outline-none focus:border-[#166534]"
                            />
                          </div>
                        )}
                      </div>

                      {/* MAYBE */}
                      <div className="space-y-2.5">
                        <label
                          className={`flex items-center justify-between gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                            activeAns.decision === 'maybe'
                              ? 'bg-[#fffbeb] border-[#b45309] shadow-2xs'
                              : 'bg-white border-[#e7e0df] hover:border-[#f3d18d] hover:bg-[#faf8f7]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name={`approve_${activeItem.id}`}
                              checked={activeAns.decision === 'maybe'}
                              onChange={() => updateAnswer(activeItem.id, { decision: 'maybe' })}
                              className="w-4 h-4 accent-[#b45309]"
                            />
                            <span className="text-sm font-bold text-[#363333]">Maybe</span>
                          </div>
                          <HelpCircle
                            className={`w-5 h-5 shrink-0 ${
                              activeAns.decision === 'maybe' ? 'text-[#b45309]' : 'text-[#d8cfce]'
                            }`}
                          />
                        </label>

                        {activeAns.decision === 'maybe' && (
                          <div className="pl-3 sm:pl-6 space-y-1.5">
                            <label className="block text-xs font-bold text-[#92400e] uppercase tracking-wide">
                              Justification (Why Maybe?) <span className="text-[#9b4b54]">*</span>
                            </label>
                            <textarea
                              rows={2}
                              maxLength={SCHEMA_LIMITS.itemCommentMax}
                              value={activeAns.justification}
                              onChange={(e) =>
                                updateAnswer(activeItem.id, { justification: e.target.value })
                              }
                              placeholder="Explain what needs review, change, or discussion..."
                              className="w-full px-3.5 py-2.5 bg-[#fffdf5] border border-[#f5d089] rounded-lg text-sm text-[#363333] focus:bg-white focus:outline-none focus:border-[#b45309]"
                            />
                          </div>
                        )}
                      </div>

                      {/* NO */}
                      <div className="space-y-2.5">
                        <label
                          className={`flex items-center justify-between gap-3 p-4 rounded-xl border-2 cursor-pointer transition-all ${
                            activeAns.decision === 'no'
                              ? 'bg-[#fef3f2] border-[#912018] shadow-2xs'
                              : 'bg-white border-[#e7e0df] hover:border-[#f0b9b5] hover:bg-[#faf8f7]'
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <input
                              type="radio"
                              name={`approve_${activeItem.id}`}
                              checked={activeAns.decision === 'no'}
                              onChange={() => updateAnswer(activeItem.id, { decision: 'no' })}
                              className="w-4 h-4 accent-[#912018]"
                            />
                            <span className="text-sm font-bold text-[#363333]">
                              No (Hold / Reject)
                            </span>
                          </div>
                          <XCircle
                            className={`w-5 h-5 shrink-0 ${
                              activeAns.decision === 'no' ? 'text-[#912018]' : 'text-[#d8cfce]'
                            }`}
                          />
                        </label>

                        {activeAns.decision === 'no' && (
                          <div className="pl-3 sm:pl-6 space-y-1.5">
                            <label className="block text-xs font-bold text-[#912018] uppercase tracking-wide">
                              Justification (Why No?) <span className="text-[#9b4b54]">*</span>
                            </label>
                            <textarea
                              rows={2}
                              maxLength={SCHEMA_LIMITS.itemCommentMax}
                              value={activeAns.justification}
                              onChange={(e) =>
                                updateAnswer(activeItem.id, { justification: e.target.value })
                              }
                              placeholder="Share why this style should be held or rejected..."
                              className="w-full px-3.5 py-2.5 bg-[#fff8f7] border border-[#f5c0bc] rounded-lg text-sm text-[#363333] focus:bg-white focus:outline-none focus:border-[#912018]"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  </section>

                  {/* Question 2: Tentative Colorways (shown ONLY if approved = Yes) */}
                  {activeAns.decision === 'yes' && (
                    <section className="bg-white border border-[#e7e0df] rounded-xl p-6 sm:p-7 space-y-5 shadow-sm">
                      <div>
                        <h3 className="text-base font-bold text-[#363333]">
                          2) Tentative Colorways to Launch
                        </h3>
                        <p className="mt-0.5 text-xs text-[#6e6767]">
                          Fill only if approved for launch.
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
                          className="w-full sm:w-44 h-11 px-3.5 bg-[#faf8f7] border border-[#d8cfce] rounded-lg text-sm font-mono font-bold tabular-nums text-[#363333] focus:bg-white focus:outline-none focus:border-[#9b4b54]"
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
                            const swatch = COLOR_SWATCHES[color];
                            return (
                              <label
                                key={color}
                                className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border cursor-pointer text-xs font-semibold transition-all ${
                                  checked
                                    ? 'bg-[#fcf4f5] border-[#9b4b54] text-[#363333] shadow-2xs'
                                    : 'bg-white border-[#e7e0df] text-[#5b5555] hover:bg-[#faf8f7]'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleColor(activeItem.id, color)}
                                  className="sr-only"
                                />
                                <span
                                  className="w-4 h-4 rounded-full border border-[#c9bebe] shrink-0"
                                  style={{ background: swatch }}
                                />
                                <span className="truncate">{color}</span>
                              </label>
                            );
                          })}

                          <label
                            className={`flex items-center gap-2 px-3 py-2.5 rounded-lg border cursor-pointer text-xs font-semibold transition-all ${
                              activeAns.otherChecked
                                ? 'bg-[#fcf4f5] border-[#9b4b54] text-[#363333] shadow-2xs'
                                : 'bg-white border-[#e7e0df] text-[#5b5555] hover:bg-[#faf8f7]'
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
                              className="w-3.5 h-3.5 accent-[#9b4b54]"
                            />
                            <span>Other</span>
                          </label>
                        </div>

                        {activeAns.otherChecked && (
                          <div className="pt-1">
                            <label className="block text-xs font-bold uppercase tracking-wide text-[#363333] mb-1.5">
                              Other (Specify) <span className="text-[#9b4b54]">*</span>
                            </label>
                            <input
                              type="text"
                              maxLength={200}
                              value={activeAns.otherColor}
                              onChange={(e) =>
                                updateAnswer(activeItem.id, { otherColor: e.target.value })
                              }
                              placeholder="Enter custom color name(s)"
                              className="w-full h-11 px-3.5 bg-[#faf8f7] border border-[#d8cfce] rounded-lg text-sm text-[#363333] focus:bg-white focus:outline-none focus:border-[#9b4b54]"
                            />
                          </div>
                        )}
                      </div>
                    </section>
                  )}

                  {/* Remark field (available for Yes, Maybe, and No) */}
                  {activeAns.decision !== '' && (
                    <section className="bg-white border border-[#e7e0df] rounded-xl p-6 sm:p-7 shadow-sm">
                      <label className="block text-sm font-bold text-[#363333] mb-1.5">
                        Remark <span className="text-xs font-normal text-[#8e8484]">(optional)</span>
                      </label>
                      <textarea
                        rows={2}
                        maxLength={SCHEMA_LIMITS.itemCommentMax}
                        value={activeAns.remark}
                        onChange={(e) => updateAnswer(activeItem.id, { remark: e.target.value })}
                        placeholder="Add any extra note for this style..."
                        className="w-full px-3.5 py-2.5 bg-[#faf8f7] border border-[#d8cfce] rounded-lg text-sm text-[#363333] focus:bg-white focus:outline-none focus:border-[#9b4b54]"
                      />
                    </section>
                  )}
                </div>
              </div>
            )}

            {/* FINAL PAGE: Summary & Digital Sign-Off */}
            {isSignOffPage && (
              <div className="space-y-6">
                <section className="bg-white border border-[#e7e0df] rounded-xl overflow-hidden shadow-sm">
                  <div className="px-6 py-5 border-b border-[#efe9e8] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-lg font-bold text-[#363333]">Final Review Summary</h2>
                      <p className="text-xs text-[#6e6767] mt-0.5">
                        {customerName} · {customerEmail}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-bold">
                      <span className="px-2.5 py-1 rounded border bg-[#f0fdf4] text-[#166534] border-[#bbf7d0] tabular-nums">
                        {summaryCounts.yes} Yes
                      </span>
                      <span className="px-2.5 py-1 rounded border bg-[#fffbeb] text-[#92400e] border-[#fde68a] tabular-nums">
                        {summaryCounts.maybe} Maybe
                      </span>
                      <span className="px-2.5 py-1 rounded border bg-[#fef3f2] text-[#912018] border-[#fecaca] tabular-nums">
                        {summaryCounts.no} No
                      </span>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead>
                        <tr className="border-b border-[#efe9e8] bg-[#faf8f7] text-xs font-bold text-[#6e6767]">
                          <th className="py-3 px-5">Style No.</th>
                          <th className="py-3 px-3">Decision</th>
                          <th className="py-3 px-3">Justification</th>
                          <th className="py-3 px-3">Colors</th>
                          <th className="py-3 px-5 text-right">Edit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#efe9e8]">
                        {form.specItems.map((item, idx) => {
                          const ans = answers[item.id] ?? emptyAnswer();
                          const list = [...ans.colors];
                          if (ans.otherChecked && ans.otherColor) {
                            list.push(`Other: ${ans.otherColor}`);
                          }
                          return (
                            <tr key={item.id} className="hover:bg-[#fcfafa]">
                              <td className="py-3.5 px-5 font-mono font-bold text-[#363333] whitespace-nowrap">
                                {item.title}
                              </td>
                              <td className="py-3.5 px-3 whitespace-nowrap">
                                <span
                                  className={`text-xs font-bold px-2.5 py-0.5 rounded border ${decisionPillClasses(
                                    ans.decision,
                                  )}`}
                                >
                                  {ans.decision === 'yes'
                                    ? 'Yes'
                                    : ans.decision === 'maybe'
                                      ? 'Maybe'
                                      : 'No'}
                                </span>
                              </td>
                              <td className="py-3.5 px-3 text-xs text-[#5b5555]">
                                {ans.justification}
                              </td>
                              <td className="py-3.5 px-3 text-xs text-[#5b5555]">
                                {ans.decision === 'yes'
                                  ? `${ans.colorCount} (${list.join(', ')})`
                                  : '—'}
                              </td>
                              <td className="py-3.5 px-5 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleJumpToProduct(idx + 1)}
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#9b4b54] hover:text-[#833d45]"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  Edit
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="bg-white border border-[#e7e0df] rounded-xl p-6 sm:p-8 space-y-4 shadow-sm">
                  <div>
                    <h2 className="text-lg font-bold text-[#363333]">Digital Signature &amp; Lock</h2>
                    <p className="text-xs text-[#6e6767] mt-0.5">
                      Once submitted, your answers and signature are locked permanently. You will be
                      able to download a PDF copy immediately.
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

            {/* Navigation Footer */}
            <div className="flex items-center justify-between gap-4 pt-3 pb-10">
              {pageIndex > 0 ? (
                <button
                  type="button"
                  onClick={handleBack}
                  className="inline-flex items-center gap-1.5 px-5 py-3 text-sm font-semibold text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-lg transition-colors"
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
                  className="inline-flex items-center gap-2 px-7 py-3 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-lg shadow-xs transition-colors"
                >
                  {isIntroPage ? 'Start Review' : pageIndex === form.specItems.length ? 'Review & Sign' : 'Next Product'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleOpenConfirm}
                  className="inline-flex items-center gap-2 px-7 py-3 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-lg shadow-xs transition-colors disabled:opacity-60"
                >
                  <Lock className="w-4 h-4" />
                  Submit &amp; Lock Feedback
                </button>
              )}
            </div>
          </>
        )}
      </main>

      {/* Photo Zoom Lightbox */}
      {zoomedImage && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setZoomedImage(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="relative max-w-4xl w-full max-h-[92vh] bg-white rounded-xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e7e0df]">
              <span className="text-sm font-bold font-mono text-[#363333]">
                {zoomedImage.title}
              </span>
              <button
                type="button"
                onClick={() => setZoomedImage(null)}
                aria-label="Close zoom preview"
                className="p-1.5 text-[#6e6767] hover:text-[#363333] hover:bg-[#f4efef] rounded-md"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 bg-[#faf8f7] flex items-center justify-center">
              <img
                src={zoomedImage.src}
                alt={zoomedImage.title}
                className="max-h-[76vh] w-auto object-contain rounded"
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
