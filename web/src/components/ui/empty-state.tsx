import React from 'react';
import Link from 'next/link';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export function EmptyState({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  actionHref,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  actionHref?: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-[#F5F6FA]/70 px-6 py-10 text-center',
        className,
      )}
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#DBD3F5]/60 text-[#344ABF]">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-3.5 text-sm font-bold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-slate-500">{description}</p>
      {actionLabel && (actionHref || onAction) && (
        <div className="mt-4">
          {actionHref ? (
            <Button asChild size="sm" className="h-9 rounded-xl bg-[#222026] px-4 text-xs text-white">
              <Link href={actionHref}>{actionLabel}</Link>
            </Button>
          ) : (
            <Button
              type="button"
              size="sm"
              onClick={onAction}
              className="h-9 rounded-xl bg-[#222026] px-4 text-xs text-white"
            >
              {actionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
