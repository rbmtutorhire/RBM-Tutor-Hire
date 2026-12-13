'use client';

import { useRouter } from 'next/navigation';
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

import { ConfirmDialog } from '@/components/ui/confirm-dialog';

type SaveExitHandler = () => Promise<void>;

interface SaveExitControls {
  hasHandler: boolean;
  saveExit: () => Promise<void>;
  saving: boolean;
}

interface NavigationGuardControls {
  dirty: boolean;
  guardNavigation: (action: () => void) => void;
  navigate: (href: string, options?: { force?: boolean }) => void;
}

const RegisterContext = createContext<((handler: SaveExitHandler | null) => void) | null>(null);
const ControlsContext = createContext<SaveExitControls | null>(null);
const DirtyRegisterContext = createContext<((dirty: boolean) => void) | null>(null);
const NavigationGuardContext = createContext<NavigationGuardControls | null>(null);

export function OnboardingSaveExitProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const handlerRef = useRef<SaveExitHandler | null>(null);
  const [hasHandler, setHasHandler] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const dirtyRef = useRef(dirty);
  const ignorePopRef = useRef(false);
  const guardPushedRef = useRef(false);
  const guardUrlRef = useRef('');
  dirtyRef.current = dirty;

  const register = useCallback((handler: SaveExitHandler | null) => {
    handlerRef.current = handler;
    setHasHandler(handler !== null);
  }, []);

  const saveExit = useCallback(async () => {
    const handler = handlerRef.current;

    if (handler === null) {
      return;
    }

    setSaving(true);

    try {
      await handler();
    } finally {
      setSaving(false);
    }
  }, []);

  const guardNavigation = useCallback(
    (action: () => void) => {
      if (!dirty) {
        action();
        return;
      }

      setPendingAction(() => action);
    },
    [dirty],
  );

  const performNavigate = useCallback(
    (href: string) => {
      if (guardPushedRef.current) {
        guardPushedRef.current = false;
        router.replace(href);
        return;
      }

      router.push(href);
    },
    [router],
  );

  const navigate = useCallback(
    (href: string, options?: { force?: boolean }) => {
      if (dirty && options?.force !== true) {
        setPendingAction(() => () => performNavigate(href));
        return;
      }

      performNavigate(href);
    },
    [dirty, performNavigate],
  );

  useEffect(() => {
    if (!dirty) {
      return;
    }

    function handleClick(event: MouseEvent): void {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }

      const target = event.target;

      if (!(target instanceof Element)) {
        return;
      }

      const anchor = target.closest('a[href]');

      if (!(anchor instanceof HTMLAnchorElement)) {
        return;
      }

      if (anchor.target !== '' && anchor.target !== '_self') {
        return;
      }

      if (anchor.hasAttribute('download')) {
        return;
      }

      const href = anchor.getAttribute('href');

      if (
        href === null ||
        href.startsWith('#') ||
        href.startsWith('mailto:') ||
        href.startsWith('tel:')
      ) {
        return;
      }

      const url = new URL(anchor.href, window.location.href);

      if (url.origin !== window.location.origin) {
        return;
      }

      if (url.pathname === window.location.pathname && url.search === window.location.search) {
        return;
      }

      event.preventDefault();
      setPendingAction(() => () => performNavigate(`${url.pathname}${url.search}${url.hash}`));
    }

    document.addEventListener('click', handleClick, true);

    return () => {
      document.removeEventListener('click', handleClick, true);
    };
  }, [dirty, performNavigate]);

  useEffect(() => {
    if (!dirty || guardPushedRef.current) {
      return;
    }

    guardUrlRef.current = window.location.href;
    window.history.pushState(
      { ...window.history.state, onboardingGuard: true },
      '',
      window.location.href,
    );
    guardPushedRef.current = true;
  }, [dirty]);

  useEffect(() => {
    if (!dirty) {
      return;
    }

    function handlePopState(): void {
      if (!dirtyRef.current) {
        return;
      }

      if (ignorePopRef.current) {
        ignorePopRef.current = false;
        return;
      }

      window.history.pushState(
        { ...window.history.state, onboardingGuard: true },
        '',
        guardUrlRef.current,
      );
      guardPushedRef.current = true;
      setPendingAction(() => () => {
        guardPushedRef.current = false;
        ignorePopRef.current = true;

        if (window.history.length > 2) {
          window.history.go(-2);
        } else {
          router.replace('/school');
        }
      });
    }

    window.addEventListener('popstate', handlePopState);

    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [dirty, router]);

  useEffect(() => {
    if (dirty || !guardPushedRef.current) {
      return;
    }

    function handleCleanPopState(): void {
      if (!guardPushedRef.current) {
        return;
      }

      const skipGuardEntry = window.location.href === guardUrlRef.current;
      guardPushedRef.current = false;

      if (skipGuardEntry) {
        window.history.back();
      }
    }

    window.addEventListener('popstate', handleCleanPopState);

    return () => {
      window.removeEventListener('popstate', handleCleanPopState);
    };
  }, [dirty]);

  useEffect(() => {
    if (!dirty) {
      return;
    }

    function handleBeforeUnload(event: BeforeUnloadEvent): void {
      event.preventDefault();
      event.returnValue = '';
    }

    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [dirty]);

  const controls = useMemo(
    () => ({ hasHandler, saveExit, saving }),
    [hasHandler, saveExit, saving],
  );
  const navigationControls = useMemo(
    () => ({ dirty, guardNavigation, navigate }),
    [dirty, guardNavigation, navigate],
  );

  return (
    <RegisterContext.Provider value={register}>
      <DirtyRegisterContext.Provider value={setDirty}>
        <NavigationGuardContext.Provider value={navigationControls}>
          <ControlsContext.Provider value={controls}>{children}</ControlsContext.Provider>
          <ConfirmDialog
            open={pendingAction !== null}
            title="Discard unsaved changes?"
            description="This step has changes that are not saved. Leaving now will discard them."
            confirmLabel="Discard and leave"
            cancelLabel="Keep editing"
            tone="danger"
            onConfirm={() => {
              const action = pendingAction;
              setPendingAction(null);
              action?.();
            }}
            onCancel={() => setPendingAction(null)}
          />
        </NavigationGuardContext.Provider>
      </DirtyRegisterContext.Provider>
    </RegisterContext.Provider>
  );
}

export function useOnboardingSaveExit(handler: SaveExitHandler) {
  const register = useContext(RegisterContext);
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    if (register === null) {
      return;
    }

    register(() => handlerRef.current());

    return () => {
      register(null);
    };
  }, [register]);
}

export function useOnboardingDirty(dirty: boolean) {
  const register = useContext(DirtyRegisterContext);

  useEffect(() => {
    if (register === null) {
      return;
    }

    register(dirty);

    return () => {
      register(false);
    };
  }, [dirty, register]);
}

export function useOnboardingNavigationGuard(): NavigationGuardControls {
  const controls = useContext(NavigationGuardContext);

  return (
    controls ?? {
      dirty: false,
      guardNavigation: (action) => action(),
      navigate: (href) => window.location.assign(href),
    }
  );
}

export function useOnboardingSaveExitControls(): SaveExitControls {
  const controls = useContext(ControlsContext);

  if (controls === null) {
    throw new Error('Onboarding save-and-exit controls require the onboarding shell.');
  }

  return controls;
}
