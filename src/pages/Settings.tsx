import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronRight, Download, Moon, Sun, SunMoon } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { StorageCard } from '../components/backup/StorageCard';
import { Segmented, Switch } from '../components/ui/Controls';
import { PageHeader } from '../components/ui/PageHeader';
import { Sheet } from '../components/ui/Sheet';
import { useApp } from '../context/AppContext';
import { useFeedback } from '../context/FeedbackContext';
import { db } from '../db/database';
import { wipeAllData } from '../services/backup';
import { hasDemoData, loadDemoData, removeDemoData } from '../services/demo';
import { askNotificationPermission, notificationsSupported } from '../services/notifications';
import { updateSettings } from '../services/settings';
import type { DateFormat, Settings as SettingsT, ThemePreference } from '../types';
import { formatDate, todayISO } from '../utils/dates';

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="setting-row">
      <div className="grow">
        <div style={{ fontWeight: 550 }}>{title}</div>
        {hint && <div className="field-hint">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export default function Settings() {
  const { settings } = useApp();
  const { toast, error, confirm } = useFeedback();
  const demo = useLiveQuery(() => hasDemoData(), []);
  const [wiping, setWiping] = useState(false);
  const [wipeText, setWipeText] = useState('');

  const set = async (patch: Partial<Omit<SettingsT, 'id' | 'updatedAt'>>) => {
    try {
      await updateSettings(patch);
    } catch (e) {
      error(e);
    }
  };

  const today = todayISO();

  return (
    <div className="page">
      <PageHeader title="Configurações" />

      <section className="stack" style={{ gap: 8 }}>
        <h2>Aparência</h2>
        <div className="card-flat list">
          <Row title="Tema">
            <Segmented<ThemePreference>
              value={settings.theme}
              onChange={(theme) => set({ theme })}
              options={[
                { value: 'light', label: <Sun size={16} aria-label="Claro" /> },
                { value: 'dark', label: <Moon size={16} aria-label="Escuro" /> },
                { value: 'system', label: <SunMoon size={16} aria-label="Automático" /> },
              ]}
            />
          </Row>
          <Row title="Formato de data" hint={`Ex.: ${formatDate(today, settings.dateFormat)}`}>
            <select className="select" style={{ width: 170 }} value={settings.dateFormat} onChange={(e) => set({ dateFormat: e.target.value as DateFormat })} aria-label="Formato de data">
              <option value="dd/MM/yyyy">dd/mm/aaaa</option>
              <option value="d MMM yyyy">9 mar 2026</option>
              <option value="yyyy-MM-dd">aaaa-mm-dd</option>
              <option value="MM/dd/yyyy">mm/dd/aaaa</option>
            </select>
          </Row>
        </div>
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <h2>Valores</h2>
        <div className="card-flat list">
          <Row title="Ocultar valores ao abrir" hint="Útil ao usar o app em público. O ícone de olho alterna a qualquer momento.">
            <Switch checked={settings.hideValuesByDefault} onChange={(v) => { localStorage.removeItem('nexofin:hidden'); set({ hideValuesByDefault: v }); }} label="Ocultar valores ao abrir" />
          </Row>
          <Row title="Mostrar centavos">
            <Switch checked={settings.showCents} onChange={(v) => set({ showCents: v })} label="Mostrar centavos" />
          </Row>
          <Row title="Levar sobra para o próximo mês" hint="Mostra o Saldo atual das contas no Início, e o que sobrar (ou faltar) em um mês passa para o seguinte. Desligado, cada mês mostra só o próprio resultado.">
            <Switch checked={settings.carryOverBalance === true} onChange={(v) => set({ carryOverBalance: v })} label="Levar sobra para o próximo mês" />
          </Row>
          <Row title="Primeiro dia do mês financeiro" hint="Use 1 para seguir o calendário. Com outro dia, o mês leva o nome de quando começa: com 11, “novembro” vai de 11/11 a 10/12, e o dia 9 de dezembro ainda conta em novembro.">
            <select className="select" style={{ width: 90 }} value={settings.monthStartDay} onChange={(e) => set({ monthStartDay: Number(e.target.value) })} aria-label="Primeiro dia do mês financeiro">
              {Array.from({ length: 28 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  {i + 1}
                </option>
              ))}
            </select>
          </Row>
        </div>
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <h2>Lembretes</h2>
        <div className="card-flat list">
          <Row
            title="Avisar sobre contas a vencer"
            hint={notificationsSupported() ? 'Notificação local ao abrir o app (sem servidor, nada é enviado).' : 'Este navegador não suporta notificações. Os vencimentos aparecem no Início.'}
          >
            <Switch
              checked={settings.notifications}
              onChange={async (v) => {
                if (v) {
                  const perm = await askNotificationPermission();
                  if (perm !== 'granted') {
                    toast(perm === 'unsupported' ? 'Notificações não suportadas neste navegador' : 'Permissão de notificação negada', 'error');
                    return;
                  }
                }
                set({ notifications: v });
              }}
              label="Avisar sobre contas a vencer"
            />
          </Row>
          <Row title="Antecedência do aviso">
            <select className="select" style={{ width: 110 }} value={settings.notifyDaysBefore} onChange={(e) => set({ notifyDaysBefore: Number(e.target.value) })} aria-label="Dias de antecedência">
              {[0, 1, 2, 3, 5, 7].map((d) => (
                <option key={d} value={d}>
                  {d === 0 ? 'No dia' : `${d} dia${d > 1 ? 's' : ''}`}
                </option>
              ))}
            </select>
          </Row>
          <Row title="Lembrar de fazer backup a cada">
            <select className="select" style={{ width: 110 }} value={settings.backupReminderDays} onChange={(e) => set({ backupReminderDays: Number(e.target.value) })} aria-label="Lembrete de backup">
              {[3, 7, 15, 30].map((d) => (
                <option key={d} value={d}>
                  {d} dias
                </option>
              ))}
            </select>
          </Row>
        </div>
      </section>

      <section className="stack" style={{ gap: 8 }}>
        <h2>Dados</h2>
        <div className="card-flat list">
          <Link to="/backup" className="setting-row" style={{ color: 'inherit' }}>
            <div className="grow" style={{ fontWeight: 550 }}>
              Backup e segurança
            </div>
            <ChevronRight size={18} className="subtle" />
          </Link>
          <Link to="/categorias" className="setting-row" style={{ color: 'inherit' }}>
            <div className="grow" style={{ fontWeight: 550 }}>
              Categorias personalizadas
            </div>
            <ChevronRight size={18} className="subtle" />
          </Link>
          <Row title="Dados de exemplo" hint={demo ? 'Há dados de exemplo carregados.' : 'Para conhecer o app com lançamentos fictícios.'}>
            {demo ? (
              <button
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  const n = await removeDemoData();
                  toast(`${n} registros de exemplo removidos`);
                }}
              >
                Remover
              </button>
            ) : (
              <button
                className="btn btn-secondary btn-sm"
                onClick={async () => {
                  try {
                    await loadDemoData();
                    toast('Dados de exemplo carregados');
                  } catch (e) {
                    error(e);
                  }
                }}
              >
                Carregar
              </button>
            )}
          </Row>
        </div>
      </section>

      <StorageCard />

      <Link to="/instalar" className="card row" style={{ color: 'inherit' }}>
        <Download size={20} />
        <span className="grow" style={{ fontWeight: 550 }}>
          Instalar o NexoFin no celular
        </span>
        <ChevronRight size={18} className="subtle" />
      </Link>

      <section className="card stack">
        <h2 className="expense">Zona de perigo</h2>
        <p className="small muted">Apaga todos os lançamentos, contas, metas, orçamentos e o perfil deste aparelho. Uma cópia de segurança local é guardada antes.</p>
        <button className="btn btn-danger-ghost" style={{ alignSelf: 'flex-start', border: '1px solid var(--expense)' }} onClick={() => setWiping(true)}>
          Apagar todos os dados
        </button>
      </section>

      <p className="tiny subtle" style={{ textAlign: 'center' }}>
        NexoFin {__APP_VERSION__} · banco local versão {db.verno}
      </p>

      {wiping && (
        <Sheet
          title="Apagar todos os dados?"
          onClose={() => setWiping(false)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => setWiping(false)}>
                Cancelar
              </button>
              <button
                className="btn btn-danger"
                disabled={wipeText.trim().toUpperCase() !== 'APAGAR'}
                onClick={async () => {
                  if (!(await confirm({ title: 'Última confirmação', message: 'Tem certeza? Recomendamos fazer um backup antes.', confirmLabel: 'Apagar tudo', danger: true }))) return;
                  try {
                    await wipeAllData();
                    localStorage.removeItem('nexofin:lastAccount');
                    toast('Todos os dados foram apagados');
                    setWiping(false);
                  } catch (e) {
                    error(e);
                  }
                }}
              >
                Apagar
              </button>
            </>
          }
        >
          <div className="stack">
            <p className="muted">
              Esta ação remove seus dados financeiros deste aparelho. Se não tiver um backup, eles não poderão ser recuperados depois que a cópia local for descartada.
            </p>
            <label className="field">
              <span className="field-label">Digite APAGAR para confirmar</span>
              <input className="input" value={wipeText} onChange={(e) => setWipeText(e.target.value)} autoComplete="off" />
            </label>
            <Link to="/backup" onClick={() => setWiping(false)}>
              Fazer backup antes
            </Link>
          </div>
        </Sheet>
      )}
    </div>
  );
}
