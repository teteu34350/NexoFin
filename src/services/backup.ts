import type { z } from 'zod';
import { DATA_TABLES, DB_VERSION, db, ensureSingletons, type DataTable } from '../db/database';
import type { BackupLog, Profile, Settings } from '../types';
import { todayISO } from '../utils/dates';
import { saveFile, type SaveResult } from '../utils/download';
import { newId, nowISO } from '../utils/id';
import { decryptText, encryptText, type EncryptionInfo } from './crypto';
import {
  accountSchema,
  budgetSchema,
  categorySchema,
  goalContributionSchema,
  goalSchema,
  profileSchema,
  receivableSchema,
  recurrenceSchema,
  settingsSchema,
  transactionSchema,
} from './schemas';

/**
 * FORMATO DO BACKUP (JSON)
 *
 * {
 *   app: "NexoFin", format: "nexofin-backup", version: 1,
 *   dbVersion, appVersion, exportedAt, counts: {...},
 *   data: { accounts: [], categories: [], transactions: [], recurrences: [],
 *           goals: [], goalContributions: [], budgets: [], receivables: [], profile: [], settings: [] }
 * }
 *
 * Backup protegido por senha:
 * { app: "NexoFin", format: "nexofin-backup-encrypted", version: 1, exportedAt,
 *   encryption: { AES-GCM + PBKDF2 ... }, payload: "<base64>" }
 *
 * A versão do formato permite migrar backups antigos (ver migrateBackup).
 */

export const BACKUP_FORMAT = 'nexofin-backup';
export const BACKUP_FORMAT_ENCRYPTED = 'nexofin-backup-encrypted';
export const BACKUP_VERSION = 1;
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

export type BackupData = { [K in DataTable]: unknown[] };

export interface BackupFile {
  app: 'NexoFin';
  format: typeof BACKUP_FORMAT;
  version: number;
  dbVersion: number;
  appVersion: string;
  exportedAt: string;
  counts: Record<DataTable, number>;
  data: BackupData;
}

export interface EncryptedBackupFile {
  app: 'NexoFin';
  format: typeof BACKUP_FORMAT_ENCRYPTED;
  version: number;
  exportedAt: string;
  encryption: EncryptionInfo;
  payload: string;
}

export const TABLE_LABELS: Record<DataTable, string> = {
  accounts: 'Contas e carteiras',
  categories: 'Categorias',
  transactions: 'Lançamentos (entradas, despesas e transferências)',
  recurrences: 'Despesas recorrentes',
  goals: 'Metas',
  goalContributions: 'Aportes e retiradas das metas',
  budgets: 'Orçamentos',
  receivables: 'Quem me deve',
  profile: 'Perfil (inclui foto)',
  settings: 'Configurações',
};

const SCHEMAS: Record<DataTable, z.ZodType> = {
  accounts: accountSchema,
  categories: categorySchema,
  transactions: transactionSchema,
  recurrences: recurrenceSchema,
  goals: goalSchema,
  goalContributions: goalContributionSchema,
  budgets: budgetSchema,
  receivables: receivableSchema,
  profile: profileSchema,
  settings: settingsSchema,
};

/* ---------------------------------------------------------------- Exportação */

export async function collectBackup(): Promise<BackupFile> {
  const data = {} as BackupData;
  await db.transaction('r', DATA_TABLES.map((t) => db.table(t)), async () => {
    for (const t of DATA_TABLES) data[t] = await db.table(t).toArray();
  });
  const counts = Object.fromEntries(DATA_TABLES.map((t) => [t, data[t].length])) as Record<DataTable, number>;
  return {
    app: 'NexoFin',
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    dbVersion: DB_VERSION,
    appVersion: APP_VERSION,
    exportedAt: nowISO(),
    counts,
    data,
  };
}

export function countRecords(counts: Partial<Record<DataTable, number>>): number {
  return Object.values(counts).reduce<number>((s, n) => s + (n ?? 0), 0);
}

