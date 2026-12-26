'use client';

import { ChevronDown, Search } from 'lucide-react';
import { useId, useState, useSyncExternalStore, type ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { FilterSheet } from '@/components/ui/filter-sheet';
import { cn } from '@/lib/utils';

const DESKTOP_QUERY = '(min-width: 768px)';

function subscribe(onStoreChange: () => void): () => void {
  const query = window.matchMedia(DESKTOP_QUERY);
  query.addEventListener('change', onStoreChange);

  return () => query.removeEventListener('change', onStoreChange);
}

function getSnapshot(): boolean {
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function getServerSnapshot(): boolean {
  return true;
}

export function FilterPanel({
  activeCount,
  onClear,
  children,
  title = 'Filters',
  description = 'Narrow the list. Changes apply as you edit.',
}: {
  activeCount: number;
  onClear: () => void;
  children: ReactNode;
  title?: string;
  description?: string;
}) {
  const isDesktop = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const contentId = useId();
  const [desktopOpen, setDesktopOpen] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);

  if (!isDesktop) {
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            aria-haspopup="dialog"
            onClick={() => setSheetOpen(true)}
          >
            <Search aria-hidden="true" className="size-4" />
            {title}
            {activeCount > 0 ? (
              <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                {activeCount}
              </span>
            ) : null}
          </Button>
          {activeCount > 0 ? (
            <Button type="button" variant="ghost" className="min-h-11" onClick={onClear}>
              Clear all
            </Button>
          ) : null}
        </div>

        <FilterSheet
          open={sheetOpen}
          title={title}
          description={description}
          submitLabel="Done"
          onClose={() => setSheetOpen(false)}
          onReset={onClear}
          onSubmit={() => setSheetOpen(false)}
        >
          <div className="grid gap-3">{children}</div>
        </FilterSheet>
      </div>
    );
  }

  return (
    <Card>
      <CardHeader className={desktopOpen ? 'px-4 pt-4 pb-3' : 'px-4 pt-4 pb-6'}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            className="inline-flex min-h-9 items-center gap-2 text-left text-base font-semibold text-ink"
            aria-expanded={desktopOpen}
            aria-controls={contentId}
            onClick={() => setDesktopOpen((current) => !current)}
          >
            <Search aria-hidden="true" className="size-4" />
            {title}
            {activeCount > 0 ? (
              <span className="rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold text-primary">
                {activeCount}
              </span>
            ) : null}
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'size-4 text-ink-muted transition-transform',
                desktopOpen && 'rotate-180',
              )}
            />
          </button>
          {activeCount > 0 ? (
            <Button type="button" variant="ghost" size="sm" className="min-h-11" onClick={onClear}>
              Clear all
            </Button>
          ) : null}
        </div>
      </CardHeader>
      <CardContent id={contentId} hidden={!desktopOpen} className="px-4 pb-4 pt-0">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
      </CardContent>
    </Card>
  );
}
