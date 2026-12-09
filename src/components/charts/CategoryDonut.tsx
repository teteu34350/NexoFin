import type { ReactNode } from 'react';
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { Category, Cents } from '../../types';
import type { CategoryTotal } from '../../utils/finance';
import { formatPercent } from '../../utils/money';
import { Money, useMoneyFormatter } from '../ui/Money';
import { TooltipBox, useChartColors } from './ChartParts';

interface Slice {
  id: string;
  name: string;
  color: string;
  total: Cents;
  share: number;
}

/** Até 5 categorias + "Outras" — mais fatias que isso deixam de ser legíveis. */
export function buildSlices(totals: CategoryTotal[], categories: Map<string, Category>, neutral: string, max = 5): Slice[] {
  const sum = totals.reduce((s, t) => s + t.total, 0);
  const top = totals.slice(0, max).map((t) => {
    const cat = categories.get(t.categoryId);
    return { id: t.categoryId, name: cat?.name ?? 'Sem categoria', color: cat?.color ?? neutral, total: t.total, share: sum ? (t.total / sum) * 100 : 0 };
  });
  const rest = totals.slice(max).reduce((s, t) => s + t.total, 0);
  if (rest > 0) top.push({ id: '__other__', name: 'Outras', color: neutral, total: rest, share: sum ? (rest / sum) * 100 : 0 });
  return top;
}

export function CategoryDonut({ totals, categories, size = 150, center, responsive }: { totals: CategoryTotal[]; categories: Map<string, Category>; size?: number; center?: ReactNode; responsive?: boolean }) {
  const c = useChartColors();
  const fmt = useMoneyFormatter();
  const slices = buildSlices(totals, categories, c.neutral);
  return (
    <div className={`donut-layout ${responsive ? 'donut-responsive' : ''}`} style={{ ['--donut-size' as string]: `${size}px` }}>
      <div className="donut-chart" style={{ width: size, height: size }}>
        {center && <div className="donut-center">{center}</div>}
        <ResponsiveContainer>
          <PieChart>
            <Pie data={slices} dataKey="total" nameKey="name" innerRadius={Math.round(size * 0.33)} outerRadius={Math.round(size * 0.48)} paddingAngle={slices.length > 1 ? 2 : 0} stroke={c.surface} strokeWidth={2} isAnimationActive={false}>
              {slices.map((s) => (
                <Cell key={s.id} fill={s.color} />
              ))}
            </Pie>
            <Tooltip
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <TooltipBox
                    title={String(payload[0].payload.name)}
                    rows={[
                      { color: String(payload[0].payload.color), label: 'Total', value: fmt(Number(payload[0].payload.total)) },
                      { label: 'Participação', value: formatPercent(Number(payload[0].payload.share), 1) },
                    ]}
                  />
                ) : null
              }
            />
          </PieChart>
        </ResponsiveContainer>
      </div>
      <div className="donut-legend">
        {slices.map((s) => (
          <div key={s.id} className="row-between">
            <span className="legend-item" style={{ minWidth: 0 }}>
              <span className="legend-swatch" style={{ background: s.color }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
            </span>
            <span className="row" style={{ gap: 8, flex: 'none' }}>
              <span className="subtle tiny">{formatPercent(s.share)}</span>
              <Money value={s.total} className="small" />
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
