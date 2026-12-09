import { useLiveQuery } from 'dexie-react-hooks';
import { ShieldAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import { diffDays, localDateOf, todayISO } from '../../utils/dates';

/** Lembrete discreto quando o backup está desatualizado (ou nunca foi feito). */
export function BackupReminder() {
  const { settings } = useApp();
  const info = useLiveQuery(async () => {
    const [last, txCount] = await Promise.all([
      db.backupLogs.orderBy('date').reverse().filter((l) => l.status !== 'failed' && l.kind === 'manual').first(),
      db.transactions.count(),
    ]);
    return { last, txCount };
  }, []);
  if (!info || info.txCount < 3) return null;
  const days = info.last ? diffDays(todayISO(), localDateOf(info.last.date)) : null;
  if (days !== null && days < settings.backupReminderDays) return null;
  return (
    <Link to="/backup" className="banner warning" style={{ color: 'inherit' }}>
      <ShieldAlert size={20} />
      <span>
        <strong>{days === null ? 'Você ainda não fez backup.' : `Último backup há ${days} dias.`}</strong>{' '}
        <span className="muted">Seus dados existem só neste aparelho. Toque para fazer um backup agora.</span>
      </span>
    </Link>
  );
}
