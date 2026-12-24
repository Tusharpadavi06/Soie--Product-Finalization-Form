import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_GOOGLE_SHEET_ID,
  EMAIL_PATTERN,
  extractSpreadsheetId,
  generateSafeId,
  SCHEMA_LIMITS,
  type FormAsset,
  type FormStatus,
  type FormSubmission,
  type OverallDecision,
  type ProductForm,
  type SignatureType,
  type SpecItem,
  type SpecItemFeedback,
  type UserPreference,
} from '../types/models';

export interface DraftAssetInput {
  id: string;
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  dataUrl: string;
}

export interface CreateFormInput {
  ownerId: string;
  ownerName: string;
  title: string;
  poNumber: string;
  styleCode: string;
  season: string;
  fabricSummary: string;
  launchNotes: string;
  referenceFileName: string;
  referenceAsset?: DraftAssetInput | null;
  spreadsheetId: string;
  specItems: Array<SpecItem & { asset?: DraftAssetInput | null }>;
}

export interface UpdateFormInput {
  form: ProductForm;
  title: string;
  poNumber: string;
  styleCode: string;
  specItems: Array<SpecItem & { asset?: DraftAssetInput | null }>;
}

export interface SubmitFeedbackInput {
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
}

function clamp(val: string, max: number): string {
  return val.trim().slice(0, max);
}

function mapProductForm(id: string, data: DocumentData): ProductForm {
  return {
    id,
    ownerId: String(data.ownerId ?? ''),
    ownerName: String(data.ownerName ?? ''),
    title: String(data.title ?? ''),
    poNumber: String(data.poNumber ?? ''),
    styleCode: String(data.styleCode ?? ''),
    season: String(data.season ?? ''),
    fabricSummary: String(data.fabricSummary ?? ''),
    launchNotes: String(data.launchNotes ?? ''),
    referenceFileName: String(data.referenceFileName ?? ''),
    referenceAssetId: String(data.referenceAssetId ?? ''),
    spreadsheetId: String(data.spreadsheetId ?? ''),
    specItems: Array.isArray(data.specItems) ? (data.specItems as SpecItem[]) : [],
    status: data.status === 'closed' ? 'closed' : 'active',
    createdAt: data.createdAt ?? null,
    updatedAt: data.updatedAt ?? null,
  };
}

function mapSubmission(id: string, data: DocumentData): FormSubmission {
  return {
    id,
    formId: String(data.formId ?? ''),
    formOwnerId: String(data.formOwnerId ?? ''),
    customerName: String(data.customerName ?? ''),
    customerEmail: String(data.customerEmail ?? ''),
    tentativeColorCount: Number(data.tentativeColorCount ?? 1),
    colorwayNotes: String(data.colorwayNotes ?? ''),
    overallStatus:
      data.overallStatus === 'approved_with_comments' || data.overallStatus === 'changes_required'
        ? data.overallStatus
        : 'approved',
    generalComment: String(data.generalComment ?? ''),
    itemFeedback: Array.isArray(data.itemFeedback) ? (data.itemFeedback as SpecItemFeedback[]) : [],
    signatureDataUrl: String(data.signatureDataUrl ?? ''),
    signatureType: data.signatureType === 'typed' ? 'typed' : 'drawn',
    signedName: String(data.signedName ?? ''),
    isLocked: Boolean(data.isLocked),
    sheetSynced: Boolean(data.sheetSynced),
    sheetSyncedRow: String(data.sheetSyncedRow ?? ''),
    submittedAt: data.submittedAt ?? null,
  };
}

