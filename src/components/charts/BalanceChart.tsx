import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useApp } from '../../context/AppContext';
import { formatDate, parseISODate } from '../../utils/dates';
import type { BalancePoint } from '../../utils/finance';
import { formatMoneyCompact } from '../../utils/money';
import { useMoneyFormatter } from '../ui/Money';
import { TooltipBox, useChartColors } from './ChartParts';

/** Evolução do saldo ao longo do período (linha com área suave). */
export function BalanceChart({ data }: { data: BalancePoint[] }) {
  const c = useChartColors();
  const fmt = useMoneyFormatter();
  const { currency, hidden, settings } = useApp();
  return (
    <div className="chart-box">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="balanceFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={c.line} stopOpacity={0.18} />
              <stop offset="100%" stopColor={c.line} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={c.grid} />
          <XAxis dataKey="date" tickFormatter={(d: string) => String(parseISODate(d).d)} tickLine={false} axisLine={false} stroke={c.axis} fontSize={11} minTickGap={18} />
          <YAxis
            tickFormatter={(v: number) => (hidden ? '' : formatMoneyCompact(v, currency))}
            tickLine={false}
            axisLine={false}
            width={hidden ? 8 : 64}
            stroke={c.axis}
            fontSize={11}
            domain={['auto', 'auto']}
          />
          <Tooltip
            cursor={{ stroke: c.axis, strokeDasharray: '3 3' }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TooltipBox title={formatDate(String(payload[0].payload.date), settings.dateFormat)} rows={[{ color: c.line, label: 'Saldo', value: fmt(Number(payload[0].payload.balance)) }]} />
              ) : null
            }
          />
          <Area type="monotone" dataKey="balance" stroke={c.line} strokeWidth={2} fill="url(#balanceFill)" dot={false} activeDot={{ r: 5, strokeWidth: 2, stroke: c.surface }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
