import { BarChart3, Calculator, ChevronRight, Download, HandCoins, PiggyBank, PieChart, Receipt, Repeat, Settings, ShieldCheck, Tags, type LucideIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Avatar, PageHeader } from '../components/ui/PageHeader';
import { useApp } from '../context/AppContext';
import { isStandalone } from '../hooks/useInstallPrompt';

const GROUPS: { title: string; items: { to: string; label: string; icon: LucideIcon; hint?: string }[] }[] = [
  {
    title: 'Dinheiro',
    items: [
      { to: '/gastos', label: 'Para onde foi meu dinheiro', icon: Receipt },
      { to: '/caixinhas', label: 'Caixinhas', icon: PiggyBank },
      { to: '/quem-me-deve', label: 'Quem me deve', icon: HandCoins },
      { to: '/recorrentes', label: 'Despesas recorrentes', icon: Repeat },
      { to: '/orcamento', label: 'Orçamento mensal', icon: PieChart },
    ],
  },
  {
    title: 'Análise e ferramentas',
    items: [
      { to: '/relatorios', label: 'Relatórios e exportação', icon: BarChart3 },
      { to: '/calculadoras', label: 'Calculadoras', icon: Calculator },
    ],
  },
  {
    title: 'App',
    items: [
      { to: '/categorias', label: 'Categorias', icon: Tags },
      { to: '/configuracoes', label: 'Configurações', icon: Settings },
      { to: '/backup', label: 'Backup e segurança', icon: ShieldCheck },
      { to: '/instalar', label: 'Instalar no celular', icon: Download },
    ],
  },
];

export default function More() {
  const { profile } = useApp();
  const standalone = isStandalone();
  return (
    <div className="page">
      <PageHeader title="Mais" />
      <Link to="/perfil" className="card row" style={{ color: 'inherit', gap: 14 }}>
        <Avatar name={profile.name} photo={profile.photo} size={52} />
        <div className="grow">
          <h3>{profile.name || 'Seu perfil'}</h3>
          <span className="small muted">{profile.name ? 'Ver e editar perfil' : 'Toque para personalizar'}</span>
        </div>
        <ChevronRight size={18} className="subtle" />
      </Link>
      {GROUPS.map((g) => (
        <section key={g.title} className="stack" style={{ gap: 8 }}>
          <h2 className="small muted" style={{ fontSize: 13, paddingLeft: 4 }}>
            {g.title}
          </h2>
          <div className="card-flat list">
            {g.items
              .filter((i) => !(standalone && i.to === '/instalar'))
              .map((i) => (
                <Link key={i.to} to={i.to} className="list-item" style={{ color: 'inherit', minHeight: 54 }}>
                  <span className="icon-chip" style={{ width: 34, height: 34 }}>
                    <i.icon size={18} />
                  </span>
                  <span className="grow" style={{ fontWeight: 550 }}>
                    {i.label}
                  </span>
                  <ChevronRight size={18} className="subtle" />
                </Link>
              ))}
          </div>
        </section>
      ))}
      <p className="tiny subtle" style={{ textAlign: 'center' }}>
        NexoFin {__APP_VERSION__} · seus dados ficam somente neste aparelho
      </p>
    </div>
  );
}
