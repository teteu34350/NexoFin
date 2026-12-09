import { db } from '../db/database';
import type { PaymentMethod, Transaction, TransactionType } from '../types';
import { newId, nowISO } from '../utils/id';
import { transactionSchema, validate } from './schemas';

export interface TransactionInput {
  type: TransactionType;
  description: string;
  amount: number; // centavos
  date: string;
  accountId: string;
  toAccountId?: string;
  categoryId?: string;
  paymentMethod?: PaymentMethod;
  notes?: string;
  recurrenceId?: string;
  recurrenceDate?: string;
}

function clean(input: TransactionInput): TransactionInput {
  const isTransfer = input.type === 'transfer';
  return {
    ...input,
    description: input.description.trim(),
    notes: input.notes?.trim() || undefined,
    toAccountId: isTransfer ? input.toAccountId : undefined,
    categoryId: isTransfer ? undefined : input.categoryId,
    paymentMethod: input.type === 'expense' ? input.paymentMethod : isTransfer ? undefined : input.paymentMethod,
  };
}

async function assertReferences(tx: Transaction) {
  const acc = await db.accounts.get(tx.accountId);
  if (!acc) throw new Error('Conta não encontrada.');
  if (tx.toAccountId && !(await db.accounts.get(tx.toAccountId))) throw new Error('Conta de destino não encontrada.');
  if (tx.categoryId) {
    const cat = await db.categories.get(tx.categoryId);
    if (!cat) throw new Error('Categoria não encontrada.');
    if (cat.kind !== tx.type) throw new Error('A categoria não corresponde ao tipo do lançamento.');
  }
}

/** Cria (sem id) ou atualiza (com id) um lançamento, validando tudo antes de gravar. */
export async function saveTransaction(input: TransactionInput, id?: string): Promise<Transaction> {
  const now = nowISO();
  const existing = id ? await db.transactions.get(id) : undefined;
  if (id && !existing) throw new Error('Lançamento não encontrado.');
  const record = validate(transactionSchema, {
    ...clean(input),
    id: existing?.id ?? newId(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    demo: existing?.demo,
  }) as Transaction;
  await assertReferences(record);
  await db.transactions.put(record);
  return record;
}

export async function deleteTransaction(id: string) {
  await db.transactions.delete(id);
}

export async function deleteTransactions(ids: string[]) {
  await db.transactions.bulkDelete(ids);
}

/** Duplica um lançamento (sem vínculo com recorrência). */
export async function duplicateTransaction(id: string, date?: string): Promise<Transaction> {
  const tx = await db.transactions.get(id);
  if (!tx) throw new Error('Lançamento não encontrado.');
  const { id: _id, createdAt: _c, updatedAt: _u, recurrenceId: _r, recurrenceDate: _rd, demo: _d, ...rest } = tx;
  return saveTransaction({ ...rest, date: date ?? tx.date });
}

export async function lastUsedAccountId(): Promise<string | undefined> {
  const last = await db.transactions.orderBy('date').last();
  return last?.accountId;
}
