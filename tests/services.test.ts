import { beforeEach, describe, expect, it } from 'vitest';
import { __resetDbForTests, db } from '../src/db/database';
import { deleteAccount, saveAccount } from '../src/services/accounts';
import { copyBudgets, setBudget } from '../src/services/budgets';
import { deleteCategory, saveCategory } from '../src/services/categories';
import { addContribution, deleteGoal, saveGoal } from '../src/services/goals';
import { carryOverBefore, listOccurrences, monthForecast, pendingForecast, processRecurrences, registerOccurrence, saveRecurrence } from '../src/services/recurrences';
import { deleteTransaction, duplicateTransaction, saveTransaction } from '../src/services/transactions';
import { loadDemoData, removeDemoData } from '../src/services/demo';
import { balanceAt, balancesByAccount, summarize } from '../src/utils/finance';
import { goalSaved } from '../src/utils/goals';

beforeEach(async () => {
  __resetDbForTests();
  await db.open();
});

const expense = (amount: number, date = '2026-03-10', extra = {}) =>
  saveTransaction({ type: 'expense', description: 'Mercado', amount, date, accountId: 'acc-wallet', categoryId: 'cat-exp-food', paymentMethod: 'pix', ...extra });
const income = (amount: number, date = '2026-03-05', extra = {}) =>
  saveTransaction({ type: 'income', description: 'Salário', amount, date, accountId: 'acc-wallet', categoryId: 'cat-inc-salary', ...extra });

describe('banco inicial', () => {
  it('cria categorias padrão, conta, perfil e configurações', async () => {
    expect(await db.categories.where('kind').equals('expense').count()).toBe(10);
    expect(await db.categories.where('kind').equals('income').count()).toBe(6);
    expect(await db.accounts.count()).toBe(1);
    expect((await db.settings.get('me'))?.theme).toBe('system');
    expect((await db.profile.get('me'))?.currency).toBe('BRL');
  });
});

describe('lançamentos', () => {
  it('cadastra entrada e despesa e calcula saldo', async () => {
    await income(500000);
    await expense(12050);
    const [accounts, txs] = [await db.accounts.toArray(), await db.transactions.toArray()];
    expect(balanceAt(accounts, txs)).toBe(487950);
    const s = summarize(txs, { start: '2026-03-01', end: '2026-03-31' });
    expect(s).toMatchObject({ income: 500000, expense: 12050, net: 487950 });
  });

  it('rejeita lançamentos inválidos', async () => {
    await expect(expense(0)).rejects.toThrow(/maior que zero/);
    await expect(expense(-100)).rejects.toThrow();
    await expect(expense(100, '2026-02-30')).rejects.toThrow(/Data inválida/);
    await expect(expense(100, '2026-03-01', { categoryId: 'cat-inc-salary' })).rejects.toThrow(/categoria/);
    await expect(expense(100, '2026-03-01', { accountId: 'nao-existe' })).rejects.toThrow(/Conta/);
    await expect(saveTransaction({ type: 'expense', description: '  ', amount: 100, date: '2026-03-01', accountId: 'acc-wallet', categoryId: 'cat-exp-food' })).rejects.toThrow(/descrição/);
    expect(await db.transactions.count()).toBe(0);
  });

  it('edita, duplica e exclui', async () => {
    const tx = await expense(1000);
    const edited = await saveTransaction({ ...tx, amount: 2500, description: 'Feira' }, tx.id);
    expect(edited.id).toBe(tx.id);
    expect(edited.createdAt).toBe(tx.createdAt);
    expect((await db.transactions.get(tx.id))?.amount).toBe(2500);
    const copy = await duplicateTransaction(tx.id);
    expect(copy.id).not.toBe(tx.id);
    expect(await db.transactions.count()).toBe(2);
    await deleteTransaction(tx.id);
    expect(await db.transactions.count()).toBe(1);
  });
});

describe('contas e transferências', () => {
  it('transferência move saldo sem virar receita/despesa', async () => {
    const savings = await saveAccount({ name: 'Poupança', type: 'savings', initialBalance: 10000, color: '#000' });
    await income(100000);
    await saveTransaction({ type: 'transfer', description: 'Guardar', amount: 30000, date: '2026-03-06', accountId: 'acc-wallet', toAccountId: savings.id });
    const accounts = await db.accounts.toArray();
    const txs = await db.transactions.toArray();
    const map = balancesByAccount(accounts, txs);
    expect(map.get('acc-wallet')).toBe(70000);
    expect(map.get(savings.id)).toBe(40000);
    expect(balanceAt(accounts, txs)).toBe(110000);
    const s = summarize(txs);
    expect(s.income).toBe(100000);
    expect(s.expense).toBe(0);
  });

  it('não permite transferir para a mesma conta', async () => {
    await expect(
      saveTransaction({ type: 'transfer', description: 'x', amount: 100, date: '2026-03-06', accountId: 'acc-wallet', toAccountId: 'acc-wallet' }),
    ).rejects.toThrow(/diferentes/);
  });

  it('exclusão de conta exige mover lançamentos', async () => {
    const other = await saveAccount({ name: 'Banco', type: 'checking', initialBalance: 0, color: '#000' });
    await expense(500, '2026-03-01', { accountId: other.id });
    await expect(deleteAccount(other.id)).rejects.toThrow(/mover/);
    await deleteAccount(other.id, 'acc-wallet');
    expect(await db.accounts.count()).toBe(1);
    expect((await db.transactions.toArray())[0].accountId).toBe('acc-wallet');
    await expect(deleteAccount('acc-wallet')).rejects.toThrow(/pelo menos uma/);
  });

  it('não aceita nomes de conta duplicados', async () => {
    await expect(saveAccount({ name: 'carteira', type: 'wallet', initialBalance: 0, color: '#000' })).rejects.toThrow(/Já existe/);
  });
});

