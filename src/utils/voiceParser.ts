import type { Account, Category, PaymentMethod } from '../types';
import { addDays, daysInMonth, parseISODate, toISODate, todayISO } from './dates';
import { parseMoney } from './money';

/**
 * Interpreta uma frase falada (ou digitada) e monta um lançamento.
 * Ex.: "gastei 45 reais no mercado ontem no pix" →
 *      despesa · R$ 45,00 · Mercado · Alimentação · ontem · Pix
 *
 * Tudo é local: nenhuma frase sai do aparelho além do reconhecimento de voz do navegador.
 */

export interface VoiceContext {
  categories: Category[];
  accounts: Account[];
  /** Conta usada quando a frase não cita nenhuma. */
  defaultAccountId?: string;
  /** Lançamentos anteriores: ajudam a acertar a categoria pela descrição. */
  history?: { description: string; categoryId?: string; type: string }[];
  today?: string;
}

export interface VoiceDraft {
  type: 'income' | 'expense';
  amount: number | null; // centavos
  description: string;
  categoryId?: string;
  /** Como a categoria foi escolhida: falada, deduzida ou padrão ("Outros"). */
  categorySource?: 'spoken' | 'guessed' | 'default';
  accountId?: string;
  accountSpoken: boolean;
  date: string;
  paymentMethod?: PaymentMethod;
}

interface Token {
  raw: string;
  norm: string;
  used: boolean;
  /** Valor numérico, se o token for número (dígitos ou por extenso). */
  num?: number;
}

/** minúsculas, sem acentos e sem pontuação nas pontas */
export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim();
}

// ------------------------------------------------------------------ Números por extenso

const UNITS: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, catorze: 14, quatorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70,
  oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300,
  quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600, seiscentas: 600,
  setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800, novecentos: 900, novecentas: 900,
};
const MULTIPLIERS: Record<string, number> = { mil: 1000, milhao: 1_000_000, milhoes: 1_000_000 };
const CURRENCY_WORDS = new Set(['real', 'reais', 'conto', 'contos', 'pila', 'pilas', 'r$', 'rs', 'pratas']);

const isNumberWord = (n: string) => n in UNITS || n in MULTIPLIERS;

/** Valor de um token com dígitos: "45", "45,90", "1.234,56", "R$45". */
function digitValue(norm: string): number | undefined {
  const s = norm.replace(/^r\$/, '');
  if (!/^\d[\d.,]*$/.test(s)) return undefined;
  const cents = parseMoney(s);
  return cents === null ? undefined : cents / 100;
}

/** Junta números por extenso ("mil e duzentos e cinquenta") num único token. */
function mergeNumberWords(tokens: Token[]): Token[] {
  const out: Token[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    // "um"/"uma" sozinhos são artigos ("uma pizza"); só contam como número antes de mil/reais.
    const startsNumber =
      isNumberWord(t.norm) &&
      (!['um', 'uma'].includes(t.norm) || ['mil', 'real', 'reais', 'conto'].includes(tokens[i + 1]?.norm ?? ''));
    if (!startsNumber) {
      out.push(t);
      i++;
      continue;
    }
    let total = 0;
    let group = 0;
    let j = i;
    const raws: string[] = [];
    // "2 mil", "1,5 mil e quinhentos": o número em dígitos antes do "mil" entra na conta
    const prev = out[out.length - 1];
    if (t.norm in MULTIPLIERS && prev?.num !== undefined) {
      out.pop();
      total = prev.num * MULTIPLIERS[t.norm];
      raws.push(prev.raw, t.raw);
      j++;
      if (tokens[j]?.norm === 'e' && tokens[j + 1] && isNumberWord(tokens[j + 1].norm)) raws.push(tokens[j++].raw);
    }
    while (j < tokens.length) {
      const n = tokens[j].norm;
      if (n in UNITS) {
        group += UNITS[n];
      } else if (n in MULTIPLIERS) {
        total += (group || 1) * MULTIPLIERS[n];
        group = 0;
      } else break;
      raws.push(tokens[j].raw);
      j++;
      // "e" só liga quando o próximo também é número: "trinta e cinco"
      if (tokens[j]?.norm === 'e' && tokens[j + 1] && isNumberWord(tokens[j + 1].norm)) {
        raws.push(tokens[j].raw);
        j++;
      }
    }
    out.push({ raw: raws.join(' '), norm: String(total + group), used: false, num: total + group });
    i = j;
  }
  return out;
}

