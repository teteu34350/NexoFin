import { lazy, Suspense, useEffect } from 'react';
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { ErrorBoundary } from './components/layout/ErrorBoundary';
import { UpdatePrompt } from './components/layout/UpdatePrompt';
import { AppProvider, useApp } from './context/AppContext';
import { EditorProvider } from './context/EditorContext';
import { FeedbackProvider } from './context/FeedbackContext';
import { checkDueReminders } from './services/notifications';
import { processRecurrences } from './services/recurrences';
import Dashboard from './pages/Dashboard';
import Transactions from './pages/Transactions';

// Páginas menos usadas são carregadas sob demanda (e ficam no cache offline).
const Accounts = lazy(() => import('./pages/Accounts'));
const Caixinhas = lazy(() => import('./pages/Caixinhas'));
const Receivables = lazy(() => import('./pages/Receivables'));
const Spending = lazy(() => import('./pages/Spending'));
const Recurring = lazy(() => import('./pages/Recurring'));
const Goals = lazy(() => import('./pages/Goals'));
const GoalDetail = lazy(() => import('./pages/GoalDetail'));
const Budgets = lazy(() => import('./pages/Budgets'));
const Reports = lazy(() => import('./pages/Reports'));
const Tools = lazy(() => import('./pages/Tools'));
const More = lazy(() => import('./pages/More'));
const Profile = lazy(() => import('./pages/Profile'));
const SettingsPage = lazy(() => import('./pages/Settings'));
const Categories = lazy(() => import('./pages/Categories'));
const Backup = lazy(() => import('./pages/Backup'));
const Install = lazy(() => import('./pages/Install'));

function StartupTasks() {
  const { ready } = useApp();
  useEffect(() => {
    if (!ready) return;
    // Gera lançamentos de recorrências vencidas e verifica lembretes
    const run = () => {
      processRecurrences()
        .then(() => checkDueReminders())
        .catch((e) => console.error('Falha ao processar recorrências', e));
    };
    run();
    const onVisible = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [ready]);
  return null;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <AppProvider>
      <FeedbackProvider>
        <HashRouter>
          <EditorProvider>
            <StartupTasks />
            <ScrollToTop />
            <ErrorBoundary>
              <Suspense fallback={null}>
                <Routes>
                  <Route element={<AppShell />}>
                    <Route index element={<Dashboard />} />
                    <Route path="lancamentos" element={<Transactions />} />
                    <Route path="gastos" element={<Spending />} />
                    <Route path="contas" element={<Accounts />} />
                    <Route path="caixinhas" element={<Caixinhas />} />
                    <Route path="quem-me-deve" element={<Receivables />} />
                    <Route path="recorrentes" element={<Recurring />} />
                    <Route path="metas" element={<Goals />} />
                    <Route path="metas/:id" element={<GoalDetail />} />
                    <Route path="orcamento" element={<Budgets />} />
                    <Route path="relatorios" element={<Reports />} />
                    <Route path="calculadoras" element={<Tools />} />
                    <Route path="mais" element={<More />} />
                    <Route path="perfil" element={<Profile />} />
                    <Route path="configuracoes" element={<SettingsPage />} />
                    <Route path="categorias" element={<Categories />} />
                    <Route path="backup" element={<Backup />} />
                    <Route path="instalar" element={<Install />} />
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Route>
                </Routes>
              </Suspense>
            </ErrorBoundary>
          </EditorProvider>
        </HashRouter>
        <UpdatePrompt />
      </FeedbackProvider>
    </AppProvider>
  );
}
