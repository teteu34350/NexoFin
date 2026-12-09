export type SaveResult = 'saved' | 'download' | 'cancelled';

interface SaveFilePickerWindow {
  showSaveFilePicker?: (opts: {
    suggestedName: string;
    types?: { description: string; accept: Record<string, string[]> }[];
  }) => Promise<{ createWritable: () => Promise<{ write: (data: Blob) => Promise<void>; close: () => Promise<void> }> }>;
}

/**
 * Salva um arquivo no aparelho.
 * - Onde existe o seletor de arquivos nativo (Chrome/Edge no computador), o
 *   navegador confirma a gravação → 'saved'.
 * - Nos demais (celulares, Safari, Firefox) só é possível iniciar o download
 *   → 'download'. Não há como confirmar que o arquivo foi gravado.
 */
export async function saveFile(blob: Blob, fileName: string, opts: { preferPicker?: boolean; description?: string } = {}): Promise<SaveResult> {
  const w = window as unknown as SaveFilePickerWindow;
  const isTouch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  if (opts.preferPicker !== false && w.showSaveFilePicker && !isTouch) {
    try {
      const ext = fileName.slice(fileName.lastIndexOf('.'));
      const handle = await w.showSaveFilePicker({
        suggestedName: fileName,
        types: [{ description: opts.description ?? 'Arquivo', accept: { [blob.type || 'application/octet-stream']: [ext] } }],
      });
      const writable = await handle.createWritable();
      await writable.write(blob);
      await writable.close();
      return 'saved';
    } catch (err) {
      if ((err as DOMException)?.name === 'AbortError') return 'cancelled';
      // Qualquer outra falha: cai para o download tradicional
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return 'download';
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    reader.readAsText(file);
  });
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2).replace('.', ',')} MB`;
}
