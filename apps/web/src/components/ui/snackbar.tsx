'use client';

import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import { API_ERROR_EVENT, SESSION_EXPIRED_EVENT, type ApiErrorEventDetail } from '@/lib/api-client';
import { cn } from '@/lib/utils';

export type SnackbarVariant = 'success' | 'error' | 'warning' | 'info';

export interface SnackbarAction {
  label: string;
  onClick: () => void;
}

export interface SnackbarOptions {
  title: string;
  description?: string;
  variant?: SnackbarVariant;
  action?: SnackbarAction;
  duration?: number | null;
}

interface SnackbarItem {
  id: string;
  title: string;
  description?: string;
  variant: SnackbarVariant;
  action?: SnackbarAction;
  duration: number | null;
}

interface SnackbarContextValue {
  notify: (options: SnackbarOptions) => string;
  dismiss: (id: string) => void;
  success: (title: string, description?: string) => string;
  error: (title: string, description?: string) => string;
  warning: (title: string, description?: string) => string;
  info: (title: string, description?: string) => string;
}

const SnackbarContext = createContext<SnackbarContextValue | null>(null);

const iconStyles: Record<SnackbarVariant, string> = {
  success: 'text-success',
  error: 'text-danger',
  warning: 'text-warning',
  info: 'text-info',
};

const icons = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertTriangle,
  info: Info,
} as const;

const MAX_VISIBLE = 3;
const DEFAULT_DURATION_MS = 5_000;
const ERROR_DURATION_MS = 8_000;
const DEDUPE_WINDOW_MS = 4_000;

function apiErrorTitle(detail: ApiErrorEventDetail): string {
  if (detail.code === 'NETWORK_ERROR' || detail.status === 0) {
    return 'Connection problem';
  }

  if (detail.status === 403) {
    return 'Access denied';
  }

  if (detail.status === 429) {
    return 'Too many requests';
  }

  if (detail.status >= 500) {
    return 'Server error';
  }

  return 'Request failed';
}

interface SnackbarCardProps {
  item: SnackbarItem;
  onDismiss: (id: string) => void;
}

function SnackbarCard({ item, onDismiss }: SnackbarCardProps) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const paused = hovered || focused;
  const remainingRef = useRef<number | null>(item.duration);
  const startedAtRef = useRef(0);
  const Icon = icons[item.variant];

  useEffect(() => {
    if (item.duration === null || paused) {
      return;
    }

    const remaining = remainingRef.current ?? item.duration;
    startedAtRef.current = Date.now();
    const timeout = window.setTimeout(() => onDismiss(item.id), remaining);

    return () => {
      window.clearTimeout(timeout);
      remainingRef.current = Math.max(0, remaining - (Date.now() - startedAtRef.current));
    };
  }, [paused, item.duration, item.id, onDismiss]);

  function dismiss(): void {
    onDismiss(item.id);
  }

  return (
    <div
      role={item.variant === 'error' ? 'alert' : 'status'}
      aria-live={item.variant === 'error' ? 'assertive' : 'polite'}
      aria-atomic="true"
      className="pointer-events-auto w-full max-w-sm animate-snackbar-in rounded-card border border-line bg-surface shadow-raised"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocusCapture={() => setFocused(true)}
      onBlurCapture={(event) => {
        const next = event.relatedTarget;

        if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
          setFocused(false);
        }
      }}
    >
      <div className="flex items-start gap-3 p-4">
        <Icon
          aria-hidden="true"
          className={cn('mt-0.5 size-5 shrink-0', iconStyles[item.variant])}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="break-words text-sm font-semibold text-ink">{item.title}</p>
          {item.description !== undefined ? (
            <p className="break-words text-sm leading-5 text-ink-secondary">{item.description}</p>
          ) : null}
          {item.action !== undefined ? (
            <button
              type="button"
              className="mt-1 inline-flex min-h-11 items-center rounded-control text-sm font-semibold text-primary underline hover:text-primary-hover"
              onClick={() => {
                item.action?.onClick();
                dismiss();
              }}
            >
              {item.action.label}
            </button>
          ) : null}
        </div>
        <button
          type="button"
          aria-label="Dismiss notification"
          className="-m-2 inline-flex size-11 shrink-0 items-center justify-center rounded-control text-ink-muted hover:bg-subtle hover:text-ink"
          onClick={dismiss}
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>
    </div>
  );
}

