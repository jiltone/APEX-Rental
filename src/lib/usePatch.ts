import { useState } from 'react';

/** Form state as one object, changed a few fields at a time. */
export function usePatch<T extends object>(initial: T | (() => T)): [T, (patch: Partial<T>) => void] {
  const [value, setValue] = useState(initial);
  return [value, (patch) => setValue((v) => ({ ...v, ...patch }))];
}
