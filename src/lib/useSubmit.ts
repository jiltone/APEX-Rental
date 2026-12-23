import { useRef, useState } from 'react';
import { RuleError } from '../domain/ledger';
import { haptics } from './haptics';

export const messageFor = (error: unknown) =>
  error instanceof RuleError ? error.message : 'Something went wrong and this was not completed. Please try again.';

/** Runs an action once at a time, with haptics and a message when it fails. */
export function useSubmit() {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const submit = async (action: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await action();
      haptics.success();
    } catch (e) {
      haptics.error();
      setError(messageFor(e));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return { submit, busy, error, clearError: () => setError(undefined) };
}
