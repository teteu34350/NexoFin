import type { Cents } from '../types';

/** Maior valor aceito em um lançamento: R$ 999.999.999,99 */
export const MAX_AMOUNT: Cents = 99_999_999_999;

/**
 * Converte texto digitado pelo usuário em centavos.
 * Aceita "1.234,56", "1234,56", "1234.56", "R$ 12", "12,5".
 * Retorna null se o valor for inválido.
 */
export function parseMoney(input: string | number | null | undefined): Cents | null {
  if (input === null || input === undefined) return null;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return null;
    return Math.round(input * 100);
  }
  let s = input.trim().replace(/\s|R\$|[A-Z]{3}| /gi, '');
  if (!s) return null;
  let negative = false;
  if (s.startsWith('-')) {
    negative = true;
    s = s.slice(1);
  }
  if (!/^[\d.,]+$/.test(s)) return null;

  const hasComma = s.includes(',');
  const hasDot = s.includes('.');
  let intPart = s;
  let decPart = '';
  if (hasComma && hasDot) {
    // O último separador é o decimal; o outro é separador de milhar.
    const decSep = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.';
    const idx = s.lastIndexOf(decSep);
    if (s.indexOf(decSep) !== idx) return null;
    intPart = s.slice(0, idx);
    decPart = s.slice(idx + 1);
    if (decPart.length > 2) return null;
  } else if (hasComma || hasDot) {
    const sep = hasComma ? ',' : '.';
    const groups = s.split(sep);
    const last = groups[groups.length - 1];
    if (groups.length === 2 && last.length <= 2) {
      intPart = groups[0];
      decPart = last;
    } else if (groups.slice(1).every((g) => g.length === 3) && groups[0].length >= 1 && groups[0].length <= 3) {
      intPart = groups.join(''); // separador de milhar: "1.234" ou "1.234.567"
    } else {
      return null;
    }
  }
  const intDigits = intPart.replace(/[.,]/g, '');
  if (intDigits.length > 12) return null;
  const cents = Number(intDigits || '0') * 100 + Number((decPart + '00').slice(0, 2));
  if (!Number.isSafeInteger(cents)) return null;
  return negative ? -cents : cents;
}

/** Valida um valor de lançamento: positivo e dentro do limite. */
export function validateAmount(cents: Cents | null): string | null {
  if (cents === null || Number.isNaN(cents)) return 'Informe um valor válido.';
  if (cents <= 0) return 'O valor deve ser maior que zero.';
  if (cents > MAX_AMOUNT) return 'Valor muito alto.';
  return null;
}

const formatters = new Map<string, Intl.NumberFormat>();

function formatter(currency: string, cents: boolean): Intl.NumberFormat {
  const key = `${currency}:${cents}`;
  let f = formatters.get(key);
  if (!f) {
    try {
      f = new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency,
        minimumFractionDigits: cents ? 2 : 0,
        maximumFractionDigits: cents ? 2 : 0,
      });
    } catch {
      f = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
    }
    formatters.set(key, f);
  }
  return f;
}

export function formatMoney(cents: Cents, currency = 'BRL', opts: { showCents?: boolean; signed?: boolean } = {}): string {
  const { showCents = true, signed = false } = opts;
  const value = cents / 100;
  const text = formatter(currency, showCents).format(signed ? Math.abs(value) : value);
  if (!signed || cents === 0) return text;
  return `${cents > 0 ? '+' : '−'} ${text}`;
}

/** Formato compacto para eixos de gráfico: "R$ 1,2 mil". */
export function formatMoneyCompact(cents: Cents, currency = 'BRL'): string {
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100);
  } catch {
    return formatMoney(cents, currency, { showCents: false });
  }
}

/** Valor em reais (para edição em campos de texto): 123456 → "1234,56" */
export function centsToInput(cents: Cents): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export function currencySymbol(currency = 'BRL'): string {
  try {
    const parts = new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).formatToParts(0);
    return parts.find((p) => p.type === 'currency')?.value ?? currency;
  } catch {
    return currency;
  }
}

export function percent(part: number, total: number): number {
  if (!total) return 0;
  return (part / total) * 100;
}

export function formatPercent(value: number, digits = 0): string {
  if (!Number.isFinite(value)) return '—';
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`;
}

/** Moedas oferecidas no perfil. */
export const CURRENCIES = [
  { code: 'BRL', label: 'Real brasileiro (R$)' },
  { code: 'USD', label: 'Dólar americano (US$)' },
  { code: 'EUR', label: 'Euro (€)' },
  { code: 'GBP', label: 'Libra esterlina (£)' },
  { code: 'ARS', label: 'Peso argentino' },
  { code: 'PYG', label: 'Guarani paraguaio' },
  { code: 'UYU', label: 'Peso uruguaio' },
  { code: 'CLP', label: 'Peso chileno' },
  { code: 'JPY', label: 'Iene japonês (¥)' },
  { code: 'CAD', label: 'Dólar canadense' },
] as const;
