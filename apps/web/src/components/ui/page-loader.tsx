import { Spinner } from '@/components/ui/spinner';

export function PageLoader({ label = 'Loading your account' }: { label?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-canvas">
      <Spinner className="size-6" />
      <p className="text-sm text-ink-secondary">{label}</p>
    </div>
  );
}
