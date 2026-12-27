/**
 * Resolves per-category presentation metadata (name + icon + color + order).
 *
 * The metadata lives in each category's index `_.mdx` front-matter (`name`, `icon`,
 * `color`, `order`), which already flows to the client as the `data` of the `isIndex` SpecMeta
 * via GET /api/specs (SpecsProvider). So we derive a lookup from the existing specs —
 * no extra fetch or provider is needed. Updates arrive live because SpecsProvider
 * refetches on watcher fs events.
 */
import { useMemo } from 'react';
import { useSpecs } from '../components/SpecsProvider';
import { hashCategoryColor } from '../pages/categoryColor';

export interface CategoryStyle {
  name?: string;
  icon?: string;
  color?: string;
  /** Position among sibling categories; categories without one come last, by name. */
  order?: number;
}

export interface UseCategoryStyles {
  /** category -> { name?, icon?, color? } from the index front-matter. */
  styles: Map<string, CategoryStyle>;
  /** User-set color when present, otherwise the deterministic hash fallback. */
  categoryColor: (category: string) => string;
  /** User-set lucide icon name, or undefined when none is set. */
  categoryIcon: (category: string) => string | undefined;
  /** User-set sidebar display name, or undefined when none is set. */
  categoryName: (category: string) => string | undefined;
  /** Sort sibling categories: by `order`, then by path. */
  compareCategories: (a: string, b: string) => number;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : undefined;
}

export function useCategoryStyles(): UseCategoryStyles {
  const { specs } = useSpecs();

  const styles = useMemo(() => {
    const map = new Map<string, CategoryStyle>();
    for (const s of specs) {
      if (!s.isIndex) continue;
      const name = asString(s.data['name']);
      const icon = asString(s.data['icon']);
      const color = asString(s.data['color']);
      const rawOrder = s.data['order'];
      const order = typeof rawOrder === 'number' ? rawOrder : undefined;
      if (name === undefined && icon === undefined && color === undefined && order === undefined) {
        continue;
      }
      map.set(s.category, { name, icon, color, order });
    }
    return map;
  }, [specs]);

  return useMemo(
    () => ({
      styles,
      categoryColor: (category: string) =>
        styles.get(category)?.color ?? hashCategoryColor(category),
      categoryIcon: (category: string) => styles.get(category)?.icon,
      categoryName: (category: string) => styles.get(category)?.name,
      compareCategories: (a: string, b: string) => {
        const orderA = styles.get(a)?.order ?? Number.MAX_VALUE;
        const orderB = styles.get(b)?.order ?? Number.MAX_VALUE;
        return orderA - orderB || a.localeCompare(b);
      },
    }),
    [styles],
  );
}
