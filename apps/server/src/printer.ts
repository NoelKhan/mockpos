import { connect } from 'node:net';
import {
  PosError,
  escposToText,
  newId,
  type PrinterJob,
  type PrintJob,
  type PrintResult,
  type Settings,
} from '@mockpos/core';

const MAX_JOBS = 30;

/** Only printers on the local network (or the built-in virtual one) may be addressed. */
export function assertPrinterHost(host: string, allowLoopback: boolean): void {
  const h = host.trim().toLowerCase();
  const octets = h.split('.').map(Number);
  const isIPv4 =
    octets.length === 4 && octets.every((n) => Number.isInteger(n) && n >= 0 && n <= 255);
  const [a = 0, b = 0] = octets;
  const privateRange = a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  const loopback = h === 'localhost' || a === 127;
  const localName = h.endsWith('.local') || h.endsWith('.lan');

  if (loopback && allowLoopback) return;
  if ((isIPv4 && privateRange) || localName) return;
  throw new PosError(
    'VALIDATION_ERROR',
    'Use the printer\'s local network address (for example 192.168.1.50), or "virtual".',
    'printerHost',
  );
}

/**
 * Sends ESC/POS bytes to a network thermal printer (raw TCP, port 9100). The "virtual" printer
 * keeps jobs in memory so students can see exactly what would have printed without hardware.
 */
export class PrinterService {
  private jobs: PrinterJob[] = [];

  constructor(private allowLoopback: boolean) {}

  list(): PrinterJob[] {
    return [...this.jobs];
  }

  async send(
    settings: Pick<Settings, 'printerHost' | 'printerPort'>,
    bytes: Uint8Array,
    kind: PrintJob['kind'],
  ): Promise<PrintResult> {
    const host = settings.printerHost.trim();
    if (!host) {
      throw new PosError(
        'CONFLICT',
        'No printer is set up. Enter a printer address in Business settings, or "virtual" to simulate one.',
      );
    }

    const virtual = host.toLowerCase() === 'virtual';
    const label = virtual ? 'Virtual printer' : `${host}:${settings.printerPort}`;
    if (!virtual) {
      assertPrinterHost(host, this.allowLoopback);
      await this.transmit(host, settings.printerPort, bytes);
    }

    this.jobs.unshift({
      id: newId('job'),
      at: new Date().toISOString(),
      kind,
      printer: label,
      bytes: bytes.length,
      preview: escposToText(bytes),
    });
    this.jobs.length = Math.min(this.jobs.length, MAX_JOBS);
    return { printer: label, bytes: bytes.length, virtual };
  }

  private transmit(host: string, port: number, bytes: Uint8Array): Promise<void> {
    return new Promise((resolve, reject) => {
      const fail = () =>
        reject(new PosError('CONFLICT', `Printer at ${host}:${port} is not reachable`));
      const socket = connect({ host, port });
      socket.setTimeout(4000, () => {
        socket.destroy();
        fail();
      });
      socket.once('error', fail);
      socket.once('connect', () => socket.end(Buffer.from(bytes)));
      socket.once('close', (hadError) => {
        if (!hadError) resolve();
      });
    });
  }
}