function tokenize(text: string): Token[] {
  const parts = text
    .replace(/(r\$)\s*/gi, 'R$ ')
    // "+50", "-R$ 32", "R$ -32": o sinal vira uma palavra separada
    .replace(/([+\-−])(?=\s*(?:r\$\s*)?\d)/gi, ' $1 ')
    .replace(/(\d)\s*(reais|real)\b/gi, '$1 $2')
    .split(/\s+/)
    .map((raw) => raw.replace(/^[“"'(]+|[”"'),.!?;:]+$/g, ''))
    .filter(Boolean);
  const tokens = parts.map<Token>((raw) => {
    const norm = normalize(raw);
    return { raw, norm, used: false, num: digitValue(norm) };
  });
  return mergeNumberWords(tokens);
}

// ------------------------------------------------------------------ Dicionários

const INCOME_VERBS = ['recebi', 'ganhei', 'entrou', 'entrada', 'receita', 'recebimento', 'caiu', 'vendi', 'depositaram', 'pagaram', 'faturei', 'rendeu'];
const EXPENSE_VERBS = ['gastei', 'paguei', 'comprei', 'despesa', 'gasto', 'saida', 'saiu', 'torrei', 'debitou', 'assinei'];

const PAYMENTS: [string[], PaymentMethod][] = [
  [['pix'], 'pix'],
  [['debito', 'cartao de debito'], 'debit'],
  [['credito', 'cartao de credito', 'cartao'], 'credit'],
  [['dinheiro', 'especie', 'dinheiro vivo'], 'cash'],
  [['boleto'], 'boleto'],
  [['transferencia', 'ted'], 'transfer'],
];

/** Palavras que indicam uma categoria padrão (pelo id fixo das categorias de fábrica). */
const KEYWORDS: Record<string, string[]> = {
  'cat-exp-food': ['mercado', 'supermercado', 'almoco', 'janta', 'jantar', 'lanche', 'cafe', 'padaria', 'restaurante', 'pizza', 'ifood', 'comida', 'acougue', 'feira', 'hamburguer', 'sorvete', 'acai', 'marmita', 'hortifruti', 'delivery'],
  'cat-exp-home': ['aluguel', 'condominio', 'iptu', 'reforma', 'moveis', 'faxina', 'diarista', 'gas de cozinha'],
  'cat-exp-transport': ['uber', 'taxi', 'onibus', 'metro', 'gasolina', 'combustivel', 'estacionamento', 'pedagio', 'passagem', 'etanol', 'alcool', 'mecanico', 'oficina', 'ipva', 'carro', 'moto'],
  'cat-exp-education': ['faculdade', 'mensalidade', 'curso', 'livro', 'livros', 'escola', 'apostila', 'material'],
  'cat-exp-health': ['farmacia', 'remedio', 'remedios', 'medico', 'consulta', 'dentista', 'exame', 'academia', 'plano de saude', 'hospital', 'psicologo', 'terapia'],
  'cat-exp-leisure': ['cinema', 'bar', 'show', 'festa', 'viagem', 'cerveja', 'balada', 'jogo', 'passeio', 'ingresso', 'role'],
  'cat-exp-subscriptions': ['netflix', 'spotify', 'assinatura', 'streaming', 'prime', 'disney', 'youtube', 'icloud', 'hbo', 'globoplay', 'chatgpt'],
  'cat-exp-shopping': ['roupa', 'roupas', 'tenis', 'sapato', 'shopping', 'presente', 'shopee', 'amazon', 'mercado livre', 'celular', 'eletronico', 'perfume', 'maquiagem'],
  'cat-exp-bills': ['luz', 'energia', 'agua', 'internet', 'telefone', 'conta de', 'gas', 'fatura'],
  'cat-inc-salary': ['salario', 'pagamento do mes', 'holerite', 'ordenado', 'decimo terceiro', 'ferias'],
  'cat-inc-extra': ['bico', 'extra', 'venda', 'vendi', 'renda extra'],
  'cat-inc-freelance': ['freela', 'freelance', 'freelancer', 'projeto', 'job'],
  'cat-inc-commission': ['comissao', 'comissoes', 'bonus', 'premiacao'],
  'cat-inc-investments': ['dividendos', 'rendimento', 'rendimentos', 'juros', 'cdb', 'tesouro', 'investimento', 'proventos'],
};

/** Palavras de ligação removidas das pontas da descrição. */
const FILLER = new Set([
  'eu', 'hoje', 'o', 'a', 'os', 'as', 'um', 'uma', 'no', 'na', 'nos', 'nas', 'de', 'do', 'da', 'dos', 'das', 'em', 'com', 'pelo', 'pela',
  'pra', 'para', 'por', 'e', 'que', 'foi', 'ai', 'tipo', 'mais', 'valor', 'reais', 'real', 'conto', 'contos', 'pila', 'pilas', 'r$', 'rs',
  'centavos', 'centavo', 'menos', '+', '-', '−', 'agora', 'acabei', 'acabou', 'lancar', 'lanca', 'lanço', 'lanco', 'registrar', 'registra', 'anota', 'anotar', 'coloca', 'colocar', 'bota',
  'pagamento', 'via', 'usando', 'meu', 'minha', 'ao', 'aos', 'quanto', 'deu',
  ...INCOME_VERBS.filter((v) => !['venda', 'vendi'].includes(v)),
  ...EXPENSE_VERBS,
]);
const PREPOSITIONS = new Set(['no', 'na', 'nos', 'nas', 'de', 'do', 'da', 'em', 'com', 'pelo', 'pela', 'via', 'pra', 'para', 'por', 'o', 'a', 'ao']);

const MONTHS = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEKDAYS: Record<string, number> = { domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6 };

// ------------------------------------------------------------------ Ajudantes

/** Procura uma sequência de palavras (normalizadas) entre os tokens livres. */
function findPhrase(tokens: Token[], phrase: string, from = 0): number {
  const words = normalize(phrase).split(/\s+/).filter(Boolean);
  if (!words.length) return -1;
  outer: for (let i = from; i <= tokens.length - words.length; i++) {
    for (let k = 0; k < words.length; k++) {
      const t = tokens[i + k];
      if (t.used || !sameWord(t.norm, words[k])) continue outer;
    }
    return i;
  }
  return -1;
}

/** Igualdade tolerante a plural simples ("remedios" = "remedio"). */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const strip = (w: string) => (w.length > 3 ? w.replace(/(es|s)$/, '') : w);
  return strip(a) === strip(b);
}

/** Marca tokens como usados e, se houver, também a preposição imediatamente antes. */
function consume(tokens: Token[], start: number, length: number, withPreposition = true) {
  for (let k = start; k < start + length; k++) tokens[k].used = true;
  let p = start - 1;
  while (withPreposition && p >= 0 && !tokens[p].used && PREPOSITIONS.has(tokens[p].norm)) {
    tokens[p].used = true;
    p--;
  }
}

function weekdayOf(iso: string): number {
  const { y, m, d } = parseISODate(iso);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// ------------------------------------------------------------------ Partes da frase

function extractDate(tokens: Token[], today: string): string {
  const at = (i: number) => tokens[i]?.norm;
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].used) continue;
    const n = tokens[i].norm;
    if (n === 'hoje') {
      consume(tokens, i, 1);
      return today;
    }
    if (n === 'ontem') {
      // "antes de ontem"
      if (at(i - 1) === 'de' && at(i - 2) === 'antes') {
        consume(tokens, i - 2, 3);
        return addDays(today, -2);
      }
      consume(tokens, i, 1);
      return addDays(today, -1);
    }
    if (n === 'anteontem') {
      consume(tokens, i, 1);
      return addDays(today, -2);
    }
    if (n === 'dia' && tokens[i + 1]?.num !== undefined && Number.isInteger(tokens[i + 1].num)) {
      const day = tokens[i + 1].num!;
      if (day < 1 || day > 31) continue;
      const { y, m, d } = parseISODate(today);
      let month = m;
      let year = y;
      let len = 2;
      // "dia 5 de março"
      const monthIdx = at(i + 2) === 'de' ? MONTHS.indexOf(at(i + 3) ?? '') : MONTHS.indexOf(at(i + 2) ?? '');
      if (monthIdx >= 0) {
        month = monthIdx + 1;
        len = at(i + 2) === 'de' ? 4 : 3;
        if (month > m) year--; // mês citado ainda não chegou: é do ano passado
      } else if (day > d) {
        // "dia 28" quando hoje é dia 5 → mês passado
        month = m === 1 ? 12 : m - 1;
        if (m === 1) year--;
      }
      consume(tokens, i, len);
      return toISODate(year, month, Math.min(day, daysInMonth(year, month)));
    }
    const wd = WEEKDAYS[n.replace(/-feira$/, '')];
    // Só vale como data com contexto: "na sexta", "segunda-feira", "terça passada", "último sábado"
    const dateLike =
      /-feira$/.test(n) || ['feira', 'passada', 'passado'].includes(at(i + 1) ?? '') || ['na', 'no', 'ultima', 'ultimo'].includes(at(i - 1) ?? '');
    if (wd !== undefined && dateLike) {
      let len = 1;
      if (at(i + 1) === 'feira') len++;
      if (['passada', 'passado'].includes(at(i + len) ?? '')) len++;
      if (at(i - 1) === 'ultima' || at(i - 1) === 'ultimo') {
        tokens[i - 1].used = true;
      }
      consume(tokens, i, len);
      const back = (weekdayOf(today) - wd + 7) % 7;
      return addDays(today, -back);
    }
  }
  return today;
}

