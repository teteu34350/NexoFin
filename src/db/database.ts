import Dexie, { type EntityTable } from 'dexie';
import type {
  Account,
  BackupLog,
  Budget,
  Category,
  Goal,
  GoalContribution,
  MetaEntry,
  Profile,
  Receivable,
  Recurrence,
  Settings,
  Snapshot,
  Transaction,
} from '../types';
import { defaultAccounts, defaultCategories, defaultProfile, defaultSettings } from './defaults';

/**
 * Banco local (IndexedDB via Dexie).
 *
 * MIGRAÇÕES: nunca altere uma versão já publicada. Para mudar o esquema,
 * adicione `this.version(N + 1).stores({...}).upgrade(tx => ...)` abaixo
 * e incremente DB_VERSION. O Dexie aplica as migrações em ordem, preservando
 * os dados do usuário durante atualizações do app.
 */
export const DB_NAME = 'nexofin';
export const DB_VERSION = 2;

export class NexoFinDB extends Dexie {
  accounts!: EntityTable<Account, 'id'>;
  categories!: EntityTable<Category, 'id'>;
  transactions!: EntityTable<Transaction, 'id'>;
  recurrences!: EntityTable<Recurrence, 'id'>;
  goals!: EntityTable<Goal, 'id'>;
  goalContributions!: EntityTable<GoalContribution, 'id'>;
  budgets!: EntityTable<Budget, 'id'>;
  receivables!: EntityTable<Receivable, 'id'>;
  profile!: EntityTable<Profile, 'id'>;
  settings!: EntityTable<Settings, 'id'>;
  backupLogs!: EntityTable<BackupLog, 'id'>;
  snapshots!: EntityTable<Snapshot, 'id'>;
  meta!: EntityTable<MetaEntry, 'key'>;

  constructor(name = DB_NAME) {
    super(name);

    this.version(1).stores({
      accounts: 'id, name',
      categories: 'id, kind, name',
      transactions:
        'id, date, type, accountId, toAccountId, categoryId, recurrenceId, [recurrenceId+recurrenceDate]',
      recurrences: 'id',
      goals: 'id',
      goalContributions: 'id, goalId, date',
      budgets: 'id, month, [month+categoryId]',
      profile: 'id',
      settings: 'id',
      backupLogs: 'id, date',
      snapshots: 'id, createdAt',
      meta: 'key',
    });

    // v2: "Quem me deve" (valores a receber de outras pessoas)
    this.version(2).stores({ receivables: 'id, dueDate, person' });

    this.on('populate', async (tx) => {
      const now = new Date().toISOString();
      await tx.table('categories').bulkAdd(defaultCategories(now));
      await tx.table('accounts').bulkAdd(defaultAccounts(now));
      await tx.table('profile').add(defaultProfile(now));
      await tx.table('settings').add(defaultSettings(now));
      await tx.table('meta').put({ key: 'createdAt', value: now });
    });
  }
}

export let db = new NexoFinDB();

/** Apenas para testes: recria o banco com outro nome. */
export function __resetDbForTests(name = `nexofin-test-${Math.random().toString(36).slice(2)}`) {
  db.close();
  db = new NexoFinDB(name);
  return db;
}

/** Tabelas de dados do usuário que entram no backup. */
export const DATA_TABLES = [
  'accounts',
  'categories',
  'transactions',
  'recurrences',
  'goals',
  'goalContributions',
  'budgets',
  'receivables',
  'profile',
  'settings',
] as const;
export type DataTable = (typeof DATA_TABLES)[number];

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const entry = await db.meta.get(key);
  return entry?.value as T | undefined;
}

export async function setMeta(key: string, value: unknown) {
  await db.meta.put({ key, value });
}

/** Garante que os registros únicos (perfil/configurações) existam — p. ex. após restaurar backup antigo. */
export async function ensureSingletons() {
  const now = new Date().toISOString();
  if (!(await db.settings.get('me'))) await db.settings.put(defaultSettings(now));
  if (!(await db.profile.get('me'))) await db.profile.put(defaultProfile(now));
}
