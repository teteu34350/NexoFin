import { useApp } from '../../context/AppContext';
import type { Cents } from '../../types';
import { formatMoney } from '../../utils/money';

interface MoneyProps {
  value: Cents;
  signed?: boolean;
  /** Colore conforme o sinal (verde/vermelho). */
  tone?: 'auto' | 'income' | 'expense' | 'transfer' | 'none';
  className?: string;
  /** Ignora o modo privacidade (ex.: calculadoras). */
  alwaysVisible?: boolean;
}

/** Valor monetário que respeita moeda, centavos e o modo "ocultar valores". */
export function Money({ value, signed, tone = 'none', className = '', alwaysVisible }: MoneyProps) {
  const { currency, hidden, settings } = useApp();
  const toneClass = tone === 'auto' ? (value > 0 ? 'income' : value < 0 ? 'expense' : '') : tone === 'none' ? '' : tone;
  if (hidden && !alwaysVisible) {
    return (
      <span className={`money ${className}`} aria-label="Valor oculto">
        {formatMoney(0, currency).replace(/[\d.,\s]+/g, ' ').trim()} ••••
      </span>
    );
  }
  return <span className={`money ${toneClass} ${className}`}>{formatMoney(value, currency, { showCents: settings.showCents, signed })}</span>;
}

export function useMoneyFormatter() {
  const { currency, hidden, settings } = useApp();
  return (value: Cents, opts: { signed?: boolean; force?: boolean } = {}) =>
    hidden && !opts.force ? '••••' : formatMoney(value, currency, { showCents: settings.showCents, signed: opts.signed });
}
