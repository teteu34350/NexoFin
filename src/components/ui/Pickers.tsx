import { Check } from 'lucide-react';
import { CATEGORY_COLORS, NEUTRAL_COLOR } from '../../db/defaults';
import { DynamicIcon, ICON_NAMES } from './Icons';

export const PICKER_COLORS = [...CATEGORY_COLORS, '#1b64be', '#0f766e', NEUTRAL_COLOR];

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="chips" role="radiogroup" aria-label="Cor">
      {PICKER_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={value === c}
          aria-label={`Cor ${c}`}
          onClick={() => onChange(c)}
          style={{ width: 34, height: 34, borderRadius: 10, border: value === c ? '2px solid var(--text)' : '2px solid transparent', background: c, display: 'grid', placeItems: 'center', color: '#fff', padding: 0 }}
        >
          {value === c && <Check size={16} />}
        </button>
      ))}
    </div>
  );
}

export function IconPicker({ value, onChange, color }: { value: string; onChange: (i: string) => void; color?: string }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(42px, 1fr))', gap: 6 }} role="radiogroup" aria-label="Ícone">
      {ICON_NAMES.map((name) => (
        <button
          key={name}
          type="button"
          role="radio"
          aria-checked={value === name}
          aria-label={name}
          onClick={() => onChange(name)}
          style={{
            height: 42,
            borderRadius: 12,
            border: value === name ? '2px solid var(--text)' : '1px solid var(--border)',
            background: value === name && color ? `color-mix(in srgb, ${color} 14%, transparent)` : 'var(--surface)',
            color: value === name && color ? color : 'var(--text-2)',
            display: 'grid',
            placeItems: 'center',
          }}
        >
          <DynamicIcon name={name} size={18} />
        </button>
      ))}
    </div>
  );
}