describe('categorias', () => {
  it('cria categoria personalizada e exclui movendo lançamentos', async () => {
    const pet = await saveCategory({ name: 'Pet', kind: 'expense', icon: 'paw-print', color: '#123' });
    await expense(3000, '2026-03-01', { categoryId: pet.id });
    await expect(deleteCategory(pet.id)).rejects.toThrow();
    await expect(deleteCategory(pet.id, 'cat-inc-salary')).rejects.toThrow(/mesmo tipo/);
    await deleteCategory(pet.id, 'cat-exp-other');
    expect((await db.transactions.toArray())[0].categoryId).toBe('cat-exp-other');
    expect(await db.categories.get(pet.id)).toBeUndefined();
  });
});

describe('recorrências', () => {
  it('gera lançamentos vencidos sem duplicar, mesmo processando várias vezes', async () => {
    const rec = await saveRecurrence({ description: 'Aluguel', type: 'expense', amount: 120000, categoryId: 'cat-exp-home', accountId: 'acc-wallet', frequency: 'monthly', startDate: '2026-01-10', autoGenerate: true });
    expect(await processRecurrences('2026-03-15')).toBe(3);
    expect(await processRecurrences('2026-03-15')).toBe(0);
    expect(await processRecurrences('2026-03-20')).toBe(0);
    expect(await processRecurrences('2026-04-10')).toBe(1);
    const txs = await db.transactions.where('recurrenceId').equals(rec.id).sortBy('date');
    expect(txs.map((t) => t.date)).toEqual(['2026-01-10', '2026-02-10', '2026-03-10', '2026-04-10']);
  });

  it('lançamento excluído não volta; pagamento antecipado não duplica', async () => {
    const rec = await saveRecurrence({ description: 'Internet', type: 'expense', amount: 9990, categoryId: 'cat-exp-bills', accountId: 'acc-wallet', frequency: 'monthly', startDate: '2026-01-05', autoGenerate: true });
    await processRecurrences('2026-02-10');
    const first = await db.transactions.where('[recurrenceId+recurrenceDate]').equals([rec.id, '2026-01-05']).first();
    await deleteTransaction(first!.id);
    await processRecurrences('2026-02-20');
    expect(await db.transactions.count()).toBe(1);
    // paga a de março antecipadamente
    expect(await registerOccurrence(rec.id, '2026-03-05')).not.toBeNull();
    expect(await registerOccurrence(rec.id, '2026-03-05')).toBeNull();
    await processRecurrences('2026-03-06');
    expect(await db.transactions.where('[recurrenceId+recurrenceDate]').equals([rec.id, '2026-03-05']).count()).toBe(1);
  });

  it('recorrência manual não gera sozinha e aparece como prevista', async () => {
    const rec = await saveRecurrence({ description: 'Energia', type: 'expense', amount: 18000, categoryId: 'cat-exp-bills', accountId: 'acc-wallet', frequency: 'monthly', startDate: '2026-03-20', autoGenerate: false });
    await processRecurrences('2026-04-30');
    expect(await db.transactions.count()).toBe(0);
    const occ = listOccurrences([rec], [], '2026-03-01', '2026-04-30');
    expect(occ.map((o) => o.date)).toEqual(['2026-03-20', '2026-04-20']);
  });

  it('previsto do mês usa só o próprio mês: salário 1600 − aluguel 600 = 1000', async () => {
    // sobra de novembro não deve entrar
    await saveTransaction({ type: 'income', amount: 50000, description: 'Extra', categoryId: 'cat-inc-extra', accountId: 'acc-wallet', date: '2026-11-10' });
    const sal = await saveRecurrence({ description: 'Salário', type: 'income', amount: 160000, categoryId: 'cat-inc-salary', accountId: 'acc-wallet', frequency: 'monthly', startDate: '2026-12-20', autoGenerate: false });
    const alu = await saveRecurrence({ description: 'Aluguel', type: 'expense', amount: 60000, categoryId: 'cat-exp-home', accountId: 'acc-wallet', frequency: 'monthly', startDate: '2026-12-15', autoGenerate: false });
    const dez = { start: '2026-12-01', end: '2026-12-31' };
    expect(monthForecast([sal, alu], await db.transactions.toArray(), dez).value).toBe(100000);
    // pagar o aluguel não muda o previsto; uma despesa nova reduz
    await registerOccurrence(alu.id, '2026-12-15');
    await saveTransaction({ type: 'expense', amount: 5000, description: 'Mercado', categoryId: 'cat-exp-food', accountId: 'acc-wallet', date: '2026-12-16' });
    const f = monthForecast([sal, alu], await db.transactions.toArray(), dez);
    expect(f.value).toBe(95000);
    expect(f.expenseCount).toBe(0);
  });

  it('sobra dos meses anteriores: saldo das contas antes do mês (transferências se anulam)', async () => {
    await income(200000, '2026-10-05');
    await expense(150000, '2026-10-20');
    await expense(80000, '2026-11-10');
    await income(100000, '2026-11-05');
    await saveTransaction({ type: 'transfer', description: 'Guardar', amount: 30000, date: '2026-11-06', accountId: 'acc-wallet', toAccountId: (await db.accounts.add({ id: 'acc-res', name: 'Reserva', type: 'reserve', initialBalance: 50000, color: '#000', archived: false, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' }), 'acc-res') });
    await expense(1000, '2026-12-01'); // do próprio mês: não entra na sobra
    const txs = await db.transactions.toArray();
    const accs = await db.accounts.toArray(); // Reserva começa com 500,00 de saldo inicial
    expect(carryOverBefore(accs, txs, '2026-10-01')).toBe(50000);
    expect(carryOverBefore(accs, txs, '2026-11-01')).toBe(100000);
    expect(carryOverBefore(accs, txs, '2026-12-01')).toBe(120000);
  });

  it('previsão do mês desconta só vencimentos ainda não pagos', async () => {
    const luz = await saveRecurrence({ description: 'Energia', type: 'expense', amount: 18000, categoryId: 'cat-exp-bills', accountId: 'acc-wallet', frequency: 'monthly', startDate: '2026-12-05', autoGenerate: false });
    const net = await saveRecurrence({ description: 'Internet', type: 'expense', amount: 9990, categoryId: 'cat-exp-bills', accountId: 'acc-wallet', frequency: 'monthly', startDate: '2026-12-20', autoGenerate: false });
    const sal = await saveRecurrence({ description: 'Salário', type: 'income', amount: 300000, categoryId: 'cat-inc-salary', accountId: 'acc-wallet', frequency: 'monthly', startDate: '2026-12-28', autoGenerate: false });
    await registerOccurrence(luz.id, '2026-12-05'); // já paga
    const txs = await db.transactions.toArray();
    const f = pendingForecast([luz, net, sal], txs, '2026-12-01', '2026-12-31');
    expect(f.expense).toBe(9990);
    expect(f.expenseCount).toBe(1);
    expect(f.income).toBe(300000);
    expect(f.items.map((o) => o.recurrence.description)).toEqual(['Internet', 'Salário']);
  });
});

describe('metas', () => {
  it('aportes, retiradas e validação de saldo', async () => {
    const g = await saveGoal({ name: 'Moto', targetAmount: 1500000, category: 'Veículo', icon: 'bike', color: '#000' }, undefined, 100000);
    await addContribution(g.id, 'deposit', 50000, '2026-03-01');
    await addContribution(g.id, 'withdraw', 20000, '2026-03-02');
    await expect(addContribution(g.id, 'withdraw', 999999, '2026-03-03')).rejects.toThrow(/maior que o valor acumulado/);
    expect(goalSaved(await db.goalContributions.where('goalId').equals(g.id).toArray())).toBe(130000);
    await deleteGoal(g.id);
    expect(await db.goalContributions.count()).toBe(0);
  });
});

describe('orçamentos', () => {
  it('define, atualiza, remove e copia por mês', async () => {
    await setBudget('2026-03', 'cat-exp-food', 50000);
    await setBudget('2026-03', 'cat-exp-food', 60000);
    expect(await db.budgets.count()).toBe(1);
    await setBudget('2026-03', 'cat-exp-transport', 20000);
    expect(await copyBudgets('2026-03', '2026-04')).toBe(2);
    expect(await db.budgets.where('month').equals('2026-04').count()).toBe(2);
    await setBudget('2026-04', 'cat-exp-food', 0);
    expect(await db.budgets.where('month').equals('2026-04').count()).toBe(1);
    await expect(setBudget('2026-03', 'cat-inc-salary', 100)).rejects.toThrow();
  });
});

describe('dados de demonstração', () => {
  it('carrega e remove sem afetar dados reais', async () => {
    await income(1000);
    await loadDemoData('2026-03-20');
    expect(await db.transactions.count()).toBeGreaterThan(20);
    await removeDemoData();
    expect(await db.transactions.count()).toBe(1);
    expect(await db.goals.count()).toBe(0);
    expect(await db.accounts.count()).toBe(1);
  });
});
