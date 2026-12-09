import { beforeEach, describe, expect, it } from 'vitest';
import { __resetDbForTests, db } from '../src/db/database';
import {
  analyzeBackup,
  collectBackup,
  createSnapshot,
  decryptBackup,
  parseBackupText,
  restoreMerge,
  restoreReplace,
  serializeBackup,
  undoFromSnapshot,
  validateBackup,
} from '../src/services/backup';
import { encryptText } from '../src/services/crypto';
import { addContribution, saveGoal } from '../src/services/goals';
import { saveTransaction } from '../src/services/transactions';
import { updateProfile } from '../src/services/settings';

beforeEach(async () => {
  __resetDbForTests();
  await db.open();
});

async function seed() {
  await updateProfile({ name: 'Ana', photo: 'data:image/png;base64,iVBORw0KGgo=' });
  await saveTransaction({ type: 'income', description: 'Salário', amount: 300000, date: '2026-03-05', accountId: 'acc-wallet', categoryId: 'cat-inc-salary' });
  await saveTransaction({ type: 'expense', description: 'Mercado', amount: 4500, date: '2026-03-06', accountId: 'acc-wallet', categoryId: 'cat-exp-food' });
  const g = await saveGoal({ name: 'Viagem', targetAmount: 500000, category: 'Viagem', icon: 'plane', color: '#000' });
  await addContribution(g.id, 'deposit', 10000, '2026-03-07');
}

describe('backup', () => {
  it('exporta todos os dados com versão e data', async () => {
    await seed();
    const b = await collectBackup();
    expect(b.app).toBe('NexoFin');
    expect(b.version).toBe(1);
    expect(b.exportedAt).toMatch(/^\d{4}-/);
    expect(b.counts.transactions).toBe(2);
    expect(b.counts.goalContributions).toBe(1);
    expect((b.data.profile[0] as { photo: string }).photo).toContain('data:image/png');
  });

  it('substitui dados e mantém tudo idêntico (ida e volta)', async () => {
    await seed();
    const text = await serializeBackup(await collectBackup());
    // apaga e altera dados locais
    await db.transactions.clear();
    await saveTransaction({ type: 'expense', description: 'Outro', amount: 100, date: '2026-03-08', accountId: 'acc-wallet', categoryId: 'cat-exp-food' });
    const parsed = parseBackupText(text);
    if (parsed.kind !== 'plain') throw new Error();
    const { backup, invalid } = validateBackup(parsed.raw);
    expect(Object.keys(invalid)).toHaveLength(0);
    await restoreReplace(backup);
    const txs = await db.transactions.toArray();
    expect(txs.map((t) => t.description).sort()).toEqual(['Mercado', 'Salário']);
    expect((await db.profile.get('me'))?.name).toBe('Ana');
  });

  it('mescla sem duplicar e prevalece o mais recente', async () => {
    await seed();
    const backup = validateBackup(JSON.parse(await serializeBackup(await collectBackup()))).backup;
    // Mesclar o próprio backup não deve duplicar nada
    const before = await db.transactions.count();
    const analysis = await analyzeBackup(backup);
    expect(analysis.find((a) => a.table === 'transactions')).toMatchObject({ newRecords: 0, duplicates: 2 });
    const r1 = await restoreMerge(backup);
    expect(r1.added).toBe(0);
    expect(await db.transactions.count()).toBe(before);

    // Registro novo no backup é adicionado; registro mais novo localmente é mantido
    const tx = (backup.data.transactions as { id: string; description: string; updatedAt: string }[])[0];
    await db.transactions.update(tx.id, { description: 'Editado localmente', updatedAt: '2999-01-01T00:00:00.000Z' });
    (backup.data.transactions as unknown[]).push({ ...tx, id: 'novo-id', description: 'Só no backup' });
    const r2 = await restoreMerge(backup);
    expect(r2.added).toBe(1);
    expect((await db.transactions.get(tx.id))?.description).toBe('Editado localmente');
    expect(await db.transactions.count()).toBe(before + 1);
  });

  it('criptografa com senha (AES-GCM + PBKDF2) e rejeita senha errada', async () => {
    await seed();
    const text = await serializeBackup(await collectBackup(), 'senha-forte-123');
    expect(text).not.toContain('Mercado');
    const parsed = parseBackupText(text);
    expect(parsed.kind).toBe('encrypted');
    if (parsed.kind !== 'encrypted') return;
    expect(parsed.envelope.encryption).toMatchObject({ algorithm: 'AES-GCM', kdf: 'PBKDF2' });
    await expect(decryptBackup(parsed.envelope, 'errada')).rejects.toThrow(/Senha incorreta/);
    const raw = await decryptBackup(parsed.envelope, 'senha-forte-123');
    expect(validateBackup(raw).backup.counts.transactions).toBe(2);
  }, 30000);

  it('detecta adulteração do arquivo cifrado', async () => {
    const { info, data } = await encryptText('{"a":1}', 'x', 1000);
    const bytes = data.split('');
    bytes[5] = bytes[5] === 'A' ? 'B' : 'A';
    const { decryptText } = await import('../src/services/crypto');
    await expect(decryptText(bytes.join(''), info, 'x')).rejects.toThrow();
  });

  it('rejeita arquivos inválidos, de outro app ou de versão futura', () => {
    expect(() => parseBackupText('não é json')).toThrow(/JSON/);
    expect(() => parseBackupText('{"app":"Outro"}')).toThrow(/NexoFin/);
    expect(() => validateBackup({ app: 'NexoFin', format: 'nexofin-backup', version: 99, data: {} })).toThrow(/versão mais nova/);
  });

  it('ignora registros inválidos e informa', () => {
    const r = validateBackup({
      app: 'NexoFin',
      format: 'nexofin-backup',
      version: 1,
      data: { transactions: [{ id: 'x', amount: -5 }], categories: [] },
    });
    expect(r.invalid.transactions).toBe(1);
    expect(r.backup.data.transactions).toHaveLength(0);
  });

  it('snapshot permite desfazer uma restauração', async () => {
    await seed();
    const snap = await createSnapshot('teste');
    await restoreReplace({ ...snap.backup, data: { ...snap.backup.data, transactions: [] } });
    expect(await db.transactions.count()).toBe(0);
    await undoFromSnapshot(snap.id);
    expect(await db.transactions.count()).toBe(2);
  });
});
