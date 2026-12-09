import { useLiveQuery } from 'dexie-react-hooks';
import { FlaskConical, HandCoins, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../../db/database';
import { useApp } from '../../context/AppContext';
import { useFeedback } from '../../context/FeedbackContext';
import { hasDemoData, removeDemoData } from '../../services/demo';
import { groupByPerson } from '../../services/receivables';
import { Money } from '../ui/Money';
import { addDays, diffDays, localDateOf, todayISO } from '../../utils/dates';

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

/** "Quem me deve": avisa só quando alguém está atrasado ou combinou de pagar hoje/amanhã. */
export function ReceivablesNotice() {
  const today = todayISO();
  const due = useLiveQuery(async () => {
    const groups = groupByPerson(await db.receivables.toArray(), today);
    return groups.filter((g) => g.nextDue && g.nextDue <= addDays(today, 1));
  }, [today]);
  if (!due?.length) return null;
  const late = due.filter((g) => g.nextDue! < today);
  const first = due[0];
  const when = first.nextDue! < today ? 'está atrasado' : first.nextDue === today ? 'combinou de pagar hoje' : 'paga amanhã';
  return (
    <Link to="/quem-me-deve" className={`banner ${late.length ? 'warning' : 'info'}`} style={{ color: 'inherit' }}>
      <HandCoins size={20} />
      <span>
        {due.length === 1 ? (
          <>
            <strong>
              {first.person} {when}
            </strong>{' '}
            <span className="muted">
              · <Money value={first.remaining} />
            </span>
          </>
        ) : (
          <>
            <strong>{due.length} pessoas para cobrar</strong>{' '}
            <span className="muted">
              · <Money value={due.reduce((s, g) => s + g.remaining, 0)} />
              {late.length > 0 && ` · ${late.length} atrasada${late.length > 1 ? 's' : ''}`}
            </span>
          </>
        )}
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
