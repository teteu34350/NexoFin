import { beforeEach, describe, expect, it } from 'vitest';
import { __resetDbForTests, db } from '../src/db/database';
import { collectBackup, validateBackup } from '../src/services/backup';
import {
  deleteReceivable,
  dueLabel,
  dueStatus,
  groupByPerson,
  registerPayment,
  remainingOf,
  removePayment,
  saveReceivable,
} from '../src/services/receivables';

beforeEach(async () => {
  __resetDbForTests();
  await db.open();
});

describe('quem me deve', () => {
  it('cadastra, valida e edita', async () => {
    const r = await saveReceivable({ person: '  Ana ', amount: 15000, description: 'Empréstimo', dueDate: '2026-12-20' });
    expect(r).toMatchObject({ person: 'Ana', amount: 15000, payments: [] });
    await expect(saveReceivable({ person: '', amount: 100 })).rejects.toThrow(/quem/);
    await expect(saveReceivable({ person: 'Ana', amount: 0 })).rejects.toThrow(/maior que zero/);
    await expect(saveReceivable({ person: 'Ana', amount: 100, dueDate: '2026-02-30' })).rejects.toThrow(/Data inválida/);
    const edited = await saveReceivable({ person: 'Ana', amount: 20000, dueDate: '' }, r.id);
    expect(edited.dueDate).toBeUndefined();
    expect(edited.createdAt).toBe(r.createdAt);
  });

  it('pagamento parcial com entrada no saldo e quitação', async () => {
    const r = await saveReceivable({ person: 'Bruno', amount: 10000 });
    const after = await registerPayment(r.id, { amount: 4000, date: '2026-12-09', accountId: 'acc-wallet', categoryId: 'cat-inc-other' });
    expect(remainingOf(after)).toBe(6000);
    const tx = await db.transactions.get(after.payments[0].transactionId!);
    expect(tx).toMatchObject({ type: 'income', amount: 4000, categoryId: 'cat-inc-other', description: 'Bruno pagou' });

    await expect(registerPayment(r.id, { amount: 7000, date: '2026-12-09' })).rejects.toThrow(/maior/);
    await expect(saveReceivable({ person: 'Bruno', amount: 3000 }, r.id)).rejects.toThrow(/menor/);

    const done = await registerPayment(r.id, { amount: 6000, date: '2026-12-10' });
    expect(remainingOf(done)).toBe(0);
    expect(dueStatus(done)).toBe('settled');
    expect(done.payments[1].transactionId).toBeUndefined();
    expect(await db.transactions.count()).toBe(1);
  });

  it('desfazer pagamento remove a entrada criada', async () => {
    const r = await saveReceivable({ person: 'Carla', amount: 5000 });
    const paid = await registerPayment(r.id, { amount: 5000, date: '2026-12-09', accountId: 'acc-wallet', categoryId: 'cat-inc-other' });
    await removePayment(r.id, paid.payments[0].id);
    expect(remainingOf((await db.receivables.get(r.id))!)).toBe(5000);
    expect(await db.transactions.count()).toBe(0);
    await deleteReceivable(r.id);
    expect(await db.receivables.count()).toBe(0);
  });

  it('agrupa por pessoa com atrasos e próxima data', async () => {
    const today = '2026-12-09';
    const mk = (person: string, amount: number, dueDate?: string) => saveReceivable({ person, amount, dueDate });
    await mk('Ana', 1000, '2026-12-01');
    await mk('ana', 2000, '2026-12-30');
    await mk('Zé', 500, '2026-12-10');
    await mk('Lu', 700);
    const groups = groupByPerson(await db.receivables.toArray(), today);
    expect(groups.map((g) => g.person)).toEqual(['Ana', 'Zé', 'Lu']);
    expect(groups[0]).toMatchObject({ remaining: 3000, overdue: 1000, nextDue: '2026-12-01' });
    const [ana] = groups[0].open;
    expect(dueLabel(ana, today)).toBe('Atrasado há 8 dias');
    expect(dueLabel(groups[1].open[0], today)).toBe('Paga amanhã');
    expect(dueLabel(groups[2].open[0], today)).toBe('Sem data combinada');
  });

  it('entra no backup e aceita backups antigos sem a seção', async () => {
    await saveReceivable({ person: 'Ana', amount: 1000 });
    const b = await collectBackup();
    expect(b.counts.receivables).toBe(1);
    const restored = validateBackup(JSON.parse(JSON.stringify(b)));
    expect(restored.backup.data.receivables).toHaveLength(1);
    const { receivables: _r, ...oldData } = b.data;
    expect(validateBackup({ ...b, data: oldData }).backup.data.receivables).toEqual([]);
  });
});
