import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../../context/AppContext';
import { monthLabel } from '../../utils/dates';
import type { MonthPoint } from '../../utils/finance';
import { formatMoneyCompact } from '../../utils/money';
import { useMoneyFormatter } from '../ui/Money';
import { LegendItem, TooltipBox, useChartColors } from './ChartParts';

/** Entradas × saídas por mês (colunas agrupadas). */
export function IncomeExpenseChart({ data }: { data: MonthPoint[] }) {
  const c = useChartColors();
  const fmt = useMoneyFormatter();
  const { currency, hidden } = useApp();
  return (
    <div className="stack">
      <div className="legend">
        <LegendItem color={c.income} label="Entradas" />
        <LegendItem color={c.expense} label="Despesas" />
      </div>
      <div className="chart-box">
        <ResponsiveContainer>
          <BarChart data={data} barGap={2} barCategoryGap="28%" margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m, 'short')} tickLine={false} axisLine={false} stroke={c.axis} fontSize={11} />
            <YAxis
              tickFormatter={(v: number) => (hidden ? '' : formatMoneyCompact(v, currency))}
              tickLine={false}
              axisLine={false}
              width={hidden ? 8 : 64}
              stroke={c.axis}
              fontSize={11}
            />
            <Tooltip
              cursor={{ fill: c.grid, opacity: 0.6 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <TooltipBox
                    title={monthLabel(String(label))}
                    rows={[
                      { color: c.income, label: 'Entradas', value: fmt(Number(payload[0]?.payload.income)) },
                      { color: c.expense, label: 'Despesas', value: fmt(Number(payload[0]?.payload.expense)) },
                      { label: 'Economia', value: fmt(Number(payload[0]?.payload.net), { signed: true }) },
                    ]}
                  />
                ) : null
              }
            />
            <Bar dataKey="income" name="Entradas" fill={c.income} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
            <Bar dataKey="expense" name="Despesas" fill={c.expense} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
