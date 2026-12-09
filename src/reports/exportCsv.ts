import type { Account, Category, Transaction } from '../types';
import { formatDate } from '../utils/dates';
import { PAYMENT_LABELS, TYPE_LABELS } from './buildReport';

/** CSV no padrão brasileiro: separador ";", vírgula decimal e BOM (abre certo no Excel). */
export function transactionsToCsv(txs: Transaction[], accounts: Account[], categories: Category[]): string {
  const acc = new Map(accounts.map((a) => [a.id, a.name]));
  const cat = new Map(categories.map((c) => [c.id, c.name]));
  const esc = (v: string) => (/[";\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const header = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Conta', 'Conta destino', 'Forma de pagamento', 'Valor', 'Observações'];
  const rows = txs.map((t) => {
    const signed = t.type === 'expense' ? -t.amount : t.amount;
    return [
      formatDate(t.date, 'dd/MM/yyyy'),
      TYPE_LABELS[t.type],
      t.description,
      t.categoryId ? (cat.get(t.categoryId) ?? '') : '',
      acc.get(t.accountId) ?? '',
      t.toAccountId ? (acc.get(t.toAccountId) ?? '') : '',
      t.paymentMethod ? PAYMENT_LABELS[t.paymentMethod] : '',
      (signed / 100).toFixed(2).replace('.', ','),
      t.notes ?? '',
    ].map((v) => esc(String(v)));
  });
  return '﻿' + [header, ...rows].map((r) => r.join(';')).join('\r\n');
}