const PLUS = new Set(['mais', '+']);
const MINUS = new Set(['menos', '-', '−']);

/**
 * Sinal falado antes do valor: "mais 50" / "+50" = entrada; "menos 32" / "-R$ 32" = despesa.
 * Aceita "R$" entre o sinal e o número, nas duas ordens.
 */
function extractSign(tokens: Token[], at: number): 'income' | 'expense' | undefined {
  for (let k = at - 1; k >= Math.max(0, at - 2); k--) {
    const t = tokens[k];
    if (t.used && !CURRENCY_WORDS.has(t.norm)) break;
    if (PLUS.has(t.norm) || MINUS.has(t.norm)) {
      t.used = true;
      return PLUS.has(t.norm) ? 'income' : 'expense';
    }
    if (!CURRENCY_WORDS.has(t.norm)) break;
  }
  return undefined;
}

function extractAmount(tokens: Token[]): { cents: number | null; sign?: 'income' | 'expense' } {
  const isCurrency = (i: number) => CURRENCY_WORDS.has(tokens[i]?.norm ?? '');
  const candidates = tokens.map((t, i) => ({ t, i })).filter(({ t }) => t.num !== undefined && !t.used);
  if (!candidates.length) return { cents: null };
  // Prefere o número junto de "reais"/"R$"; senão, o primeiro número da frase.
  const pick = candidates.find(({ i }) => isCurrency(i - 1) || isCurrency(i + 1)) ?? candidates[0];
  let i = pick.i;
  let value = pick.t.num!;
  tokens[i].used = true;
  const sign = extractSign(tokens, i);
  if (isCurrency(i - 1)) tokens[i - 1].used = true;
  if (isCurrency(i + 1)) {
    tokens[i + 1].used = true;
    i++;
  }
  // Centavos: "50 e 90 centavos", "50 reais e 90", "50 vírgula 90"
  const next = tokens[i + 1]?.norm;
  const cents = tokens[i + 2];
  if (cents?.num !== undefined && Number.isInteger(cents.num) && cents.num < 100 && Number.isInteger(value)) {
    const saysCents = ['centavos', 'centavo'].includes(tokens[i + 3]?.norm ?? '');
    const afterReais = isCurrency(i);
    if (next === 'virgula' || (next === 'e' && (saysCents || afterReais))) {
      const c = next === 'virgula' && cents.raw.length === 1 ? cents.num * 10 : cents.num;
      value += c / 100;
      tokens[i + 1].used = true;
      cents.used = true;
      if (saysCents) tokens[i + 3].used = true;
    }
  }
  // "90 centavos" sozinho
  if (['centavos', 'centavo'].includes(tokens[pick.i + 1]?.norm ?? '') && value < 100) {
    value /= 100;
    tokens[pick.i + 1].used = true;
  }
  return { cents: Math.round(value * 100), sign };
}

