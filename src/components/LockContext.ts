import { createContext } from 'react';

/** True while the app is locked. Sheets hide, because they draw above everything else. */
export const LockContext = createContext(false);
