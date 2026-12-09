import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../../context/AppContext';
import { formatDate, parseISODate } from '../../utils/dates';
import { formatMoneyCompact } from '../../utils/money';
import { useMoneyFormatter } from '../ui/Money';
import { TooltipBox, useChartColors } from './ChartParts';

/** Quanto foi gasto em cada dia do período. */
export function DailySpendingChart({ data }: { data: { date: string; total: number }[] }) {
  const c = useChartColors();
  const fmt = useMoneyFormatter();
  const { currency, hidden, settings } = useApp();
  return (
    <div className="chart-box">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="date" tickFormatter={(d: string) => String(parseISODate(d).d)} tickLine={false} axisLine={false} stroke={c.axis} fontSize={11} minTickGap={12} />
          <YAxis tickFormatter={(v: number) => (hidden ? '' : formatMoneyCompact(v, currency))} tickLine={false} axisLine={false} width={hidden ? 8 : 64} stroke={c.axis} fontSize={11} />
          <Tooltip
            cursor={{ fill: c.grid, opacity: 0.6 }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TooltipBox title={formatDate(String(payload[0].payload.date), settings.dateFormat)} rows={[{ color: c.expense, label: 'Gasto', value: fmt(Number(payload[0].payload.total)) }]} />
              ) : null
            }
          />
          <Bar dataKey="total" fill={c.expense} radius={[4, 4, 0, 0]} maxBarSize={14} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
