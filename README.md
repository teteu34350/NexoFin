# NexoFin

Controle financeiro pessoal **privado, offline e sem cadastro**. Um PWA instalável no celular (Android e iPhone) e no computador.

- Seus dados ficam **somente no seu aparelho** (IndexedDB). Não há servidor, login, banco externo nem sincronização automática.
- Cada pessoa que abre o endereço tem seu próprio ambiente financeiro, independente dos outros.
- Para trocar de aparelho, use **Backup e segurança → Fazer backup agora** e depois **Restaurar backup** no novo aparelho.

> ⚠️ Limpar os dados do navegador, desinstalar o app, trocar de aparelho ou perdê-lo apaga as informações se não houver backup.

## Funcionalidades

| Área | O que faz |
| --- | --- |
| Início | Saldo atual, entradas, despesas, economia, renda comprometida, comparação com o mês anterior, 4 gráficos, vencimentos próximos, alertas de orçamento, seletor de mês/ano, ocultar valores |
| Lançamentos | Entradas, despesas e transferências; editar, excluir, duplicar, detalhes; filtros por período, categoria, tipo, conta e forma de pagamento; busca |
| Contas e carteiras | Saldos por conta, saldo inicial, arquivar, excluir (movendo lançamentos), transferências que não contam como receita/despesa |
| Recorrentes | Semanal, quinzenal, mensal e anual; data final opcional; geração automática **sem duplicação**; previsão de 30/90 dias; contas em atraso/próximas |
| Metas | Progresso, quanto falta, quanto guardar por mês/semana, status do prazo, previsão de conclusão pelo ritmo atual, simulador "e se eu guardar…", aportes e retiradas, imagem/ícone |
| Orçamento | Limite por categoria e por mês, utilizado/restante/percentual, aviso discreto a partir de 80%, copiar do mês anterior |
| Relatórios | Mensal, anual ou período; filtros por categoria, conta, tipo e pagamento; exportação **Excel (.xlsx)** com abas Resumo (com gráficos), Categorias, Movimentações (filtros + totais), Mensal e Contas; exportação **CSV** |
| Calculadoras | Economia mensal, simulador de metas, quanto sobra da renda, despesas futuras |
| Perfil e configurações | Nome, foto, e-mail informativo, moeda, tema claro/escuro/automático, primeiro dia do mês financeiro, formato de data, lembretes locais, centavos |
| Backup e segurança | Backup JSON completo (inclui foto), proteção opcional por senha (AES-256-GCM + PBKDF2), restauração com resumo e escolha entre **substituir** ou **mesclar**, backup automático antes de substituir, cópias locais para desfazer, histórico e lembrete de backup, armazenamento persistente |

## Tecnologia

React 19 + TypeScript + Vite · Dexie (IndexedDB) · Zod (validação) · Recharts · ExcelJS · vite-plugin-pwa (Workbox) · Vitest.

```
src/
  db/          banco local (Dexie), esquema e migrações, valores padrão
  types/       modelos de dados
  services/    regras de negócio (lançamentos, contas, metas, backup, criptografia…)
  utils/       funções puras (dinheiro em centavos, datas, recorrência, cálculos)
  reports/     montagem de relatórios, exportação Excel e CSV
  hooks/       consultas reativas ao banco e utilidades
  context/     tema/privacidade/mês, avisos e confirmações, editor de lançamentos
  components/  UI reutilizável, gráficos, formulários
  pages/       telas
tests/         testes unitários e de integração (IndexedDB simulado)
```

Princípios: valores monetários sempre em **centavos inteiros**; datas como `AAAA-MM-DD`; todo registro tem `id` (UUID), `createdAt` e `updatedAt` — base para uma futura sincronização, sem depender dela.

### Migrações do banco

Nunca altere uma versão publicada em `src/db/database.ts`. Para mudar o esquema, adicione `this.version(N + 1).stores(...).upgrade(...)` e incremente `DB_VERSION`. Backups têm versão de formato própria (`BACKUP_VERSION`) e são convertidos em `migrateBackup`.

## Desenvolvimento

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # testes
npm run build      # build de produção em dist/
npm run preview    # serve o build
```

Ícones e splash screens do iOS são gerados a partir de `public/logo-source.svg` com `npx pwa-assets-generator`.

## Publicação no GitHub Pages

O workflow `.github/workflows/deploy.yml` roda os testes, faz o build e publica a cada push na branch `main`.

1. No GitHub, abra **Settings → Pages** e em **Source** escolha **GitHub Actions** (uma vez só).
2. Faça push para `main`. O endereço será `https://<usuario>.github.io/NexoFin/`.

O caminho do projeto é definido automaticamente (`BASE_PATH=/<repositório>/`). As rotas usam `#/`, o que funciona em hospedagem estática sem configuração extra. O GitHub Pages já serve tudo por HTTPS, requisito para PWA e criptografia.

**Nenhum dado de usuário é publicado**: o repositório contém apenas o código. Arquivos de backup e exportações estão no `.gitignore`.

## Atualizações

Quando uma nova versão é publicada, o app mostra "Nova versão disponível". Atualizar troca apenas os arquivos do app; os dados no IndexedDB permanecem.
