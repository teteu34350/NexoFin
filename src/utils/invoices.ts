import type { Cents, ISODate, MonthKey, Settings, Transaction } from '../types';
import { addDays, addMonthKey, daysInMonth, monthKeyOf, parseISODate, toISODate } from './dates';

/**
 * Faturas do cartão de crédito, calculadas a partir das compras com forma de
 * pagamento "Crédito" (estornos no crédito abatem). Nada é gravado: a fatura é
 * só uma visão — as compras continuam sendo os lançamentos.
 *
 * Cada fatura é identificada pelo mês da sua última compra possível (YYYY-MM).
 * O fechamento segue o Nubank: no dia do fechamento a compra já vai para a
 * fatura seguinte (fecha dia 6 → entram as compras até o dia 5).
 */

export interface InvoiceConfig {
  /** Dia do fechamento, como o banco mostra: compras desse dia em diante vão para a próxima fatura (1–31). */
  closingDay: number;
  /** Dia do vencimento (1–31). Se for menor ou igual ao fechamento, vence no mês seguinte. */
  dueDay: number;
}

/** Padrão do cartão Nubank do usuário: fecha dia 6 e vence dia 13. Ajustável na tela da fatura. */
export const DEFAULT_INVOICE: InvoiceConfig = { closingDay: 6, dueDay: 13 };

export function invoiceConfigOf(s: Pick<Settings, 'cardClosingDay' | 'cardDueDay'>): InvoiceConfig {
  return { closingDay: s.cardClosingDay ?? DEFAULT_INVOICE.closingDay, dueDay: s.cardDueDay ?? DEFAULT_INVOICE.dueDay };
}

const dayIn = (key: MonthKey, day: number): ISODate => {
  const [y, m] = key.split('-').map(Number);
  return toISODate(y, m, Math.min(day, daysInMonth(y, m)));
};

/** Última data de compra que entra na fatura `key` (o dia anterior ao fechamento). */
export const closingDate = (key: MonthKey, cfg: InvoiceConfig) => addDays(dayIn(key, cfg.closingDay), -1);

/** Vencimento da fatura que fecha no mês `key`. */
export function dueDate(key: MonthKey, cfg: InvoiceConfig): ISODate {
  const close = closingDate(key, cfg);
  const sameMonth = dayIn(key, cfg.dueDay);
  return sameMonth > close ? sameMonth : dayIn(addMonthKey(key, 1), cfg.dueDay);
}

/** Fatura (mês de fechamento) em que cai uma compra feita em `date`. */
export function invoiceKeyFor(date: ISODate, cfg: InvoiceConfig): MonthKey {
  const key = monthKeyOf(date);
  return date <= closingDate(key, cfg) ? key : addMonthKey(key, 1);
}

export const isCardTx = (t: Transaction) => t.type !== 'transfer' && t.paymentMethod === 'credit';

export interface Invoice {
  key: MonthKey;
  start: ISODate; // primeira compra possível
  end: ISODate; // última compra que entra
  closesOn: ISODate; // dia do fechamento (como o banco mostra)
  due: ISODate;
  total: Cents; // compras − estornos
  items: Transaction[];
  paid: boolean;
  status: 'open' | 'closed' | 'paid';
}

export function buildInvoice(key: MonthKey, txs: Transaction[], cfg: InvoiceConfig, today: ISODate, paidKeys: string[] = []): Invoice {
  const end = closingDate(key, cfg);
  const start = addDays(closingDate(addMonthKey(key, -1), cfg), 1);
  const items = txs.filter((t) => isCardTx(t) && t.date >= start && t.date <= end).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const total = items.reduce((s, t) => s + (t.type === 'expense' ? t.amount : -t.amount), 0);
  const paid = paidKeys.includes(key);
  return { key, start, end, closesOn: addDays(end, 1), due: dueDate(key, cfg), total, items, paid, status: paid ? 'paid' : today > end ? 'closed' : 'open' };
}

/** Fatura aberta hoje e a última fechada (a que você paga a seguir). */
export function currentInvoices(txs: Transaction[], cfg: InvoiceConfig, today: ISODate, paidKeys: string[] = []) {
  const openKey = invoiceKeyFor(today, cfg);
  return {
    open: buildInvoice(openKey, txs, cfg, today, paidKeys),
    closed: buildInvoice(addMonthKey(openKey, -1), txs, cfg, today, paidKeys),
  };
}

/** Nome da fatura pelo mês em que vence: a que vence 14/12 é a "de dezembro". */
export function invoiceMonthName(key: MonthKey, cfg: InvoiceConfig): string {
  const { m } = parseISODate(dueDate(key, cfg));
  return ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][m - 1];
}

/** Faturas que vencem dentro do período (para mostrar no previsto do mês). */
export function invoicesDueIn(txs: Transaction[], cfg: InvoiceConfig, period: { start: ISODate; end: ISODate }, today: ISODate, paidKeys: string[] = []): Invoice[] {
  const keys = new Set<MonthKey>();
  // Toda fatura que vence no período fecha no mesmo mês ou no anterior ao vencimento
  for (let k = addMonthKey(monthKeyOf(period.start), -1); k <= monthKeyOf(period.end); k = addMonthKey(k, 1)) {
    const due = dueDate(k, cfg);
    if (due >= period.start && due <= period.end) keys.add(k);
  }
  return [...keys].map((k) => buildInvoice(k, txs, cfg, today, paidKeys)).filter((i) => i.items.length > 0);
}

/**
 * Parte das faturas que vencem no período feita ANTES do período.
 * As compras no crédito já descontam no mês em que são feitas; no mês em que a
 * fatura vence, falta descontar só o que foi comprado nos meses anteriores
 * (ex.: em dezembro, a parte de novembro da fatura que vence 14/12).
 */
export function priorInvoiceDue(txs: Transaction[], cfg: InvoiceConfig, period: { start: ISODate; end: ISODate }, today: ISODate, paidKeys: string[] = []) {
  const invoices = invoicesDueIn(txs, cfg, period, today, paidKeys).map((inv) => ({
    ...inv,
    prior: inv.items.filter((t) => t.date < period.start).reduce((s, t) => s + (t.type === 'expense' ? t.amount : -t.amount), 0),
  }));
  return { invoices: invoices.filter((i) => i.prior !== 0), amount: invoices.reduce((s, i) => s + i.prior, 0) };
}
