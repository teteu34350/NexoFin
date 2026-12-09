import type { Account, Category, Cents, ISODate, PaymentMethod, Transaction, TransactionType } from '../types';
import { addDays, diffDays, financialMonthOf, monthRange, type Period } from '../utils/dates';
import { balanceAt, monthlySeries, summarize, totalsByCategory, type MonthPoint } from '../utils/finance';

export interface ReportFilters {
  from: ISODate;
  to: ISODate;
  type?: TransactionType | 'all';
  categoryIds?: string[];
  accountId?: string;
  paymentMethod?: PaymentMethod;
}

export interface ReportCategoryRow {
  categoryId: string;
  name: string;
  color: string;
  total: Cents;
  count: number;
  share: number; // % do total do tipo
}

export interface ReportAccountRow {
  accountId: string;
  name: string;
  opening: Cents;
  income: Cents;
  expense: Cents;
  transferIn: Cents;
  transferOut: Cents;
  closing: Cents;
}

export interface ReportData {
  title: string;
  period: Period;
  filters: ReportFilters;
  filterDescription: string[];
  openingBalance: Cents;
  closingBalance: Cents;
  income: Cents;
  expense: Cents;
  transferIn: Cents;
  transferOut: Cents;
  net: Cents;
  savingsRate: number | null;
  avgDailyExpense: Cents;
  expenseByCategory: ReportCategoryRow[];
  incomeByCategory: ReportCategoryRow[];
  byAccount: ReportAccountRow[];
  monthly: MonthPoint[];
  transactions: Transaction[];
  largestExpense?: Transaction;
}

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  pix: 'Pix',
  debit: 'Débito',
  credit: 'Crédito',
  cash: 'Dinheiro',
  boleto: 'Boleto',
  transfer: 'Transferência',
  other: 'Outro',
};

export const TYPE_LABELS: Record<TransactionType, string> = {
  income: 'Entrada',
  expense: 'Despesa',
  transfer: 'Transferência',
};

function matches(tx: Transaction, f: ReportFilters): boolean {
  if (tx.date < f.from || tx.date > f.to) return false;
  if (f.type && f.type !== 'all' && tx.type !== f.type) return false;
  if (f.accountId && tx.accountId !== f.accountId && tx.toAccountId !== f.accountId) return false;
  if (f.categoryIds?.length && (!tx.categoryId || !f.categoryIds.includes(tx.categoryId))) return false;
  if (f.paymentMethod && tx.paymentMethod !== f.paymentMethod) return false;
  return true;
}

export function buildReport(input: {
  transactions: Transaction[];
  accounts: Account[];
  categories: Category[];
  filters: ReportFilters;
  monthStartDay?: number;
  title?: string;
}): ReportData {
  const { transactions, accounts, categories, filters } = input;
  const startDay = input.monthStartDay ?? 1;
  const period: Period = { start: filters.from, end: filters.to };
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const accMap = new Map(accounts.map((a) => [a.id, a]));

  const filtered = transactions
    .filter((t) => matches(t, filters))
    .sort((a, b) => (a.date === b.date ? a.createdAt.localeCompare(b.createdAt) : a.date.localeCompare(b.date)));

  // Totais respeitam todos os filtros; transferências só contam quando há filtro de conta.
  const s = summarize(filtered, period, filters.accountId);

  // Saldo inicial/final consideram TODAS as movimentações da(s) conta(s) — é o dinheiro real.
  const openingBalance = balanceAt(accounts, transactions, addDays(filters.from, -1), filters.accountId);
  const closingBalance = balanceAt(accounts, transactions, filters.to, filters.accountId);

  const toRows = (kind: 'income' | 'expense', total: Cents): ReportCategoryRow[] =>
    totalsByCategory(filtered, kind, period, filters.accountId).map((r) => {
      const cat = catMap.get(r.categoryId);
      return {
        categoryId: r.categoryId,
        name: cat?.name ?? 'Sem categoria',
        color: cat?.color ?? '#8a8f98',
        total: r.total,
        count: r.count,
        share: total ? (r.total / total) * 100 : 0,
      };
    });

  const byAccount: ReportAccountRow[] = accounts
    .filter((a) => !filters.accountId || a.id === filters.accountId)
    .map((a) => {
      const sum = summarize(transactions, period, a.id);
      return {
        accountId: a.id,
        name: a.name,
        opening: balanceAt(accounts, transactions, addDays(filters.from, -1), a.id),
        income: sum.income,
        expense: sum.expense,
        transferIn: sum.transferIn,
        transferOut: sum.transferOut,
        closing: balanceAt(accounts, transactions, filters.to, a.id),
      };
    })
    .filter((r) => r.opening || r.closing || r.income || r.expense || r.transferIn || r.transferOut);

  const months = monthRange(financialMonthOf(filters.from, startDay), financialMonthOf(filters.to, startDay));
  const monthly = monthlySeries(filtered, months[0], months[months.length - 1], startDay, filters.accountId);

  const days = Math.max(1, diffDays(filters.to, filters.from) + 1);
  const expenses = filtered.filter((t) => t.type === 'expense');
  const largestExpense = expenses.reduce<Transaction | undefined>((max, t) => (!max || t.amount > max.amount ? t : max), undefined);

  const desc: string[] = [];
  if (filters.type && filters.type !== 'all') desc.push(`Tipo: ${TYPE_LABELS[filters.type]}`);
  if (filters.accountId) desc.push(`Conta: ${accMap.get(filters.accountId)?.name ?? '—'}`);
  if (filters.categoryIds?.length) desc.push(`Categorias: ${filters.categoryIds.map((id) => catMap.get(id)?.name ?? '—').join(', ')}`);
  if (filters.paymentMethod) desc.push(`Pagamento: ${PAYMENT_LABELS[filters.paymentMethod]}`);

  return {
    title: input.title ?? 'Relatório financeiro',
    period,
    filters,
    filterDescription: desc,
    openingBalance,
    closingBalance,
    income: s.income,
    expense: s.expense,
    transferIn: s.transferIn,
    transferOut: s.transferOut,
    net: s.net,
    savingsRate: s.income ? (s.net / s.income) * 100 : null,
    avgDailyExpense: Math.round(s.expense / days),
    expenseByCategory: toRows('expense', s.expense),
    incomeByCategory: toRows('income', s.income),
    byAccount,
    monthly,
    transactions: filtered,
    largestExpense,
  };
}
