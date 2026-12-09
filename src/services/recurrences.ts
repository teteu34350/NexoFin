import { db } from '../db/database';
import type { Account, Cents, Frequency, ISODate, PaymentMethod, Recurrence, Transaction } from '../types';
import { addDays, todayISO } from '../utils/dates';
import { newId, nowISO } from '../utils/id';
import { balanceAt } from '../utils/finance';
import { cashDateOf, type InvoiceConfig } from '../utils/invoices';
import { occurrencesBetween } from '../utils/recurrence';
import { recurrenceSchema, validate } from './schemas';

export interface RecurrenceInput {
  description: string;
  type: 'income' | 'expense';
  amount: number;
  categoryId: string;
  accountId: string;
  paymentMethod?: PaymentMethod;
  frequency: Frequency;
  startDate: ISODate;
  endDate?: ISODate;
  autoGenerate: boolean;
  active?: boolean;
  notes?: string;
}

export async function saveRecurrence(input: RecurrenceInput, id?: string): Promise<Recurrence> {
  const now = nowISO();
  const existing = id ? await db.recurrences.get(id) : undefined;
  const record = validate(recurrenceSchema, {
    ...input,
    description: input.description.trim(),
    notes: input.notes?.trim() || undefined,
    endDate: input.endDate || undefined,
    active: input.active ?? existing?.active ?? true,
    generatedUntil: existing?.generatedUntil,
    id: existing?.id ?? newId(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    demo: existing?.demo,
  }) as Recurrence;
  const cat = await db.categories.get(record.categoryId);
  if (!cat || cat.kind !== record.type) throw new Error('Escolha uma categoria válida.');
  if (!(await db.accounts.get(record.accountId))) throw new Error('Conta não encontrada.');
  await db.recurrences.put(record);
  return record;
}

export async function deleteRecurrence(id: string, deleteFutureGenerated = false) {
  await db.transaction('rw', db.recurrences, db.transactions, async () => {
    if (deleteFutureGenerated) {
      const today = todayISO();
      await db.transactions.where('recurrenceId').equals(id).filter((t) => t.date > today).delete();
    }
    await db.recurrences.delete(id);
  });
}

function buildTransaction(rec: Recurrence, date: ISODate, now: string): Transaction {
  return {
    id: newId(),
    type: rec.type,
    description: rec.description,
    amount: rec.amount,
    date,
    accountId: rec.accountId,
    categoryId: rec.categoryId,
    paymentMethod: rec.type === 'expense' ? rec.paymentMethod : undefined,
    notes: rec.notes,
    recurrenceId: rec.id,
    recurrenceDate: date,
    createdAt: now,
    updatedAt: now,
    demo: rec.demo,
  };
}

/**
 * Gera os lançamentos das recorrências automáticas cujo vencimento já chegou.
 *
 * Sem duplicações: cada ocorrência é identificada por (recorrência, data) e só
 * é criada se ainda não existir. `generatedUntil` marca até onde já foi
 * processado — se o usuário excluir um lançamento gerado, ele não volta.
 */
export async function processRecurrences(today = todayISO()): Promise<number> {
  let created = 0;
  await db.transaction('rw', db.recurrences, db.transactions, db.accounts, db.categories, async () => {
    const recs = await db.recurrences.toArray();
    const now = nowISO();
    for (const rec of recs) {
      if (!rec.active || !rec.autoGenerate) continue;
      if (rec.startDate > today) continue;
      // Ignora recorrências com referências quebradas (ex.: backup parcial)
      if (!(await db.accounts.get(rec.accountId)) || !(await db.categories.get(rec.categoryId))) continue;
      const from = rec.generatedUntil ? addDays(rec.generatedUntil, 1) : rec.startDate;
      if (from <= today) {
        for (const date of occurrencesBetween(rec, from, today)) {
          const exists = await db.transactions.where('[recurrenceId+recurrenceDate]').equals([rec.id, date]).count();
          if (!exists) {
            await db.transactions.add(buildTransaction(rec, date, now));
            created++;
          }
        }
      }
      if (rec.generatedUntil !== today) await db.recurrences.update(rec.id, { generatedUntil: today });
    }
  });
  return created;
}

/** Registra manualmente (ou antecipadamente) uma ocorrência como paga/recebida. */
export async function registerOccurrence(recurrenceId: string, date: ISODate): Promise<Transaction | null> {
  return db.transaction('rw', db.recurrences, db.transactions, async () => {
    const rec = await db.recurrences.get(recurrenceId);
    if (!rec) throw new Error('Recorrência não encontrada.');
    const exists = await db.transactions.where('[recurrenceId+recurrenceDate]').equals([rec.id, date]).first();
    if (exists) return null;
    const tx = buildTransaction(rec, date, nowISO());
    await db.transactions.add(tx);
    return tx;
  });
}

export interface Occurrence {
  recurrence: Recurrence;
  date: ISODate;
  transactionId?: string;
}

/** Ocorrências previstas no intervalo, indicando quais já viraram lançamento. */
export function listOccurrences(recs: Recurrence[], txs: Transaction[], from: ISODate, to: ISODate): Occurrence[] {
  const registered = new Map<string, string>();
  for (const t of txs) if (t.recurrenceId && t.recurrenceDate) registered.set(`${t.recurrenceId}|${t.recurrenceDate}`, t.id);
  const out: Occurrence[] = [];
  for (const rec of recs) {
    if (!rec.active) continue;
    for (const date of occurrencesBetween(rec, from, to, 200)) {
      out.push({ recurrence: rec, date, transactionId: registered.get(`${rec.id}|${date}`) });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

export interface PendingForecast {
  /** Vencimentos ainda não lançados, em ordem de data. */
  items: Occurrence[];
  expense: Cents;
  income: Cents;
  expenseCount: number;
  incomeCount: number;
}

/** Recorrências previstas no intervalo que ainda não viraram lançamento (inclui as atrasadas a partir de `from`). */
export function pendingForecast(recs: Recurrence[], txs: Transaction[], from: ISODate, to: ISODate): PendingForecast {
  const items = listOccurrences(recs, txs, from, to).filter((o) => !o.transactionId);
  const out: PendingForecast = { items, expense: 0, income: 0, expenseCount: 0, incomeCount: 0 };
  for (const o of items) {
    if (o.recurrence.type === 'expense') {
      out.expense += o.recurrence.amount;
      out.expenseCount++;
    } else {
      out.income += o.recurrence.amount;
      out.incomeCount++;
    }
  }
  return out;
}

export interface MonthForecast extends PendingForecast {
  /** Entradas e despesas já lançadas no mês. */
  postedIncome: Cents;
  postedExpense: Cents;
  /** Resultado previsto do mês: (entradas lançadas + previstas) − (despesas lançadas + previstas). */
  value: Cents;
}

/**
 * Previsão considerando apenas o próprio mês: não inclui saldo de meses anteriores
 * nem saldo inicial das contas. Transferências não contam (só mudam o dinheiro de lugar).
 */
/**
 * Sobra acumulada antes de uma data: o saldo de todas as contas no dia anterior
 * (saldo inicial + entradas − despesas; transferências se anulam). Usada quando o usuário
 * liga "Levar sobra para o próximo mês".
 */
export function carryOverBefore(accounts: Account[], txs: Transaction[], before: ISODate): Cents {
  return balanceAt(accounts, txs, addDays(before, -1));
}

/**
 * Com `card`, compras no crédito contam no mês em que a fatura vence (quando o dinheiro
 * sai de fato), e não na data da compra.
 */
export function monthForecast(recs: Recurrence[], txs: Transaction[], period: { start: ISODate; end: ISODate }, card?: InvoiceConfig): MonthForecast {
  let postedIncome = 0;
  let postedExpense = 0;
  for (const t of txs) {
    const date = card ? cashDateOf(t, card) : t.date;
    if (date < period.start || date > period.end) continue;
    if (t.type === 'income') postedIncome += t.amount;
    else if (t.type === 'expense') postedExpense += t.amount;
  }
  const pending = pendingForecast(recs, txs, period.start, period.end);
  return { ...pending, postedIncome, postedExpense, value: postedIncome + pending.income - postedExpense - pending.expense };
}
