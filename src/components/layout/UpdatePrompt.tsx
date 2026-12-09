import { RefreshCw } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Avisa quando há nova versão do app. Atualizar troca só os arquivos do app —
 * os dados (IndexedDB) permanecem intactos.
 */
export function UpdatePrompt() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Verifica atualizações a cada hora enquanto o app estiver aberto
      if (reg) setInterval(() => reg.update().catch(() => undefined), 60 * 60 * 1000);
    },
  });

  if (!needRefresh && !offlineReady) return null;
  return (
    <div className="toast-region" style={{ zIndex: 90 }}>
      <div className="toast">
        <RefreshCw size={18} />
        <span>{needRefresh ? 'Nova versão disponível. Seus dados são mantidos.' : 'Pronto para funcionar offline.'}</span>
        {needRefresh ? (
          <button onClick={() => updateServiceWorker(true)}>Atualizar</button>
        ) : (
          <button onClick={() => setOfflineReady(false)}>OK</button>
        )}
        {needRefresh && (
          <button onClick={() => setNeedRefresh(false)} aria-label="Depois" style={{ marginLeft: 0 }}>
            Depois
          </button>
        )}
      </div>
    </div>
  );
}
