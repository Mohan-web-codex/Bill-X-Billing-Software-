'use client';

import {
  BILL_LABELS,
  buildEscPosReceiptBytes,
  escPosBytesToBase64,
  formatBilingualReceipt,
  type BillPaperWidth,
  type FormattedReceipt,
  type PaymentMode,
  type PrinterDeviceDTO,
  type ReceiptTemplateDTO,
  type SupportedLanguage,
} from '@billix/shared';
import { printersApi, type StoreDTO, type StoreSettingsDTO } from './api';
import { posDb } from './db';

interface UsbEndpointLike {
  direction: 'in' | 'out';
  type: 'bulk' | 'interrupt' | 'isochronous';
  endpointNumber: number;
}

interface UsbAlternateInterfaceLike {
  endpoints: UsbEndpointLike[];
}

interface UsbInterfaceLike {
  interfaceNumber: number;
  alternate: UsbAlternateInterfaceLike;
  alternates: UsbAlternateInterfaceLike[];
}

interface UsbDeviceLike {
  vendorId: number;
  productId: number;
  productName?: string;
  manufacturerName?: string;
  opened: boolean;
  configuration: { interfaces: UsbInterfaceLike[] } | null;
  open: () => Promise<void>;
  selectConfiguration: (configurationValue: number) => Promise<void>;
  claimInterface: (interfaceNumber: number) => Promise<void>;
  transferOut: (endpointNumber: number, data: BufferSource) => Promise<{ status: string }>;
  close: () => Promise<void>;
}

interface BluetoothCharacteristicLike {
  properties: { write?: boolean; writeWithoutResponse?: boolean };
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValue?: (value: BufferSource) => Promise<void>;
}

interface BluetoothServiceLike {
  getCharacteristics: () => Promise<BluetoothCharacteristicLike[]>;
}

interface BluetoothDeviceLike {
  id: string;
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<BluetoothServiceLike[]>;
    }>;
  };
}

interface NavigatorWithHardware {
  usb?: {
    requestDevice: (options: { filters: Array<Record<string, number>> }) => Promise<UsbDeviceLike>;
    getDevices: () => Promise<UsbDeviceLike[]>;
  };
  bluetooth?: {
    requestDevice: (options: {
      acceptAllDevices?: boolean;
      optionalServices?: string[];
    }) => Promise<BluetoothDeviceLike>;
    getDevices?: () => Promise<BluetoothDeviceLike[]>;
  };
}

const BT_PRINTER_SERVICE_UUIDS = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
];

const pairedBluetoothMemory = new Map<string, BluetoothDeviceLike>();

export function isWebUsbSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as unknown as NavigatorWithHardware).usb);
}

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as unknown as NavigatorWithHardware).bluetooth);
}

export async function pairUsbPrinterDevice(storeId: string, printerId: string): Promise<{
  deviceName: string;
  addressLabel: string;
}> {
  const nav = navigator as unknown as NavigatorWithHardware;
  if (!nav.usb) {
    throw new Error('WebUSB is not available in this browser context');
  }
  const device = await nav.usb.requestDevice({ filters: [] });
  const deviceName = device.productName || device.manufacturerName || 'USB Thermal Printer';
  const addressLabel = `USB:${device.vendorId.toString(16).padStart(4, '0')}:${device.productId
    .toString(16)
    .padStart(4, '0')}`;

  await posDb.pairedDevices.put({
    printerId,
    storeId,
    connectionType: 'USB',
    deviceName,
    vendorId: device.vendorId,
    productId: device.productId,
    updatedAt: new Date().toISOString(),
  });

  return { deviceName, addressLabel };
}

export async function pairBluetoothPrinterDevice(storeId: string, printerId: string): Promise<{
  deviceName: string;
  addressLabel: string;
}> {
  const nav = navigator as unknown as NavigatorWithHardware;
  if (!nav.bluetooth) {
    throw new Error('Web Bluetooth is not available in this browser context');
  }
  const device = await nav.bluetooth.requestDevice({
    acceptAllDevices: true,
    optionalServices: BT_PRINTER_SERVICE_UUIDS,
  });
  pairedBluetoothMemory.set(printerId, device);
  const deviceName = device.name || 'Bluetooth Thermal Printer';
  const addressLabel = `BT:${device.id.slice(0, 24)}`;

  await posDb.pairedDevices.put({
    printerId,
    storeId,
    connectionType: 'BLUETOOTH',
    deviceName,
    bluetoothDeviceId: device.id,
    updatedAt: new Date().toISOString(),
  });

  return { deviceName, addressLabel };
}

