import { db, getMeta, setMeta } from '../db/database';
import { addDays, formatDate, todayISO } from '../utils/dates';
import { formatMoney } from '../utils/money';
import { listOccurrences } from './recurrences';

/**
 * Lembretes locais de vencimento. Sem servidor não há notificação "push":
 * os lembretes são verificados quando o app é aberto (no máximo um por dia).
 */
export function notificationsSupported() {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export async function askNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

export async function checkDueReminders() {
  const settings = await db.settings.get('me');
  if (!settings?.notifications || !notificationsSupported() || Notification.permission !== 'granted') return;
  const today = todayISO();
  if ((await getMeta<string>('lastReminder')) === today) return;
  const [recs, txs, profile] = await Promise.all([db.recurrences.toArray(), db.transactions.where('recurrenceId').above('').toArray(), db.profile.get('me')]);
  const due = listOccurrences(recs.filter((r) => r.type === 'expense'), txs, today, addDays(today, settings.notifyDaysBefore)).filter((o) => !o.transactionId);
  await setMeta('lastReminder', today);
  if (!due.length) return;
  const first = due[0];
  const body =
    due.length === 1
      ? `${first.recurrence.description} — ${formatMoney(first.recurrence.amount, profile?.currency)} em ${formatDate(first.date, settings.dateFormat)}`
      : `${due.length} contas vencem nos próximos ${settings.notifyDaysBefore} dias. Próxima: ${first.recurrence.description}.`;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification('NexoFin — contas a vencer', { body, icon: 'pwa-192x192.png', tag: 'nexofin-due' });
    else new Notification('NexoFin — contas a vencer', { body, tag: 'nexofin-due' });
  } catch {
    /* alguns navegadores bloqueiam notificações fora de gesto do usuário */
  }
}