function extractPayment(tokens: Token[]): PaymentMethod | undefined {
  for (const [words, method] of PAYMENTS) {
    // As expressões mais longas primeiro ("cartão de crédito" antes de "cartão")
    for (const w of [...words].sort((a, b) => b.length - a.length)) {
      const i = findPhrase(tokens, w);
      if (i >= 0) {
        const len = w.split(' ').length;
        // "no cartão de crédito": consome também o "cartão" antes de "crédito"/"débito"
        if (len === 1 && ['credito', 'debito'].includes(w) && tokens[i - 1]?.norm === 'cartao' && !tokens[i - 1].used) consume(tokens, i - 1, 2);
        else consume(tokens, i, len);
        return method;
      }
    }
  }
  return undefined;
}

function extractAccount(tokens: Token[], accounts: Account[]): string | undefined {
  // Nomes mais longos primeiro ("Nubank PJ" antes de "Nubank")
  const sorted = [...accounts].sort((a, b) => b.name.length - a.name.length);
  for (const acc of sorted) {
    const name = normalize(acc.name);
    const i = findPhrase(tokens, name);
    if (i >= 0) {
      const len = name.split(/\s+/).length;
      consume(tokens, i, len);
      if (tokens[i - 1]?.norm === 'conta' || tokens[i - 1]?.norm === 'banco') consume(tokens, i - 1, 1);
      return acc.id;
    }
  }
  return undefined;
}