async function sendBytesViaWebUsb(printerId: string, bytes: Uint8Array): Promise<boolean> {
  const nav = navigator as unknown as NavigatorWithHardware;
  if (!nav.usb) return false;
  const paired = await posDb.pairedDevices.get(printerId);
  const devices = await nav.usb.getDevices();
  const target =
    devices.find(
      (d) =>
        paired?.vendorId !== undefined &&
        d.vendorId === paired.vendorId &&
        d.productId === paired.productId,
    ) ?? devices[0];
  if (!target) return false;

  if (!target.opened) await target.open();
  if (!target.configuration) await target.selectConfiguration(1);
  const iface = target.configuration?.interfaces[0];
  if (!iface) return false;
  await target.claimInterface(iface.interfaceNumber);
  const outEndpoint = iface.alternate.endpoints.find((ep) => ep.direction === 'out');
  if (!outEndpoint) return false;

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  await target.transferOut(outEndpoint.endpointNumber, copy.buffer);
  return true;
}

async function sendBytesViaBluetooth(printerId: string, bytes: Uint8Array): Promise<boolean> {
  let device = pairedBluetoothMemory.get(printerId);
  if (!device) {
    const nav = navigator as unknown as NavigatorWithHardware;
    const paired = await posDb.pairedDevices.get(printerId);
    if (nav.bluetooth?.getDevices) {
      const known = await nav.bluetooth.getDevices();
      device =
        known.find((d) => paired?.bluetoothDeviceId && d.id === paired.bluetoothDeviceId) ??
        known[0];
    }
  }
  if (!device?.gatt) return false;

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();
  for (const service of services) {
    const chars = await service.getCharacteristics();
    const writable = chars.find(
      (c) => c.properties.writeWithoutResponse || c.properties.write,
    );
    if (!writable) continue;
    const chunkSize = 180;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      const slice = bytes.slice(offset, offset + chunkSize);
      if (writable.writeValueWithoutResponse && writable.properties.writeWithoutResponse) {
        await writable.writeValueWithoutResponse(slice.buffer);
      } else if (writable.writeValueWithResponse) {
        await writable.writeValueWithResponse(slice.buffer);
      } else if (writable.writeValue) {
        await writable.writeValue(slice.buffer);
      }
    }
    return true;
  }
  return false;
}

export interface RealTimePrintRequest {
  printer: PrinterDeviceDTO | null;
  template: ReceiptTemplateDTO | null;
  store: Pick<StoreDTO, 'name' | 'address' | 'phone' | 'gstin' | 'upiVpa'>;
  settings?: Pick<
    StoreSettingsDTO,
    'billPaperWidth' | 'billHeaderText' | 'billFooterText' | 'showGstin' | 'billLanguage'
  > | null;
  invoice?: {
    invoiceNumber: string;
    createdAt: string;
    paymentMode: PaymentMode;
    subtotalPaise: number;
    taxPaise: number;
    discountPaise: number;
    totalPaise: number;
    customerName?: string | null;
    items: Array<{
      itemNameSnapshot: string;
      skuSnapshot?: string;
      hsnCode?: string;
      quantity: number | string;
      unitPricePaiseSnapshot: number;
      taxRateBpsSnapshot?: number;
      lineTotalPaise: number;
    }>;
  };
  isTest?: boolean;
  isStandalone?: boolean;
  onSystemPrintFallback?: (receipt: FormattedReceipt) => void;
}

export interface RealTimePrintOutcome {
  ok: boolean;
  transport: 'USB' | 'BLUETOOTH' | 'TCP_RAW' | 'SYSTEM_PRINT' | 'SYSTEM_FALLBACK';
  message: string;
  receipt: FormattedReceipt;
}

