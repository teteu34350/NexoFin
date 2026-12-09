import { z } from 'zod';
import { isValidISODate } from '../utils/dates';
import { MAX_AMOUNT } from '../utils/money';

/**
 * Esquemas de validação — usados ao salvar e ao importar backups,
 * garantindo que nenhum registro inválido entre no banco.
 */

const isoDate = z.string().refine(isValidISODate, 'Data inválida');
const isoDateTime = z.string().refine((s) => !Number.isNaN(Date.parse(s)), 'Data/hora inválida');
const cents = z.number().int('Valor deve estar em centavos').min(0).max(MAX_AMOUNT);
const signedCents = z.number().int().min(-MAX_AMOUNT).max(MAX_AMOUNT);
const id = z.string().min(1).max(100);
const text = (max: number) => z.string().max(max);

const base = {
  id,
  createdAt: isoDateTime,
  updatedAt: isoDateTime,
  demo: z.boolean().optional(),
};

export const accountSchema = z.object({
  ...base,
  name: text(60).min(1, 'Informe o nome da conta'),
  type: z.enum(['wallet', 'cash', 'checking', 'savings', 'reserve', 'investment', 'other']),
  initialBalance: signedCents,
  color: text(20),
  archived: z.boolean(),
});

export const categorySchema = z.object({
  ...base,
  name: text(40).min(1, 'Informe o nome da categoria'),
  kind: z.enum(['income', 'expense']),
  icon: text(40),
  color: text(20),
  builtIn: z.boolean(),
  archived: z.boolean(),
});

export const transactionSchema = z
  .object({
    ...base,
    type: z.enum(['income', 'expense', 'transfer']),
    description: text(120).min(1, 'Informe uma descrição'),
    amount: cents.refine((v) => v > 0, 'O valor deve ser maior que zero'),
    date: isoDate,
    accountId: id,
    toAccountId: id.optional(),
    categoryId: id.optional(),
    paymentMethod: z.enum(['pix', 'debit', 'credit', 'cash', 'boleto', 'transfer', 'other']).optional(),
    notes: text(1000).optional(),
    recurrenceId: id.optional(),
    recurrenceDate: isoDate.optional(),
  })
  .superRefine((tx, ctx) => {
    if (tx.type === 'transfer') {
      if (!tx.toAccountId) ctx.addIssue({ code: 'custom', message: 'Escolha a conta de destino', path: ['toAccountId'] });
      else if (tx.toAccountId === tx.accountId)
        ctx.addIssue({ code: 'custom', message: 'As contas de origem e destino devem ser diferentes', path: ['toAccountId'] });
    } else if (!tx.categoryId) {
      ctx.addIssue({ code: 'custom', message: 'Escolha uma categoria', path: ['categoryId'] });
    }
  });

export const recurrenceSchema = z
  .object({
    ...base,
    description: text(120).min(1, 'Informe uma descrição'),
    type: z.enum(['income', 'expense']),
    amount: cents.refine((v) => v > 0, 'O valor deve ser maior que zero'),
    categoryId: id,
    accountId: id,
    paymentMethod: z.enum(['pix', 'debit', 'credit', 'cash', 'boleto', 'transfer', 'other']).optional(),
    frequency: z.enum(['weekly', 'biweekly', 'monthly', 'yearly']),
    startDate: isoDate,
    endDate: isoDate.optional(),
    autoGenerate: z.boolean(),
    generatedUntil: isoDate.optional(),
    active: z.boolean(),
    notes: text(1000).optional(),
  })
  .refine((r) => !r.endDate || r.endDate >= r.startDate, { message: 'A data final deve ser posterior à inicial', path: ['endDate'] });

export const goalSchema = z.object({
  ...base,
  name: text(80).min(1, 'Informe o nome da meta'),
  description: text(500).optional(),
  targetAmount: cents.refine((v) => v > 0, 'O valor desejado deve ser maior que zero'),
  deadline: isoDate.optional(),
  category: text(40),
  icon: text(40),
  image: z.string().max(4_000_000).optional(),
  color: text(20),
  archived: z.boolean(),
});

export const goalContributionSchema = z.object({
  ...base,
  goalId: id,
  kind: z.enum(['deposit', 'withdraw']),
  amount: cents.refine((v) => v > 0, 'O valor deve ser maior que zero'),
  date: isoDate,
  note: text(300).optional(),
});

export const receivableSchema = z.object({
  ...base,
  person: text(60).min(1, 'Informe quem está devendo'),
  description: text(120).optional(),
  amount: cents.refine((v) => v > 0, 'O valor deve ser maior que zero'),
  dueDate: isoDate.optional(),
  notes: text(1000).optional(),
  payments: z
    .array(
      z.object({
        id,
        amount: cents.refine((v) => v > 0, 'O valor deve ser maior que zero'),
        date: isoDate,
        transactionId: id.optional(),
      }),
    )
    .max(500),
});

export const budgetSchema = z.object({
  ...base,
  month: z.string().regex(/^\d{4}-\d{2}$/),
  categoryId: id,
  amount: cents,
});

export const profileSchema = z.object({
  id: z.literal('me'),
  name: text(80),
  email: z.union([z.literal(''), z.email('E-mail inválido')]).optional(),
  bio: text(300).optional(),
  photo: z.string().max(6_000_000).optional(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  startDate: isoDate.optional(),
  updatedAt: isoDateTime,
});

export const settingsSchema = z.object({
  id: z.literal('me'),
  theme: z.enum(['light', 'dark', 'system']),
  monthStartDay: z.number().int().min(1).max(28),
  dateFormat: z.enum(['dd/MM/yyyy', 'yyyy-MM-dd', 'MM/dd/yyyy', 'd MMM yyyy']),
  hideValuesByDefault: z.boolean(),
  showCents: z.boolean(),
  notifications: z.boolean(),
  notifyDaysBefore: z.number().int().min(0).max(30),
  backupReminderDays: z.number().int().min(1).max(365),
  carryOverBalance: z.boolean().optional(),
  cardClosingDay: z.number().int().min(1).max(31).optional(),
  cardDueDay: z.number().int().min(1).max(31).optional(),
  paidInvoices: z.array(z.string().regex(/^\d{4}-\d{2}$/)).max(240).optional(),
  updatedAt: isoDateTime,
});

/** Primeira mensagem de erro legível de um resultado do zod. */
export function firstError(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Dados inválidos';
}

export class ValidationError extends Error {
  field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

export function validate<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) {
    const issue = r.error.issues[0];
    throw new ValidationError(issue?.message ?? 'Dados inválidos', issue?.path?.join('.'));
  }
  return r.data;
}