/** "categoria lazer", "na categoria de saúde" */
function extractSpokenCategory(tokens: Token[], categories: Category[]): Category | undefined {
  const at = tokens.findIndex((t) => !t.used && t.norm === 'categoria');
  if (at < 0) return undefined;
  let start = at + 1;
  while (tokens[start] && PREPOSITIONS.has(tokens[start].norm)) start++;
  const rest = tokens.slice(start).filter((t) => !t.used);
  const sorted = [...categories].sort((a, b) => b.name.length - a.name.length);
  for (const c of sorted) {
    const name = normalize(c.name);
    const i = findPhrase(tokens, name, start);
    if (i === start) {
      consume(tokens, at, i - at + name.split(/\s+/).length, true);
      return c;
    }
  }
  // Nome parecido (início da palavra): "categoria alimenta…" / "categoria invest"
  const first = rest[0]?.norm;
  if (first && first.length >= 4) {
    const c = sorted.find((cat) => normalize(cat.name).split(/\s+/).some((w) => w.startsWith(first) || first.startsWith(w)));
    if (c) {
      tokens[at].used = true;
      rest[0].used = true;
      for (let k = at + 1; k < start; k++) tokens[k].used = true;
      return c;
    }
  }
  return undefined;
}

function buildDescription(tokens: Token[]): string {
  const words = tokens.filter((t) => !t.used);
  let s = 0;
  let e = words.length;
  while (s < e && FILLER.has(words[s].norm)) s++;
  while (e > s && (FILLER.has(words[e - 1].norm) || words[e - 1].norm === 'categoria')) e--;
  const text = words
    .slice(s, e)
    .map((w) => w.raw)
    .join(' ')
    .trim();
  return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
}