export async function executeRealTimePrint(
  req: RealTimePrintRequest,
): Promise<RealTimePrintOutcome> {
  const lang: SupportedLanguage =
    req.template?.language ?? (req.settings?.billLanguage === 'ta' ? 'ta' : 'en');
  const paperWidth: BillPaperWidth =
    req.printer?.paperWidth ?? req.template?.paperWidth ?? req.settings?.billPaperWidth ?? '80mm';

  const testInvoice = {
    invoiceNumber: 'TEST-0001',
    createdAt: new Date().toISOString(),
    paymentMode: 'CASH' as const,
    subtotalPaise: 10000,
    taxPaise: 500,
    discountPaise: 0,
    totalPaise: 10500,
    customerName: BILL_LABELS[lang].testPrintTitle,
    items: [
      {
        itemNameSnapshot: req.isTest ? 'Billix Thermal Test Print' : 'Counter Item',
        skuSnapshot: 'TEST-01',
        hsnCode: '1006',
        quantity: 1,
        unitPricePaiseSnapshot: 10000,
        taxRateBpsSnapshot: 500,
        lineTotalPaise: 10500,
      },
    ],
  };

  const receipt = formatBilingualReceipt({
    store: req.store,
    template: {
      language: lang,
      paperWidth,
      headerTitle: req.template?.headerTitle ?? req.settings?.billHeaderText ?? '',
      subHeader: req.template?.subHeader ?? '',
      showGstin: req.template?.showGstin ?? req.settings?.showGstin ?? true,
      showHsn: req.template?.showHsn ?? false,
      showTaxBreakup: req.template?.showTaxBreakup ?? true,
      showUpiQr: req.template?.showUpiQr ?? true,
      footerText: req.template?.footerText ?? req.settings?.billFooterText ?? '',
    },
    invoice: req.invoice ?? testInvoice,
  });

  const bytes = buildEscPosReceiptBytes(receipt, {
    autoCut: req.printer?.autoCut ?? true,
    openCashDrawer: req.isTest ? false : req.printer?.openCashDrawer ?? false,
  });

  const triggerSystemFallback = (msg: string, isDirectSystem = false): RealTimePrintOutcome => {
    if (req.onSystemPrintFallback) {
      req.onSystemPrintFallback(receipt);
    } else if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
    return {
      ok: true,
      transport: isDirectSystem ? 'SYSTEM_PRINT' : 'SYSTEM_FALLBACK',
      message: msg,
      receipt,
    };
  };

  if (!req.printer || req.printer.connectionType === 'SYSTEM_PRINT') {
    if (req.printer && !req.isStandalone && typeof navigator !== 'undefined' && navigator.onLine) {
      void printersApi
        .test(req.printer.id, { templateId: req.template?.id, language: lang })
        .catch(() => undefined);
    }
    return triggerSystemFallback(
      `Printing ${paperWidth} (${lang.toUpperCase()}) receipt via System Print`,
      true,
    );
  }

  if (req.printer.connectionType === 'USB') {
    const sent = await sendBytesViaWebUsb(req.printer.id, bytes).catch(() => false);
    if (sent) {
      if (!req.isStandalone && typeof navigator !== 'undefined' && navigator.onLine) {
        void printersApi
          .test(req.printer.id, { templateId: req.template?.id, language: lang })
          .catch(() => undefined);
      }
      return {
        ok: true,
        transport: 'USB',
        message: `Printed via USB (${req.printer.name})`,
        receipt,
      };
    }
    return triggerSystemFallback(
      `USB printer "${req.printer.name}" not connected — using ${paperWidth} System Print fallback`,
    );
  }

  if (req.printer.connectionType === 'BLUETOOTH') {
    const sent = await sendBytesViaBluetooth(req.printer.id, bytes).catch(() => false);
    if (sent) {
      if (!req.isStandalone && typeof navigator !== 'undefined' && navigator.onLine) {
        void printersApi
          .test(req.printer.id, { templateId: req.template?.id, language: lang })
          .catch(() => undefined);
      }
      return {
        ok: true,
        transport: 'BLUETOOTH',
        message: `Printed via Bluetooth (${req.printer.name})`,
        receipt,
      };
    }
    return triggerSystemFallback(
      `Bluetooth printer "${req.printer.name}" not paired — using ${paperWidth} System Print fallback`,
    );
  }

  // WIRED_LAN or WIFI -> Backend TCP 9100 relay
  if (!req.isStandalone && typeof navigator !== 'undefined' && navigator.onLine) {
    try {
      const payload = {
        templateId: req.template?.id,
        language: lang,
        escPosBase64: escPosBytesToBase64(bytes),
        ...(req.invoice ? { invoice: req.invoice } : {}),
      };
      const res = req.isTest
        ? await printersApi.test(req.printer.id, { templateId: req.template?.id, language: lang })
        : await printersApi.print(req.printer.id, payload);

      if (res.dispatched && !res.fallbackRequired) {
        return {
          ok: true,
          transport: 'TCP_RAW',
          message: `Dispatched to ${req.printer.connectionType} ${req.printer.address}:${req.printer.port} (${res.latencyMs}ms)`,
          receipt,
        };
      }
      return triggerSystemFallback(
        `${req.printer.name} unreachable (${res.reason ?? 'network'}) — opened ${paperWidth} System Print`,
      );
    } catch {
      // fall through cleanly to system fallback
    }
  }

  return triggerSystemFallback(
    `Offline/relay unavailable for ${req.printer.name} — opened ${paperWidth} System Print`,
  );
}
