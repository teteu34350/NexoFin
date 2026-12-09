import { db } from '../db/database';
import type { ISODate, Receivable } from '../types';
import { diffDays, todayISO } from '../utils/dates';
import { newId, nowISO } from '../utils/id';
import { receivableSchema, validate } from './schemas';
import { saveTransaction } from './transactions';

/**
 * "Quem me deve": valores que outras pessoas devem a você, com a data combinada
 * para pagar. Os pagamentos (totais ou parciais) ficam dentro do próprio registro
 * e, se você quiser, viram uma entrada no saldo.
 */

export interface ReceivableInput {
  person: string;
  description?: string;
  amount: number; // centavos
  dueDate?: ISODate;
  notes?: string;
}

export const receivedOf = (r: Receivable) => r.payments.reduce((s, p) => s + p.amount, 0);
export const remainingOf = (r: Receivable) => Math.max(0, r.amount - receivedOf(r));
export const isSettled = (r: Receivable) => remainingOf(r) === 0;

export type DueStatus = 'settled' | 'overdue' | 'today' | 'soon' | 'later' | 'undated';

/** Situação da cobrança em relação a hoje ("soon" = nos próximos 7 dias). */
export function dueStatus(r: Receivable, today = todayISO()): DueStatus {
  if (isSettled(r)) return 'settled';
  if (!r.dueDate) return 'undated';
  const d = diffDays(r.dueDate, today);
  if (d < 0) return 'overdue';
  if (d === 0) return 'today';
  return d <= 7 ? 'soon' : 'later';
}

/** "Atrasado há 3 dias", "Paga hoje", "Em 5 dias", "Sem data combinada" */
export function dueLabel(r: Receivable, today = todayISO()): string {
  if (isSettled(r)) return 'Quitado';
  if (!r.dueDate) return 'Sem data combinada';
  const d = diffDays(r.dueDate, today);
  if (d < 0) return d === -1 ? 'Atrasado desde ontem' : `Atrasado há ${-d} dias`;
  if (d === 0) return 'Paga hoje';
  if (d === 1) return 'Paga amanhã';
  return `Em ${d} dias`;
}

export interface PersonGroup {
  key: string;
  person: string;
  remaining: number;
  overdue: number;
  open: Receivable[];
  /** Próxima data combinada entre as cobranças em aberto. */
  nextDue?: ISODate;
}

/** Agrupa as cobranças em aberto por pessoa: atrasadas e mais próximas primeiro. */
export function groupByPerson(list: Receivable[], today = todayISO()): PersonGroup[] {
  const map = new Map<string, PersonGroup>();
  for (const r of list) {
    if (isSettled(r)) continue;
    const key = r.person.trim().toLocaleLowerCase('pt-BR');
    let g = map.get(key);
    if (!g) {
      g = { key, person: r.person.trim(), remaining: 0, overdue: 0, open: [] };
      map.set(key, g);
    }
    // Mesmo nome escrito de jeitos diferentes ("ana"/"Ana"): mostra o com maiúscula
    if (g.person === g.person.toLocaleLowerCase('pt-BR')) g.person = r.person.trim();
    const rest = remainingOf(r);
    g.remaining += rest;
    if (r.dueDate && r.dueDate < today) g.overdue += rest;
    g.open.push(r);
    if (r.dueDate && (!g.nextDue || r.dueDate < g.nextDue)) g.nextDue = r.dueDate;
  }
  const byDue = (a?: string, b?: string) => (a ?? '9999').localeCompare(b ?? '9999');
  for (const g of map.values()) g.open.sort((a, b) => byDue(a.dueDate, b.dueDate));
  return [...map.values()].sort((a, b) => byDue(a.nextDue, b.nextDue) || b.remaining - a.remaining);
}

export async function saveReceivable(input: ReceivableInput, id?: string): Promise<Receivable> {
  const now = nowISO();
  const existing = id ? await db.receivables.get(id) : undefined;
  if (id && !existing) throw new Error('Registro não encontrado.');
  if (existing && input.amount < receivedOf(existing)) throw new Error('O valor total não pode ser menor do que o que já foi pago.');
  const record = validate(receivableSchema, {
    person: input.person.trim(),
    description: input.description?.trim() || undefined,
    amount: input.amount,
    dueDate: input.dueDate || undefined,
    notes: input.notes?.trim() || undefined,
    payments: existing?.payments ?? [],
    id: existing?.id ?? newId(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    demo: existing?.demo,
  }) as Receivable;
  await db.receivables.put(record);
  return record;
}

/** Apaga a cobrança. As entradas já lançadas no saldo continuam (são dinheiro que de fato entrou). */
export async function deleteReceivable(id: string) {
  await db.receivables.delete(id);
}

export interface PaymentInput {
  amount: number;
  date: ISODate;
  /** Conta onde o dinheiro entrou; sem conta, o pagamento não mexe no saldo. */
  accountId?: string;
  categoryId?: string;
}

/** Registra um pagamento (total ou parcial) e, se pedido, a entrada correspondente no saldo. */
export async function registerPayment(id: string, input: PaymentInput): Promise<Receivable> {
  const r = await db.receivables.get(id);
  if (!r) throw new Error('Registro não encontrado.');
  const rest = remainingOf(r);
  if (input.amount <= 0) throw new Error('Informe um valor válido.');
  if (input.amount > rest) throw new Error('O valor é maior do que falta receber.');
  return db.transaction('rw', db.receivables, db.transactions, db.accounts, db.categories, async () => {
    let transactionId: string | undefined;
    if (input.accountId) {
      const tx = await saveTransaction({
        type: 'income',
        amount: input.amount,
        date: input.date,
        accountId: input.accountId,
        categoryId: input.categoryId,
        description: `${r.person} pagou${r.description ? ` · ${r.description}` : ''}`.slice(0, 120),
      });
      transactionId = tx.id;
    }
    const record = validate(receivableSchema, {
      ...r,
      payments: [...r.payments, { id: newId(), amount: input.amount, date: input.date, transactionId }],
      updatedAt: nowISO(),
    }) as Receivable;
    await db.receivables.put(record);
    return record;
  });
}

/** Desfaz um pagamento e a entrada que ele gerou no saldo (se ainda existir). */
export async function removePayment(id: string, paymentId: string) {
  await db.transaction('rw', db.receivables, db.transactions, async () => {
    const r = await db.receivables.get(id);
    if (!r) throw new Error('Registro não encontrado.');
    const p = r.payments.find((x) => x.id === paymentId);
    if (p?.transactionId) await db.transactions.delete(p.transactionId);
    await db.receivables.put({ ...r, payments: r.payments.filter((x) => x.id !== paymentId), updatedAt: nowISO() });
  });
}
