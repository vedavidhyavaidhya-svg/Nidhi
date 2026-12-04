import { CATEGORIES, SUB_CATEGORIES, type ExpenseCategory } from '../types/expense';
import type { CustomSubCategoryMap } from './storage';

/**
 * Sentinel key stored inside customSubCategories once Admin manages
 * the full category/sub-category catalog. Allows editing, reordering,
 * and deleting built-in default categories/sub-categories while staying
 * 100% compatible with existing Firestore security rules and documents.
 */
export const CATALOG_MANAGED_KEY = 'nidhiCatalogManaged';
const LEGACY_CATALOG_MANAGED_KEY = '__catalog_v1__';

export const MAX_CATEGORIES = 30;
export const MAX_SUBCATEGORIES_PER_CATEGORY = 30;

export interface EditableSubCategoryRow {
  id: string;
  originalName: string;
  name: string;
}

export interface EditableCategoryRow {
  id: string;
  originalName: string;
  name: string;
  subCategories: EditableSubCategoryRow[];
}

export interface CategoryCatalogChanges {
  changed: boolean;
  addedCategories: string[];
  renamedCategories: Array<{ from: string; to: string }>;
  deletedCategories: string[];
  addedSubCategories: Array<{ category: string; subCategory: string }>;
  renamedSubCategories: Array<{ category: string; from: string; to: string }>;
  deletedSubCategories: Array<{ category: string; subCategory: string }>;
}

export function isManagedCategoryCatalog(customSubs: CustomSubCategoryMap): boolean {
  const marker = customSubs?.[CATALOG_MANAGED_KEY] ?? customSubs?.[LEGACY_CATALOG_MANAGED_KEY];
  return Array.isArray(marker) && marker.length > 0;
}

export function isReservedCatalogKey(key: string): boolean {
  return (
    key === CATALOG_MANAGED_KEY ||
    key === LEGACY_CATALOG_MANAGED_KEY ||
    /^__.*__$/.test(key)
  );
}

function dedupeStringsCaseInsensitive(items: string[], maxLen: number, limit: number): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of items) {
    if (typeof raw !== 'string') continue;
    const trimmed = raw.trim().slice(0, maxLen);
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
    if (out.length >= limit) break;
  }
  return out;
}

export function resolveActiveCategories(
  customCategories: string[],
  customSubs: CustomSubCategoryMap
): ExpenseCategory[] {
  if (isManagedCategoryCatalog(customSubs)) {
    const cleaned = dedupeStringsCaseInsensitive(customCategories, 40, MAX_CATEGORIES);
    return cleaned.length > 0 ? cleaned : [...CATEGORIES];
  }
  return dedupeStringsCaseInsensitive([...CATEGORIES, ...customCategories], 40, MAX_CATEGORIES);
}

export function resolveSubCategoriesForCategory(
  category: ExpenseCategory,
  customSubs: CustomSubCategoryMap
): string[] {
  if (!category) return [];
  if (isManagedCategoryCatalog(customSubs)) {
    const raw = Array.isArray(customSubs[category]) ? customSubs[category] : [];
    return dedupeStringsCaseInsensitive(raw, 60, MAX_SUBCATEGORIES_PER_CATEGORY);
  }
  const builtIn = SUB_CATEGORIES[category] || [];
  const custom = Array.isArray(customSubs[category]) ? customSubs[category] : [];
  return dedupeStringsCaseInsensitive(
    [...builtIn, ...custom],
    60,
    MAX_SUBCATEGORIES_PER_CATEGORY
  );
}

export function createCatalogItemId(prefix: string, seed: string): string {
  const slug = seed
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 20);
  return `${prefix}-${slug || 'item'}-${Math.random().toString(36).slice(2, 7)}`;
}

export function buildEditableCategoryCatalog(
  customCategories: string[],
  customSubs: CustomSubCategoryMap
): EditableCategoryRow[] {
  const activeCats = resolveActiveCategories(customCategories, customSubs);
  return activeCats.map((catName, idx) => {
    const subs = resolveSubCategoriesForCategory(catName, customSubs);
    return {
      id: `cat-${idx}-${catName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      originalName: catName,
      name: catName,
      subCategories: subs.map((subName, sIdx) => ({
        id: `sub-${idx}-${sIdx}-${subName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
        originalName: subName,
        name: subName,
      })),
    };
  });
}

export function previewCatalogFromRows(rows: EditableCategoryRow[]): {
  categories: ExpenseCategory[];
  customSubs: CustomSubCategoryMap;
} {
  const categories: ExpenseCategory[] = [];
  const customSubs: CustomSubCategoryMap = {
    [CATALOG_MANAGED_KEY]: ['1'],
  };

  for (const row of rows) {
    const name = row.name.trim().slice(0, 40);
    if (!name) continue;
    categories.push(name);
    const subs = dedupeStringsCaseInsensitive(
      row.subCategories.map((s) => s.name),
      60,
      MAX_SUBCATEGORIES_PER_CATEGORY
    );
    customSubs[name] = subs.length > 0 ? subs : ['General'];
  }

  return {
    categories: categories.length > 0 ? categories : [...CATEGORIES],
    customSubs,
  };
}

