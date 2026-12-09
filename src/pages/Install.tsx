import { CheckCircle2, Download, MoreVertical, PlusSquare, Share, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Segmented } from '../components/ui/Controls';
import { PageHeader } from '../components/ui/PageHeader';
import { useFeedback } from '../context/FeedbackContext';
import { detectPlatform, useInstallPrompt } from '../hooks/useInstallPrompt';

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
      <span className="badge accent" style={{ width: 24, height: 24, padding: 0, justifyContent: 'center', flex: 'none' }}>
        {n}
      </span>
      <span>{children}</span>
    </li>
  );
}

export default function Install() {
  const { canPrompt, installed, prompt } = useInstallPrompt();
  const { toast } = useFeedback();
  const [platform, setPlatform] = useState(detectPlatform());

  return (
    <div className="page">
      <PageHeader title="Instalar o app" subtitle="Use o NexoFin como um aplicativo, mesmo sem internet" />

      {installed ? (
        <div className="banner success">
          <CheckCircle2 size={20} />
          <span>O NexoFin já está instalado e aberto como aplicativo.</span>
        </div>
      ) : canPrompt ? (
        <section className="card stack">
          <h2>Instalação em um toque</h2>
          <p className="muted small">Seu navegador permite instalar o NexoFin diretamente.</p>
          <button
            className="btn btn-primary btn-lg"
            onClick={async () => {
              const ok = await prompt();
              if (ok) toast('NexoFin instalado!');
            }}
          >
            <Download size={18} /> Instalar NexoFin
          </button>
        </section>
      ) : null}

      <Segmented
        value={platform}
        onChange={setPlatform}
        options={[
          { value: 'ios', label: 'iPhone' },
          { value: 'android', label: 'Android' },
          { value: 'desktop', label: 'Computador' },
        ]}
      />

      <section className="card">
        {platform === 'ios' && (
          <ol className="stack" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            <Step n={1}>
              Abra este endereço no <strong>Safari</strong> (no iPhone, a instalação funciona pelo Safari).
            </Step>
            <Step n={2}>
              Toque em <strong>Compartilhar</strong> <Share size={16} style={{ verticalAlign: -3 }} /> na barra inferior.
            </Step>
            <Step n={3}>
              Role e toque em <strong>Adicionar à Tela de Início</strong> <PlusSquare size={16} style={{ verticalAlign: -3 }} />.
            </Step>
            <Step n={4}>
              Confirme em <strong>Adicionar</strong>. O ícone do NexoFin aparecerá na sua tela inicial.
            </Step>
          </ol>
        )}
        {platform === 'android' && (
          <ol className="stack" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            <Step n={1}>
              Abra este endereço no <strong>Chrome</strong> (ou Edge/Samsung Internet).
            </Step>
            <Step n={2}>
              Toque no menu <MoreVertical size={16} style={{ verticalAlign: -3 }} /> no canto superior.
            </Step>
            <Step n={3}>
              Escolha <strong>Instalar app</strong> ou <strong>Adicionar à tela inicial</strong>.
            </Step>
            <Step n={4}>Confirme. O NexoFin abrirá em tela cheia, como um app.</Step>
          </ol>
        )}
        {platform === 'desktop' && (
          <ol className="stack" style={{ margin: 0, padding: 0, listStyle: 'none' }}>
            <Step n={1}>
              No <strong>Chrome</strong> ou <strong>Edge</strong>, clique no ícone de instalar <Download size={16} style={{ verticalAlign: -3 }} /> na barra de endereço.
            </Step>
            <Step n={2}>Confirme em “Instalar”. O NexoFin abrirá em uma janela própria.</Step>
          </ol>
        )}
      </section>

      <section className="card stack small">
        <div className="row" style={{ gap: 8 }}>
          <WifiOff size={18} />
          <h2>Funciona offline</h2>
        </div>
        <p className="muted">
          Depois do primeiro acesso, o app funciona sem internet. Atualizações chegam automaticamente quando houver conexão — você verá um aviso para atualizar, e seus
          dados são mantidos.
        </p>
        <p className="muted">
          Atenção: no iPhone, o app instalado na tela inicial e o Safari guardam dados separadamente. Use sempre o mesmo (de preferência o app instalado) ou transfira
          com backup.
        </p>
      </section>
    </div>
  );
}