export async function getUserPreference(userId: string): Promise<UserPreference> {
  const path = `users/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'users', userId));
    if (!snap.exists()) {
      return {
        userId,
        defaultSpreadsheetId: DEFAULT_GOOGLE_SHEET_ID,
        sheetTabName: '',
        updatedAt: null,
      };
    }
    const data = snap.data();
    return {
      userId: String(data.userId ?? userId),
      defaultSpreadsheetId: String(data.defaultSpreadsheetId || DEFAULT_GOOGLE_SHEET_ID),
      sheetTabName: String(data.sheetTabName ?? ''),
      updatedAt: data.updatedAt ?? null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserPreference(
  userId: string,
  defaultSpreadsheetId: string,
  sheetTabName: string,
): Promise<void> {
  const path = `users/${userId}`;
  const cleanSheetId = clamp(extractSpreadsheetId(defaultSpreadsheetId), SCHEMA_LIMITS.spreadsheetIdMax);
  const cleanTab = clamp(sheetTabName, SCHEMA_LIMITS.sheetTabNameMax);
  try {
    const ref = doc(db, 'users', userId);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        defaultSpreadsheetId: cleanSheetId,
        sheetTabName: cleanTab,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId,
        defaultSpreadsheetId: cleanSheetId,
        sheetTabName: cleanTab,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createProductForm(input: CreateFormInput): Promise<ProductForm> {
  const formId = generateSafeId('pf');
  const cleanTitle = clamp(input.title, SCHEMA_LIMITS.titleMax);
  const cleanPo = clamp(input.poNumber, SCHEMA_LIMITS.poNumberMax);
  if (!cleanTitle) throw new Error('Please enter a form title or style name.');
  if (!cleanPo) throw new Error('Please enter a PO number.');
  if (input.specItems.length === 0) throw new Error('Add at least one garment specification item.');
  if (input.specItems.length > SCHEMA_LIMITS.maxSpecItems) {
    throw new Error(`Maximum ${SCHEMA_LIMITS.maxSpecItems} specification items allowed.`);
  }

  const sanitizedItems: SpecItem[] = [];
  const assetsToWrite: Array<{ id: string; fileName: string; mimeType: DraftAssetInput['mimeType']; dataUrl: string }> = [];

  for (const item of input.specItems) {
    let assetId = '';
    if (item.asset) {
      if (item.asset.dataUrl.length > SCHEMA_LIMITS.assetDataUrlMax) {
        throw new Error(`Image for "${item.title}" exceeds size limit.`);
      }
      assetId = item.asset.id || generateSafeId('img');
      assetsToWrite.push({
        id: assetId,
        fileName: clamp(item.asset.fileName, SCHEMA_LIMITS.referenceFileNameMax),
        mimeType: item.asset.mimeType,
        dataUrl: item.asset.dataUrl,
      });
    }
    sanitizedItems.push({
      id: item.id || generateSafeId('spec'),
      title: clamp(item.title || 'Garment Spec', 120),
      category: clamp(item.category || 'General', 80),
      description: clamp(item.description || '', 600),
      question: clamp(item.question || 'Do you approve this specification?', 300),
      assetId,
    });
  }

  let referenceAssetId = '';
  if (input.referenceAsset) {
    if (input.referenceAsset.dataUrl.length > SCHEMA_LIMITS.assetDataUrlMax) {
      throw new Error('Reference image exceeds size limit.');
    }
    referenceAssetId = input.referenceAsset.id || generateSafeId('ref');
    assetsToWrite.push({
      id: referenceAssetId,
      fileName: clamp(input.referenceAsset.fileName, SCHEMA_LIMITS.referenceFileNameMax),
      mimeType: input.referenceAsset.mimeType,
      dataUrl: input.referenceAsset.dataUrl,
    });
  }

  const formPayload = {
    ownerId: input.ownerId,
    ownerName: clamp(input.ownerName || 'SOIE Team', SCHEMA_LIMITS.ownerNameMax),
    title: cleanTitle,
    poNumber: cleanPo,
    styleCode: clamp(input.styleCode, SCHEMA_LIMITS.styleCodeMax),
    season: clamp(input.season, SCHEMA_LIMITS.seasonMax),
    fabricSummary: clamp(input.fabricSummary, SCHEMA_LIMITS.fabricSummaryMax),
    launchNotes: clamp(input.launchNotes, SCHEMA_LIMITS.launchNotesMax),
    referenceFileName: clamp(input.referenceFileName, SCHEMA_LIMITS.referenceFileNameMax),
    referenceAssetId,
    spreadsheetId: clamp(extractSpreadsheetId(input.spreadsheetId), SCHEMA_LIMITS.spreadsheetIdMax),
    specItems: sanitizedItems,
    status: 'active' as FormStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const path = `forms/${formId}`;
  try {
    const batch = writeBatch(db);
    const formRef = doc(db, 'forms', formId);
    batch.set(formRef, formPayload);

    for (const asset of assetsToWrite) {
      const assetRef = doc(db, 'forms', formId, 'assets', asset.id);
      batch.set(assetRef, {
        formId,
        ownerId: input.ownerId,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        dataUrl: asset.dataUrl,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();

    return {
      id: formId,
      ...formPayload,
      createdAt: null,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listOwnerForms(ownerId: string): Promise<ProductForm[]> {
  const path = 'forms';
  try {
    const q = query(
      collection(db, 'forms'),
      where('ownerId', '==', ownerId),
      orderBy('createdAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapProductForm(d.id, d.data()));
  } catch (error) {
    // Fallback without orderBy in case composite index is still initializing.
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('index')) {
      try {
        const fallbackQuery = query(
          collection(db, 'forms'),
          where('ownerId', '==', ownerId),
          limit(50),
        );
        const snap = await getDocs(fallbackQuery);
        return snap.docs
          .map((d) => mapProductForm(d.id, d.data()))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      } catch (innerError) {
        handleFirestoreError(innerError, OperationType.LIST, path);
      }
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getProductFormById(formId: string): Promise<ProductForm | null> {
  const path = `forms/${formId}`;
  try {
    const snap = await getDoc(doc(db, 'forms', formId));
    if (!snap.exists()) return null;
    return mapProductForm(snap.id, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getFormAssetsByIds(
  formId: string,
  assetIds: string[],
): Promise<Record<string, string>> {
  const uniqueIds = Array.from(new Set(assetIds.filter(Boolean)));
  const result: Record<string, string> = {};
  await Promise.all(
    uniqueIds.map(async (assetId) => {
      const path = `forms/${formId}/assets/${assetId}`;
      try {
        const snap = await getDoc(doc(db, 'forms', formId, 'assets', assetId));
        if (snap.exists()) {
          const data = snap.data() as Partial<FormAsset>;
          if (data.dataUrl) result[assetId] = data.dataUrl;
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, path);
      }
    }),
  );
  return result;
}

export async function updateFormStatus(formId: string, status: FormStatus): Promise<void> {
  const path = `forms/${formId}`;
  try {
    await updateDoc(doc(db, 'forms', formId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFormSpreadsheetId(formId: string, spreadsheetId: string): Promise<void> {
  const path = `forms/${formId}`;
  try {
    await updateDoc(doc(db, 'forms', formId), {
      spreadsheetId: clamp(extractSpreadsheetId(spreadsheetId), SCHEMA_LIMITS.spreadsheetIdMax),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProductForm(input: UpdateFormInput): Promise<ProductForm> {
  const { form } = input;
  const cleanTitle = clamp(input.title, SCHEMA_LIMITS.titleMax);
  const cleanPo = clamp(input.poNumber, SCHEMA_LIMITS.poNumberMax);
  if (!cleanTitle) throw new Error('Please enter a valid form title.');
  if (!cleanPo) throw new Error('Please enter a Style No.');
  if (input.specItems.length === 0) throw new Error('Add at least one product item.');
  if (input.specItems.length > SCHEMA_LIMITS.maxSpecItems) {
    throw new Error(`Maximum ${SCHEMA_LIMITS.maxSpecItems} product items allowed.`);
  }

  const sanitizedItems: SpecItem[] = [];
  const assetsToWrite: Array<{
    id: string;
    fileName: string;
    mimeType: DraftAssetInput['mimeType'];
    dataUrl: string;
  }> = [];
  const keptAssetIds = new Set<string>();

  for (const item of input.specItems) {
    let assetId = item.assetId || '';
    if (item.asset) {
      if (item.asset.dataUrl.length > SCHEMA_LIMITS.assetDataUrlMax) {
        throw new Error(`Image for "${item.title}" exceeds size limit.`);
      }
      // Always write a new assetId for newly uploaded/replaced images (assets are immutable)
      assetId = item.asset.id || generateSafeId('img');
      assetsToWrite.push({
        id: assetId,
        fileName: clamp(item.asset.fileName, SCHEMA_LIMITS.referenceFileNameMax),
        mimeType: item.asset.mimeType,
        dataUrl: item.asset.dataUrl,
      });
    }
    if (assetId) keptAssetIds.add(assetId);
    sanitizedItems.push({
      id: item.id || generateSafeId('spec'),
      title: clamp(item.title || 'Garment Spec', 120),
      category: clamp(item.category || '', 80),
      description: clamp(item.description || '', 600),
      question: clamp(item.question || 'Do you approve this product for launch?', 300),
      assetId,
    });
  }

  const removedAssetIds = form.specItems
    .map((i) => i.assetId)
    .filter((id) => Boolean(id) && !keptAssetIds.has(id));

  const cleanStyleCode = clamp(input.styleCode, SCHEMA_LIMITS.styleCodeMax);
  const path = `forms/${form.id}`;
  try {
    const batch = writeBatch(db);
    const formRef = doc(db, 'forms', form.id);
    batch.update(formRef, {
      title: cleanTitle,
      poNumber: cleanPo,
      styleCode: cleanStyleCode,
      specItems: sanitizedItems,
      updatedAt: serverTimestamp(),
    });

    for (const asset of assetsToWrite) {
      const assetRef = doc(db, 'forms', form.id, 'assets', asset.id);
      batch.set(assetRef, {
        formId: form.id,
        ownerId: form.ownerId,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        dataUrl: asset.dataUrl,
        createdAt: serverTimestamp(),
      });
    }

    for (const oldAssetId of removedAssetIds) {
      batch.delete(doc(db, 'forms', form.id, 'assets', oldAssetId));
    }

    await batch.commit();

    return {
      ...form,
      title: cleanTitle,
      poNumber: cleanPo,
      styleCode: cleanStyleCode,
      specItems: sanitizedItems,
      updatedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProductForm(form: ProductForm): Promise<void> {
  const path = `forms/${form.id}`;
  try {
    // Delete owned assets and submissions first so no orphaned records remain.
    const [assetsSnap, subsSnap] = await Promise.all([
      getDocs(query(collection(db, 'forms', form.id, 'assets'), where('ownerId', '==', form.ownerId), limit(100))),
      getDocs(query(collection(db, 'forms', form.id, 'submissions'), where('formOwnerId', '==', form.ownerId), limit(100))),
    ]);

    const batch = writeBatch(db);
    assetsSnap.docs.forEach((d) => batch.delete(d.ref));
    subsSnap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'forms', form.id));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listFormSubmissions(
  formId: string,
  ownerId: string,
): Promise<FormSubmission[]> {
  const path = `forms/${formId}/submissions`;
  try {
    const q = query(
      collection(db, 'forms', formId, 'submissions'),
      where('formOwnerId', '==', ownerId),
      orderBy('submittedAt', 'desc'),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapSubmission(d.id, d.data()));
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : '';
    if (message.includes('index')) {
      try {
        const fallbackQuery = query(
          collection(db, 'forms', formId, 'submissions'),
          where('formOwnerId', '==', ownerId),
          limit(50),
        );
        const snap = await getDocs(fallbackQuery);
        return snap.docs
          .map((d) => mapSubmission(d.id, d.data()))
          .sort((a, b) => (b.submittedAt?.toMillis?.() ?? 0) - (a.submittedAt?.toMillis?.() ?? 0));
      } catch (innerError) {
        handleFirestoreError(innerError, OperationType.LIST, path);
      }
    }
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function submitCustomerFeedback(input: SubmitFeedbackInput): Promise<FormSubmission> {
  const customerName = clamp(input.customerName, SCHEMA_LIMITS.customerNameMax);
  const customerEmail = clamp(input.customerEmail, SCHEMA_LIMITS.customerEmailMax);
  const signedName = clamp(input.signedName, SCHEMA_LIMITS.signedNameMax);
  const colorCount = Math.round(Number(input.tentativeColorCount));

  if (!customerName) throw new Error('Please enter your full name.');
  if (!EMAIL_PATTERN.test(customerEmail)) throw new Error('Please enter a valid email address.');
  if (!Number.isInteger(colorCount) || colorCount < 1 || colorCount > SCHEMA_LIMITS.maxColorCount) {
    throw new Error(`Enter a tentative color count between 1 and ${SCHEMA_LIMITS.maxColorCount}.`);
  }
  if (!signedName) throw new Error('Please provide your full name for the digital sign-off.');
  if (input.signatureType === 'drawn' && !input.signatureDataUrl.startsWith('data:image/png;base64,')) {
    throw new Error('Please draw your signature or switch to typed signature.');
  }
  if (input.signatureDataUrl.length > SCHEMA_LIMITS.signatureDataUrlMax) {
    throw new Error('Signature image is too large. Please clear and sign again.');
  }

  const sanitizedFeedback: SpecItemFeedback[] = input.itemFeedback
    .slice(0, SCHEMA_LIMITS.maxSpecItems)
    .map((item) => {
      const normalizedDecision =
        item.decision === 'maybe'
          ? 'maybe'
          : item.decision === 'no' || item.decision === 'dislike'
            ? 'no'
            : 'yes';
      const justification = clamp(item.justification ?? item.reason ?? '', SCHEMA_LIMITS.itemCommentMax);
      const remark = clamp(item.remark ?? item.comment ?? '', SCHEMA_LIMITS.itemCommentMax);
      const colors = Array.isArray(item.colors)
        ? item.colors.map((c) => clamp(String(c), 60)).filter(Boolean).slice(0, 12)
        : [];
      const otherColor = clamp(item.otherColor ?? '', 200);
      const countNum = Math.round(Number(item.colorCount ?? 0));
      const colorCount =
        normalizedDecision === 'yes' && Number.isInteger(countNum) && countNum > 0
          ? Math.min(countNum, SCHEMA_LIMITS.maxColorCount)
          : 0;

      return {
        specId: clamp(item.specId, 128),
        specTitle: clamp(item.specTitle, 120),
        styleNo: clamp(item.styleNo ?? item.specTitle, 120),
        description: clamp(item.description ?? '', 600),
        decision: normalizedDecision,
        justification,
        colorCount,
        colors,
        otherColor,
        remark,
        reason: justification.slice(0, SCHEMA_LIMITS.itemReasonMax),
        comment: remark,
      };
    });

  if (sanitizedFeedback.length === 0) {
    throw new Error('Please review at least one specification item.');
  }

  const submissionId = generateSafeId('sub');
  const submittedAtIso = new Date().toISOString();
  const payload = {
    formId: input.formId,
    formOwnerId: input.formOwnerId,
    customerName,
    customerEmail,
    tentativeColorCount: colorCount,
    colorwayNotes: clamp(input.colorwayNotes, SCHEMA_LIMITS.colorwayNotesMax),
    overallStatus: input.overallStatus,
    generalComment: clamp(input.generalComment, SCHEMA_LIMITS.generalCommentMax),
    itemFeedback: sanitizedFeedback,
    signatureDataUrl: input.signatureType === 'drawn' ? input.signatureDataUrl : '',
    signatureType: input.signatureType,
    signedName,
    isLocked: true,
    sheetSynced: false,
    sheetSyncedRow: '',
    submittedAt: serverTimestamp(),
  };

  const path = `forms/${input.formId}/submissions/${submissionId}`;
  try {
    await setDoc(doc(db, 'forms', input.formId, 'submissions', submissionId), payload);
    const localReceipt: FormSubmission = {
      id: submissionId,
      ...payload,
      submittedAt: null,
      submittedAtIso,
    };
    try {
      localStorage.setItem(`soie_locked_${input.formId}`, JSON.stringify(localReceipt));
    } catch {
      // Ignore storage quota issues safely
    }
    return localReceipt;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function markSubmissionSheetSynced(
  formId: string,
  submissionId: string,
  updatedRange: string,
): Promise<void> {
  const path = `forms/${formId}/submissions/${submissionId}`;
  try {
    await updateDoc(doc(db, 'forms', formId, 'submissions', submissionId), {
      sheetSynced: true,
      sheetSyncedRow: clamp(updatedRange, 80),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSubmission(formId: string, submissionId: string): Promise<void> {
  const path = `forms/${formId}/submissions/${submissionId}`;
  try {
    await deleteDoc(doc(db, 'forms', formId, 'submissions', submissionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function getSavedCustomerReceipt(formId: string): FormSubmission | null {
  try {
    const raw = localStorage.getItem(`soie_locked_${formId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FormSubmission;
    if (parsed && parsed.formId === formId && parsed.isLocked) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}
