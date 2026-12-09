import { describe, expect, it } from 'vitest';
import { monthForecast } from '../src/services/recurrences';
import type { Transaction } from '../src/types';
import { buildInvoice, currentInvoices, DEFAULT_INVOICE as DEFAULT_7_14, dueDate, invoiceKeyFor, invoiceMonthName, invoicesDueIn, priorInvoiceDue } from '../src/utils/invoices';

let n = 0;
const tx = (date: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`, type: 'expense', description: 'x', amount, date, accountId: 'acc', categoryId: 'c',
  paymentMethod: 'credit', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...extra,
});

const DEFAULT_INVOICE = { closingDay: 31, dueDay: 10 };

describe('faturas do cartão', () => {
  it('padrão: fecha dia 7 e vence dia 14 (fatura de novembro vence 14/12)', () => {
    const dez = { start: '2026-12-01', end: '2026-12-31' };
    const txs = [tx('2026-11-07', 20857), tx('2026-11-08', 60000), tx('2026-12-05', 26684), tx('2026-12-08', 999)];
    const [inv] = invoicesDueIn(txs, DEFAULT_7_14, dez, '2026-12-09');
    expect(inv).toMatchObject({ key: '2026-12', start: '2026-11-08', end: '2026-12-07', due: '2026-12-14', total: 86684 });
    expect(invoiceMonthName(inv.key, DEFAULT_7_14)).toBe('novembro');
    // dezembro: compras do próprio mês já descontam; da fatura de 14/12 falta só a parte de novembro
    expect(monthForecast([], txs, dez).value).toBe(-26684 - 999);
    expect(priorInvoiceDue(txs, DEFAULT_7_14, dez, '2026-12-09').amount).toBe(60000);
  });

  it('fechamento no fim do mês e vencimento no dia 10 do mês seguinte', () => {
    expect(invoiceKeyFor('2026-11-30', DEFAULT_INVOICE)).toBe('2026-11');
    expect(invoiceKeyFor('2026-12-01', DEFAULT_INVOICE)).toBe('2026-12');
    expect(dueDate('2026-11', DEFAULT_INVOICE)).toBe('2026-12-10');
    expect(dueDate('2026-02', DEFAULT_INVOICE)).toBe('2026-03-10');
    expect(invoiceMonthName('2026-11', DEFAULT_INVOICE)).toBe('novembro');
  });

  it('fechamento no início do mês (dia 3, vence dia 10 do mesmo mês)', () => {
    const cfg = { closingDay: 3, dueDay: 10 };
    expect(invoiceKeyFor('2026-11-03', cfg)).toBe('2026-11');
    expect(invoiceKeyFor('2026-11-04', cfg)).toBe('2026-12');
    expect(dueDate('2026-12', cfg)).toBe('2026-12-10');
    expect(invoiceMonthName('2026-12', cfg)).toBe('novembro');
    const inv = buildInvoice('2026-12', [tx('2026-11-03', 1), tx('2026-11-04', 100), tx('2026-12-03', 50), tx('2026-12-04', 7)], cfg, '2026-12-09');
    expect(inv).toMatchObject({ start: '2026-11-04', end: '2026-12-03', total: 150, status: 'closed' });
  });

  it('soma compras, abate estornos e ignora o que não é crédito', () => {
    const txs = [
      tx('2026-11-05', 10000),
      tx('2026-11-11', 166, { type: 'income' }),
      tx('2026-11-12', 5000, { paymentMethod: 'pix' }),
      tx('2026-12-01', 2000),
    ];
    const { open, closed } = currentInvoices(txs, DEFAULT_INVOICE, '2026-12-09', ['2026-10']);
    expect(closed).toMatchObject({ key: '2026-11', total: 9834, due: '2026-12-10', status: 'closed' });
    expect(open).toMatchObject({ key: '2026-12', total: 2000, status: 'open' });
    expect(buildInvoice('2026-11', txs, DEFAULT_INVOICE, '2026-12-09', ['2026-11']).status).toBe('paid');
  });

  it('previsto de dezembro desconta as compras de dezembro e também a fatura de novembro', () => {
    const dez = { start: '2026-12-01', end: '2026-12-31' };
    const txs = [
      tx('2026-11-20', 87752), // fatura de novembro, vence 10/12
      tx('2026-12-05', 19789), // fatura de dezembro, vence 10/01
      tx('2026-12-02', 100000, { type: 'income', paymentMethod: 'pix' }),
      tx('2026-12-03', 3000, { paymentMethod: 'pix' }),
    ];
    expect(monthForecast([], txs, dez).value).toBe(100000 - 19789 - 3000);
    // previsto de dezembro = mês (com as compras de dezembro no crédito) − parte de novembro da fatura
    expect(priorInvoiceDue(txs, DEFAULT_INVOICE, dez, '2026-12-09').amount).toBe(87752);
    expect(invoicesDueIn(txs, DEFAULT_INVOICE, dez, '2026-12-09').map((i) => [i.key, i.total])).toEqual([['2026-11', 87752]]);
  });
});
