import { Component, type ErrorInfo, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/**
 * Captura erros de renderização para que uma falha numa tela não deixe o app em
 * branco. Os dados ficam no IndexedDB e não são afetados.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Erro na interface', error, info.componentStack);
  }

  componentDidMount() {
    window.addEventListener('hashchange', this.reset);
  }

  componentWillUnmount() {
    window.removeEventListener('hashchange', this.reset);
  }

  reset = () => this.state.error && this.setState({ error: null });

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="fatal">
        <div className="card stack">
          <h2>Algo deu errado nesta tela</h2>
          <p className="muted small">Seus dados estão seguros — eles ficam guardados no aparelho e não foram afetados.</p>
          <code className="tiny subtle" style={{ wordBreak: 'break-word' }}>
            {this.state.error.message}
          </code>
          <div className="row">
            <button className="btn btn-secondary" onClick={() => (location.hash = '#/')}>
              Ir para o início
            </button>
            <button className="btn btn-primary" onClick={() => location.reload()}>
              Recarregar
            </button>
          </div>
        </div>
      </div>
    );
  }
}
