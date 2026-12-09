import { beforeEach, describe, expect, it } from 'vitest';
import { __resetDbForTests, db } from '../src/db/database';
import { buildReport } from '../src/reports/buildReport';
import { transactionsToCsv } from '../src/reports/exportCsv';
import { buildWorkbook } from '../src/reports/exportXlsx';
import { saveAccount } from '../src/services/accounts';
import { saveTransaction } from '../src/services/transactions';

beforeEach(async () => {
  __resetDbForTests();
  await db.open();
});

async function data() {
  const bank = await saveAccount({ name: 'Banco', type: 'checking', initialBalance: 100000, color: '#000' });
  await saveTransaction({ type: 'income', description: 'Salário', amount: 500000, date: '2026-02-05', accountId: bank.id, categoryId: 'cat-inc-salary' });
  await saveTransaction({ type: 'expense', description: 'Aluguel; março', amount: 150000, date: '2026-03-10', accountId: bank.id, categoryId: 'cat-exp-home', paymentMethod: 'pix' });
  await saveTransaction({ type: 'expense', description: 'Mercado', amount: 30000, date: '2026-03-12', accountId: 'acc-wallet', categoryId: 'cat-exp-food', paymentMethod: 'debit' });
  await saveTransaction({ type: 'income', description: 'Freela', amount: 80000, date: '2026-03-15', accountId: bank.id, categoryId: 'cat-inc-freelance' });
  await saveTransaction({ type: 'transfer', description: 'Saque', amount: 20000, date: '2026-03-16', accountId: bank.id, toAccountId: 'acc-wallet' });
  return { bank, accounts: await db.accounts.toArray(), categories: await db.categories.toArray(), transactions: await db.transactions.toArray() };
}

describe('relatórios', () => {
  it('calcula saldo inicial, totais e saldo final do período', async () => {
    const d = await data();
    const r = buildReport({ ...d, filters: { from: '2026-03-01', to: '2026-03-31' } });
    expect(r.openingBalance).toBe(600000);
    expect(r.income).toBe(80000);
    expect(r.expense).toBe(180000);
    expect(r.closingBalance).toBe(600000 + 80000 - 180000);
    expect(r.expenseByCategory[0].name).toBe('Moradia');
    expect(r.transactions).toHaveLength(4);
  });

  it('filtra por conta incluindo transferências', async () => {
    const d = await data();
    const r = buildReport({ ...d, filters: { from: '2026-03-01', to: '2026-03-31', accountId: 'acc-wallet' } });
    expect(r.openingBalance).toBe(0);
    expect(r.transferIn).toBe(20000);
    expect(r.expense).toBe(30000);
    expect(r.closingBalance).toBe(-10000);
  });

  it('filtra por tipo e categoria', async () => {
    const d = await data();
    const r = buildReport({ ...d, filters: { from: '2026-01-01', to: '2026-12-31', type: 'expense', categoryIds: ['cat-exp-food'] } });
    expect(r.transactions.map((t) => t.description)).toEqual(['Mercado']);
  });

  it('gera CSV no padrão brasileiro', async () => {
    const d = await data();
    const csv = transactionsToCsv(d.transactions, d.accounts, d.categories);
    expect(csv.startsWith('﻿Data;Tipo')).toBe(true);
    expect(csv).toContain('"Aluguel; março"');
    expect(csv).toContain('-1500,00');
  });

  it('gera planilha xlsx com as abas esperadas', async () => {
    const d = await data();
    const report = buildReport({ ...d, filters: { from: '2026-01-01', to: '2026-03-31' } });
    const wb = await buildWorkbook({ report, accounts: d.accounts, categories: d.categories, currency: 'BRL', profileName: 'Ana' });
    expect(wb.worksheets.map((w) => w.name)).toEqual(['Resumo', 'Categorias', 'Movimentações', 'Mensal', 'Contas']);
    const mov = wb.getWorksheet('Movimentações')!;
    expect(mov.autoFilter).toBeTruthy();
    expect(mov.getCell('H5').numFmt).toContain('R$');
    const buf = await wb.xlsx.writeBuffer();
    expect(buf.byteLength).toBeGreaterThan(5000);
  });
});
