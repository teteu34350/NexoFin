import { useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../../context/AppContext';
import { monthLabel } from '../../utils/dates';
import type { MonthPoint } from '../../utils/finance';
import { formatMoneyCompact } from '../../utils/money';
import { Money, useMoneyFormatter } from '../ui/Money';
import { LegendItem, TooltipBox, useChartColors } from './ChartParts';

/** Histórico mensal da economia (entradas − despesas), com alternativa em tabela. */
export function MonthlyHistoryChart({ data }: { data: MonthPoint[] }) {
  const c = useChartColors();
  const fmt = useMoneyFormatter();
  const { currency, hidden } = useApp();
  const [table, setTable] = useState(false);
  return (
    <div className="stack">
      <div className="row-between">
        <div className="legend">
          <LegendItem color={c.income} label="Sobrou" />
          <LegendItem color={c.expense} label="Faltou" />
        </div>
        <button className="link-btn" onClick={() => setTable((t) => !t)}>
          {table ? 'Ver gráfico' : 'Ver tabela'}
        </button>
      </div>
      {table ? (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Mês</th>
                <th className="r">Entradas</th>
                <th className="r">Despesas</th>
                <th className="r">Economia</th>
              </tr>
            </thead>
            <tbody>
              {[...data].reverse().map((m) => (
                <tr key={m.month}>
                  <td style={{ textTransform: 'capitalize' }}>{monthLabel(m.month, 'short')}</td>
                  <td className="r"><Money value={m.income} /></td>
                  <td className="r"><Money value={m.expense} /></td>
                  <td className="r"><Money value={m.net} signed tone="auto" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="chart-box">
          <ResponsiveContainer>
            <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m, 'short')} tickLine={false} axisLine={false} stroke={c.axis} fontSize={11} interval="preserveStartEnd" />
              <YAxis tickFormatter={(v: number) => (hidden ? '' : formatMoneyCompact(v, currency))} tickLine={false} axisLine={false} width={hidden ? 8 : 64} stroke={c.axis} fontSize={11} />
              <ReferenceLine y={0} stroke={c.axis} strokeOpacity={0.5} />
              <Tooltip
                cursor={{ fill: c.grid, opacity: 0.6 }}
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <TooltipBox
                      title={monthLabel(String(label))}
                      rows={[
                        { label: 'Entradas', value: fmt(Number(payload[0].payload.income)) },
                        { label: 'Despesas', value: fmt(Number(payload[0].payload.expense)) },
                        { color: Number(payload[0].payload.net) >= 0 ? c.income : c.expense, label: 'Economia', value: fmt(Number(payload[0].payload.net), { signed: true }) },
                      ]}
                    />
                  ) : null
                }
              />
              <Bar dataKey="net" radius={[4, 4, 4, 4]} maxBarSize={26} isAnimationActive={false}>
                {data.map((m) => (
                  <Cell key={m.month} fill={m.net >= 0 ? c.income : c.expense} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
