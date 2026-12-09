import type { ReactNode } from 'react';
import { useApp } from '../../context/AppContext';

/** Cores das séries lidas do tema (claro/escuro têm passos próprios, validados). */
export function useChartColors() {
  const { resolvedTheme } = useApp();
  const dark = resolvedTheme === 'dark';
  return {
    income: dark ? '#0aac23' : '#008a17',
    expense: dark ? '#eb6263' : '#ec4647',
    line: dark ? '#8b93f0' : '#4f5bd5',
    grid: dark ? '#1f242d' : '#eceef1',
    axis: dark ? '#6f7685' : '#8a909c',
    surface: dark ? '#13161c' : '#ffffff',
    neutral: dark ? '#4b5260' : '#c4c8cf',
  };
}

export function LegendItem({ color, label }: { color: string; label: ReactNode }) {
  return (
    <span className="legend-item">
      <span className="legend-swatch" style={{ background: color }} />
      {label}
    </span>
  );
}

interface TooltipRow {
  color?: string;
  label: string;
  value: string;
}

export function TooltipBox({ title, rows }: { title: ReactNode; rows: TooltipRow[] }) {
  return (
    <div className="chart-tooltip">
      <div className="tt-title">{title}</div>
      {rows.map((r) => (
        <div className="tt-row" key={r.label}>
          <span className="legend-item">
            {r.color && <span className="legend-swatch" style={{ background: r.color }} />}
            {r.label}
          </span>
          <strong>{r.value}</strong>
        </div>
      ))}
    </div>
  );
}
