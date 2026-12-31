'use client';

import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

export interface SalesTrendPoint {
  date: string;
  label: string;
  salesRupees: number;
  profitRupees: number;
  orders: number;
}

export interface DonutSlice {
  name: string;
  value: number;
  empty: boolean;
}

export function SalesAnalyticsChart({ data }: { data: SalesTrendPoint[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <defs>
          <linearGradient id="billixSalesGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#877FC1" stopOpacity={1} />
            <stop offset="100%" stopColor="#DBD3F5" stopOpacity={0.85} />
          </linearGradient>
          <linearGradient id="billixProfitGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#344ABF" stopOpacity={0.9} />
            <stop offset="100%" stopColor="#344ABF" stopOpacity={0.35} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
        <XAxis
          dataKey="label"
          tick={{ fontSize: 11, fill: '#64748b' }}
          axisLine={false}
          tickLine={false}
        />
        <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
        <Tooltip
          cursor={{ fill: '#F5F6FA' }}
          contentStyle={{
            backgroundColor: '#222026',
            border: 'none',
            borderRadius: '14px',
            color: '#fff',
            fontSize: '12px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.2)',
          }}
          formatter={(val: number, name: string) => [`₹${val.toLocaleString('en-IN')}`, name]}
        />
        <Bar
          dataKey="salesRupees"
          name="Sales"
          fill="url(#billixSalesGrad)"
          radius={[8, 8, 0, 0]}
        />
        <Bar
          dataKey="profitRupees"
          name="Profit"
          fill="url(#billixProfitGrad)"
          radius={[8, 8, 0, 0]}
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function PaymentSplitDonutChart({ data }: { data: DonutSlice[] }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie
          data={data}
          dataKey="value"
          nameKey="name"
          innerRadius={52}
          outerRadius={76}
          paddingAngle={4}
        >
          <Cell fill="#222026" />
          <Cell fill="#877FC1" />
        </Pie>
        <Tooltip
          contentStyle={{
            backgroundColor: '#222026',
            border: 'none',
            borderRadius: '12px',
            color: '#fff',
            fontSize: '12px',
          }}
          formatter={(val: number) => `₹${val.toLocaleString('en-IN')}`}
        />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function PeakHoursChart({
  data,
}: {
  data: Array<{ hour: number; label: string; orders: number }>;
}) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <XAxis
          dataKey="label"
          tick={{ fontSize: 10, fill: '#64748b' }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          formatter={(val: number) => [`${val} order(s)`, 'Orders']}
          contentStyle={{
            backgroundColor: '#222026',
            border: 'none',
            borderRadius: '10px',
            color: '#fff',
            fontSize: '12px',
          }}
        />
        <Bar dataKey="orders" fill="#344ABF" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
