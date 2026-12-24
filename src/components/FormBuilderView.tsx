import { useEffect, useState } from 'react';
import { ArrowLeft, ImagePlus, Plus, Trash2 } from 'lucide-react';
import { compressImageFile } from '../lib/imageUtils';
import {
  createProductForm,
  getFormAssetsByIds,
  updateProductForm,
  type DraftAssetInput,
} from '../lib/firestoreService';
import { parseFriendlyError } from '../lib/firebase';
import {
  DEFAULT_GOOGLE_SHEET_ID,
  formatFormDisplayTitle,
  generateSafeId,
  SCHEMA_LIMITS,
  type ProductForm,
} from '../types/models';

interface DraftProductItem {
  id: string;
  styleNo: string;
  description: string;
  existingAssetId: string;
  existingDataUrl: string;
  newAsset: DraftAssetInput | null;
}

interface FormBuilderViewProps {
  ownerId: string;
  ownerName: string;
  defaultSpreadsheetId: string;
  editingForm?: ProductForm | null;
  onSaved: (form: ProductForm, isEdit: boolean) => void;
  onCancel: () => void;
}

function makeEmptyItem(): DraftProductItem {
  return {
    id: generateSafeId('spec'),
    styleNo: '',
    description: '',
    existingAssetId: '',
    existingDataUrl: '',
    newAsset: null,
  };
}

