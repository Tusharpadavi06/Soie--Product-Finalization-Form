import { useState } from 'react';
import { ArrowLeft, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { compressImageFile } from '../lib/imageUtils';
import { createProductForm, type DraftAssetInput } from '../lib/firestoreService';
import { parseFriendlyError } from '../lib/firebase';
import {
  DEFAULT_GOOGLE_SHEET_ID,
  generateSafeId,
  SCHEMA_LIMITS,
  type ProductForm,
} from '../types/models';

interface DraftSpecItem {
  id: string;
  title: string;
  category: string;
  description: string;
  question: string;
  asset: DraftAssetInput | null;
}

interface FormBuilderViewProps {
  ownerId: string;
  ownerName: string;
  defaultSpreadsheetId: string;
  onCreated: (form: ProductForm) => void;
  onCancel: () => void;
}

function makeEmptyItem(): DraftSpecItem {
  return {
    id: generateSafeId('spec'),
    category: '',
    title: '',
    description: '',
    question: '',
    asset: null,
  };
}

export function FormBuilderView({
  ownerId,
  ownerName,
  defaultSpreadsheetId,
  onCreated,
  onCancel,
}: FormBuilderViewProps) {
  const [title, setTitle] = useState('');
  const [styleCode, setStyleCode] = useState('');
  const [items, setItems] = useState<DraftSpecItem[]>([makeEmptyItem()]);

  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateItem = (id: string, patch: Partial<DraftSpecItem>) => {
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  };

  const handleAddItem = () => {
    if (items.length >= SCHEMA_LIMITS.maxSpecItems) return;
    setItems((prev) => [...prev, makeEmptyItem()]);
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleItemImageSelect = async (id: string, file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploadingId(id);
    try {
      const compressed = await compressImageFile(file);
      updateItem(id, {
        asset: {
          id: generateSafeId('img'),
          fileName: compressed.fileName,
          mimeType: compressed.mimeType,
          dataUrl: compressed.dataUrl,
        },
      });
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setUploadingId(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = title.trim();
    const cleanStyleCode = styleCode.trim();
    if (!cleanTitle) {
      setError('Please enter a Product / Style Title.');
      return;
    }

    const preparedItems = items.map((item, idx) => ({
      ...item,
      title: item.title.trim() || `Item ${idx + 1}`,
      category: item.category.trim(),
      description: item.description.trim(),
      question: item.question.trim() || 'Do you approve this specification?',
    }));

    setSubmitting(true);
    try {
      // Keep poNumber populated silently from styleCode/title for Firestore schema compatibility
      const poFallback = cleanStyleCode || cleanTitle.slice(0, SCHEMA_LIMITS.poNumberMax);
      const created = await createProductForm({
        ownerId,
        ownerName,
        title: cleanTitle,
        poNumber: poFallback,
        styleCode: cleanStyleCode,
        season: '',
        fabricSummary: '',
        launchNotes: '',
        referenceFileName: '',
        referenceAsset: null,
        spreadsheetId: defaultSpreadsheetId || DEFAULT_GOOGLE_SHEET_ID,
        specItems: preparedItems.map((item) => ({
          id: item.id,
          title: item.title,
          category: item.category,
          description: item.description,
          question: item.question,
          assetId: item.asset?.id ?? '',
          asset: item.asset,
        })),
      });
      onCreated(created);
    } catch (err) {
      setError(parseFriendlyError(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="max-w-3xl mx-auto space-y-5 pb-12">
      <div className="flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#6e6767] hover:text-[#363333] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Forms
        </button>
      </div>

      {error && (
        <div
          className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md"
          role="alert"
        >
          {error}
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

      {/* Google-Form-style Header Card */}
      <section className="bg-white border border-[#e7e0df] rounded-lg overflow-hidden shadow-xs">
        <div className="h-2.5 w-full bg-[#efa4a9]" />
        <div className="p-6 sm:p-8 space-y-6">
          <div>
            <label htmlFor="pf-title" className="block text-sm font-bold text-[#363333] mb-1.5">
              Product / Style Title <span className="text-[#9b4b54]">*</span>
            </label>
            <input
              id="pf-title"
              type="text"
              required
              maxLength={SCHEMA_LIMITS.titleMax}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Enter product or style title"
              className="w-full pb-2.5 bg-transparent border-0 border-b border-[#d8cfce] text-2xl sm:text-3xl font-bold text-[#363333] placeholder:text-[#9c9292] placeholder:font-semibold focus:outline-none focus:border-b-2 focus:border-[#9b4b54]"
              style={{ fontFamily: 'var(--font-display)' }}
            />
          </div>

          <div>
            <label htmlFor="pf-style-code" className="block text-sm font-bold text-[#363333] mb-1.5">
              Style Number / Code
            </label>
            <input
              id="pf-style-code"
              type="text"
              maxLength={SCHEMA_LIMITS.styleCodeMax}
              value={styleCode}
              onChange={(e) => setStyleCode(e.target.value)}
              placeholder="Enter style number or code"
              className="w-full sm:max-w-sm pb-2 bg-transparent border-0 border-b border-[#d8cfce] text-sm font-mono font-bold text-[#363333] placeholder:text-[#9c9292] placeholder:font-normal focus:outline-none focus:border-b-2 focus:border-[#9b4b54]"
            />
          </div>
        </div>
      </section>

      {/* Google-Form-style Question / Garment Item Cards */}
      <div className="space-y-4">
        {items.map((item, idx) => (
          <section
            key={item.id}
            className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-7 space-y-5 shadow-xs focus-within:border-[#c9959a] transition-colors"
          >
            <div className="flex flex-col sm:flex-row sm:items-end gap-4">
              <div className="flex-1">
                <label className="block text-xs font-bold text-[#363333] mb-1.5">
                  Question / Spec Title {idx + 1}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={item.title}
                  onChange={(e) => updateItem(item.id, { title: e.target.value })}
                  placeholder={`Question / Spec Title ${idx + 1}`}
                  className="w-full px-3.5 py-2.5 bg-[#faf8f7] border-0 border-b border-[#d8cfce] rounded-t text-sm font-bold text-[#363333] placeholder:text-[#8e8484] placeholder:font-normal focus:outline-none focus:border-b-2 focus:border-[#9b4b54]"
                />
              </div>

              <div className="sm:w-52">
                <label className="block text-xs font-bold text-[#363333] mb-1.5">
                  Category
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={item.category}
                  onChange={(e) => updateItem(item.id, { category: e.target.value })}
                  placeholder="Category"
                  aria-label="Category"
                  className="w-full px-3.5 py-2.5 bg-[#faf8f7] border border-[#e7e0df] rounded text-sm font-semibold text-[#363333] placeholder:text-[#8e8484] placeholder:font-normal focus:outline-none focus:border-[#9b4b54]"
                />
              </div>
            </div>

            {/* Garment Photo Upload */}
            <div>
              {item.asset ? (
                <div className="relative bg-[#faf8f7] border border-[#e7e0df] rounded-md overflow-hidden max-w-md">
                  <img
                    src={item.asset.dataUrl}
                    alt={item.title || `Garment photo ${idx + 1}`}
                    className="w-full max-h-72 object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => updateItem(item.id, { asset: null })}
                    className="absolute top-2 right-2 px-2.5 py-1 text-xs font-medium text-white bg-[#363333]/80 hover:bg-[#363333] rounded transition-colors"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <label className="inline-flex items-center gap-2.5 px-4 py-2.5 bg-[#faf8f7] border border-dashed border-[#c9bebe] hover:border-[#9b4b54] rounded-md cursor-pointer transition-colors text-sm text-[#5b5555]">
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    onChange={(e) => handleItemImageSelect(item.id, e.target.files?.[0])}
                  />
                  <ImagePlus className="w-4 h-4 text-[#6e6767]" />
                  <span>
                    {uploadingId === item.id ? 'Uploading photo...' : 'Add garment photo'}
                  </span>
                </label>
              )}
            </div>

            <div className="space-y-3">
              <textarea
                rows={2}
                maxLength={600}
                value={item.description}
                onChange={(e) => updateItem(item.id, { description: e.target.value })}
                placeholder="Description / details (optional)"
                className="w-full px-0 py-1.5 bg-transparent border-0 border-b border-[#e7e0df] text-sm text-[#363333] placeholder:text-[#9c9292] focus:outline-none focus:border-b-2 focus:border-[#9b4b54] resize-none"
              />
              <input
                type="text"
                maxLength={300}
                value={item.question}
                onChange={(e) => updateItem(item.id, { question: e.target.value })}
                placeholder="Question for reviewer (optional)"
                className="w-full px-0 py-1.5 bg-transparent border-0 border-b border-[#e7e0df] text-sm text-[#363333] placeholder:text-[#9c9292] focus:outline-none focus:border-b-2 focus:border-[#9b4b54]"
              />
            </div>

            <div className="pt-3 border-t border-[#efe9e8] flex items-center justify-between gap-4">
              <span className="text-xs font-mono text-[#8e8484] tabular-nums">
                {String(idx + 1).padStart(2, '0')} / {SCHEMA_LIMITS.maxSpecItems}
              </span>
              {items.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveItem(item.id)}
                  aria-label="Remove item"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#6e6767] hover:text-[#912018] rounded transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              )}
            </div>
          </section>
        ))}
      </div>

      {/* Bottom Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
        <button
          type="button"
          disabled={items.length >= SCHEMA_LIMITS.maxSpecItems}
          onClick={handleAddItem}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-[#9b4b54] bg-white border border-[#e3c2c5] hover:bg-[#fcf4f5] rounded-md transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Add Question / Item
        </button>

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-4 py-2.5 text-sm font-medium text-[#363333] bg-white border border-[#d8cfce] hover:bg-[#f4efef] rounded-md transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting || uploadingId !== null}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-[#9b4b54] hover:bg-[#833d45] rounded-md transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {submitting ? 'Saving...' : 'Save & Send Link'}
          </button>
        </div>
      </div>
    </form>
  );
}
