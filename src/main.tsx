import '@fontsource-variable/inter';
import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { db } from './db/database';
import { indexedDBAvailable } from './services/storage';

const root = createRoot(document.getElementById('root')!);

function Fatal({ message }: { message: string }) {
  return (
    <div className="fatal">
      <div className="card stack">
        <h2>Não foi possível abrir seus dados</h2>
        <p className="muted">{message}</p>
        <p className="small subtle">
          O NexoFin guarda tudo no armazenamento do navegador (IndexedDB). Em janelas anônimas/privadas ou com o armazenamento bloqueado, ele não funciona. Abra em
          uma janela normal ou permita o armazenamento de dados para este site.
        </p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          Tentar novamente
        </button>
      </div>
    </div>
  );
}

async function start() {
  if (!indexedDBAvailable()) {
    root.render(<Fatal message="Este navegador não oferece armazenamento local." />);
    return;
  }
  try {
    await db.open();
  } catch (err) {
    const name = (err as Error)?.name;
    const msg =
      name === 'VersionError'
        ? 'Os dados foram salvos por uma versão mais nova do NexoFin. Recarregue a página para atualizar o app.'
        : name === 'QuotaExceededError'
          ? 'Não há espaço de armazenamento disponível no aparelho.'
          : `Erro ao abrir o banco local: ${(err as Error)?.message ?? err}`;
    root.render(<Fatal message={msg} />);
    return;
  }
  db.on('versionchange', () => {
    // Outra aba atualizou o banco: fecha esta conexão e recarrega com segurança
    db.close();
    location.reload();
  });
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

start();
