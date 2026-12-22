export function revealFirstError(root: ParentNode | null): void {
  window.setTimeout(() => {
    const errorMessage = root?.querySelector<HTMLElement>('[id$="-error"]');
    const invalid = root?.querySelector<HTMLElement>('[aria-invalid="true"]:not([disabled])');

    if (errorMessage !== null && errorMessage !== undefined) {
      errorMessage.scrollIntoView({ behavior: 'smooth', block: 'center' });
      invalid?.focus({ preventScroll: true });
      return;
    }

    if (invalid !== null && invalid !== undefined) {
      invalid.scrollIntoView({ behavior: 'smooth', block: 'center' });
      invalid.focus({ preventScroll: true });
      return;
    }

    root?.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView({
      behavior: 'smooth',
      block: 'center',
    });
  }, 0);
}
