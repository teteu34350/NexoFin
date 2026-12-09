import { db, setMeta } from '../db/database';
import type { Account, Budget, Goal, GoalContribution, Recurrence, Transaction } from '../types';
import { addDays, addMonthKey, addMonths, monthKeyOf, todayISO } from '../utils/dates';
import { newId, nowISO } from '../utils/id';

/**
 * Dados de demonstração — opcionais, carregados só a pedido do usuário.
 * Todos são marcados com `demo: true` e podem ser removidos de uma vez.
 */

const DEMO_TABLES = ['accounts', 'transactions', 'recurrences', 'goals', 'goalContributions', 'budgets'] as const;

export async function hasDemoData(): Promise<boolean> {
  for (const t of DEMO_TABLES) {
    if (await db.table(t).filter((r: { demo?: boolean }) => r.demo === true).count()) return true;
  }
  return false;
}

export async function removeDemoData(): Promise<number> {
  let removed = 0;
  await db.transaction('rw', DEMO_TABLES.map((t) => db.table(t)), async () => {
    // Contas/metas de exemplo que receberam dados reais do usuário são mantidas.
    const realTx = await db.transactions.filter((t) => !t.demo).toArray();
    const usedAccounts = new Set(realTx.flatMap((t) => [t.accountId, t.toAccountId ?? '']));
    for (const r of await db.recurrences.filter((r) => !r.demo).toArray()) usedAccounts.add(r.accountId);
    await db.accounts.filter((a) => a.demo === true && usedAccounts.has(a.id)).modify({ demo: false });
    const usedGoals = new Set((await db.goalContributions.filter((c) => !c.demo).toArray()).map((c) => c.goalId));
    await db.goals.filter((g) => g.demo === true && usedGoals.has(g.id)).modify({ demo: false });
    for (const t of DEMO_TABLES) removed += await db.table(t).filter((r: { demo?: boolean }) => r.demo === true).delete();
  });
  await setMeta('demoLoaded', false);
  return removed;
}

