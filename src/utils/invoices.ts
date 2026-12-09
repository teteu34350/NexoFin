import type { Cents, ISODate, MonthKey, Settings, Transaction } from '../types';
import { addDays, addMonthKey, daysInMonth, monthKeyOf, parseISODate, toISODate } from './dates';

/**
 * Faturas do cartão de crédito, calculadas a partir das compras com forma de
 * pagamento "Crédito" (estornos no crédito abatem). Nada é gravado: a fatura é
 * só uma visão — as compras continuam sendo os lançamentos.
 *
 * Cada fatura é identificada pelo mês em que FECHA (YYYY-MM).
 */

export interface InvoiceConfig {
  /** Dia do fechamento (1–31; meses mais curtos usam o último dia). */
  closingDay: number;
  /** Dia do vencimento (1–31). Se for menor ou igual ao fechamento, vence no mês seguinte. */
  dueDay: number;
}

/** Padrão: vence dia 14 e fecha 7 dias antes (regra do Nubank). Ajustável na tela da fatura. */
export const DEFAULT_INVOICE: InvoiceConfig = { closingDay: 7, dueDay: 14 };

export function invoiceConfigOf(s: Pick<Settings, 'cardClosingDay' | 'cardDueDay'>): InvoiceConfig {
  return { closingDay: s.cardClosingDay ?? DEFAULT_INVOICE.closingDay, dueDay: s.cardDueDay ?? DEFAULT_INVOICE.dueDay };
}

const dayIn = (key: MonthKey, day: number): ISODate => {
  const [y, m] = key.split('-').map(Number);
  return toISODate(y, m, Math.min(day, daysInMonth(y, m)));
};

/** Data de fechamento da fatura que fecha no mês `key`. */
export const closingDate = (key: MonthKey, cfg: InvoiceConfig) => dayIn(key, cfg.closingDay);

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
  end: ISODate; // fechamento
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
  return { key, start, end, due: dueDate(key, cfg), total, items, paid, status: paid ? 'paid' : today > end ? 'closed' : 'open' };
}

/** Fatura aberta hoje e a última fechada (a que você paga a seguir). */
export function currentInvoices(txs: Transaction[], cfg: InvoiceConfig, today: ISODate, paidKeys: string[] = []) {
  const openKey = invoiceKeyFor(today, cfg);
  return {
    open: buildInvoice(openKey, txs, cfg, today, paidKeys),
    closed: buildInvoice(addMonthKey(openKey, -1), txs, cfg, today, paidKeys),
  };
}

/**
 * Nome da fatura pelo mês da maior parte das compras: com fechamento no fim do mês,
 * a que fecha em novembro é a "de novembro"; fechando no início (dia 3), é a do mês anterior.
 */
export function invoiceMonthName(key: MonthKey, cfg: InvoiceConfig): string {
  const { m } = parseISODate(`${cfg.closingDay >= 15 ? key : addMonthKey(key, -1)}-01`);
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
