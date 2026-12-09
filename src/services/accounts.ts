import { db } from '../db/database';
import type { Account, AccountType } from '../types';
import { newId, nowISO } from '../utils/id';
import { accountSchema, validate } from './schemas';

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  wallet: 'Carteira',
  cash: 'Dinheiro em espécie',
  checking: 'Conta corrente',
  savings: 'Poupança',
  reserve: 'Reserva financeira',
  investment: 'Investimentos',
  other: 'Outra',
};

export interface AccountInput {
  name: string;
  type: AccountType;
  initialBalance: number;
  color: string;
  archived?: boolean;
}

export async function saveAccount(input: AccountInput, id?: string): Promise<Account> {
  const now = nowISO();
  const existing = id ? await db.accounts.get(id) : undefined;
  const record = validate(accountSchema, {
    ...input,
    name: input.name.trim(),
    archived: input.archived ?? existing?.archived ?? false,
    id: existing?.id ?? newId(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    demo: existing?.demo,
  }) as Account;
  const dup = await db.accounts.filter((a) => a.id !== record.id && a.name.toLowerCase() === record.name.toLowerCase()).first();
  if (dup) throw new Error('Já existe uma conta com esse nome.');
  await db.accounts.put(record);
  return record;
}

export async function countAccountUsage(id: string): Promise<number> {
  const [a, b, r] = await Promise.all([
    db.transactions.where('accountId').equals(id).count(),
    db.transactions.where('toAccountId').equals(id).count(),
    db.recurrences.filter((x) => x.accountId === id).count(),
  ]);
  return a + b + r;
}

/**
 * Exclui uma conta. Se houver lançamentos vinculados, é obrigatório informar
 * para qual conta movê-los (`moveTo`) — nada é apagado silenciosamente.
 */
export async function deleteAccount(id: string, moveTo?: string) {
  const total = await db.accounts.count();
  if (total <= 1) throw new Error('Você precisa manter pelo menos uma conta.');
  await db.transaction('rw', db.accounts, db.transactions, db.recurrences, async () => {
    const usage = await countAccountUsage(id);
    if (usage > 0) {
      if (!moveTo || moveTo === id) throw new Error('Escolha para qual conta mover os lançamentos.');
      if (!(await db.accounts.get(moveTo))) throw new Error('Conta de destino não encontrada.');
      const now = nowISO();
      await db.transactions.where('accountId').equals(id).modify({ accountId: moveTo, updatedAt: now });
      await db.transactions.where('toAccountId').equals(id).modify({ toAccountId: moveTo, updatedAt: now });
      // Transferências que passaram a ter origem = destino perdem o sentido
      await db.transactions.filter((t) => t.type === 'transfer' && t.accountId === t.toAccountId).delete();
      await db.recurrences.filter((r) => r.accountId === id).modify({ accountId: moveTo, updatedAt: now });
    }
    await db.accounts.delete(id);
  });
}
