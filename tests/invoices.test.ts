import { describe, expect, it } from 'vitest';
import { monthForecast } from '../src/services/recurrences';
import type { Transaction } from '../src/types';
import { buildInvoice, currentInvoices, DEFAULT_INVOICE as PADRAO, dueDate, invoiceKeyFor, invoiceMonthName, invoicesDueIn, priorInvoiceDue } from '../src/utils/invoices';

let n = 0;
const tx = (date: string, amount: number, extra: Partial<Transaction> = {}): Transaction => ({
  id: `t${n++}`, type: 'expense', description: 'x', amount, date, accountId: 'acc', categoryId: 'c',
  paymentMethod: 'credit', createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z', ...extra,
});

// Fecha dia 1 (compras até o fim do mês anterior) e vence dia 10
const DEFAULT_INVOICE = { closingDay: 1, dueDay: 10 };

describe('faturas do cartão', () => {
  it('padrão do Nubank: fecha dia 6 e vence dia 13 (fatura de dezembro vence 13/12)', () => {
    const dez = { start: '2026-12-01', end: '2026-12-31' };
    const txs = [tx('2026-11-05', 20857), tx('2026-11-06', 60000), tx('2026-12-05', 26684), tx('2026-12-06', 999)];
    const [inv] = invoicesDueIn(txs, PADRAO, dez, '2026-12-09');
    expect(inv).toMatchObject({ key: '2026-12', start: '2026-11-06', end: '2026-12-05', closesOn: '2026-12-06', due: '2026-12-13', total: 86684 });
    expect(invoiceMonthName(inv.key, PADRAO)).toBe('dezembro');
    // a compra de 06/12 já é da fatura de janeiro
    expect(invoiceMonthName(invoiceKeyFor('2026-12-06', PADRAO), PADRAO)).toBe('janeiro');
    // dezembro: compras do próprio mês já descontam; da fatura de 13/12 falta só a parte de novembro
    expect(monthForecast([], txs, dez).value).toBe(-26684 - 999);
    expect(priorInvoiceDue(txs, PADRAO, dez, '2026-12-09').amount).toBe(60000);
  });

  it('fecha dia 1: compras do mês inteiro, vence dia 10 do mês seguinte', () => {
    expect(invoiceKeyFor('2026-11-30', DEFAULT_INVOICE)).toBe('2026-12');
    expect(invoiceKeyFor('2026-12-01', DEFAULT_INVOICE)).toBe('2027-01');
    expect(dueDate('2026-12', DEFAULT_INVOICE)).toBe('2026-12-10');
    const inv = buildInvoice('2026-12', [], DEFAULT_INVOICE, '2026-12-09');
    expect(inv).toMatchObject({ start: '2026-11-01', end: '2026-11-30', closesOn: '2026-12-01' });
    expect(invoiceMonthName('2026-12', DEFAULT_INVOICE)).toBe('dezembro');
  });

  it('no dia do fechamento a compra já vai para a próxima fatura', () => {
    const cfg = { closingDay: 6, dueDay: 13 };
    expect(invoiceKeyFor('2026-12-05', cfg)).toBe('2026-12');
    expect(invoiceKeyFor('2026-12-06', cfg)).toBe('2027-01');
    expect(dueDate('2027-01', cfg)).toBe('2027-01-13');
    const inv = buildInvoice('2027-01', [tx('2026-12-05', 1), tx('2026-12-06', 100), tx('2027-01-05', 50), tx('2027-01-06', 7)], cfg, '2027-01-06');
    expect(inv).toMatchObject({ start: '2026-12-06', end: '2027-01-05', closesOn: '2027-01-06', total: 150, status: 'closed' });
    expect(buildInvoice('2027-01', [], cfg, '2027-01-05').status).toBe('open');
  });

  it('soma compras, abate estornos e ignora o que não é crédito', () => {
    const txs = [
      tx('2026-11-05', 10000),
      tx('2026-11-11', 166, { type: 'income' }),
      tx('2026-11-12', 5000, { paymentMethod: 'pix' }),
      tx('2026-12-01', 2000),
    ];
    const { open, closed } = currentInvoices(txs, DEFAULT_INVOICE, '2026-12-09', ['2026-10']);
    expect(closed).toMatchObject({ key: '2026-12', total: 9834, due: '2026-12-10', status: 'closed' });
    expect(open).toMatchObject({ key: '2027-01', total: 2000, status: 'open' });
    expect(buildInvoice('2026-12', txs, DEFAULT_INVOICE, '2026-12-09', ['2026-12']).status).toBe('paid');
  });

  it('previsto de dezembro desconta as compras de dezembro e também a fatura que vence em dezembro', () => {
    const dez = { start: '2026-12-01', end: '2026-12-31' };
    const txs = [
      tx('2026-11-20', 87752), // fatura de dezembro, vence 10/12
      tx('2026-12-05', 19789), // fatura de janeiro, vence 10/01
      tx('2026-12-02', 100000, { type: 'income', paymentMethod: 'pix' }),
      tx('2026-12-03', 3000, { paymentMethod: 'pix' }),
    ];
    expect(monthForecast([], txs, dez).value).toBe(100000 - 19789 - 3000);
    // previsto de dezembro = mês (com as compras de dezembro no crédito) − parte de novembro da fatura de dezembro
    expect(priorInvoiceDue(txs, DEFAULT_INVOICE, dez, '2026-12-09').amount).toBe(87752);
    expect(invoicesDueIn(txs, DEFAULT_INVOICE, dez, '2026-12-09').map((i) => [i.key, i.total])).toEqual([['2026-12', 87752]]);
  });
});
