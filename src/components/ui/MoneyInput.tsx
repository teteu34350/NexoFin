import { useApp } from '../../context/AppContext';
import { currencySymbol } from '../../utils/money';

interface MoneyInputProps {
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
  compact?: boolean;
  id?: string;
  label?: string;
  invalid?: boolean;
  allowNegative?: boolean;
}

/** Campo de valor grande, com teclado numérico no celular. */
export function MoneyInput({ value, onChange, autoFocus, compact, id, label = 'Valor', invalid, allowNegative }: MoneyInputProps) {
  const { currency } = useApp();
  return (
    <div className={`money-input ${compact ? 'compact' : ''}`}>
      <span className="currency">{currencySymbol(currency)}</span>
      <input
        id={id}
        aria-label={label}
        aria-invalid={invalid || undefined}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value.replace(allowNegative ? /[^\d.,-]/g : /[^\d.,]/g, ''))}
      />
    </div>
  );
}
