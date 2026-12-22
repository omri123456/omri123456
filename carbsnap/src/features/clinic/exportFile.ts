import { Platform } from 'react-native';
import { CLAUDE_PAGE, saveFromPage } from '../recognize/claudePage';

/** Web: downloads a text file. Native export (share sheet) comes with the phone build. */
export async function downloadText(filename: string, content: string, mime: string): Promise<boolean> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const blob = new Blob([content], { type: mime });
  if (CLAUDE_PAGE) return saveFromPage(filename, blob);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

/** Web: prints an HTML report in a hidden frame; the browser's print dialog offers "Save as PDF". */
export function printHtml(html: string): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  Object.assign(frame.style, { position: 'fixed', width: '0', height: '0', border: '0', left: '0', bottom: '0' });
  document.body.appendChild(frame);
  const doc = frame.contentWindow?.document;
  if (!doc) return false;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 1000);
  }, 250);
  return true;
}