export async function serializeBackup(backup: BackupFile, password?: string): Promise<string> {
  const plain = JSON.stringify(backup);
  if (!password) return JSON.stringify(backup, null, 2);
  const { info, data } = await encryptText(plain, password);
  const envelope: EncryptedBackupFile = {
    app: 'NexoFin',
    format: BACKUP_FORMAT_ENCRYPTED,
    version: BACKUP_VERSION,
    exportedAt: backup.exportedAt,
    encryption: info,
    payload: data,
  };
  return JSON.stringify(envelope, null, 2);
}

export function backupFileName(kind: 'manual' | 'pre-restore' = 'manual', encrypted = false, date = todayISO()): string {
  const base = kind === 'pre-restore' ? `nexofin-backup-antes-da-restauracao-${date}` : `nexofin-backup-${date}`;
  return `${base}${encrypted ? '-protegido' : ''}.json`;
}

export interface ExportResult {
  status: SaveResult;
  fileName: string;
  records: number;
  size: number;
  log?: BackupLog;
}

/** Gera o backup e salva no aparelho, registrando o resultado real no histórico. */
export async function exportBackup(opts: { password?: string; kind?: 'manual' | 'pre-restore'; backup?: BackupFile } = {}): Promise<ExportResult> {
  const kind = opts.kind ?? 'manual';
  const encrypted = Boolean(opts.password);
  const fileName = backupFileName(kind, encrypted);
  let records = 0;
  let size = 0;
  try {
    const backup = opts.backup ?? (await collectBackup());
    records = countRecords(backup.counts);
    const text = await serializeBackup(backup, opts.password);
    const blob = new Blob([text], { type: 'application/json' });
    size = blob.size;
    const status = await saveFile(blob, fileName, { description: 'Backup do NexoFin' });
    if (status === 'cancelled') return { status, fileName, records, size };
    const log: BackupLog = { id: newId(), date: nowISO(), kind, records, size, encrypted, status, fileName };
    await db.backupLogs.add(log);
    return { status, fileName, records, size, log };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.backupLogs
      .add({ id: newId(), date: nowISO(), kind, records, size, encrypted, status: 'failed', fileName, error: message })
      .catch(() => undefined);
    throw err;
  }
}

/* ---------------------------------------------------------------- Leitura e validação */

export type ParsedFile = { kind: 'plain'; raw: unknown } | { kind: 'encrypted'; envelope: EncryptedBackupFile };

export class BackupFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupFormatError';
  }
}

export function parseBackupText(text: string): ParsedFile {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new BackupFormatError('O arquivo não é um JSON válido.');
  }
  if (!raw || typeof raw !== 'object') throw new BackupFormatError('Arquivo de backup inválido.');
  const obj = raw as Record<string, unknown>;
  if (obj.app !== 'NexoFin') throw new BackupFormatError('Este arquivo não é um backup do NexoFin.');
  if (obj.format === BACKUP_FORMAT_ENCRYPTED) {
    const enc = obj.encryption as EncryptionInfo | undefined;
    if (!enc || typeof obj.payload !== 'string' || !enc.salt || !enc.iv) throw new BackupFormatError('Backup protegido corrompido.');
    if (typeof obj.version !== 'number' || obj.version > BACKUP_VERSION) {
      throw new BackupFormatError('Este backup foi criado por uma versão mais nova do NexoFin. Atualize o app e tente novamente.');
    }
    return { kind: 'encrypted', envelope: obj as unknown as EncryptedBackupFile };
  }
  if (obj.format !== BACKUP_FORMAT) throw new BackupFormatError('Formato de backup desconhecido.');
  return { kind: 'plain', raw };
}

export async function decryptBackup(envelope: EncryptedBackupFile, password: string): Promise<unknown> {
  const text = await decryptText(envelope.payload, envelope.encryption, password);
  const parsed = parseBackupText(text);
  if (parsed.kind !== 'plain') throw new BackupFormatError('Backup protegido corrompido.');
  return parsed.raw;
}

/** Converte backups de versões anteriores do formato para a atual. */
export function migrateBackup(raw: Record<string, unknown>): Record<string, unknown> {
  const version = raw.version as number;
  // version 1 é a atual. Exemplo de migração futura:
  // if (version === 1) { raw = { ...raw, version: 2, data: { ...data, tags: [] } } }
  return { ...raw, version };
}

