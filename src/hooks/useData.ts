import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db } from '../db/database';
import type { Account, Category, Transaction } from '../types';

/** Consultas reativas: a interface atualiza sozinha quando o banco muda. */

export function useAccounts(includeArchived = true): Account[] | undefined {
  return useLiveQuery(async () => {
    const all = await db.accounts.toArray();
    const sorted = all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return includeArchived ? sorted : sorted.filter((a) => !a.archived);
  }, [includeArchived]);
}

export function useCategories(): Category[] | undefined {
  return useLiveQuery(() => db.categories.toArray().then((c) => c.sort((a, b) => Number(b.builtIn) - Number(a.builtIn) || a.name.localeCompare(b.name, 'pt-BR'))), []);
}

export function useTransactions(): Transaction[] | undefined {
  return useLiveQuery(() => db.transactions.toArray(), []);
}

export function useRecurrences() {
  return useLiveQuery(() => db.recurrences.toArray(), []);
}

export function useGoals() {
  return useLiveQuery(() => db.goals.toArray(), []);
}

export function useGoalContributions() {
  return useLiveQuery(() => db.goalContributions.toArray(), []);
}

export function useBudgets(month: string) {
  return useLiveQuery(() => db.budgets.where('month').equals(month).toArray(), [month]);
}

export function useBackupLogs() {
  return useLiveQuery(() => db.backupLogs.orderBy('date').reverse().toArray(), []);
}

export function useById<T extends { id: string }>(items: T[] | undefined) {
  return useMemo(() => new Map((items ?? []).map((i) => [i.id, i])), [items]);
}