// ------------------------------------------------------------------ Principal

export function parseVoiceEntry(text: string, ctx: VoiceContext): VoiceDraft {
  const today = ctx.today ?? todayISO();
  const tokens = tokenize(text);
  const active = ctx.categories.filter((c) => !c.archived);
  const everyday = ctx.accounts.filter((a) => !a.archived && a.type !== 'reserve');
  const accounts = everyday.length ? everyday : ctx.accounts.filter((a) => !a.archived);

  // Tipo dito com verbo ("recebi", "gastei")
  let type: 'income' | 'expense' | undefined;
  const hasWord = (list: string[]) => tokens.some((t) => list.includes(t.norm));
  if (hasWord(INCOME_VERBS)) type = 'income';
  else if (hasWord(EXPENSE_VERBS)) type = 'expense';

  const spoken = extractSpokenCategory(tokens, active);
  const date = extractDate(tokens, today);
  const paymentMethod = extractPayment(tokens);
  const spokenAccount = extractAccount(tokens, accounts);
  const { cents: amount, sign } = extractAmount(tokens);
  const description = buildDescription(tokens);

  // "mais 50" / "menos 32": o sinal define o tipo quando não há verbo ("gastei mais 50" continua despesa)
  if (!type && sign) type = sign;

  if (!type) type = spoken?.kind ?? (paymentMethod ? 'expense' : undefined);

  // Categoria: falada → nome dentro da frase → histórico → palavras-chave → "Outros"
  let category = spoken && (!type || spoken.kind === type) ? spoken : undefined;
  let source: VoiceDraft['categorySource'] = category ? 'spoken' : undefined;
  const norm = normalize(text);
  const has = (phrase: string) => new RegExp(`(^|\\s)${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\s|$)`).test(norm);

  if (!category) {
    const byName = [...active].sort((a, b) => b.name.length - a.name.length).find((c) => (!type || c.kind === type) && has(normalize(c.name)));
    if (byName) [category, source] = [byName, 'guessed'];
  }
  if (!category && description && ctx.history?.length) {
    const d = normalize(description);
    const past = ctx.history.find((h) => normalize(h.description) === d && h.categoryId && (!type || h.type === type));
    const c = past && active.find((x) => x.id === past.categoryId);
    if (c) [category, source] = [c, 'guessed'];
  }
  if (!category) {
    for (const [id, words] of Object.entries(KEYWORDS)) {
      const c = active.find((x) => x.id === id);
      if (!c || (type && c.kind !== type)) continue;
      if (words.some(has)) {
        [category, source] = [c, 'guessed'];
        break;
      }
    }
  }
  if (!type) type = category?.kind ?? 'expense';
  if (!category) {
    const fallback = active.find((c) => c.id === (type === 'income' ? 'cat-inc-other' : 'cat-exp-other')) ?? active.find((c) => c.kind === type);
    if (fallback) [category, source] = [fallback, 'default'];
  }

  const accountId =
    spokenAccount ?? (accounts.some((a) => a.id === ctx.defaultAccountId) ? ctx.defaultAccountId : accounts[0]?.id);

  return {
    type,
    amount: amount && amount > 0 ? amount : null,
    description: description || category?.name || (type === 'income' ? 'Entrada' : 'Despesa'),
    categoryId: category?.id,
    categorySource: source,
    accountId,
    accountSpoken: Boolean(spokenAccount),
    date,
    paymentMethod: type === 'expense' ? paymentMethod : undefined,
  };
}
