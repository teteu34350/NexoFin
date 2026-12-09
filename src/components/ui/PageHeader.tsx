import { Eye, EyeOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { useApp } from '../../context/AppContext';

export function PrivacyToggle() {
  const { hidden, toggleHidden } = useApp();
  return (
    <button className="icon-btn" onClick={toggleHidden} aria-label={hidden ? 'Mostrar valores' : 'Ocultar valores'} title={hidden ? 'Mostrar valores' : 'Ocultar valores'}>
      {hidden ? <EyeOff size={20} /> : <Eye size={20} />}
    </button>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="topbar">
      <div className="topbar-title">
        <h1>{title}</h1>
        {subtitle && <span className="small muted">{subtitle}</span>}
      </div>
      <div className="topbar-actions">{actions}</div>
    </header>
  );
}

export function Avatar({ name, photo, size = 40 }: { name?: string; photo?: string; size?: number }) {
  if (photo) return <img className="avatar" src={photo} alt="" width={size} height={size} style={{ width: size, height: size }} />;
  const initials = (name ?? '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');
  return (
    <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.38 }} aria-hidden="true">
      {initials || '•'}
    </span>
  );
}
