import type { KeyboardEvent } from 'react';

export function handleTabListKeyDown<T extends string>(
  event: KeyboardEvent<HTMLElement>,
  keys: readonly T[],
  current: T,
  onSelect: (key: T) => void,
): void {
  const index = keys.indexOf(current);

  if (index === -1) {
    return;
  }

  let next = index;

  if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
    next = (index + 1) % keys.length;
  } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
    next = (index - 1 + keys.length) % keys.length;
  } else if (event.key === 'Home') {
    next = 0;
  } else if (event.key === 'End') {
    next = keys.length - 1;
  } else {
    return;
  }

  const nextKey = keys[next];

  if (nextKey === undefined) {
    return;
  }

  event.preventDefault();
  onSelect(nextKey);
  event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]').item(next)?.focus();
}
