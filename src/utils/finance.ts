import type { Account, Cents, ISODate, MonthKey, Transaction } from '../types';
import { addDays, monthRange, periodOf, type Period } from './dates';

/**
 * Cálculos financeiros puros (sem acesso ao banco), fáceis de testar.
 *
 * Regras:
 * - Entrada soma, despesa subtrai.
 * - Transferência NÃO é receita nem despesa: tira da conta de origem e põe na
 *   de destino. No saldo total o efeito é zero.
 */

/** Efeito de um lançamento no saldo. Sem `accountId`, considera todas as contas. */
export function effectOn(tx: Transaction, accountId?: string): Cents {
  if (tx.type === 'transfer') {
    if (!accountId) return 0;
    let v = 0;
    if (tx.accountId === accountId) v -= tx.amount;
    if (tx.toAccountId === accountId) v += tx.amount;
    return v;
  }
  if (accountId && tx.accountId !== accountId) return 0;
  return tx.type === 'income' ? tx.amount : -tx.amount;
}

/** Saldo de cada conta considerando lançamentos até `until` (inclusivo). */
export function balancesByAccount(accounts: Account[], txs: Transaction[], until?: ISODate): Map<string, Cents> {
  const map = new Map<string, Cents>();
  for (const a of accounts) map.set(a.id, a.initialBalance);
  for (const tx of txs) {
    if (until && tx.date > until) continue;
    if (tx.type === 'transfer') {
      if (map.has(tx.accountId)) map.set(tx.accountId, map.get(tx.accountId)! - tx.amount);
      if (tx.toAccountId && map.has(tx.toAccountId)) map.set(tx.toAccountId, map.get(tx.toAccountId)! + tx.amount);
    } else if (map.has(tx.accountId)) {
      map.set(tx.accountId, map.get(tx.accountId)! + (tx.type === 'income' ? tx.amount : -tx.amount));
    }
  }
  return map;
}

/** Saldo total (opcionalmente de uma conta) até `until`. */
export function balanceAt(accounts: Account[], txs: Transaction[], until?: ISODate, accountId?: string): Cents {
  const map = balancesByAccount(accounts, txs, until);
  if (accountId) return map.get(accountId) ?? 0;
  let total = 0;
  for (const v of map.values()) total += v;
  return total;
}

export interface PeriodSummary {
  income: Cents;
  expense: Cents;
  transferIn: Cents;
  transferOut: Cents;
  net: Cents; // entradas − despesas
  count: number;
}

export function summarize(txs: Transaction[], period?: Period, accountId?: string): PeriodSummary {
  const s: PeriodSummary = { income: 0, expense: 0, transferIn: 0, transferOut: 0, net: 0, count: 0 };
  for (const tx of txs) {
    if (period && (tx.date < period.start || tx.date > period.end)) continue;
    if (tx.type === 'transfer') {
      if (!accountId) continue;
      if (tx.accountId === accountId) s.transferOut += tx.amount;
      if (tx.toAccountId === accountId) s.transferIn += tx.amount;
      if (tx.accountId === accountId || tx.toAccountId === accountId) s.count++;
      continue;
    }
    if (accountId && tx.accountId !== accountId) continue;
    if (tx.type === 'income') s.income += tx.amount;
    else s.expense += tx.amount;
    s.count++;
  }
  s.net = s.income - s.expense;
  return s;
}

export interface CategoryTotal {
  categoryId: string;
  total: Cents;
  count: number;
}

export function totalsByCategory(txs: Transaction[], kind: 'income' | 'expense', period?: Period, accountId?: string): CategoryTotal[] {
  const map = new Map<string, CategoryTotal>();
  for (const tx of txs) {
    if (tx.type !== kind) continue;
    if (period && (tx.date < period.start || tx.date > period.end)) continue;
    if (accountId && tx.accountId !== accountId) continue;
    const key = tx.categoryId ?? '__none__';
    const entry = map.get(key) ?? { categoryId: key, total: 0, count: 0 };
    entry.total += tx.amount;
    entry.count++;
    map.set(key, entry);
  }
  return [...map.values()].sort((a, b) => b.total - a.total);
}

export interface MonthPoint {
  month: MonthKey;
  income: Cents;
  expense: Cents;
  net: Cents;
}

export function monthlySeries(txs: Transaction[], from: MonthKey, to: MonthKey, startDay = 1, accountId?: string): MonthPoint[] {
  return monthRange(from, to).map((month) => {
    const s = summarize(txs, periodOf(month, startDay), accountId);
    return { month, income: s.income, expense: s.expense, net: s.net };
  });
}

export interface BalancePoint {
  date: ISODate;
  balance: Cents;
}

/** Saldo ao fim de cada dia do período (até `until`, se informado). */
export function dailyBalanceSeries(accounts: Account[], txs: Transaction[], period: Period, until?: ISODate, accountId?: string): BalancePoint[] {
  const end = until && until < period.end ? until : period.end;
  let balance = balanceAt(accounts, txs, addDays(period.start, -1), accountId);
  const byDay = new Map<ISODate, Cents>();
  for (const tx of txs) {
    if (tx.date < period.start || tx.date > end) continue;
    byDay.set(tx.date, (byDay.get(tx.date) ?? 0) + effectOn(tx, accountId));
  }
  const out: BalancePoint[] = [];
  for (let d = period.start; d <= end; d = addDays(d, 1)) {
    balance += byDay.get(d) ?? 0;
    out.push({ date: d, balance });
  }
  return out;
}

/** Variação percentual entre dois valores (null se não houver base). */
export function change(current: number, previous: number): number | null {
  if (!previous) return null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

export type ExpenseGrouping = 'category' | 'paymentMethod' | 'account';

export interface ExpenseGroup {
  key: string;
  total: Cents;
  count: number;
  previous: Cents; // mesmo grupo no período de comparação
  transactions: Transaction[];
}

/** Agrupa despesas do período (e do período anterior, para comparação). */
export function groupExpenses(txs: Transaction[], period: Period, by: ExpenseGrouping, previous?: Period): ExpenseGroup[] {
  const keyOf = (t: Transaction) => (by === 'category' ? t.categoryId : by === 'account' ? t.accountId : t.paymentMethod) ?? '__none__';
  const map = new Map<string, ExpenseGroup>();
  const get = (key: string) => {
    let g = map.get(key);
    if (!g) map.set(key, (g = { key, total: 0, count: 0, previous: 0, transactions: [] }));
    return g;
  };
  for (const t of txs) {
    if (t.type !== 'expense') continue;
    if (t.date >= period.start && t.date <= period.end) {
      const g = get(keyOf(t));
      g.total += t.amount;
      g.count++;
      g.transactions.push(t);
    } else if (previous && t.date >= previous.start && t.date <= previous.end) {
      get(keyOf(t)).previous += t.amount;
    }
  }
  for (const g of map.values()) g.transactions.sort((a, b) => b.amount - a.amount || b.date.localeCompare(a.date));
  return [...map.values()].filter((g) => g.total > 0).sort((a, b) => b.total - a.total);
}

/** Total de despesas por dia do período. */
export function dailyExpenses(txs: Transaction[], period: Period): { date: ISODate; total: Cents }[] {
  const byDay = new Map<ISODate, Cents>();
  for (const t of txs) {
    if (t.type === 'expense' && t.date >= period.start && t.date <= period.end) byDay.set(t.date, (byDay.get(t.date) ?? 0) + t.amount);
  }
  const out: { date: ISODate; total: Cents }[] = [];
  for (let d = period.start; d <= period.end; d = addDays(d, 1)) out.push({ date: d, total: byDay.get(d) ?? 0 });
  return out;
}
