import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { Platform, Share } from 'react-native';

/** Browser print via a hidden iframe (avoids popup blockers and keeps the app page intact). */
function printOnWeb(html: string) {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0';
  frame.srcdoc = html;
  frame.onload = () => {
    frame.contentWindow?.focus();
    frame.contentWindow?.print();
    setTimeout(() => frame.remove(), 2000);
  };
  document.body.appendChild(frame);
}

export async function printInvoice(html: string): Promise<void> {
  if (Platform.OS === 'web') return printOnWeb(html);
  await Print.printAsync({ html });
}

/** Native: render a PDF and open the share sheet. Web: opens the print dialog (Save as PDF). */
export async function shareInvoicePdf(html: string, title: string): Promise<void> {
  if (Platform.OS === 'web') return printOnWeb(html);
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: title,
      UTI: 'com.adobe.pdf',
    });
  }
}

export async function shareText(text: string, title: string): Promise<'shared' | 'copied'> {
  if (Platform.OS !== 'web') {
    await Share.share({ message: text, title });
    return 'shared';
  }
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      await navigator.share({ title, text });
      return 'shared';
    } catch {
      // User dismissed the sheet or share is unsupported; fall back to clipboard.
    }
  }
  await navigator.clipboard.writeText(text);
  return 'copied';
}
