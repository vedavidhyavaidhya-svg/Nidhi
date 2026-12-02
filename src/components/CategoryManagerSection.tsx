import {
  Check,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import {
  createCatalogItemId,
  MAX_CATEGORIES,
  MAX_SUBCATEGORIES_PER_CATEGORY,
  type EditableCategoryRow,
} from '../utils/categories';
import { triggerHaptic } from '../utils/haptics';

interface CategoryManagerSectionProps {
  rows: EditableCategoryRow[];
  onChangeRows: (next: EditableCategoryRow[]) => void;
}

export function CategoryManagerSection({
  rows,
  onChangeRows,
}: CategoryManagerSectionProps) {
  const [expandedCatId, setExpandedCatId] = useState<string | null>(null);
  const [showAddCategory, setShowAddCategory] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryFirstSub, setNewCategoryFirstSub] = useState('');
  const [sectionError, setSectionError] = useState<string | null>(null);

  // Inline category rename state
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [editingCatValue, setEditingCatValue] = useState('');
  const [confirmDeleteCatId, setConfirmDeleteCatId] = useState<string | null>(null);

  // Inline sub-category rename & add state
  const [editingSubKey, setEditingSubKey] = useState<string | null>(null);
  const [editingSubValue, setEditingSubValue] = useState('');
  const [newSubDraftByCat, setNewSubDraftByCat] = useState<Record<string, string>>({});

  const handleAddCategory = () => {
    const cleanCat = newCategoryName.trim().slice(0, 40);
    if (!cleanCat) {
      triggerHaptic('error');
      setSectionError('Enter a category name.');
      return;
    }
    if (rows.length >= MAX_CATEGORIES) {
      triggerHaptic('error');
      setSectionError(`Maximum ${MAX_CATEGORIES} categories allowed.`);
      return;
    }
    if (rows.some((r) => r.name.trim().toLowerCase() === cleanCat.toLowerCase())) {
      triggerHaptic('error');
      setSectionError(`Category "${cleanCat}" already exists.`);
      return;
    }

    const firstSub = newCategoryFirstSub.trim().slice(0, 60);
    const newCatId = createCatalogItemId('cat', cleanCat);
    const nextRow: EditableCategoryRow = {
      id: newCatId,
      originalName: '',
      name: cleanCat,
      subCategories: firstSub
        ? [
            {
              id: createCatalogItemId('sub', firstSub),
              originalName: '',
              name: firstSub,
            },
          ]
        : [],
    };

    triggerHaptic('saveSuccess');
    setSectionError(null);
    onChangeRows([...rows, nextRow]);
    setNewCategoryName('');
    setNewCategoryFirstSub('');
    setShowAddCategory(false);
    setExpandedCatId(newCatId);
  };

  const handleSaveCategoryRename = (catId: string) => {
    const clean = editingCatValue.trim().slice(0, 40);
    if (!clean) {
      triggerHaptic('error');
      setSectionError('Category name cannot be empty.');
      return;
    }
    const duplicate = rows.some(
      (r) => r.id !== catId && r.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) {
      triggerHaptic('error');
      setSectionError(`Category "${clean}" already exists.`);
      return;
    }

    triggerHaptic('selection');
    setSectionError(null);
    onChangeRows(rows.map((r) => (r.id === catId ? { ...r, name: clean } : r)));
    setEditingCatId(null);
    setEditingCatValue('');
  };

  const handleDeleteCategory = (catId: string) => {
    if (rows.length <= 1) {
      triggerHaptic('error');
      setSectionError('Keep at least one category.');
      return;
    }
    triggerHaptic('backspace');
    setSectionError(null);
    onChangeRows(rows.filter((r) => r.id !== catId));
    if (expandedCatId === catId) setExpandedCatId(null);
    if (editingCatId === catId) setEditingCatId(null);
    setConfirmDeleteCatId(null);
  };

  const handleAddSubCategory = (catId: string) => {
    const raw = (newSubDraftByCat[catId] || '').trim().slice(0, 60);
    if (!raw) {
      triggerHaptic('error');
      setSectionError('Enter a sub-category name.');
      return;
    }
    const targetCat = rows.find((r) => r.id === catId);
    if (!targetCat) return;

    if (targetCat.subCategories.length >= MAX_SUBCATEGORIES_PER_CATEGORY) {
      triggerHaptic('error');
      setSectionError(`Maximum ${MAX_SUBCATEGORIES_PER_CATEGORY} sub-categories per category.`);
      return;
    }
    if (targetCat.subCategories.some((s) => s.name.trim().toLowerCase() === raw.toLowerCase())) {
      triggerHaptic('error');
      setSectionError(`"${raw}" already exists under ${targetCat.name}.`);
      return;
    }

    triggerHaptic('saveSuccess');
    setSectionError(null);
    onChangeRows(
      rows.map((r) =>
        r.id === catId
          ? {
              ...r,
              subCategories: [
                ...r.subCategories,
                {
                  id: createCatalogItemId('sub', raw),
                  originalName: '',
                  name: raw,
                },
              ],
            }
          : r
      )
    );
    setNewSubDraftByCat((prev) => ({ ...prev, [catId]: '' }));
  };

  const handleSaveSubRename = (catId: string, subId: string) => {
    const clean = editingSubValue.trim().slice(0, 60);
    if (!clean) {
      triggerHaptic('error');
      setSectionError('Sub-category name cannot be empty.');
      return;
    }
    const targetCat = rows.find((r) => r.id === catId);
    if (!targetCat) return;

    const duplicate = targetCat.subCategories.some(
      (s) => s.id !== subId && s.name.trim().toLowerCase() === clean.toLowerCase()
    );
    if (duplicate) {
      triggerHaptic('error');
      setSectionError(`"${clean}" already exists under ${targetCat.name}.`);
      return;
    }

    triggerHaptic('selection');
    setSectionError(null);
    onChangeRows(
      rows.map((r) =>
        r.id === catId
          ? {
              ...r,
              subCategories: r.subCategories.map((s) =>
                s.id === subId ? { ...s, name: clean } : s
              ),
            }
          : r
      )
    );
    setEditingSubKey(null);
    setEditingSubValue('');
  };

  const handleDeleteSubCategory = (catId: string, subId: string) => {
    triggerHaptic('backspace');
    setSectionError(null);
    onChangeRows(
      rows.map((r) =>
        r.id === catId
          ? {
              ...r,
              subCategories: r.subCategories.filter((s) => s.id !== subId),
            }
          : r
      )
    );
    if (editingSubKey === `${catId}:${subId}`) {
      setEditingSubKey(null);
      setEditingSubValue('');
    }
  };

  return (
    <div className="pt-3 border-t border-m3-outline-variant/45 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Tag className="w-3.5 h-3.5 text-m3-primary shrink-0" strokeWidth={2.3} />
          <span className="font-display text-xs font-bold text-m3-on-surface-variant truncate">
            Categories &amp; sub-categories
          </span>
          <span className="text-[10px] font-semibold text-m3-on-surface-variant/80 tabular-nums">
            ({rows.length}/{MAX_CATEGORIES})
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('selection');
            setSectionError(null);
            setShowAddCategory((prev) => !prev);
          }}
          disabled={rows.length >= MAX_CATEGORIES}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-m3-primary-container/80 hover:bg-m3-primary-container text-m3-on-primary-container text-xs font-bold cursor-pointer disabled:opacity-45 shrink-0"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
          <span>Add category</span>
        </button>
      </div>

      <p className="text-[11px] text-m3-on-surface-variant leading-snug">
        Add, rename, or delete categories and sub-categories. Tap a category to manage its sub-categories. Renaming updates existing entries automatically.
      </p>

      {/* Inline Add New Category Form */}
      {showAddCategory && (
        <div className="p-3 rounded-2xl bg-m3-surface border border-m3-primary/45 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-display text-xs font-bold text-m3-on-surface">
              New category
            </span>
            <button
              type="button"
              onClick={() => {
                setShowAddCategory(false);
                setNewCategoryName('');
                setNewCategoryFirstSub('');
                setSectionError(null);
              }}
              aria-label="Cancel adding category"
              className="w-7 h-7 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <input
            type="text"
            maxLength={40}
            value={newCategoryName}
            onChange={(e) => {
              setSectionError(null);
              setNewCategoryName(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCategory();
              }
            }}
            placeholder="Category name (e.g. Education, Travel, Pets)"
            className="w-full h-10 px-3 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs font-semibold text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
          />

          <input
            type="text"
            maxLength={60}
            value={newCategoryFirstSub}
            onChange={(e) => setNewCategoryFirstSub(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCategory();
              }
            }}
            placeholder="Optional first sub-category (e.g. School Fees)"
            className="w-full h-10 px-3 rounded-xl bg-m3-surface-low border border-m3-outline-variant/70 text-xs text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
          />

          <button
            type="button"
            onClick={handleAddCategory}
            disabled={!newCategoryName.trim()}
            className="w-full h-9 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary font-display text-xs font-bold disabled:opacity-45 cursor-pointer"
          >
            Add category
          </button>
        </div>
      )}

      {sectionError && (
        <p className="text-xs font-semibold text-m3-error">{sectionError}</p>
      )}

      {/* Expandable Category List */}
      <div className="space-y-2">
        {rows.map((cat) => {
          const isExpanded = expandedCatId === cat.id;
          const isEditingCat = editingCatId === cat.id;
          const isConfirmingDelete = confirmDeleteCatId === cat.id;

          return (
            <div
              key={cat.id}
              className="rounded-2xl bg-m3-surface border border-m3-outline-variant/60 overflow-hidden"
            >
              {/* Category Header Row */}
              <div className="px-3 py-2.5 flex items-center gap-2">
                {isEditingCat ? (
                  <div className="flex-1 flex items-center gap-1.5 min-w-0">
                    <input
                      type="text"
                      autoFocus
                      maxLength={40}
                      value={editingCatValue}
                      onChange={(e) => {
                        setSectionError(null);
                        setEditingCatValue(e.target.value);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveCategoryRename(cat.id);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          setEditingCatId(null);
                        }
                      }}
                      aria-label="Edit category name"
                      className="flex-1 min-w-0 h-9 px-2.5 rounded-xl bg-m3-surface-low border border-m3-primary text-xs font-semibold text-m3-on-surface focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => handleSaveCategoryRename(cat.id)}
                      aria-label="Save category name"
                      className="w-8 h-8 rounded-full bg-m3-primary text-m3-on-primary flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" strokeWidth={2.6} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCatId(null);
                        setEditingCatValue('');
                      }}
                      aria-label="Cancel category edit"
                      className="w-8 h-8 rounded-full bg-m3-surface-container text-m3-on-surface-variant flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic('selection');
                        setConfirmDeleteCatId(null);
                        setExpandedCatId(isExpanded ? null : cat.id);
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                    >
                      <span className="font-display text-xs font-bold text-m3-on-surface truncate">
                        {cat.name}
                      </span>
                      <span className="text-[10px] font-semibold text-m3-on-surface-variant px-1.5 py-0.5 rounded-full bg-m3-surface-container shrink-0 tabular-nums">
                        {cat.subCategories.length}
                      </span>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {!isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setConfirmDeleteCatId(null);
                              setEditingCatId(cat.id);
                              setEditingCatValue(cat.name);
                            }}
                            aria-label={`Edit ${cat.name}`}
                            className="w-8 h-8 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:text-m3-primary hover:bg-m3-surface-high cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          {rows.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                triggerHaptic('selection');
                                setConfirmDeleteCatId(cat.id);
                              }}
                              aria-label={`Delete ${cat.name}`}
                              className="w-8 h-8 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:text-m3-error hover:bg-m3-error-container/60 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic('selection');
                              setExpandedCatId(isExpanded ? null : cat.id);
                            }}
                            aria-label={isExpanded ? `Collapse ${cat.name}` : `Expand ${cat.name}`}
                            className="w-8 h-8 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:bg-m3-surface-high cursor-pointer"
                          >
                            {isExpanded ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                        </>
                      ) : (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCatId(null)}
                            className="h-7 px-2.5 rounded-full bg-m3-surface-container text-m3-on-surface text-[11px] font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat.id)}
                            className="h-7 px-2.5 rounded-full bg-m3-error text-white dark:text-[#410E0B] text-[11px] font-bold cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>

              {/* Expanded Sub-Category Manager */}
              {isExpanded && (
                <div className="px-3 pb-3 pt-2 border-t border-m3-outline-variant/35 bg-m3-surface-low/65 space-y-2">
                  {cat.subCategories.length === 0 ? (
                    <p className="text-[11px] text-m3-on-surface-variant">
                      No sub-categories yet. Add one below (otherwise &ldquo;General&rdquo; is shown).
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {cat.subCategories.map((sub) => {
                        const subKey = `${cat.id}:${sub.id}`;
                        const isEditingSub = editingSubKey === subKey;

                        return (
                          <div
                            key={sub.id}
                            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-m3-surface border border-m3-outline-variant/45"
                          >
                            {isEditingSub ? (
                              <>
                                <input
                                  type="text"
                                  autoFocus
                                  maxLength={60}
                                  value={editingSubValue}
                                  onChange={(e) => {
                                    setSectionError(null);
                                    setEditingSubValue(e.target.value);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveSubRename(cat.id, sub.id);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      setEditingSubKey(null);
                                    }
                                  }}
                                  aria-label="Edit sub-category name"
                                  className="flex-1 min-w-0 h-8 px-2 rounded-lg bg-m3-surface-low border border-m3-primary text-xs text-m3-on-surface focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleSaveSubRename(cat.id, sub.id)}
                                  aria-label="Save sub-category name"
                                  className="w-7 h-7 rounded-full bg-m3-primary text-m3-on-primary flex items-center justify-center shrink-0 cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" strokeWidth={2.6} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingSubKey(null);
                                    setEditingSubValue('');
                                  }}
                                  aria-label="Cancel sub-category edit"
                                  className="w-7 h-7 rounded-full bg-m3-surface-container text-m3-on-surface-variant flex items-center justify-center shrink-0 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <>
                                <span className="flex-1 min-w-0 text-xs text-m3-on-surface truncate">
                                  {sub.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    triggerHaptic('selection');
                                    setEditingSubKey(subKey);
                                    setEditingSubValue(sub.name);
                                  }}
                                  aria-label={`Edit ${sub.name}`}
                                  className="w-7 h-7 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:text-m3-primary hover:bg-m3-surface-high shrink-0 cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteSubCategory(cat.id, sub.id)}
                                  aria-label={`Delete ${sub.name}`}
                                  className="w-7 h-7 rounded-full flex items-center justify-center text-m3-on-surface-variant hover:text-m3-error hover:bg-m3-error-container/60 shrink-0 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Inline Add Sub-Category Input */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      maxLength={60}
                      value={newSubDraftByCat[cat.id] || ''}
                      onChange={(e) => {
                        setSectionError(null);
                        setNewSubDraftByCat((prev) => ({ ...prev, [cat.id]: e.target.value }));
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddSubCategory(cat.id);
                        }
                      }}
                      placeholder={`Add sub-category to ${cat.name}...`}
                      className="flex-1 min-w-0 h-9 px-3 rounded-xl bg-m3-surface border border-m3-outline-variant/70 text-xs text-m3-on-surface placeholder:text-m3-outline focus:outline-none focus:border-m3-primary"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddSubCategory(cat.id)}
                      disabled={!(newSubDraftByCat[cat.id] || '').trim()}
                      className="h-9 px-3 rounded-full bg-m3-primary hover:bg-m3-primary-hover text-m3-on-primary text-xs font-display font-bold inline-flex items-center gap-1 shrink-0 disabled:opacity-45 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={2.5} />
                      <span>Add</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
