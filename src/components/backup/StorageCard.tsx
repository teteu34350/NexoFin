import { HardDrive, ShieldCheck, ShieldAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useFeedback } from '../../context/FeedbackContext';
import { getStorageStatus, requestPersistentStorage, type StorageStatus } from '../../services/storage';
import { formatBytes } from '../../utils/download';

/** Status do armazenamento persistente + botão para solicitá-lo. */
export function StorageCard() {
  const { toast } = useFeedback();
  const [status, setStatus] = useState<StorageStatus | null>(null);
  const refresh = () => getStorageStatus().then(setStatus);
  useEffect(() => {
    refresh();
  }, []);
  if (!status) return null;
  return (
    <section className="card stack">
      <div className="row" style={{ gap: 10 }}>
        <HardDrive size={20} />
        <h2>Armazenamento no aparelho</h2>
      </div>
      {status.persisted ? (
        <div className="banner success small">
          <ShieldCheck size={18} />
          <span>Armazenamento persistente ativo: o navegador não apagará seus dados automaticamente para liberar espaço.</span>
        </div>
      ) : (
        <div className="banner warning small">
          <ShieldAlert size={18} />
          <span>
            {status.supported
              ? 'O navegador pode apagar dados de sites pouco usados quando faltar espaço. Solicite o armazenamento persistente para reduzir esse risco.'
              : 'Este navegador não permite solicitar armazenamento persistente. Faça backups com frequência.'}
          </span>
        </div>
      )}
      {status.supported && !status.persisted && (
        <button
          className="btn btn-secondary"
          style={{ alignSelf: 'flex-start' }}
          onClick={async () => {
            const ok = await requestPersistentStorage();
            await refresh();
            toast(ok ? 'Armazenamento persistente ativado' : 'O navegador recusou. Instalar o app na tela inicial costuma ajudar.', ok ? 'success' : 'info');
          }}
        >
          Solicitar armazenamento persistente
        </button>
      )}
      {status.usage !== null && (
        <span className="small muted">
          Em uso: {formatBytes(status.usage)}
          {status.quota ? ` de ${formatBytes(status.quota)} disponíveis` : ''}
        </span>
      )}
    </section>
  );
}
