import { useLiveQuery } from 'dexie-react-hooks';
import { FlaskConical, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import { useFeedback } from '../../context/FeedbackContext';
import { hasDemoData, removeDemoData } from '../../services/demo';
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

/** Aviso fixo enquanto houver dados de exemplo, para não serem confundidos com dados reais. */
export function DemoDataNotice() {
  const { toast, error } = useFeedback();
  const [busy, setBusy] = useState(false);
  const demo = useLiveQuery(() => hasDemoData(), []);
  if (!demo) return null;
  return (
    <div className="banner info">
      <FlaskConical size={20} />
      <span className="grow">
        <strong>Você está vendo dados de exemplo.</strong>{' '}
        <span className="muted">Os valores são fictícios e não vêm de outra pessoa. Remova-os para começar com os seus.</span>
      </span>
      <button
        className="btn btn-secondary btn-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const n = await removeDemoData();
            toast(`${n} registros de exemplo removidos`);
          } catch (e) {
            error(e);
          } finally {
            setBusy(false);
          }
        }}
      >
        Remover
      </button>
    </div>
  );
}
