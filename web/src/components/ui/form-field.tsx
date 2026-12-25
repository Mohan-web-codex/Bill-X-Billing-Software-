'use client';

import React from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2 } from 'lucide-react';
import type { ZodError } from 'zod';
import { Button, type ButtonProps } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function extractZodFieldErrors(error: ZodError): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.map(String).join('.') : '_root';
    if (!map[key]) {
      map[key] = issue.message;
    }
    const top = issue.path[0] !== undefined ? String(issue.path[0]) : null;
    if (top && !map[top]) {
      map[top] = issue.message;
    }
  }
  return map;
}

export function fieldInputClass(hasError?: boolean, extra?: string): string {
  return cn(
    'transition-colors duration-150',
    hasError
      ? 'border-rose-400 bg-rose-50/35 text-rose-950 placeholder:text-rose-300 focus-visible:border-rose-500 focus-visible:ring-rose-500/25'
      : 'border-slate-200 focus-visible:border-[#344ABF] focus-visible:ring-[#344ABF]/20',
    extra,
  );
}

export function FormFieldError({
  error,
  id,
  className,
}: {
  error?: string | null;
  id?: string;
  className?: string;
}) {
  if (!error) return null;
  return (
    <p
      id={id}
      role="alert"
      className={cn(
        'mt-1.5 flex items-start gap-1.5 text-xs font-medium text-rose-600',
        className,
      )}
    >
      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span>{error}</span>
    </p>
  );
}

export function InlineAlert({
  variant = 'error',
  title,
  message,
  className,
}: {
  variant?: 'error' | 'warning' | 'info' | 'success';
  title?: string;
  message: string;
  className?: string;
}) {
  const styles = {
    error: 'border-rose-200 bg-rose-50 text-rose-800',
    warning: 'border-amber-200 bg-amber-50 text-amber-900',
    info: 'border-indigo-200 bg-indigo-50 text-indigo-900',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-900',
  } as const;

  const Icon = variant === 'success' ? CheckCircle2 : variant === 'info' ? Info : AlertCircle;

  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed',
        styles[variant],
        className,
      )}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0">
        {title && <p className="font-semibold">{title}</p>}
        <p>{message}</p>
      </div>
    </div>
  );
}

export interface SubmitButtonProps extends ButtonProps {
  loading?: boolean;
  loadingText?: string;
}

export function SubmitButton({
  loading = false,
  loadingText,
  disabled,
  children,
  className,
  ...rest
}: SubmitButtonProps) {
  return (
    <Button
      type="submit"
      disabled={loading || disabled}
      aria-busy={loading}
      className={cn('transition-all duration-150', className)}
      {...rest}
    >
      {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
      {loading && loadingText ? loadingText : children}
    </Button>
  );
}
