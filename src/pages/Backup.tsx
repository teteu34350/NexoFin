import { useLiveQuery } from 'dexie-react-hooks';
import { AlertTriangle, CheckCircle2, Clock, Download, FileJson, History, Lock, ShieldCheck, Upload, XCircle } from 'lucide-react';
import { useRef, useState } from 'react';
import { StorageCard } from '../components/backup/StorageCard';
import { Switch } from '../components/ui/Controls';
import { Field } from '../components/ui/Field';
import { PageHeader } from '../components/ui/PageHeader';
import { Sheet } from '../components/ui/Sheet';
import { useApp } from '../context/AppContext';
import { useFeedback } from '../context/FeedbackContext';
import { db } from '../db/database';
import { useBackupLogs } from '../hooks/useData';
import {
  analyzeBackup,
  createSnapshot,
  decryptBackup,
  exportBackup,
  parseBackupText,
  restoreMerge,
  restoreReplace,
  undoFromSnapshot,
  validateBackup,
  type EncryptedBackupFile,
  type TableAnalysis,
  type ValidatedBackup,
} from '../services/backup';
import { WrongPasswordError } from '../services/crypto';
import type { BackupLog } from '../types';
import { diffDays, formatDateTime, localDateOf, todayISO } from '../utils/dates';
import { formatBytes, readFileAsText } from '../utils/download';

const STATUS: Record<BackupLog['status'], { label: string; tone: string }> = {
  saved: { label: 'Arquivo salvo (confirmado pelo navegador)', tone: 'success' },
  download: { label: 'Download iniciado — confirme o arquivo na pasta de downloads', tone: 'warning' },
  failed: { label: 'Falhou', tone: 'danger' },
};

type RestoreStep =
  | { step: 'password'; envelope: EncryptedBackupFile; fileName: string; error?: string }
  | { step: 'summary'; validated: ValidatedBackup; analysis: TableAnalysis[]; fileName: string }
  | { step: 'working'; message: string }
  | { step: 'done'; message: string; snapshotId?: string };