export function FormBuilderView({
  ownerId,
  ownerName,
  defaultSpreadsheetId,
  editingForm,
  onSaved,
  onCancel,
}: FormBuilderViewProps) {
  const isEditMode = Boolean(editingForm);

  const [formTitle, setFormTitle] = useState(() =>
    editingForm ? formatFormDisplayTitle(editingForm) : '',
  );
  const [items, setItems] = useState<DraftProductItem[]>(() =>
    editingForm
      ? editingForm.specItems.map((s) => ({
          id: s.id,
          styleNo: s.title,
          description: s.description,
          existingAssetId: s.assetId || '',
          existingDataUrl: '',
          newAsset: null,
        }))
      : [makeEmptyItem()],
  );
  const [loadingExistingPhotos, setLoadingExistingPhotos] = useState(isEditMode);
  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!editingForm) {
      setLoadingExistingPhotos(false);
      return;
    }
    let active = true;
    const loadAssets = async () => {
      setLoadingExistingPhotos(true);
      try {
        const assetIds = editingForm.specItems.map((s) => s.assetId).filter(Boolean);
        if (assetIds.length > 0) {
          const loaded = await getFormAssetsByIds(editingForm.id, assetIds);
          if (!active) return;
          setItems((prev) =>
            prev.map((item) =>
              item.existingAssetId && loaded[item.existingAssetId]
                ? { ...item, existingDataUrl: loaded[item.existingAssetId] }
                : item,
            ),
          );
        }
      } catch (err) {
        if (active) setError(parseFriendlyError(err));
      } finally {
        if (active) setLoadingExistingPhotos(false);
      }
    };
    loadAssets();
    return () => {
      active = false;
    };
  }, [editingForm]);

  const updateItem = (id: string, patch: Partial<DraftProductItem>) => {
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
        newAsset: {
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

  const handleRemoveImage = (id: string) => {
    updateItem(id, {
      newAsset: null,
      existingAssetId: '',
      existingDataUrl: '',
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanTitle = formTitle.trim();
    if (!cleanTitle) {
      setError('Please enter the Product / Style Title (e.g. SS-27 or AW-27).');
      return;
    }

    if (items.some((i) => !i.styleNo.trim())) {
      setError('Please enter the Style No. for every product.');
      return;
    }

    const styleList = items.map((i) => i.styleNo.trim());
    const firstStyle = styleList[0];
    const autoTitle = cleanTitle.slice(0, SCHEMA_LIMITS.titleMax);
    const joinedStyles = styleList.join(', ').slice(0, SCHEMA_LIMITS.styleCodeMax);

    setSubmitting(true);
    try {
      if (editingForm) {
        const updated = await updateProductForm({
          form: editingForm,
          title: autoTitle,
          poNumber: firstStyle.slice(0, SCHEMA_LIMITS.poNumberMax),
          styleCode: joinedStyles,
          specItems: items.map((item) => ({
            id: item.id,
            title: item.styleNo.trim(),
            category: '',
            description: item.description.trim(),
            question: 'Do you approve this product for launch?',
            assetId: item.newAsset ? item.newAsset.id : item.existingAssetId,
            asset: item.newAsset,
          })),
        });
        onSaved(updated, true);
      } else {
        const created = await createProductForm({
          ownerId,
          ownerName,
          title: autoTitle,
          poNumber: firstStyle.slice(0, SCHEMA_LIMITS.poNumberMax),
          styleCode: joinedStyles,
          season: '',
          fabricSummary: '',
          launchNotes: '',
          referenceFileName: '',
          referenceAsset: null,
          spreadsheetId: defaultSpreadsheetId || DEFAULT_GOOGLE_SHEET_ID,
          specItems: items.map((item) => ({
            id: item.id,
            title: item.styleNo.trim(),
            category: '',
            description: item.description.trim(),
            question: 'Do you approve this product for launch?',
            assetId: item.newAsset?.id ?? '',
            asset: item.newAsset,
          })),
        });
        onSaved(created, false);
      }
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

        <span className="text-xs font-semibold text-[#6e6767] tabular-nums">
          {items.length} / {SCHEMA_LIMITS.maxSpecItems} Products
        </span>
      </div>

      {isEditMode && (
        <div className="px-4 py-3 text-xs font-medium text-[#363333] bg-[#fcf4f5] border border-[#ecc9cd] rounded-md">
          Editing existing form — any changes or new products you save will appear immediately on
          the <strong>same customer link</strong>.
        </div>
      )}

      {error && (
        <div
          className="px-4 py-3 text-sm text-[#912018] bg-[#fef3f2] border border-[#fecdca] rounded-md"
          role="alert"
        >
          {error}
        </div>
      )}

      {/* Product / Style Title */}
      <section className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-7 shadow-xs focus-within:border-[#c9959a] transition-colors">
        <label htmlFor="product-style-title" className="block text-sm font-bold text-[#363333] mb-1.5">
          Product / Style Title <span className="text-[#9b4b54]">*</span>
        </label>
        <input
          id="product-style-title"
          type="text"
          required
          maxLength={SCHEMA_LIMITS.titleMax}
          value={formTitle}
          onChange={(e) => setFormTitle(e.target.value)}
          placeholder="e.g. SS-27 or AW-27"
          className="w-full px-3.5 py-2.5 bg-[#faf8f7] border-0 border-b border-[#d8cfce] rounded-t text-sm font-bold text-[#363333] placeholder:text-[#8e8484] placeholder:font-normal focus:outline-none focus:border-b-2 focus:border-[#9b4b54]"
        />
        <p className="mt-1.5 text-xs text-[#6e6767]">
          All products added below (Product 1, Product 2, ...) will be grouped under this title.
        </p>
      </section>

      {/* Product Cards: ONLY Style No., Description, and Photo */}
      <div className="space-y-4">
        {items.map((item, idx) => {
          const previewSrc = item.newAsset?.dataUrl || item.existingDataUrl;
          const isLoadingPhoto =
            loadingExistingPhotos && Boolean(item.existingAssetId) && !previewSrc;

          return (
            <section
              key={item.id}
              className="bg-white border border-[#e7e0df] rounded-lg p-6 sm:p-7 space-y-5 shadow-xs focus-within:border-[#c9959a] transition-colors"
            >
              <div className="flex items-center justify-between gap-3 border-b border-[#efe9e8] pb-3">
                <h3 className="text-sm font-bold text-[#363333]">
                  Product {idx + 1}
                </h3>
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveItem(item.id)}
                    aria-label="Remove product"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6e6767] hover:text-[#912018] transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete
                  </button>
                )}
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-bold text-[#363333] mb-1.5">
                    Style No. <span className="text-[#9b4b54]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={item.styleNo}
                    onChange={(e) => updateItem(item.id, { styleNo: e.target.value })}
                    placeholder="Enter style number"
                    className="w-full px-3.5 py-2.5 bg-[#faf8f7] border-0 border-b border-[#d8cfce] rounded-t text-sm font-mono font-bold text-[#363333] placeholder:text-[#8e8484] placeholder:font-sans placeholder:font-normal focus:outline-none focus:border-b-2 focus:border-[#9b4b54]"
                  />
                </div>

                <div>
                  <label className="block text-sm font-bold text-[#363333] mb-1.5">
                    Description
                  </label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={item.description}
                    onChange={(e) => updateItem(item.id, { description: e.target.value })}
                    placeholder="Enter garment description"
                    className="w-full px-3.5 py-2.5 bg-[#faf8f7] border border-[#e7e0df] rounded text-sm text-[#363333] placeholder:text-[#8e8484] focus:outline-none focus:border-[#9b4b54]"
                  />
                </div>

                <div>
                  <span className="block text-sm font-bold text-[#363333] mb-1.5">
                    Photo
                  </span>
                  {previewSrc ? (
                    <div className="space-y-2.5">
                      <div className="relative bg-[#faf8f7] border border-[#e7e0df] rounded-md overflow-hidden max-w-md">
                        <img
                          src={previewSrc}
                          alt={item.styleNo || `Product ${idx + 1}`}
                          className="w-full max-h-72 object-contain"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveImage(item.id)}
                          className="absolute top-2 right-2 px-2.5 py-1 text-xs font-medium text-white bg-[#363333]/80 hover:bg-[#363333] rounded transition-colors"
                        >
                          Remove
                        </button>
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#9b4b54] hover:text-[#833d45] cursor-pointer">
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="sr-only"
                          onChange={(e) => handleItemImageSelect(item.id, e.target.files?.[0])}
                        />
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>{uploadingId === item.id ? 'Uploading...' : 'Replace photo'}</span>
                      </label>
                    </div>
                  ) : isLoadingPhoto ? (
                    <div className="h-32 max-w-xs bg-[#f2ecec] rounded-md animate-pulse" />
                  ) : (
                    <label className="inline-flex items-center gap-2.5 px-4 py-3 bg-[#faf8f7] border border-dashed border-[#c9bebe] hover:border-[#9b4b54] rounded-md cursor-pointer transition-colors text-sm font-medium text-[#5b5555]">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        className="sr-only"
                        onChange={(e) => handleItemImageSelect(item.id, e.target.files?.[0])}
                      />
                      <ImagePlus className="w-4 h-4 text-[#6e6767]" />
                      <span>
                        {uploadingId === item.id ? 'Uploading photo...' : 'Upload product photo'}
                      </span>
                    </label>
                  )}
                </div>
              </div>
            </section>
          );
        })}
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
          {items.length >= SCHEMA_LIMITS.maxSpecItems
            ? `Maximum ${SCHEMA_LIMITS.maxSpecItems} products reached`
            : 'Add Another Product'}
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
            {submitting
              ? 'Saving...'
              : isEditMode
                ? 'Save Changes'
                : 'Save & Send Link'}
          </button>
        </div>
      </div>
    </form>
  );
}
