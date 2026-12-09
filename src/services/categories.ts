import { db } from '../db/database';
import type { Category, CategoryKind } from '../types';
import { newId, nowISO } from '../utils/id';
import { categorySchema, validate } from './schemas';

export interface CategoryInput {
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
}

export async function saveCategory(input: CategoryInput, id?: string): Promise<Category> {
  const now = nowISO();
  const existing = id ? await db.categories.get(id) : undefined;
  if (existing && existing.kind !== input.kind) {
    const used = await db.transactions.where('categoryId').equals(existing.id).count();
    if (used) throw new Error('Não é possível mudar o tipo de uma categoria já utilizada.');
  }
  const record = validate(categorySchema, {
    ...input,
    name: input.name.trim(),
    id: existing?.id ?? newId(),
    builtIn: existing?.builtIn ?? false,
    archived: existing?.archived ?? false,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    demo: existing?.demo,
  }) as Category;
  const dup = await db.categories
    .filter((c) => c.id !== record.id && c.kind === record.kind && c.name.toLowerCase() === record.name.toLowerCase())
    .first();
  if (dup) throw new Error('Já existe uma categoria com esse nome.');
  await db.categories.put(record);
  return record;
}

export async function countCategoryUsage(id: string) {
  const [t, r, b] = await Promise.all([
    db.transactions.where('categoryId').equals(id).count(),
    db.recurrences.filter((x) => x.categoryId === id).count(),
    db.budgets.filter((x) => x.categoryId === id).count(),
  ]);
  return t + r + b;
}

/** Exclui uma categoria, movendo lançamentos e recorrências para `moveTo`. Orçamentos da categoria são removidos. */
export async function deleteCategory(id: string, moveTo?: string) {
  await db.transaction('rw', db.categories, db.transactions, db.recurrences, db.budgets, async () => {
    const cat = await db.categories.get(id);
    if (!cat) return;
    const used = (await db.transactions.where('categoryId').equals(id).count()) + (await db.recurrences.filter((r) => r.categoryId === id).count());
    if (used > 0) {
      const target = moveTo ? await db.categories.get(moveTo) : undefined;
      if (!target || target.id === id) throw new Error('Escolha para qual categoria mover os lançamentos.');
      if (target.kind !== cat.kind) throw new Error('A categoria de destino deve ser do mesmo tipo.');
      const now = nowISO();
      await db.transactions.where('categoryId').equals(id).modify({ categoryId: moveTo, updatedAt: now });
      await db.recurrences.filter((r) => r.categoryId === id).modify({ categoryId: moveTo, updatedAt: now });
    }
    await db.budgets.filter((b) => b.categoryId === id).delete();
    await db.categories.delete(id);
  });
}