export default function Backup() {
  const { settings } = useApp();
  const { toast, error, confirm } = useFeedback();
  const logs = useBackupLogs();
  const snapshots = useLiveQuery(() => db.snapshots.orderBy('createdAt').reverse().toArray(), []);
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [busy, setBusy] = useState(false);
  const [restore, setRestore] = useState<RestoreStep | null>(null);
  const [restorePassword, setRestorePassword] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const lastOk = logs?.find((l) => l.status !== 'failed' && l.kind === 'manual');
  const lastAny = logs?.[0];
  const daysSince = lastOk ? diffDays(todayISO(), localDateOf(lastOk.date)) : null;
  const stale = daysSince === null || daysSince >= settings.backupReminderDays;

  const pwError = protect ? (password.length < 8 ? 'Use pelo menos 8 caracteres.' : password !== password2 ? 'As senhas não conferem.' : '') : '';

  const doBackup = async () => {
    if (pwError) return;
    setBusy(true);
    try {
      const r = await exportBackup({ password: protect ? password : undefined });
      if (r.status === 'cancelled') toast('Backup cancelado', 'info');
      else if (r.status === 'saved') toast(`Backup salvo: ${r.fileName}`);
      else toast('Download do backup iniciado. Confira se o arquivo foi salvo.', 'info');
      setPassword('');
      setPassword2('');
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };

  const prepareSummary = async (raw: unknown, fileName: string) => {
    const validated = validateBackup(raw);
    const analysis = await analyzeBackup(validated.backup);
    setRestore({ step: 'summary', validated, analysis, fileName });
  };

  const onFile = async (file?: File) => {
    if (!file) return;
    try {
      if (file.size > 200 * 1024 * 1024) throw new Error('Arquivo grande demais para ser um backup do NexoFin.');
      const text = await readFileAsText(file);
      const parsed = parseBackupText(text);
      if (parsed.kind === 'encrypted') {
        setRestorePassword('');
        setRestore({ step: 'password', envelope: parsed.envelope, fileName: file.name });
      } else {
        await prepareSummary(parsed.raw, file.name);
      }
    } catch (e) {
      error(e);
    }
  };

  const unlock = async () => {
    if (restore?.step !== 'password') return;
    const { envelope, fileName } = restore;
    setRestore({ step: 'working', message: 'Descriptografando…' });
    try {
      const raw = await decryptBackup(envelope, restorePassword);
      setRestorePassword('');
      await prepareSummary(raw, fileName);
    } catch (e) {
      setRestore({ step: 'password', envelope, fileName, error: e instanceof WrongPasswordError ? e.message : e instanceof Error ? e.message : String(e) });
    }
  };

  const apply = async (mode: 'replace' | 'merge') => {
    if (restore?.step !== 'summary') return;
    const { validated } = restore;
    const ok = await confirm(
      mode === 'replace'
        ? {
            title: 'Substituir todos os dados atuais?',
            message: 'Os dados deste aparelho serão trocados pelos do backup. Antes disso, o NexoFin guarda uma cópia local e baixa um arquivo de backup dos dados atuais.',
            confirmLabel: 'Substituir',
            danger: true,
          }
        : {
            title: 'Mesclar com os dados atuais?',
            message: 'Registros novos serão adicionados. Registros que já existem (mesmo identificador) não serão duplicados — prevalece a versão mais recente.',
            confirmLabel: 'Mesclar',
          },
    );
    if (!ok) return;
    setRestore({ step: 'working', message: 'Guardando uma cópia dos dados atuais…' });
    try {
      // 1) Cópia de segurança local (sempre) + arquivo de download (substituição)
      const snap = await createSnapshot(mode === 'replace' ? 'Antes de substituir por backup' : 'Antes de mesclar backup');
      if (mode === 'replace') {
        await exportBackup({ kind: 'pre-restore', backup: snap.backup }).catch(() => undefined);
      }
      setRestore({ step: 'working', message: 'Restaurando…' });
      // 2) Restauração em transação única do IndexedDB (tudo ou nada)
      if (mode === 'replace') {
        await restoreReplace(validated.backup);
        setRestore({ step: 'done', message: 'Backup restaurado. Seus dados anteriores foram guardados e podem ser recuperados abaixo.', snapshotId: snap.id });
      } else {
        const r = await restoreMerge(validated.backup);
        setRestore({ step: 'done', message: `Mesclagem concluída: ${r.added} adicionados, ${r.updated} atualizados, ${r.skipped} já existentes mantidos.`, snapshotId: snap.id });
      }
    } catch (e) {
      setRestore(null);
      error(e);
    }
  };

  const totalInBackup = restore?.step === 'summary' ? restore.analysis.reduce((s, a) => s + a.inBackup, 0) : 0;
  const invalidCount = restore?.step === 'summary' ? Object.values(restore.validated.invalid).reduce((s, n) => s + (n ?? 0), 0) : 0;

  return (
    <div className="page">
      <PageHeader title="Backup e segurança" />

      <div className="banner warning">
        <AlertTriangle size={20} />
        <div className="small">
          <strong>Seus dados existem somente neste aparelho.</strong> Limpar os dados do navegador, desinstalar o app, trocar de celular ou perder o aparelho apaga suas
          informações se não houver backup. Nada é enviado para servidores.
        </div>
      </div>

      <section className="card stack-lg">
        <div className="row-between">
          <div className="row" style={{ gap: 10 }}>
            <ShieldCheck size={22} />
            <h2>Fazer backup</h2>
          </div>
          {stale ? <span className="badge warning">Desatualizado</span> : <span className="badge success">Em dia</span>}
        </div>
        <p className="small muted">
          Gera um arquivo <code>nexofin-backup-AAAA-MM-DD.json</code> com tudo: perfil e foto, lançamentos, transferências, categorias, contas, metas e aportes, orçamentos,
          recorrências e configurações.
        </p>
        <div className="row-between">
          <div>
            <div className="row" style={{ fontWeight: 550, gap: 6 }}>
              <Lock size={16} /> Proteger com senha
            </div>
            <div className="field-hint">Criptografia AES-256-GCM com chave derivada por PBKDF2. A senha não é guardada — sem ela, o backup não pode ser aberto.</div>
          </div>
          <Switch checked={protect} onChange={setProtect} label="Proteger com senha" />
        </div>
        {protect && (
          <div className="form-grid two">
            <Field label="Senha">{(id) => <input id={id} className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}</Field>
            <Field label="Repita a senha" error={password2 ? pwError : ''}>
              {(id) => <input id={id} className="input" type="password" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} />}
            </Field>
          </div>
        )}
        <button className="btn btn-primary btn-lg" onClick={doBackup} disabled={busy || Boolean(pwError)}>
          <Download size={18} /> {busy ? 'Gerando backup…' : 'Fazer backup agora'}
        </button>
        <p className="tiny subtle">O arquivo contém informações financeiras pessoais. Guarde-o em local seguro (ex.: seu armazenamento em nuvem pessoal) e não compartilhe.</p>
      </section>

      <section className="card stack">
        <div className="row" style={{ gap: 10 }}>
          <Clock size={20} />
          <h2>Último backup</h2>
        </div>
        {lastAny ? (
          <div className="stack" style={{ gap: 6 }}>
            <div className="row-between small">
              <span className="muted">Data</span>
              <strong>{lastOk ? formatDateTime(lastOk.date) : '—'}</strong>
            </div>
            {lastOk && (
              <>
                <div className="row-between small">
                  <span className="muted">Registros</span>
                  <strong>{lastOk.records.toLocaleString('pt-BR')}</strong>
                </div>
                <div className="row-between small">
                  <span className="muted">Tamanho aproximado</span>
                  <strong>{formatBytes(lastOk.size)}</strong>
                </div>
                <div className="row-between small">
                  <span className="muted">Status</span>
                  <span className={`badge ${STATUS[lastOk.status].tone}`}>{lastOk.status === 'saved' ? 'Salvo' : 'Download iniciado'}</span>
                </div>
                {lastOk.status === 'download' && <p className="tiny subtle">Neste navegador não é possível confirmar a gravação do arquivo. Verifique sua pasta de downloads.</p>}
              </>
            )}
            {lastAny.status === 'failed' && (
              <div className="banner danger small">
                <XCircle size={16} /> A última tentativa falhou: {lastAny.error}
              </div>
            )}
            {stale && <div className="banner warning small">{daysSince === null ? 'Nenhum backup concluído ainda.' : `Seu último backup tem ${daysSince} dias. Faça um novo.`}</div>}
          </div>
        ) : (
          <p className="small muted">Nenhum backup feito neste aparelho.</p>
        )}
        {logs && logs.length > 1 && (
          <details className="disclosure">
            <summary>Histórico ({logs.length})</summary>
            <div className="list" style={{ marginTop: 8 }}>
              {logs.slice(0, 15).map((l) => (
                <div key={l.id} className="row-between small" style={{ padding: '8px 0' }}>
                  <span>
                    {l.status === 'failed' ? <XCircle size={14} className="expense" /> : <CheckCircle2 size={14} className={l.status === 'saved' ? 'income' : 'subtle'} />} {formatDateTime(l.date)}
                    {l.kind === 'pre-restore' ? ' · antes de restaurar' : ''}
                    {l.encrypted ? ' · protegido' : ''}
                  </span>
                  <span className="subtle">{l.status === 'failed' ? 'falhou' : `${l.records} reg. · ${formatBytes(l.size)}`}</span>
                </div>
              ))}
            </div>
          </details>
        )}
      </section>

      <section className="card stack">
        <div className="row" style={{ gap: 10 }}>
          <Upload size={20} />
          <h2>Restaurar backup</h2>
        </div>
        <p className="small muted">Escolha um arquivo exportado pelo NexoFin. Antes de qualquer alteração, você verá um resumo e poderá escolher entre substituir ou mesclar.</p>
        <button className="btn btn-secondary" style={{ alignSelf: 'flex-start' }} onClick={() => fileRef.current?.click()}>
          <FileJson size={18} /> Restaurar backup
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            onFile(f);
          }}
        />
      </section>

      {snapshots && snapshots.length > 0 && (
        <section className="card stack">
          <div className="row" style={{ gap: 10 }}>
            <History size={20} />
            <h2>Cópias automáticas</h2>
          </div>
          <p className="small muted">Guardadas neste aparelho antes de restaurações ou exclusões, para desfazer em caso de erro. As 3 mais recentes são mantidas.</p>
          <div className="list">
            {snapshots.map((s) => (
              <div key={s.id} className="row-between" style={{ padding: '10px 0' }}>
                <div className="small">
                  <strong>{formatDateTime(s.createdAt)}</strong>
                  <div className="subtle">{s.reason}</div>
                </div>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={async () => {
                    if (!(await confirm({ title: 'Voltar para esta cópia?', message: 'Os dados atuais serão substituídos por esta cópia. Uma nova cópia dos dados atuais será guardada antes.', confirmLabel: 'Restaurar cópia', danger: true })))
                      return;
                    try {
                      await createSnapshot('Antes de voltar para uma cópia automática');
                      await undoFromSnapshot(s.id);
                      toast('Dados recuperados da cópia');
                    } catch (e) {
                      error(e);
                    }
                  }}
                >
                  Restaurar
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <StorageCard />

      <section className="card stack small">
        <h2>Privacidade</h2>
        <ul className="muted" style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
          <li>Backups são gerados no próprio aparelho e nunca enviados a servidores.</li>
          <li>Nenhum dado financeiro é guardado no GitHub ou em qualquer serviço externo.</li>
          <li>Exportar um backup não apaga os dados do aparelho.</li>
          <li>Para usar em outro celular: faça backup aqui, envie o arquivo para você mesmo e use "Restaurar backup" no novo aparelho.</li>
        </ul>
      </section>

      {restore?.step === 'password' && (
        <Sheet
          title="Backup protegido"
          onClose={() => setRestore(null)}
          footer={
            <button className="btn btn-primary" onClick={unlock} disabled={!restorePassword}>
              Desbloquear
            </button>
          }
        >
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              unlock();
            }}
          >
            <p className="muted small">{restore.fileName} está protegido por senha.</p>
            <Field label="Senha do backup" error={restore.error}>
              {(id) => <input id={id} className="input" type="password" autoFocus autoComplete="current-password" value={restorePassword} onChange={(e) => setRestorePassword(e.target.value)} />}
            </Field>
          </form>
        </Sheet>
      )}

      {restore?.step === 'working' && (
        <Sheet title="Aguarde" onClose={() => undefined}>
          <p className="muted" aria-live="polite">
            {restore.message}
          </p>
        </Sheet>
      )}

      {restore?.step === 'done' && (
        <Sheet
          title="Pronto"
          onClose={() => setRestore(null)}
          footer={
            <button className="btn btn-primary" onClick={() => setRestore(null)}>
              Concluir
            </button>
          }
        >
          <div className="banner success small">
            <CheckCircle2 size={18} />
            <span>{restore.message}</span>
          </div>
        </Sheet>
      )}

      {restore?.step === 'summary' && (
        <Sheet
          title="Resumo do backup"
          wide
          onClose={() => setRestore(null)}
          footer={
            <>
              <button className="btn btn-secondary" onClick={() => apply('merge')} disabled={totalInBackup === 0}>
                Mesclar dados
              </button>
              <button className="btn btn-danger" onClick={() => apply('replace')}>
                Substituir dados atuais
              </button>
            </>
          }
        >
          <div className="stack-lg">
            <div className="small muted">
              <div>
                <strong style={{ color: 'var(--text)' }}>{restore.fileName}</strong>
              </div>
              Exportado em {restore.validated.backup.exportedAt ? formatDateTime(restore.validated.backup.exportedAt) : 'data desconhecida'} · versão do app {restore.validated.backup.appVersion} · formato v
              {restore.validated.backup.version}
            </div>
            {invalidCount > 0 && (
              <div className="banner warning small">
                <AlertTriangle size={16} />
                <span>
                  {invalidCount} registro(s) inválido(s) serão ignorados. {restore.validated.invalidSamples.join(' · ')}
                </span>
              </div>
            )}
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Dados</th>
                    <th className="r">No backup</th>
                    <th className="r">Novos</th>
                    <th className="r">Já existem</th>
                    <th className="r">Neste aparelho</th>
                  </tr>
                </thead>
                <tbody>
                  {restore.analysis.map((a) => (
                    <tr key={a.table}>
                      <td style={{ whiteSpace: 'normal' }}>{a.label}</td>
                      <td className="r">{a.inBackup}</td>
                      <td className="r">{a.newRecords}</td>
                      <td className="r">
                        {a.duplicates + a.newer}
                        {a.newer > 0 && <span className="subtle"> ({a.newer} mais recentes)</span>}
                      </td>
                      <td className="r">{a.local}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="stack small muted" style={{ gap: 6 }}>
              <div>
                <strong style={{ color: 'var(--text)' }}>Mesclar:</strong> adiciona os registros novos e atualiza os que estiverem mais recentes no backup. Nada é duplicado.
              </div>
              <div>
                <strong style={{ color: 'var(--text)' }}>Substituir:</strong> troca todos os dados deste aparelho pelos do backup. Antes, uma cópia dos dados atuais é guardada e baixada.
              </div>
            </div>
          </div>
        </Sheet>
      )}
    </div>
  );
}
