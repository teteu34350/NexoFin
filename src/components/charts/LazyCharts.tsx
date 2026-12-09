import { lazy, Suspense, type ComponentProps } from 'react';

/**
 * Gráficos carregados sob demanda: a biblioteca de gráficos é a parte mais
 * pesada do app, então o resto da tela aparece antes.
 */
const IncomeExpense = lazy(() => import('./IncomeExpenseChart').then((m) => ({ default: m.IncomeExpenseChart })));
const Balance = lazy(() => import('./BalanceChart').then((m) => ({ default: m.BalanceChart })));
const Donut = lazy(() => import('./CategoryDonut').then((m) => ({ default: m.CategoryDonut })));
const History = lazy(() => import('./MonthlyHistoryChart').then((m) => ({ default: m.MonthlyHistoryChart })));

const Placeholder = ({ height = 220 }: { height?: number }) => <div style={{ height }} aria-busy="true" />;

export function IncomeExpenseChart(props: ComponentProps<typeof IncomeExpense>) {
  return (
    <Suspense fallback={<Placeholder height={250} />}>
      <IncomeExpense {...props} />
    </Suspense>
  );
}
export function BalanceChart(props: ComponentProps<typeof Balance>) {
  return (
    <Suspense fallback={<Placeholder />}>
      <Balance {...props} />
    </Suspense>
  );
}
export function CategoryDonut(props: ComponentProps<typeof Donut>) {
  return (
    <Suspense fallback={<Placeholder height={150} />}>
      <Donut {...props} />
    </Suspense>
  );
}
export function MonthlyHistoryChart(props: ComponentProps<typeof History>) {
  return (
    <Suspense fallback={<Placeholder height={250} />}>
      <History {...props} />
    </Suspense>
  );
}

const Daily = lazy(() => import('./DailySpendingChart').then((m) => ({ default: m.DailySpendingChart })));
export function DailySpendingChart(props: ComponentProps<typeof Daily>) {
  return (
    <Suspense fallback={<Placeholder />}>
      <Daily {...props} />
    </Suspense>
  );
}
