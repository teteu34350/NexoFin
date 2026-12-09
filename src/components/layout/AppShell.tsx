import {
  ArrowLeftRight,
  BarChart3,
  Calculator,
  Home,
  Landmark,
  LayoutGrid,
  PieChart,
  Plus,
  Receipt,
  Repeat,
  Settings,
  ShieldCheck,
  Tags,
  Target,
  UserRound,
  type LucideIcon,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useEditor } from '../../context/EditorContext';
import { useApp } from '../../context/AppContext';
import { Avatar } from '../ui/PageHeader';
import { Logo } from '../ui/Icons';

type NavItem = { to: string; label: string; icon: LucideIcon; end?: boolean };

const SIDE: { section: string | null; items: NavItem[] }[] = [
  { section: null, items: [
    { to: '/', label: 'Início', icon: Home, end: true },
    { to: '/lancamentos', label: 'Lançamentos', icon: ArrowLeftRight },
    { to: '/gastos', label: 'Gastos', icon: Receipt },
    { to: '/contas', label: 'Contas e carteiras', icon: Landmark },
    { to: '/recorrentes', label: 'Recorrentes', icon: Repeat },
  ] },
  { section: 'Planejamento', items: [
    { to: '/metas', label: 'Metas', icon: Target },
    { to: '/orcamento', label: 'Orçamento', icon: PieChart },
    { to: '/calculadoras', label: 'Calculadoras', icon: Calculator },
  ] },
  { section: 'Análise', items: [{ to: '/relatorios', label: 'Relatórios', icon: BarChart3 }] },
  { section: 'Você', items: [
    { to: '/perfil', label: 'Perfil', icon: UserRound },
    { to: '/categorias', label: 'Categorias', icon: Tags },
    { to: '/configuracoes', label: 'Configurações', icon: Settings },
    { to: '/backup', label: 'Backup e segurança', icon: ShieldCheck },
  ] },
];

export function AppShell() {
  const { newTransaction } = useEditor();
  const { profile } = useApp();
  return (
    <div className="app">
      <aside className="sidebar" aria-label="Navegação principal">
        <div className="brand">
          <Logo />
          NexoFin
        </div>
        <button className="btn btn-primary side-cta" onClick={() => newTransaction('expense')}>
          <Plus size={18} /> Novo lançamento
        </button>
        {SIDE.map((group, i) => (
          <div key={i} style={{ display: 'contents' }}>
            {group.section && <div className="side-section">{group.section}</div>}
            {group.items.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
                <item.icon size={18} strokeWidth={1.9} />
                {item.label}
              </NavLink>
            ))}
          </div>
        ))}
        <div style={{ marginTop: 'auto', paddingTop: 16 }}>
          <NavLink to="/perfil" className="side-link">
            <Avatar name={profile.name} photo={profile.photo} size={28} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{profile.name || 'Seu perfil'}</span>
          </NavLink>
        </div>
      </aside>

      <main className="main" id="conteudo">
        <Outlet />
      </main>

      <nav className="bottom-nav" aria-label="Navegação">
        <NavLink to="/" end className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Home size={22} strokeWidth={1.9} />
          Início
        </NavLink>
        <NavLink to="/lancamentos" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <ArrowLeftRight size={22} strokeWidth={1.9} />
          Lançamentos
        </NavLink>
        <div className="fab-slot">
          <button className="fab" onClick={() => newTransaction('expense')} aria-label="Novo lançamento">
            <Plus size={26} />
          </button>
        </div>
        <NavLink to="/metas" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <Target size={22} strokeWidth={1.9} />
          Metas
        </NavLink>
        <NavLink to="/mais" className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
          <LayoutGrid size={22} strokeWidth={1.9} />
          Mais
        </NavLink>
      </nav>
    </div>
  );
}