export interface ValidatedBackup {
  backup: BackupFile;
  /** Registros inválidos ignorados, por tabela. */
  invalid: Partial<Record<DataTable, number>>;
  invalidSamples: string[];
}

export function validateBackup(raw: unknown): ValidatedBackup {
  const obj = raw as Record<string, unknown>;
  if (typeof obj.version !== 'number' || obj.version < 1) throw new BackupFormatError('Versão do backup inválida.');
  if (obj.version > BACKUP_VERSION) {
    throw new BackupFormatError('Este backup foi criado por uma versão mais nova do NexoFin. Atualize o app e tente novamente.');
  }
  const migrated = migrateBackup(obj);
  const data = migrated.data as Record<string, unknown> | undefined;
  if (!data || typeof data !== 'object') throw new BackupFormatError('O backup não contém dados.');

  const clean = {} as BackupData;
  const invalid: Partial<Record<DataTable, number>> = {};
  const invalidSamples: string[] = [];
  for (const table of DATA_TABLES) {
    const rows = data[table];
    if (rows === undefined) {
      clean[table] = [];
      continue;
    }
    if (!Array.isArray(rows)) throw new BackupFormatError(`Seção "${table}" do backup está corrompida.`);
    const seen = new Set<string>();
    clean[table] = [];
    for (const row of rows) {
      const r = SCHEMAS[table].safeParse(row);
      if (r.success && !seen.has((r.data as { id: string }).id)) {
        seen.add((r.data as { id: string }).id);
        clean[table].push(r.data);
      } else {
        invalid[table] = (invalid[table] ?? 0) + 1;
        if (invalidSamples.length < 5) invalidSamples.push(`${TABLE_LABELS[table]}: ${r.success ? 'registro duplicado' : r.error.issues[0]?.message}`);
      }
    }
  }
  const counts = Object.fromEntries(DATA_TABLES.map((t) => [t, clean[t].length])) as Record<DataTable, number>;
  return {
    backup: {
      app: 'NexoFin',
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      dbVersion: Number(migrated.dbVersion) || DB_VERSION,
      appVersion: String(migrated.appVersion ?? 'desconhecida'),
      exportedAt: String(migrated.exportedAt ?? ''),
      counts,
      data: clean,
    },
    invalid,
    invalidSamples,
  };
}

/* ---------------------------------------------------------------- Análise antes de restaurar */

export interface TableAnalysis {
  table: DataTable;
  label: string;
  inBackup: number;
  /** Não existem localmente → serão adicionados na mesclagem. */
  newRecords: number;
  /** Mesmo id já existe e o do backup é mais recente → atualizado na mesclagem. */
  newer: number;
  /** Mesmo id já existe e o local é igual ou mais recente → mantido. */
  duplicates: number;
  local: number;
}

type WithStamp = { id: string; updatedAt?: string; month?: string; categoryId?: string };

export async function analyzeBackup(backup: BackupFile): Promise<TableAnalysis[]> {
  const out: TableAnalysis[] = [];
  for (const table of DATA_TABLES) {
    const rows = backup.data[table] as WithStamp[];
    const localRows = (await db.table(table).toArray()) as WithStamp[];
    const localById = new Map(localRows.map((r) => [r.id, r]));
    const budgetKey = new Map(table === 'budgets' ? localRows.map((r) => [`${r.month}|${r.categoryId}`, r]) : []);
    let newRecords = 0;
    let newer = 0;
    let duplicates = 0;
    for (const row of rows) {
      const local = localById.get(row.id) ?? (table === 'budgets' ? budgetKey.get(`${row.month}|${row.categoryId}`) : undefined);
      if (!local) newRecords++;
      else if ((row.updatedAt ?? '') > (local.updatedAt ?? '')) newer++;
      else duplicates++;
    }
    out.push({ table, label: TABLE_LABELS[table], inBackup: rows.length, newRecords, newer, duplicates, local: localRows.length });
  }
  return out;
}

/* ---------------------------------------------------------------- Restauração */

const MAX_SNAPSHOTS = 3;

