import type { Timestamp } from 'firebase/firestore';

export const DEFAULT_GOOGLE_SHEET_ID = '1647QYZZLh96oIVxqbMv-orkBgoBC0z55uh-rJD187Tc';

export const SCHEMA_LIMITS = {
  maxSpecItems: 20,
  ownerNameMax: 120,
  titleMax: 160,
  poNumberMax: 80,
  styleCodeMax: 80,
  seasonMax: 80,
  fabricSummaryMax: 600,
  launchNotesMax: 1200,
  referenceFileNameMax: 200,
  spreadsheetIdMax: 160,
  sheetTabNameMax: 120,
  assetDataUrlMax: 360000,
  customerNameMax: 120,
  customerEmailMax: 180,
  colorwayNotesMax: 800,
  generalCommentMax: 1500,
  itemCommentMax: 600,
  itemReasonMax: 240,
  signatureDataUrlMax: 140000,
  signedNameMax: 120,
  maxColorCount: 100,
} as const;

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const EMAIL_PATTERN = /^[^@ ]+@[^@ ]+\.[^@ ]+$/;

export const FEEDBACK_REASONS = [
  'Approved as shown',
  'Fit / Silhouette',
  'Color / Print shade',
  'Fabric / Handfeel',
  'Stitching / Finishing',
  'Trim / Hardware',
  'Sizing / Grading',
  'Other',
] as const;

export const COLOR_OPTIONS = [
  'White',
  'Black',
  'Nude',
  'Light Shade',
  'Medium Shade',
  'Dark Shade',
  'Melange',
] as const;

export const COLOR_SWATCHES: Record<string, string> = {
  White: '#ffffff',
  Black: '#242121',
  Nude: '#e4c5b2',
  'Light Shade': '#e2e8f0',
  'Medium Shade': '#9d9596',
  'Dark Shade': '#4c4647',
  Melange: 'linear-gradient(135deg, #d7d3d1 0%, #9b9593 100%)',
};

export type FormStatus = 'active' | 'closed';
export type SpecDecision = 'yes' | 'maybe' | 'no' | 'like' | 'dislike';
export type NormalizedDecision = 'yes' | 'maybe' | 'no';
export type OverallDecision = 'approved' | 'approved_with_comments' | 'changes_required';
export type SignatureType = 'drawn' | 'typed';

export function normalizeDecision(decision: string | undefined): NormalizedDecision {
  if (decision === 'maybe') return 'maybe';
  if (decision === 'no' || decision === 'dislike') return 'no';
  return 'yes';
}

export function formatDecisionLabel(decision: string | undefined): string {
  const norm = normalizeDecision(decision);
  if (norm === 'yes') return 'Yes (Can be launched as-is)';
  if (norm === 'maybe') return 'Maybe';
  return 'No (Hold / Reject)';
}

export const DEFAULT_COLLECTION_TITLE = 'SS-27';

// Legacy auto-title mapping applies only to forms created before the manual Product / Style Title field was added.
const AW27_LEGACY_CUTOFF_MS = Date.parse('2026-12-24T10:00:00Z');
const MANUAL_TITLE_FEATURE_MS = Date.parse('2026-12-24T12:15:00Z');

export function formatFormDisplayTitle(form: {
  title: string;
  specItems: unknown[];
  createdAt?: { toMillis?: () => number } | null;
}): string {
  const trimmed = form.title.trim();
  const createdMs = form.createdAt?.toMillis?.() ?? null;
  const isLegacyForm = createdMs !== null && createdMs < MANUAL_TITLE_FEATURE_MS;

  if (isLegacyForm) {
    const isGenericCollectionTitle =
      /^AW[\s-]*27$/i.test(trimmed) ||
      /^SS[\s-]*27$/i.test(trimmed) ||
      (form.specItems.length > 1 &&
        (/\(\+\d+ more\)$/i.test(trimmed) || /^\d+\s+Styles?\s+Review$/i.test(trimmed)));

    if (isGenericCollectionTitle) {
      return createdMs < AW27_LEGACY_CUTOFF_MS ? 'AW-27' : DEFAULT_COLLECTION_TITLE;
    }
  }
  return form.title;
}

export function formatDecisionShort(decision: string | undefined): string {
  const norm = normalizeDecision(decision);
  if (norm === 'yes') return 'Yes';
  if (norm === 'maybe') return 'Maybe';
  return 'No';
}

export interface SpecItem {
  id: string;
  title: string;
  category: string;
  description: string;
  question: string;
  assetId: string;
}

export interface ProductForm {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  poNumber: string;
  styleCode: string;
  season: string;
  fabricSummary: string;
  launchNotes: string;
  referenceFileName: string;
  referenceAssetId: string;
  spreadsheetId: string;
  specItems: SpecItem[];
  status: FormStatus;
  createdAt: Timestamp | null;
  updatedAt: Timestamp | null;
}

export interface FormAsset {
  id: string;
  formId: string;
  ownerId: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
  createdAt: Timestamp | null;
}

export interface SpecItemFeedback {
  specId: string;
  specTitle: string;
  styleNo?: string;
  description?: string;
  decision: SpecDecision;
  justification?: string;
  colorCount?: number;
  colors?: string[];
  otherColor?: string;
  remark?: string;
  // Backwards-compatible fields for older submissions
  reason: string;
  comment: string;
}

export interface FormSubmission {
  id: string;
  formId: string;
  formOwnerId: string;
  customerName: string;
  customerEmail: string;
  tentativeColorCount: number;
  colorwayNotes: string;
  overallStatus: OverallDecision;
  generalComment: string;
  itemFeedback: SpecItemFeedback[];
  signatureDataUrl: string;
  signatureType: SignatureType;
  signedName: string;
  isLocked: boolean;
  sheetSynced: boolean;
  sheetSyncedRow: string;
  submittedAt: Timestamp | null;
  submittedAtIso?: string;
}

export interface UserPreference {
  userId: string;
  defaultSpreadsheetId: string;
  sheetTabName: string;
  updatedAt: Timestamp | null;
}

export function extractSpreadsheetId(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/);
  return match ? match[1] : trimmed;
}

export function generateSafeId(prefix = 'id'): string {
  const bytes = new Uint8Array(10);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${prefix}_${token}`;
}

export function formatOverallStatus(status: OverallDecision): string {
  switch (status) {
    case 'approved':
      return 'Approved for Manufacturing';
    case 'approved_with_comments':
      return 'Approved with Comments';
    case 'changes_required':
      return 'Changes Required';
  }
}

export function formatTimestamp(value: Timestamp | null | undefined, isoFallback?: string): string {
  let date: Date | null = null;
  if (value && typeof value.toDate === 'function') {
    date = value.toDate();
  } else if (isoFallback) {
    const parsed = new Date(isoFallback);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }
  if (!date) return 'Just now';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}
