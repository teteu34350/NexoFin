#!/usr/bin/env node
/**
 * Converte a fatura do cartão Nubank (CSV "date,title,amount") em um arquivo de
 * backup do NexoFin para importar com "Mesclar dados" (Backup e segurança).
 *
 *   node scripts/nubank-fatura.mjs Nubank_2027-01-13.csv [mais.csv ...]
 *
 * - Cada compra vira uma despesa no crédito na conta Nubank (acc-wallet).
 * - "Pagamento recebido" e "Valor pendente do mês anterior" ficam de fora
 *   (são pagamentos/saldo da fatura, não gastos novos).
 * - Estornos (valores negativos) viram entrada em "Outros recebimentos".
 * - O id de cada lançamento vem do próprio conteúdo (data + descrição + valor):
 *   importar de novo a mesma compra (ex.: fatura parcial e depois a completa)
 *   não duplica nada na mesclagem.
 *
 * O arquivo gerado (nexofin-backup-nubank-fatura-*.json) não vai para o git.
 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

const ACCOUNT_ID = 'acc-wallet';
const NOTE = 'Fatura do cartão Nubank';

// Categorias criadas pela importação (mesmos ids das importações anteriores)
const IMPORT_CATEGORIES = [
  { id: 'imp-cat-mercado', name: 'Mercado', kind: 'expense', icon: 'shopping-cart', color: '#00b894' },
  { id: 'imp-cat-pix-pessoas', name: 'Pix para pessoas', kind: 'expense', icon: 'smartphone', color: '#257de0' },
  { id: 'imp-cat-juros', name: 'Juros e tarifas do cartão', kind: 'expense', icon: 'percent', color: '#ec4647' },
];
const CATEGORY_CREATED = '2026-12-09T13:11:25.453Z';

/** Regras na ordem: a primeira que casar define a categoria. */
const RULES = [
  [/juros|iof|multa|encargo|tarifa|anuidade|limite convertido/i, 'imp-cat-juros'],
  [/^pix no cr[eé]dito/i, 'imp-cat-pix-pessoas'],
  [/mercadolivre|^mercado\s*\*|shopee|tiktok sh|amazon|shein|magalu|aliexpress|temu/i, 'cat-exp-shopping'],
  [/supermercado|mercado|atacad|hortifruti|a[cç]ougue|padaria/i, 'imp-cat-mercado'],
  [/restaurante|lanchonete|burguer|burger|marmita|ifood|^ifd|coffe|caf[eé]|pizza|lanche|sorvete|a[cç]a[ií]/i, 'cat-exp-food'],
  [/vivo|claro|\btim\b|conta de|energia|sanepar|copel|internet/i, 'cat-exp-bills'],
  [/inatel|faculdade|curso|escola/i, 'cat-exp-education'],
  [/disney|netflix|spotify|youtube|prime video|hbo|globoplay|icloud|google one|chatgpt|openai/i, 'cat-exp-subscriptions'],
  [/uber|\b99\b|posto|combust|estaciona|ped[aá]gio/i, 'cat-exp-transport'],
  [/farm|drog|droga|hospital|cl[ií]nica|m[eé]dic/i, 'cat-exp-health'],
];

const SKIP = [/^pagamento recebido/i, /^valor pendente do m[eê]s anterior/i];

/** Tira o prefixo da maquininha/intermediador: "Ebn*Tiktok Sh" → "Tiktok Sh". */
function cleanTitle(title) {
  const t = title.trim().replace(/\s+/g, ' ');
  const pix = t.match(/^pix no cr[eé]dito\s*-\s*(.+)$/i);
  if (pix) return `Pix no crédito para ${pix[1].trim()}`;
  return t.replace(/^(ebn|dl|mp|malga|infpay|ifd|pg|pag|ps|sumup|ec|zp|ton|stone|cielo|pagseguro|getnet)\s*\*\s*/i, '');
}