/** Gerador pseudoaleatório determinístico (os dados ficam iguais a cada carga). */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export async function loadDemoData(today = todayISO()) {
  const now = nowISO();
  const rand = rng(42);
  const base = { createdAt: now, updatedAt: now, demo: true as const };

  const checking: Account = { ...base, id: newId(), name: 'Conta corrente (exemplo)', type: 'checking', initialBalance: 250000, color: '#6a4ce2', archived: false };
  const savings: Account = { ...base, id: newId(), name: 'Reserva (exemplo)', type: 'reserve', initialBalance: 800000, color: '#00b894', archived: false };
  const wallet = (await db.accounts.get('acc-wallet')) ?? checking;

  const txs: Transaction[] = [];
  const tx = (p: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'demo'>) => txs.push({ ...base, id: newId(), ...p });

  const thisMonth = monthKeyOf(today);
  for (let i = 5; i >= 0; i--) {
    const month = addMonthKey(thisMonth, -i);
    const day = (d: number) => `${month}-${String(d).padStart(2, '0')}`;
    const add = (d: number, p: Omit<Transaction, 'id' | 'createdAt' | 'updatedAt' | 'demo' | 'date'>) => {
      const date = day(d);
      if (date <= today) tx({ ...p, date });
    };
    add(5, { type: 'income', description: 'Salário', amount: 420000, accountId: checking.id, categoryId: 'cat-inc-salary' });
    if (i % 2 === 0) add(18, { type: 'income', description: 'Projeto freelance', amount: 60000 + Math.round(rand() * 50000), accountId: checking.id, categoryId: 'cat-inc-freelance' });
    add(10, { type: 'expense', description: 'Aluguel', amount: 120000, accountId: checking.id, categoryId: 'cat-exp-home', paymentMethod: 'pix' });
    add(12, { type: 'expense', description: 'Internet', amount: 9990, accountId: checking.id, categoryId: 'cat-exp-bills', paymentMethod: 'debit' });
    add(15, { type: 'expense', description: 'Mensalidade da faculdade', amount: 48000, accountId: checking.id, categoryId: 'cat-exp-education', paymentMethod: 'boleto' });
    add(8, { type: 'expense', description: 'Streaming', amount: 3990, accountId: checking.id, categoryId: 'cat-exp-subscriptions', paymentMethod: 'credit' });
    for (let k = 0; k < 6; k++) {
      add(2 + k * 4, { type: 'expense', description: k % 2 ? 'Mercado' : 'Restaurante', amount: 3000 + Math.round(rand() * 14000), accountId: k % 3 ? checking.id : wallet.id, categoryId: 'cat-exp-food', paymentMethod: k % 2 ? 'debit' : 'pix' });
    }
    for (let k = 0; k < 3; k++) {
      add(3 + k * 9, { type: 'expense', description: 'Combustível', amount: 8000 + Math.round(rand() * 6000), accountId: checking.id, categoryId: 'cat-exp-transport', paymentMethod: 'credit' });
    }
    add(21, { type: 'expense', description: 'Cinema', amount: 4500 + Math.round(rand() * 6000), accountId: wallet.id, categoryId: 'cat-exp-leisure', paymentMethod: 'cash' });
    if (i % 3 === 1) add(24, { type: 'expense', description: 'Farmácia', amount: 6500, accountId: checking.id, categoryId: 'cat-exp-health', paymentMethod: 'debit' });
    add(6, { type: 'transfer', description: 'Guardar na reserva', amount: 50000, accountId: checking.id, toAccountId: savings.id });
    add(1, { type: 'transfer', description: 'Saque para a carteira', amount: 20000, accountId: checking.id, toAccountId: wallet.id });
  }

  const recStart = `${addMonthKey(thisMonth, 1)}-10`;
  const recurrences: Recurrence[] = [
    { ...base, id: newId(), description: 'Aluguel', type: 'expense', amount: 120000, categoryId: 'cat-exp-home', accountId: checking.id, paymentMethod: 'pix', frequency: 'monthly', startDate: recStart, autoGenerate: true, active: true },
    { ...base, id: newId(), description: 'Academia', type: 'expense', amount: 9900, categoryId: 'cat-exp-health', accountId: checking.id, paymentMethod: 'credit', frequency: 'monthly', startDate: addDays(today, 3), autoGenerate: true, active: true },
    { ...base, id: newId(), description: 'Energia', type: 'expense', amount: 18000, categoryId: 'cat-exp-bills', accountId: checking.id, paymentMethod: 'boleto', frequency: 'monthly', startDate: addDays(today, 6), autoGenerate: false, active: true },
  ];

  const notebook: Goal = { ...base, id: newId(), name: 'Notebook novo', description: 'Para estudar e trabalhar', targetAmount: 600000, deadline: addMonths(today, 8), category: 'Tecnologia', icon: 'laptop', color: '#257de0', archived: false };
  const trip: Goal = { ...base, id: newId(), name: 'Viagem de férias', targetAmount: 450000, deadline: addMonths(today, 12), category: 'Viagem', icon: 'plane', color: '#f47230', archived: false };
  const contributions: GoalContribution[] = [];
  for (let i = 4; i >= 0; i--) {
    contributions.push({ ...base, id: newId(), goalId: notebook.id, kind: 'deposit', amount: 40000, date: addMonths(today, -i) });
    if (i < 3) contributions.push({ ...base, id: newId(), goalId: trip.id, kind: 'deposit', amount: 25000, date: addMonths(today, -i) });
  }

  const budgets: Budget[] = [
    ['cat-exp-food', 60000],
    ['cat-exp-transport', 35000],
    ['cat-exp-leisure', 15000],
    ['cat-exp-shopping', 20000],
  ].map(([categoryId, amount]) => ({ ...base, id: newId(), month: thisMonth, categoryId: categoryId as string, amount: amount as number }));

  await db.transaction('rw', DEMO_TABLES.map((t) => db.table(t)), async () => {
    await db.accounts.bulkAdd([checking, savings]);
    await db.transactions.bulkAdd(txs);
    await db.recurrences.bulkAdd(recurrences);
    await db.goals.bulkAdd([notebook, trip]);
    await db.goalContributions.bulkAdd(contributions);
    for (const b of budgets) {
      const exists = await db.budgets.where('[month+categoryId]').equals([b.month, b.categoryId]).first();
      if (!exists) await db.budgets.add(b);
    }
  });
  await setMeta('demoLoaded', true);
}
