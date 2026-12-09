/**
 * Modelos de dados do NexoFin.
 *
 * Convenções (pensadas para uma futura sincronização entre aparelhos):
 * - Todo registro tem `id` (UUID), `createdAt` e `updatedAt` (ISO 8601).
 * - Valores monetários são inteiros em CENTAVOS — nunca ponto flutuante.
 * - Datas de calendário são strings `YYYY-MM-DD` (sem fuso horário).
 * - Registros de demonstração têm `demo: true` para remoção fácil.
 */

export type ISODate = string; // YYYY-MM-DD
export type ISODateTime = string; // ISO 8601 completo
export type MonthKey = string; // YYYY-MM
export type Cents = number;

export interface BaseRecord {
  id: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
  demo?: boolean;
}

export type AccountType = 'wallet' | 'cash' | 'checking' | 'savings' | 'reserve' | 'investment' | 'other';

export interface Account extends BaseRecord {
  name: string;
  type: AccountType;
  initialBalance: Cents;
  color: string;
  archived: boolean;
}

export type CategoryKind = 'income' | 'expense';

export interface Category extends BaseRecord {
  name: string;
  kind: CategoryKind;
  icon: string; // nome do ícone (ver components/ui/CategoryIcon)
  color: string;
  builtIn: boolean;
  archived: boolean;
}

export type TransactionType = 'income' | 'expense' | 'transfer';

export type PaymentMethod = 'pix' | 'debit' | 'credit' | 'cash' | 'boleto' | 'transfer' | 'other';

export interface Transaction extends BaseRecord {
  type: TransactionType;
  description: string;
  amount: Cents; // sempre positivo
  date: ISODate;
  accountId: string; // conta de origem (ou destino, para entradas)
  toAccountId?: string; // somente transferências
  categoryId?: string; // não se aplica a transferências
  paymentMethod?: PaymentMethod;
  notes?: string;
  recurrenceId?: string;
  recurrenceDate?: ISODate; // ocorrência que originou o lançamento
}

export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'yearly';

export interface Recurrence extends BaseRecord {
  description: string;
  type: 'income' | 'expense';
  amount: Cents;
  categoryId: string;
  accountId: string;
  paymentMethod?: PaymentMethod;
  frequency: Frequency;
  startDate: ISODate; // primeiro vencimento
  endDate?: ISODate;
  autoGenerate: boolean; // gerar lançamento automaticamente no vencimento
  generatedUntil?: ISODate; // ocorrências até esta data já foram processadas
  active: boolean;
  notes?: string;
}

export interface Goal extends BaseRecord {
  name: string;
  description?: string;
  targetAmount: Cents;
  deadline?: ISODate;
  category: string;
  icon: string;
  image?: string; // data URL opcional
  color: string;
  archived: boolean;
}

export interface GoalContribution extends BaseRecord {
  goalId: string;
  kind: 'deposit' | 'withdraw';
  amount: Cents; // sempre positivo
  date: ISODate;
  note?: string;
}

/** Pagamento (total ou parcial) recebido de quem estava devendo. */
export interface ReceivablePayment {
  id: string;
  amount: Cents;
  date: ISODate;
  /** Entrada criada no saldo ao registrar o pagamento (opcional). */
  transactionId?: string;
}

/** Dinheiro que alguém deve para você ("Quem me deve"). */
export interface Receivable extends BaseRecord {
  person: string;
  description?: string;
  amount: Cents; // total devido
  /** Data combinada para pagar. */
  dueDate?: ISODate;
  notes?: string;
  payments: ReceivablePayment[];
}

export interface Budget extends BaseRecord {
  month: MonthKey;
  categoryId: string;
  amount: Cents;
}

export interface Profile {
  id: 'me';
  name: string;
  email?: string;
  bio?: string;
  photo?: string; // data URL
  currency: string; // ISO 4217
  startDate?: ISODate;
  updatedAt: ISODateTime;
}

export type ThemePreference = 'light' | 'dark' | 'system';
export type DateFormat = 'dd/MM/yyyy' | 'yyyy-MM-dd' | 'MM/dd/yyyy' | 'd MMM yyyy';

export interface Settings {
  id: 'me';
  theme: ThemePreference;
  monthStartDay: number; // 1–28
  dateFormat: DateFormat;
  hideValuesByDefault: boolean;
  showCents: boolean;
  notifications: boolean;
  notifyDaysBefore: number;
  backupReminderDays: number;
  /** Soma ao mês a sobra (ou falta) acumulada dos meses anteriores. Opcional: ausente = desligado. */
  carryOverBalance?: boolean;
  /** Cartão de crédito: dia do fechamento e do vencimento da fatura. Ausente = 31 e 10. */
  cardClosingDay?: number;
  cardDueDay?: number;
  /** Faturas marcadas como pagas (mês de fechamento, YYYY-MM). */
  paidInvoices?: string[];
  updatedAt: ISODateTime;
}

export interface BackupLog {
  id: string;
  date: ISODateTime;
  kind: 'manual' | 'pre-restore';
  records: number;
  size: number; // bytes
  encrypted: boolean;
  /** saved = o navegador confirmou a gravação; download = download iniciado (sem confirmação possível); failed */
  status: 'saved' | 'download' | 'failed';
  fileName: string;
  error?: string;
}

/** Cópia local dos dados feita antes de uma restauração (para desfazer). */
export interface Snapshot {
  id: string;
  createdAt: ISODateTime;
  reason: string;
  payload: string; // JSON do backup
}

export interface MetaEntry {
  key: string;
  value: unknown;
}