/** "1.234,56" / "- 80,00" → centavos (negativo para créditos na fatura). */
function toCents(raw) {
  const s = raw.replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
  const v = Math.round(Number(s) * 100);
  if (!Number.isFinite(v)) throw new Error(`Valor inválido: ${raw}`);
  return v;
}

function parseCsv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/).slice(1)) {
    if (!line.trim()) continue;
    // date,title,"amount" — o título pode ter vírgulas; o valor está entre aspas no fim
    const m = line.match(/^(\d{4}-\d{2}-\d{2}),(.*),"([^"]*)"\s*$/) ?? line.match(/^(\d{4}-\d{2}-\d{2}),(.*),([^,]*)$/);
    if (!m) throw new Error(`Linha não reconhecida: ${line}`);
    rows.push({ date: m[1], title: m[2].replace(/^"|"$/g, ''), cents: toCents(m[3]) });
  }
  return rows;
}

const files = process.argv.slice(2);
if (!files.length) {
  console.error('Uso: node scripts/nubank-fatura.mjs Nubank_AAAA-MM-DD.csv [...]');
  process.exit(1);
}

const now = new Date().toISOString();
const transactions = [];
const seen = new Map();
const skipped = [];
for (const file of files) {
  for (const row of parseCsv(readFileSync(file, 'utf8'))) {
    if (SKIP.some((r) => r.test(row.title))) {
      skipped.push(`${row.date} ${row.title} ${(row.cents / 100).toFixed(2)}`);
      continue;
    }
    const income = row.cents < 0;
    const description = income ? `Estorno: ${cleanTitle(row.title)}` : cleanTitle(row.title);
    const categoryId = income ? 'cat-inc-other' : (RULES.find(([re]) => re.test(row.title))?.[1] ?? 'cat-exp-other');
    // Compras iguais no mesmo dia (ex.: dois cafés) ganham índice para não se fundirem
    const base = `${row.date}|${row.title.trim().toLowerCase()}|${row.cents}`;
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    const hash = createHash('sha1').update(`${base}|${n}`).digest('hex').slice(0, 10);
    // Mesma compra em dois arquivos (fatura parcial e depois a completa): fica uma só
    if (transactions.some((t) => t.id === `imp-card-${row.date}-${hash}`)) continue;
    transactions.push({
      id: `imp-card-${row.date}-${hash}`,
      type: income ? 'income' : 'expense',
      description: description.slice(0, 120),
      amount: Math.abs(row.cents),
      date: row.date,
      accountId: ACCOUNT_ID,
      categoryId,
      paymentMethod: 'credit',
      notes: NOTE,
      createdAt: now,
      updatedAt: now,
    });
  }
}
transactions.sort((a, b) => a.date.localeCompare(b.date));

const categories = IMPORT_CATEGORIES.map((c) => ({ ...c, builtIn: false, archived: false, createdAt: CATEGORY_CREATED, updatedAt: CATEGORY_CREATED }));
const backup = {
  app: 'NexoFin',
  format: 'nexofin-backup',
  version: 1,
  dbVersion: 2,
  appVersion: 'importacao-nubank-fatura',
  exportedAt: now,
  counts: { categories: categories.length, transactions: transactions.length },
  data: { categories, transactions },
};

const tag = files.map((f) => basename(f).replace(/^Nubank_|\.csv$/gi, '')).join('_');
const out = `nexofin-backup-nubank-fatura-${tag}.json`;
writeFileSync(out, JSON.stringify(backup, null, 2));

const total = transactions.reduce((s, t) => s + (t.type === 'expense' ? t.amount : -t.amount), 0);
console.log(`Gerado: ${out}`);
console.log(`${transactions.length} lançamentos · total R$ ${(total / 100).toFixed(2).replace('.', ',')}`);
for (const t of transactions) console.log(`  ${t.date}  ${t.type === 'income' ? '+' : '-'}${(t.amount / 100).toFixed(2).padStart(8)}  ${t.description}  [${t.categoryId}]`);
if (skipped.length) console.log(`Ignorados (pagamentos/saldo da fatura):\n  ${skipped.join('\n  ')}`);