export function serializeManagedCategoryCatalog(
  initialRows: EditableCategoryRow[],
  editedRows: EditableCategoryRow[]
): {
  error: string | null;
  customCategories: string[];
  customSubCategories: CustomSubCategoryMap;
  changes: CategoryCatalogChanges;
} {
  const emptyChanges: CategoryCatalogChanges = {
    changed: false,
    addedCategories: [],
    renamedCategories: [],
    deletedCategories: [],
    addedSubCategories: [],
    renamedSubCategories: [],
    deletedSubCategories: [],
  };

  if (editedRows.length === 0) {
    return {
      error: 'Keep at least one category.',
      customCategories: [],
      customSubCategories: {},
      changes: emptyChanges,
    };
  }

  if (editedRows.length > MAX_CATEGORIES) {
    return {
      error: `Maximum ${MAX_CATEGORIES} categories allowed.`,
      customCategories: [],
      customSubCategories: {},
      changes: emptyChanges,
    };
  }

  const seenCats = new Set<string>();
  const customCategories: string[] = [];
  const customSubCategories: CustomSubCategoryMap = {
    [CATALOG_MANAGED_KEY]: ['1'],
  };

  const changes: CategoryCatalogChanges = {
    changed: false,
    addedCategories: [],
    renamedCategories: [],
    deletedCategories: [],
    addedSubCategories: [],
    renamedSubCategories: [],
    deletedSubCategories: [],
  };

  const initialById = new Map(initialRows.map((r) => [r.id, r]));
  const editedById = new Map(editedRows.map((r) => [r.id, r]));

  for (const row of editedRows) {
    const cleanCat = row.name.trim().slice(0, 40);
    if (!cleanCat) {
      return {
        error: 'Every category needs a name.',
        customCategories: [],
        customSubCategories: {},
        changes: emptyChanges,
      };
    }
    if (isReservedCatalogKey(cleanCat)) {
      return {
        error: 'That category name is reserved.',
        customCategories: [],
        customSubCategories: {},
        changes: emptyChanges,
      };
    }
    const lowerCat = cleanCat.toLowerCase();
    if (seenCats.has(lowerCat)) {
      return {
        error: `Duplicate category name: "${cleanCat}"`,
        customCategories: [],
        customSubCategories: {},
        changes: emptyChanges,
      };
    }
    seenCats.add(lowerCat);
    customCategories.push(cleanCat);

    const seenSubs = new Set<string>();
    const cleanSubs: string[] = [];
    for (const sub of row.subCategories) {
      const cleanSub = sub.name.trim().slice(0, 60);
      if (!cleanSub) {
        return {
          error: `Empty sub-category inside "${cleanCat}".`,
          customCategories: [],
          customSubCategories: {},
          changes: emptyChanges,
        };
      }
      const lowerSub = cleanSub.toLowerCase();
      if (seenSubs.has(lowerSub)) {
        return {
          error: `Duplicate sub-category "${cleanSub}" in "${cleanCat}".`,
          customCategories: [],
          customSubCategories: {},
          changes: emptyChanges,
        };
      }
      seenSubs.add(lowerSub);
      cleanSubs.push(cleanSub);
    }

    if (cleanSubs.length > MAX_SUBCATEGORIES_PER_CATEGORY) {
      return {
        error: `Maximum ${MAX_SUBCATEGORIES_PER_CATEGORY} sub-categories per category ("${cleanCat}").`,
        customCategories: [],
        customSubCategories: {},
        changes: emptyChanges,
      };
    }

    if (cleanSubs.length > 0) {
      customSubCategories[cleanCat] = cleanSubs;
    }

    const origCat = initialById.get(row.id);
    if (!origCat) {
      changes.addedCategories.push(cleanCat);
      for (const s of cleanSubs) {
        changes.addedSubCategories.push({ category: cleanCat, subCategory: s });
      }
    } else {
      if (origCat.originalName !== cleanCat) {
        changes.renamedCategories.push({ from: origCat.originalName, to: cleanCat });
      }
      const origSubsById = new Map(origCat.subCategories.map((s) => [s.id, s]));
      const nextSubsById = new Map(row.subCategories.map((s) => [s.id, s]));

      for (const s of row.subCategories) {
        const cleanSub = s.name.trim().slice(0, 60);
        const origSub = origSubsById.get(s.id);
        if (!origSub) {
          changes.addedSubCategories.push({ category: cleanCat, subCategory: cleanSub });
        } else if (origSub.originalName !== cleanSub) {
          changes.renamedSubCategories.push({
            category: cleanCat,
            from: origSub.originalName,
            to: cleanSub,
          });
        }
      }

      for (const origSub of origCat.subCategories) {
        if (!nextSubsById.has(origSub.id)) {
          changes.deletedSubCategories.push({
            category: cleanCat,
            subCategory: origSub.originalName,
          });
        }
      }
    }
  }

  for (const origCat of initialRows) {
    if (!editedById.has(origCat.id)) {
      changes.deletedCategories.push(origCat.originalName);
    }
  }

  changes.changed =
    changes.addedCategories.length > 0 ||
    changes.renamedCategories.length > 0 ||
    changes.deletedCategories.length > 0 ||
    changes.addedSubCategories.length > 0 ||
    changes.renamedSubCategories.length > 0 ||
    changes.deletedSubCategories.length > 0;

  return {
    error: null,
    customCategories,
    customSubCategories,
    changes,
  };
}