export function SnackbarProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<SnackbarItem[]>([]);
  const counterRef = useRef(0);
  const recentRef = useRef(new Map<string, number>());

  const dismiss = useCallback((id: string) => {
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((options: SnackbarOptions) => {
    const variant = options.variant ?? 'info';
    const duration =
      options.duration === undefined
        ? variant === 'error'
          ? ERROR_DURATION_MS
          : DEFAULT_DURATION_MS
        : options.duration;
    counterRef.current += 1;
    const id = `snackbar-${counterRef.current}`;

    setItems((current) =>
      [
        ...current,
        {
          id,
          title: options.title,
          ...(options.description === undefined ? {} : { description: options.description }),
          variant,
          ...(options.action === undefined ? {} : { action: options.action }),
          duration,
        },
      ].slice(-MAX_VISIBLE),
    );

    return id;
  }, []);

  useEffect(() => {
    function shouldSuppress(key: string, windowMs = DEDUPE_WINDOW_MS): boolean {
      const now = Date.now();
      const recent = recentRef.current;

      for (const [recentKey, timestamp] of recent) {
        if (now - timestamp > 60_000) {
          recent.delete(recentKey);
        }
      }

      const lastSeen = recent.get(key);

      if (lastSeen !== undefined && now - lastSeen < windowMs) {
        return true;
      }

      recent.set(key, now);
      return false;
    }

    function handleApiError(event: Event): void {
      const detail = (event as CustomEvent<ApiErrorEventDetail>).detail;

      if (detail === undefined) {
        return;
      }

      if (shouldSuppress(`${detail.code}:${detail.message}`)) {
        return;
      }

      notify({
        title: apiErrorTitle(detail),
        description: detail.message,
        variant: 'error',
      });
    }

    function handleSessionExpired(): void {
      if (shouldSuppress('session-expired', 10_000)) {
        return;
      }

      notify({
        title: 'Session expired',
        description: 'Sign in again to continue where you left off.',
        variant: 'error',
        action: {
          label: 'Sign in',
          onClick: () => {
            const path = `${window.location.pathname}${window.location.search}`;
            const next = path.startsWith('/auth') ? null : path;
            window.location.assign(
              next === null ? '/auth/login' : `/auth/login?next=${encodeURIComponent(next)}`,
            );
          },
        },
      });
    }

    window.addEventListener(API_ERROR_EVENT, handleApiError);
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);

    return () => {
      window.removeEventListener(API_ERROR_EVENT, handleApiError);
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    };
  }, [notify]);

  const success = useCallback(
    (title: string, description?: string) =>
      notify({
        title,
        variant: 'success',
        ...(description === undefined ? {} : { description }),
      }),
    [notify],
  );

  const error = useCallback(
    (title: string, description?: string) =>
      notify({
        title,
        variant: 'error',
        ...(description === undefined ? {} : { description }),
      }),
    [notify],
  );

  const warning = useCallback(
    (title: string, description?: string) =>
      notify({
        title,
        variant: 'warning',
        ...(description === undefined ? {} : { description }),
      }),
    [notify],
  );

  const info = useCallback(
    (title: string, description?: string) =>
      notify({
        title,
        variant: 'info',
        ...(description === undefined ? {} : { description }),
      }),
    [notify],
  );

  const value = useMemo(
    () => ({ notify, dismiss, success, error, warning, info }),
    [notify, dismiss, success, error, warning, info],
  );

  return (
    <SnackbarContext.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-50 flex flex-col items-center gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:inset-x-auto sm:bottom-auto sm:right-4 sm:top-4 sm:items-end sm:pb-4">
        {items.map((item) => (
          <SnackbarCard key={item.id} item={item} onDismiss={dismiss} />
        ))}
      </div>
    </SnackbarContext.Provider>
  );
}

export function useSnackbar(): SnackbarContextValue {
  const context = useContext(SnackbarContext);

  if (context === null) {
    throw new Error('useSnackbar must be used inside SnackbarProvider.');
  }

  return context;
}
