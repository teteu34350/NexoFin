import { db } from '../db/database';
import type { Budget, MonthKey } from '../types';
import { newId, nowISO } from '../utils/id';
import { budgetSchema, validate } from './schemas';

/** Define o limite de uma categoria em um mês. Valor 0 remove o orçamento. */
export async function setBudget(month: MonthKey, categoryId: string, amount: number): Promise<Budget | null> {
  return db.transaction('rw', db.budgets, db.categories, async () => {
    const cat = await db.categories.get(categoryId);
    if (!cat || cat.kind !== 'expense') throw new Error('Orçamentos são definidos para categorias de despesa.');
    const existing = await db.budgets.where('[month+categoryId]').equals([month, categoryId]).first();
    if (amount <= 0) {
      if (existing) await db.budgets.delete(existing.id);
      return null;
    }
    const now = nowISO();
    const record = validate(budgetSchema, {
      id: existing?.id ?? newId(),
      month,
      categoryId,
      amount,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      demo: existing?.demo,
    }) as Budget;
    await db.budgets.put(record);
    return record;
  });
}

/** Copia os orçamentos de um mês para outro (substituindo os do destino com mesma categoria). */
export async function copyBudgets(from: MonthKey, to: MonthKey): Promise<number> {
  return db.transaction('rw', db.budgets, async () => {
    const source = await db.budgets.where('month').equals(from).toArray();
    const now = nowISO();
    for (const b of source) {
      const existing = await db.budgets.where('[month+categoryId]').equals([to, b.categoryId]).first();
      await db.budgets.put({ id: existing?.id ?? newId(), month: to, categoryId: b.categoryId, amount: b.amount, createdAt: existing?.createdAt ?? now, updatedAt: now });
    }
    return source.length;
  });
}

export async function clearBudgets(month: MonthKey) {
  await db.budgets.where('month').equals(month).delete();
}
