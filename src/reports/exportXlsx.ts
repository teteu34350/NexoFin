import type { Borders, Fill, Font, Workbook, Worksheet } from 'exceljs';
import type { Account, Category } from '../types';
import { formatDate, formatDateTime, monthLabel, parseISODate } from '../utils/dates';
import { currencySymbol } from '../utils/money';
import { PAYMENT_LABELS, TYPE_LABELS, type ReportData } from './buildReport';
import { categoryBarsPng, monthlyBarsPng } from './chartImages';

/**
 * Exporta um relatório para .xlsx com visual profissional:
 * Resumo (capa + indicadores + gráficos), Categorias, Movimentações, Mensal e Contas.
 * O ExcelJS é carregado sob demanda para não pesar na abertura do app.
 */

const C = {
  brand: 'FF4F5BD5',
  ink: 'FF111827',
  muted: 'FF6B7280',
  line: 'FFE5E7EB',
  band: 'FFF7F8FA',
  header: 'FF111827',
  headerInk: 'FFFFFFFF',
  income: 'FF0A7A1F',
  expense: 'FFD92D33',
  soft: 'FFEEF0FB',
};

const FONT = 'Calibri';

function moneyFormat(currency: string): string {
  const sym = currencySymbol(currency).replace(/"/g, '');
  return `"${sym}" #,##0.00;[Red]-"${sym}" #,##0.00;"${sym}" 0.00`;
}

const solid = (argb: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const bottomLine: Partial<Borders> = { bottom: { style: 'thin', color: { argb: C.line } } };
const toExcelDate = (iso: string) => {
  const { y, m, d } = parseISODate(iso);
  return new Date(Date.UTC(y, m - 1, d));
};

function font(partial: Partial<Font> = {}): Partial<Font> {
  return { name: FONT, size: 11, color: { argb: C.ink }, ...partial };
}

function styleHeaderRow(ws: Worksheet, rowNumber: number, fromCol: number, toCol: number) {
  const row = ws.getRow(rowNumber);
  row.height = 24;
  for (let col = fromCol; col <= toCol; col++) {
    const cell = row.getCell(col);
    cell.font = font({ bold: true, color: { argb: C.headerInk } });
    cell.fill = solid(C.header);
    cell.alignment = { vertical: 'middle', horizontal: col === fromCol ? 'left' : 'center', indent: col === fromCol ? 1 : 0 };
  }
}

function styleBodyRow(ws: Worksheet, rowNumber: number, fromCol: number, toCol: number, banded: boolean) {
  const row = ws.getRow(rowNumber);
  row.height = 20;
  for (let col = fromCol; col <= toCol; col++) {
    const cell = row.getCell(col);
    cell.font = font();
    cell.border = bottomLine;
    cell.alignment = { vertical: 'middle', ...(col === fromCol ? { indent: 1 } : {}) };
    if (banded) cell.fill = solid(C.band);
  }
}

function styleTotalRow(ws: Worksheet, rowNumber: number, fromCol: number, toCol: number) {
  const row = ws.getRow(rowNumber);
  row.height = 22;
  for (let col = fromCol; col <= toCol; col++) {
    const cell = row.getCell(col);
    cell.font = font({ bold: true });
    cell.fill = solid(C.soft);
    cell.border = { top: { style: 'thin', color: { argb: C.ink } } };
    cell.alignment = { vertical: 'middle', ...(col === fromCol ? { indent: 1 } : {}) };
  }
}

function sheetTitle(ws: Worksheet, title: string, subtitle: string, lastCol: string) {
  ws.mergeCells(`A1:${lastCol}1`);
  const t = ws.getCell('A1');
  t.value = title;
  t.font = font({ size: 16, bold: true });
  t.alignment = { vertical: 'middle', indent: 1 };
  ws.getRow(1).height = 32;
  ws.mergeCells(`A2:${lastCol}2`);
  const s = ws.getCell('A2');
  s.value = subtitle;
  s.font = font({ size: 10, color: { argb: C.muted } });
  s.alignment = { indent: 1 };
}

function emptyNote(ws: Worksheet, row: number, text: string) {
  const cell = ws.getCell(`A${row}`);
  cell.value = text;
  cell.font = font({ italic: true, color: { argb: C.muted } });
}

export interface XlsxContext {
  report: ReportData;
  accounts: Account[];
  categories: Category[];
  currency: string;
  profileName?: string;
}

export async function buildWorkbook(ctx: XlsxContext): Promise<Workbook> {
  const ExcelJS = (await import('exceljs')).default;
  const { report, accounts, categories, currency } = ctx;
  const MONEY = moneyFormat(currency);
  const periodText = `${formatDate(report.period.start)} a ${formatDate(report.period.end)}`;
  const accName = new Map(accounts.map((a) => [a.id, a.name]));
  const catName = new Map(categories.map((c) => [c.id, c.name]));

  const wb = new ExcelJS.Workbook();
  wb.creator = 'NexoFin';
  wb.created = new Date();
  wb.title = report.title;

  /* ------------------------------------------------------------ Resumo */
  const ws = wb.addWorksheet('Resumo', { views: [{ showGridLines: false }], properties: { tabColor: { argb: C.brand } } });
  ws.columns = [{ width: 3 }, { width: 34 }, { width: 22 }, { width: 3 }, { width: 34 }, { width: 22 }, { width: 3 }];

  ws.mergeCells('A1:G3');
  const band = ws.getCell('A1');
  band.value = { richText: [{ text: 'NexoFin', font: font({ size: 22, bold: true, color: { argb: 'FFFFFFFF' } }) }, { text: `   ${report.title}`, font: font({ size: 14, color: { argb: 'FFD7DBF5' } }) }] };
  band.fill = solid(C.brand);
  band.alignment = { vertical: 'middle', indent: 2 };
  for (let r = 1; r <= 3; r++) ws.getRow(r).height = 20;

  const info: [string, string][] = [
    ['Período', periodText],
    ['Gerado em', formatDateTime(new Date().toISOString())],
  ];
  if (ctx.profileName) info.push(['Titular', ctx.profileName]);
  if (report.filterDescription.length) info.push(['Filtros', report.filterDescription.join(' · ')]);
  let r = 5;
  for (const [k, v] of info) {
    ws.getCell(`B${r}`).value = k;
    ws.getCell(`B${r}`).font = font({ color: { argb: C.muted } });
    ws.mergeCells(`C${r}:F${r}`);
    ws.getCell(`C${r}`).value = v;
    ws.getCell(`C${r}`).font = font({ bold: true });
    r++;
  }

  r++;
  const kpi = (col: 'B' | 'E', row: number, label: string, value: number | { formula: string; result: number }, color = C.ink, fmt = MONEY) => {
    const l = ws.getCell(`${col}${row}`);
    l.value = label;
    l.font = font({ size: 10, color: { argb: C.muted } });
    l.border = bottomLine;
    l.alignment = { vertical: 'middle', indent: 1 };
    const vcol = col === 'B' ? 'C' : 'F';
    const v = ws.getCell(`${vcol}${row}`);
    v.value = value;
    v.numFmt = fmt;
    v.font = font({ size: 13, bold: true, color: { argb: color } });
    v.border = bottomLine;
    v.alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getRow(row).height = 26;
  };
  kpi('B', r, 'Saldo inicial', report.openingBalance / 100);
  kpi('E', r, 'Saldo final', report.closingBalance / 100, report.closingBalance >= 0 ? C.ink : C.expense);
  r++;
  kpi('B', r, 'Total de entradas', report.income / 100, C.income);
  kpi('E', r, 'Total de despesas', report.expense / 100, C.expense);
  r++;
  kpi('B', r, 'Economia do período (entradas − despesas)', { formula: `C${r - 1}-F${r - 1}`, result: report.net / 100 }, report.net >= 0 ? C.income : C.expense);
  kpi('E', r, 'Taxa de economia', report.savingsRate === null ? 0 : report.savingsRate / 100, C.ink, '0.0%');
  r++;
  kpi('B', r, 'Média diária de gastos', report.avgDailyExpense / 100);
  kpi('E', r, 'Lançamentos no período', report.transactions.length, C.ink, '0');
  r++;
  if (report.filters.accountId) {
    kpi('B', r, 'Transferências recebidas', report.transferIn / 100);
    kpi('E', r, 'Transferências enviadas', report.transferOut / 100);
    r++;
  }
  if (report.largestExpense) {
    const t = report.largestExpense;
    ws.getCell(`B${r}`).value = 'Maior despesa';
    ws.getCell(`B${r}`).font = font({ size: 10, color: { argb: C.muted } });
    ws.getCell(`B${r}`).alignment = { indent: 1 };
    ws.mergeCells(`C${r}:F${r}`);
    ws.getCell(`C${r}`).value = `${t.description} — ${formatDate(t.date)} — ${new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(t.amount / 100)}`;
    ws.getCell(`C${r}`).font = font({ bold: true });
    r++;
  }

  r++;
  const note = ws.getCell(`B${r}`);
  ws.mergeCells(`B${r}:F${r}`);
  note.value = 'Saldo inicial e final consideram todas as movimentações das contas. Transferências entre contas não são receitas nem despesas.';
  note.font = font({ size: 9, italic: true, color: { argb: C.muted } });
  note.alignment = { wrapText: true };
  ws.getRow(r).height = 28;
  r += 2;

  // Gráficos como imagem (quando gerado no navegador)
  const charts = [monthlyBarsPng(report.monthly, currency), categoryBarsPng(report.expenseByCategory, currency)].filter(Boolean) as string[];
  for (const dataUrl of charts) {
    const id = wb.addImage({ base64: dataUrl, extension: 'png' });
    const img = new Image();
    const dims = await new Promise<{ w: number; h: number }>((resolve) => {
      img.onload = () => resolve({ w: img.naturalWidth / 2, h: img.naturalHeight / 2 });
      img.onerror = () => resolve({ w: 640, h: 320 });
      img.src = dataUrl;
    });
    ws.addImage(id, { tl: { col: 1, row: r - 1 }, ext: { width: dims.w, height: dims.h } });
    r += Math.ceil(dims.h / 20) + 2;
  }

  /* ------------------------------------------------------------ Categorias */
  const wc = wb.addWorksheet('Categorias', { views: [{ showGridLines: false }] });
  wc.columns = [{ width: 32 }, { width: 14 }, { width: 18 }, { width: 14 }, { width: 3 }];
  sheetTitle(wc, 'Despesas e entradas por categoria', periodText, 'D');
  let cr = 4;
  const categoryTable = (title: string, rows: ReportData['expenseByCategory'], total: number) => {
    const t = wc.getCell(`A${cr}`);
    t.value = title;
    t.font = font({ size: 13, bold: true });
    cr++;
    wc.getRow(cr).values = ['Categoria', 'Lançamentos', 'Total', '% do total'];
    styleHeaderRow(wc, cr, 1, 4);
    const first = cr + 1;
    if (!rows.length) {
      cr++;
      emptyNote(wc, cr, 'Nenhum lançamento no período.');
      cr += 2;
      return;
    }
    rows.forEach((row, i) => {
      cr++;
      wc.getRow(cr).values = [row.name, row.count, row.total / 100, total ? row.total / total : 0];
      styleBodyRow(wc, cr, 1, 4, i % 2 === 1);
      wc.getCell(`C${cr}`).numFmt = MONEY;
      wc.getCell(`D${cr}`).numFmt = '0.0%';
      wc.getCell(`B${cr}`).alignment = { horizontal: 'center' };
    });
    const last = cr;
    wc.addConditionalFormatting({
      ref: `D${first}:D${last}`,
      rules: [{ type: 'dataBar', priority: 1, gradient: false, cfvo: [{ type: 'num', value: 0 }, { type: 'num', value: 1 }], color: { argb: 'FF8B93F0' } } as never],
    });
    cr++;
    wc.getRow(cr).values = ['Total', { formula: `SUM(B${first}:B${last})`, result: rows.reduce((s, x) => s + x.count, 0) }, { formula: `SUM(C${first}:C${last})`, result: total / 100 }, 1];
    styleTotalRow(wc, cr, 1, 4);
    wc.getCell(`C${cr}`).numFmt = MONEY;
    wc.getCell(`D${cr}`).numFmt = '0%';
    wc.getCell(`B${cr}`).alignment = { horizontal: 'center' };
    cr += 3;
  };
  categoryTable('Despesas por categoria', report.expenseByCategory, report.expense);
  categoryTable('Entradas por categoria', report.incomeByCategory, report.income);

  /* ------------------------------------------------------------ Movimentações */
  const wm = wb.addWorksheet('Movimentações', { views: [{ state: 'frozen', ySplit: 4, showGridLines: false }] });
  wm.columns = [{ width: 13 }, { width: 15 }, { width: 36 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 16 }, { width: 16 }, { width: 40 }];
  sheetTitle(wm, 'Histórico de movimentações', `${periodText} · ${report.transactions.length} lançamentos`, 'I');
  const headers = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Conta', 'Conta destino', 'Pagamento', 'Valor', 'Observações'];
  wm.getRow(4).values = headers;
  styleHeaderRow(wm, 4, 1, headers.length);
  if (!report.transactions.length) {
    emptyNote(wm, 5, 'Nenhuma movimentação no período.');
  } else {
    report.transactions.forEach((t, i) => {
      const row = 5 + i;
      const signed = t.type === 'expense' ? -t.amount : t.type === 'income' ? t.amount : report.filters.accountId === t.accountId ? -t.amount : t.amount;
      wm.getRow(row).values = [
        toExcelDate(t.date),
        TYPE_LABELS[t.type],
        t.description,
        t.categoryId ? (catName.get(t.categoryId) ?? '') : '—',
        accName.get(t.accountId) ?? '',
        t.toAccountId ? (accName.get(t.toAccountId) ?? '') : '',
        t.paymentMethod ? PAYMENT_LABELS[t.paymentMethod] : '',
        signed / 100,
        t.notes ?? '',
      ];
      styleBodyRow(wm, row, 1, headers.length, i % 2 === 1);
      wm.getCell(`A${row}`).numFmt = 'dd/mm/yyyy';
      wm.getCell(`A${row}`).alignment = { horizontal: 'center', vertical: 'middle' };
      const v = wm.getCell(`H${row}`);
      v.numFmt = MONEY;
      v.font = font({ color: { argb: t.type === 'income' ? C.income : t.type === 'expense' ? C.expense : C.muted } });
    });
    const last = 4 + report.transactions.length;
    wm.autoFilter = { from: { row: 4, column: 1 }, to: { row: last, column: headers.length } };
    const tr = last + 1;
    wm.getCell(`A${tr}`).value = 'Total (respeita os filtros da planilha)';
    wm.mergeCells(`A${tr}:G${tr}`);
    wm.getCell(`H${tr}`).value = { formula: `SUBTOTAL(109,H5:H${last})`, result: report.transactions.reduce((s, t) => s + (t.type === 'expense' ? -t.amount : t.type === 'income' ? t.amount : 0), 0) / 100 };
    styleTotalRow(wm, tr, 1, headers.length);
    wm.getCell(`H${tr}`).numFmt = MONEY;
  }

  /* ------------------------------------------------------------ Mensal */
  const wme = wb.addWorksheet('Mensal', { views: [{ state: 'frozen', ySplit: 4, showGridLines: false }] });
  wme.columns = [{ width: 22 }, { width: 18 }, { width: 18 }, { width: 18 }, { width: 16 }];
  sheetTitle(wme, 'Evolução mensal', periodText, 'E');
  wme.getRow(4).values = ['Mês', 'Entradas', 'Despesas', 'Economia', 'Taxa de economia'];
  styleHeaderRow(wme, 4, 1, 5);
  report.monthly.forEach((m, i) => {
    const row = 5 + i;
    wme.getRow(row).values = [
      monthLabel(m.month).replace(/^./, (c) => c.toUpperCase()),
      m.income / 100,
      m.expense / 100,
      { formula: `B${row}-C${row}`, result: m.net / 100 },
      { formula: `IF(B${row}=0,"—",D${row}/B${row})`, result: m.income ? m.net / m.income : '—' },
    ];
    styleBodyRow(wme, row, 1, 5, i % 2 === 1);
    ['B', 'C', 'D'].forEach((c) => (wme.getCell(`${c}${row}`).numFmt = MONEY));
    wme.getCell(`E${row}`).numFmt = '0.0%';
    wme.getCell(`E${row}`).alignment = { horizontal: 'right' };
  });
  if (report.monthly.length) {
    const last = 4 + report.monthly.length;
    const tr = last + 1;
    wme.getRow(tr).values = [
      'Total',
      { formula: `SUM(B5:B${last})`, result: report.income / 100 },
      { formula: `SUM(C5:C${last})`, result: report.expense / 100 },
      { formula: `B${tr}-C${tr}`, result: report.net / 100 },
      { formula: `IF(B${tr}=0,"—",D${tr}/B${tr})`, result: report.income ? report.net / report.income : '—' },
    ];
    styleTotalRow(wme, tr, 1, 5);
    ['B', 'C', 'D'].forEach((c) => (wme.getCell(`${c}${tr}`).numFmt = MONEY));
    wme.getCell(`E${tr}`).numFmt = '0.0%';
  }

  /* ------------------------------------------------------------ Contas */
  const wa = wb.addWorksheet('Contas', { views: [{ showGridLines: false }] });
  wa.columns = [{ width: 28 }, { width: 17 }, { width: 17 }, { width: 17 }, { width: 19 }, { width: 19 }, { width: 17 }];
  sheetTitle(wa, 'Saldos por conta', periodText, 'G');
  wa.getRow(4).values = ['Conta', 'Saldo inicial', 'Entradas', 'Despesas', 'Transf. recebidas', 'Transf. enviadas', 'Saldo final'];
  styleHeaderRow(wa, 4, 1, 7);
  if (!report.byAccount.length) emptyNote(wa, 5, 'Nenhuma conta com movimentação no período.');
  report.byAccount.forEach((a, i) => {
    const row = 5 + i;
    wa.getRow(row).values = [
      a.name,
      a.opening / 100,
      a.income / 100,
      a.expense / 100,
      a.transferIn / 100,
      a.transferOut / 100,
      { formula: `B${row}+C${row}-D${row}+E${row}-F${row}`, result: a.closing / 100 },
    ];
    styleBodyRow(wa, row, 1, 7, i % 2 === 1);
    ['B', 'C', 'D', 'E', 'F', 'G'].forEach((c) => (wa.getCell(`${c}${row}`).numFmt = MONEY));
    wa.getCell(`G${row}`).font = font({ bold: true });
  });
  if (report.byAccount.length) {
    const last = 4 + report.byAccount.length;
    const tr = last + 1;
    wa.getRow(tr).values = ['Total', ...['B', 'C', 'D', 'E', 'F', 'G'].map((c) => ({ formula: `SUM(${c}5:${c}${last})` }))];
    styleTotalRow(wa, tr, 1, 7);
    ['B', 'C', 'D', 'E', 'F', 'G'].forEach((c) => (wa.getCell(`${c}${tr}`).numFmt = MONEY));
  }

  // Impressão: ajusta à largura da página
  for (const sheet of wb.worksheets) {
    sheet.pageSetup = { orientation: sheet.name === 'Movimentações' ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 };
  }
  return wb;
}

export async function exportReportXlsx(ctx: XlsxContext): Promise<Blob> {
  const wb = await buildWorkbook(ctx);
  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export function reportFileName(report: ReportData, ext: 'xlsx' | 'csv') {
  return `nexofin-relatorio-${report.period.start}_a_${report.period.end}.${ext}`;
}

