import type { Account, Category, CategoryKind, Profile, Settings } from '../types';

/**
 * Paleta categórica validada (claro). A ordem é intencional: pares vizinhos
 * permanecem distinguíveis para daltonismo. Veja src/charts/palette.ts.
 */
export const CATEGORY_COLORS = [
  '#257de0', // azul
  '#f47230', // laranja
  '#00b894', // água
  '#f2a600', // amarelo
  '#ee7fac', // magenta
  '#008a17', // verde
  '#6a4ce2', // violeta
  '#ec4647', // vermelho
] as const;
export const NEUTRAL_COLOR = '#8a8f98';

type Seed = [id: string, name: string, icon: string, color: string];

// IDs fixos: permitem mesclar backups de aparelhos diferentes sem duplicar categorias padrão.
const EXPENSE: Seed[] = [
  ['cat-exp-food', 'Alimentação', 'utensils', '#f47230'],
  ['cat-exp-home', 'Moradia', 'home', '#257de0'],
  ['cat-exp-transport', 'Transporte', 'car', '#00b894'],
  ['cat-exp-education', 'Faculdade', 'graduation-cap', '#6a4ce2'],
  ['cat-exp-health', 'Saúde', 'heart-pulse', '#ec4647'],
  ['cat-exp-leisure', 'Lazer', 'party-popper', '#ee7fac'],
  ['cat-exp-subscriptions', 'Assinaturas', 'repeat', '#f2a600'],
  ['cat-exp-shopping', 'Compras', 'shopping-bag', '#008a17'],
  ['cat-exp-bills', 'Contas', 'receipt', '#1b64be'],
  ['cat-exp-other', 'Outros gastos', 'circle-ellipsis', NEUTRAL_COLOR],
];

const INCOME: Seed[] = [
  ['cat-inc-salary', 'Salário', 'briefcase', '#008a17'],
  ['cat-inc-extra', 'Renda extra', 'sparkles', '#00b894'],
  ['cat-inc-freelance', 'Freelances', 'laptop', '#257de0'],
  ['cat-inc-commission', 'Comissões', 'percent', '#6a4ce2'],
  ['cat-inc-investments', 'Investimentos recebidos', 'trending-up', '#f2a600'],
  ['cat-inc-other', 'Outros recebimentos', 'circle-ellipsis', NEUTRAL_COLOR],
];

/** Ordem de exibição das categorias padrão (as mais comuns primeiro). */
export const DEFAULT_CATEGORY_ORDER = [...EXPENSE, ...INCOME].map((s) => s[0]);

function toCategories(seeds: Seed[], kind: CategoryKind, now: string): Category[] {
  return seeds.map(([id, name, icon, color]) => ({
    id,
    name,
    kind,
    icon,
    color,
    builtIn: true,
    archived: false,
    createdAt: now,
    updatedAt: now,
  }));
}

export function defaultCategories(now: string): Category[] {
  return [...toCategories(EXPENSE, 'expense', now), ...toCategories(INCOME, 'income', now)];
}

export const DEFAULT_ACCOUNT_ID = 'acc-wallet';

export function defaultAccounts(now: string): Account[] {
  return [
    {
      id: DEFAULT_ACCOUNT_ID,
      name: 'Carteira',
      type: 'wallet',
      initialBalance: 0,
      color: '#257de0',
      archived: false,
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function defaultProfile(now: string): Profile {
  return { id: 'me', name: '', currency: 'BRL', updatedAt: now };
}

export function defaultSettings(now: string): Settings {
  return {
    id: 'me',
    theme: 'system',
    monthStartDay: 1,
    dateFormat: 'dd/MM/yyyy',
    hideValuesByDefault: false,
    showCents: true,
    notifications: false,
    notifyDaysBefore: 3,
    backupReminderDays: 7,
    carryOverBalance: false,
    updatedAt: now,
  };
}