/** Guarda uma cópia local dos dados atuais (permite desfazer a restauração). */
export async function createSnapshot(reason: string): Promise<{ id: string; backup: BackupFile }> {
  const backup = await collectBackup();
  const id = newId();
  await db.snapshots.add({ id, createdAt: nowISO(), reason, payload: JSON.stringify(backup) });
  const all = await db.snapshots.orderBy('createdAt').reverse().toArray();
  const extra = all.slice(MAX_SNAPSHOTS).map((s) => s.id);
  if (extra.length) await db.snapshots.bulkDelete(extra);
  return { id, backup };
}

const allDataTables = () => DATA_TABLES.map((t) => db.table(t));

/** Substitui TODOS os dados locais pelos do backup, numa única transação (tudo ou nada). */
export async function restoreReplace(backup: BackupFile) {
  await db.transaction('rw', allDataTables(), async () => {
    for (const table of DATA_TABLES) await db.table(table).clear();
    for (const table of DATA_TABLES) {
      const rows = backup.data[table];
      if (rows.length) await db.table(table).bulkAdd(rows);
    }
  });
  await ensureSingletons();
}

export interface MergeResult {
  added: number;
  updated: number;
  skipped: number;
}

/**
 * Mescla o backup aos dados atuais sem duplicar: registros com o mesmo id
 * não são inseridos de novo — prevalece a versão mais recente (updatedAt).
 */
export async function restoreMerge(backup: BackupFile): Promise<MergeResult> {
  const result: MergeResult = { added: 0, updated: 0, skipped: 0 };
  await db.transaction('rw', allDataTables(), async () => {
    for (const table of DATA_TABLES) {
      const rows = backup.data[table] as WithStamp[];
      if (!rows.length) continue;
      const t = db.table(table);
      const existing = (await t.bulkGet(rows.map((r) => r.id))) as (WithStamp | undefined)[];
      for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        let local = existing[i];
        if (!local && table === 'budgets') {
          // Mesmo mês + categoria com id diferente: trata como o mesmo orçamento
          local = (await db.budgets.where('[month+categoryId]').equals([row.month!, row.categoryId!]).first()) as WithStamp | undefined;
          if (local && (row.updatedAt ?? '') > (local.updatedAt ?? '')) {
            await db.budgets.delete(local.id);
            await t.add(row);
            result.updated++;
            continue;
          }
        }
        if (!local) {
          await t.add(row);
          result.added++;
        } else if ((row.updatedAt ?? '') > (local.updatedAt ?? '')) {
          await t.put(mergeSingleton(table, local, row));
          result.updated++;
        } else {
          result.skipped++;
        }
      }
    }
  });
  await ensureSingletons();
  return result;
}

/** No perfil, não perde a foto local se o backup mais novo não tiver uma. */
function mergeSingleton(table: DataTable, local: WithStamp, incoming: WithStamp): WithStamp {
  if (table === 'profile') {
    const l = local as unknown as Profile;
    const r = incoming as unknown as Profile;
    return { ...r, photo: r.photo ?? l.photo } as unknown as WithStamp;
  }
  if (table === 'settings') return { ...(local as unknown as Settings), ...(incoming as unknown as Settings) } as unknown as WithStamp;
  return incoming;
}

export async function undoFromSnapshot(snapshotId: string) {
  const snap = await db.snapshots.get(snapshotId);
  if (!snap) throw new Error('Cópia de segurança não encontrada.');
  const { backup } = validateBackup(JSON.parse(snap.payload));
  await restoreReplace(backup);
}

/** Apaga todos os dados financeiros (mantém histórico de backups). Cria snapshot antes. */
export async function wipeAllData() {
  await createSnapshot('Antes de apagar todos os dados');
  await db.transaction('rw', allDataTables(), async () => {
    for (const table of DATA_TABLES) await db.table(table).clear();
  });
  // Recria padrões (categorias, conta, perfil, configurações)
  const { defaultAccounts, defaultCategories } = await import('../db/defaults');
  const now = nowISO();
  await db.categories.bulkAdd(defaultCategories(now));
  await db.accounts.bulkAdd(defaultAccounts(now));
  await ensureSingletons();
}
