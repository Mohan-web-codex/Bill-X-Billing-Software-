'use client';

import React, { useState } from 'react';
import {
  BarChart3,
  Bluetooth,
  Cable,
  CheckCircle2,
  FileDown,
  Printer,
  QrCode,
  RefreshCw,
  Usb,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type PreviewTab = 'billing' | 'printers' | 'offline' | 'analytics';

const TABS: Array<{ id: PreviewTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'billing', label: 'Cash & UPI QR', icon: QrCode },
  { id: 'printers', label: 'USB / LAN / BT', icon: Printer },
  { id: 'offline', label: 'Offline Sync', icon: WifiOff },
  { id: 'analytics', label: 'Monthly PDF', icon: BarChart3 },
];

export function LandingShowcase() {
  const [tab, setTab] = useState<PreviewTab>('billing');

  return (
    <div className="rounded-[28px] border border-slate-200/90 bg-white p-5 shadow-2xl shadow-slate-300/35 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            Terminal W1 • Interactive Preview
          </p>
          <h2 className="mt-0.5 text-base font-bold text-slate-900">Billix Super Mart</h2>
        </div>
        <Badge
          className={cn(
            'rounded-full text-[11px] font-semibold',
            tab === 'offline'
              ? 'bg-amber-50 text-amber-800 hover:bg-amber-50'
              : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-50',
          )}
        >
          {tab === 'offline' ? 'Offline Queue: 2 Pending' : 'Online & Synced'}
        </Badge>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-1.5 rounded-2xl bg-[#F5F6FA] p-1 sm:grid-cols-4">
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cn(
                'flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-semibold transition-all duration-150',
                active
                  ? 'bg-[#222026] text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/70 hover:text-slate-900',
              )}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 min-h-[252px]">
        {tab === 'billing' && (
          <div className="space-y-3 animate-billix-rise">
            <div className="flex items-center justify-between rounded-2xl bg-[#F5F6FA] px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  India Gate Basmati Rice 1kg
                </p>
                <p className="text-xs text-slate-500">2 pcs × ₹135.00 • 5% GST</p>
              </div>
              <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
                ₹270.00
              </span>
            </div>
            <div className="flex items-center justify-between rounded-2xl bg-[#F5F6FA] px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-slate-800">
                  Loose White Sugar (1.5 kg)
                </p>
                <p className="text-xs text-slate-500">1.500 kg × ₹48.00 • 5% GST</p>
              </div>
              <span className="font-mono text-sm font-bold tabular-nums text-slate-900">
                ₹72.00
              </span>
            </div>

            <div className="rounded-2xl bg-[#222026] p-4 text-white">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] text-slate-300">Grand Total (Inclusive GST)</p>
                  <p className="mt-0.5 font-mono text-2xl font-bold tabular-nums">₹342.00</p>
                </div>
                <div className="rounded-xl bg-white p-1.5">
                  <QRCodeSVG
                    value="upi://pay?pa=billix@okaxis&pn=Billix%20Super%20Mart&am=342.00&cu=INR&tn=W1-26-0042"
                    size={54}
                    level="M"
                  />
                </div>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px] font-semibold">
                <div className="rounded-xl bg-white/10 py-2 text-slate-200">Hold</div>
                <div className="rounded-xl bg-white py-2 text-[#222026]">Cash &amp; Print</div>
                <div className="rounded-xl bg-[#344ABF] py-2 text-white">QR (Online)</div>
              </div>
            </div>
          </div>
        )}

        {tab === 'offline' && (
          <div className="space-y-3 animate-billix-rise">
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-amber-900">Dexie IndexedDB Queue</p>
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  <RefreshCw className="h-3 w-3" /> Auto-retry Ready
                </span>
              </div>
              <p className="mt-1 text-xs text-amber-800">
                Sub-10ms local barcode lookup keeps checkout running even during power/ISP drops.
              </p>
            </div>
            <div className="space-y-2 rounded-2xl bg-[#F5F6FA] p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-slate-800">OFF-W1-0043</span>
                <span className="tabular-nums font-bold text-slate-900">₹185.00</span>
                <Badge className="rounded-full bg-amber-100 text-[10px] text-amber-800 hover:bg-amber-100">
                  Queued
                </Badge>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-mono font-semibold text-slate-800">W1-26-0042</span>
                <span className="tabular-nums font-bold text-slate-900">₹342.00</span>
                <Badge className="rounded-full bg-emerald-100 text-[10px] text-emerald-700 hover:bg-emerald-100">
                  Synced
                </Badge>
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Idempotency keys prevent double-billing when connectivity returns.
            </p>
          </div>
        )}

        {tab === 'printers' && (
          <div className="space-y-2.5 animate-billix-rise">
            <div className="grid grid-cols-2 gap-2">
              {[
                { icon: Usb, name: 'USB WebUSB', status: 'Direct Bulk-Out' },
                { icon: Cable, name: 'Wired LAN', status: 'TCP Port 9100' },
                { icon: Bluetooth, name: 'Bluetooth GATT', status: '58mm / 80mm' },
                { icon: Wifi, name: 'Wi-Fi Thermal', status: 'Auto System Fallback' },
              ].map((dev) => {
                const Icon = dev.icon;
                return (
                  <div
                    key={dev.name}
                    className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 bg-[#F5F6FA] p-3 text-xs"
                  >
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#DBD3F5]/65 text-[#344ABF]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate font-bold text-slate-900">{dev.name}</p>
                      <p className="truncate text-[10px] text-slate-500">{dev.status}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between rounded-2xl bg-[#222026] px-4 py-3 text-xs text-white">
              <div>
                <p className="font-bold">Custom EN / தமிழ் Templates</p>
                <p className="text-[11px] text-slate-300">
                  Shared ESC/POS encoder for Web &amp; Phase 2 Mobile
                </p>
              </div>
              <Badge className="rounded-full bg-[#877FC1] text-[10px] text-white">58 / 80mm</Badge>
            </div>
          </div>
        )}

        {tab === 'analytics' && (
          <div className="space-y-3 animate-billix-rise">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl bg-[#222026] p-4 text-white">
                <p className="text-[11px] text-slate-300">Monthly Sales</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums">₹4,82,910</p>
                <p className="mt-1 text-[11px] text-emerald-400">+18.4% vs last mo</p>
              </div>
              <div className="rounded-2xl bg-[#DBD3F5]/55 p-4 text-[#222026]">
                <p className="text-[11px] font-semibold text-[#344ABF]">Gross Margin</p>
                <p className="mt-1 font-mono text-xl font-bold tabular-nums">22.8%</p>
                <p className="mt-1 text-[11px] text-slate-600">Cash 54% • QR 46%</p>
              </div>
            </div>
            <div className="flex items-center justify-between rounded-2xl border border-slate-200 px-4 py-3 text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-800">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Board-ready Monthly PDF Export
              </div>
              <span className="inline-flex items-center gap-1 rounded-lg bg-[#344ABF] px-2.5 py-1 text-[11px] font-semibold text-white">
                <FileDown className="h-3.5 w-3.5" /> PDF
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
