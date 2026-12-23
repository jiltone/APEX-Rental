import * as LocalAuthentication from 'expo-local-authentication';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { EmptyState } from '../components/EmptyState';
import { Field } from '../components/Field';
import { LockContext } from '../components/LockContext';
import { Logo } from '../components/Logo';
import { PlainScreen } from '../components/Screen';
import { ListSkeleton } from '../components/Skeleton';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { authMessage, sendPasswordReset, signIn } from '../data/firebase';
import { RuleError } from '../domain/ledger';
import type { State } from '../domain/types';
import { plural } from '../lib/dates';
import { useSubmit } from '../lib/useSubmit';
import { useStyles } from '../theme/ThemeContext';
import { type Theme } from '../theme/tokens';
import { RestoreButton } from './Backup';

/** Shows the app only when the owner is signed in, unlocked and their data is loaded. */
export function Gate({ children }: { children: ReactNode }) {
  const { session, status } = useApp();
  if (session === 'signedOut') return <SignIn />;
  if (session === 'active' && status === 'failed') return <LoadFailed />;
  if (session === 'active' && status === 'empty') return <Welcome />;
  if (session === 'active' && status === 'ready') return <Lock>{children}</Lock>;
  return (
    <PlainScreen>
      <Logo />
      <ListSkeleton />
    </PlainScreen>
  );
}

const friendly = async (action: Promise<unknown>) => {
  try {
    await action;
  } catch (e) {
    throw new RuleError(authMessage(e));
  }
};

function SignIn() {
  const { submit, busy, error } = useSubmit();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState('');

  const reset = async () => {
    if (!email.trim()) throw new RuleError('Enter your email address first.');
    await friendly(sendPasswordReset(email));
    setMessage('If that address has an account, a reset link is on its way. Check your inbox.');
  };

  return (
    <PlainScreen>
      <View>
        <Logo />
        <Text color="textMuted" style={{ textAlign: 'center' }}>
          Sign in with the owner account.
        </Text>
      </View>
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
      />
      {error && <Text color="danger">{error}</Text>}
      {message !== '' && <Text color="success">{message}</Text>}
      <Button
        label={busy ? 'Please wait' : 'Sign in'}
        disabled={busy || !email || !password}
        onPress={() => submit(() => friendly(signIn(email, password)))}
      />
      <Button label="Forgot password" variant="secondary" disabled={busy} onPress={() => submit(reset)} />
    </PlainScreen>
  );
}

function LoadFailed() {
  const { retry, leave, user } = useApp();
  const { submit, busy } = useSubmit();
  return (
    <PlainScreen>
      <EmptyState
        icon="cloud-alert"
        title="Your data could not be loaded"
        message="Nothing has been deleted. Check your internet connection and try again."
        action={{ label: busy ? 'Trying again' : 'Try again', onPress: () => submit(retry) }}
      />
      {user && <Button label="Sign out" variant="secondary" disabled={busy} onPress={() => submit(leave)} />}
    </PlainScreen>
  );
}

/** First sign-in to an account with no data. */
function Welcome() {
  const { begin, restore, readPhoneData, leave } = useApp();
  const { submit, busy, error } = useSubmit();
  const [phone, setPhone] = useState<State>();

  useEffect(() => {
    readPhoneData().then(setPhone, () => {});
    // Read once when this screen opens.
  }, []);

  return (
    <PlainScreen>
      <View>
        <Text variant="display">Welcome</Text>
        <Text color="textMuted">This account has no data yet. Choose how to start.</Text>
      </View>
      {phone && (
        <Button
          label="Upload this phone’s data"
          icon="cloud-upload-outline"
          disabled={busy}
          onPress={() => submit(() => restore(phone))}
        />
      )}
      {phone && (
        <Text variant="caption" color="textMuted">
          Found {plural(Object.keys(phone.bikes).length, 'bike')} and{' '}
          {plural(Object.keys(phone.bookings).length, 'booking')} saved on this phone before you signed in.
        </Text>
      )}
      <Button
        label="Start with empty books"
        icon="book-open-variant"
        variant={phone ? 'secondary' : 'primary'}
        disabled={busy}
        onPress={() => submit(begin)}
      />
      <RestoreButton label="Restore a backup file" />
      {error && <Text color="danger">{error}</Text>}
      <Button label="Sign out" variant="secondary" disabled={busy} onPress={() => submit(leave)} />
    </PlainScreen>
  );
}

const CHECK_EVERY = 10_000;

/** Whether the phone has a PIN, pattern, fingerprint or face set up. */
export async function phoneHasLock(): Promise<boolean> {
  try {
    return (await LocalAuthentication.getEnrolledLevelAsync()) !== LocalAuthentication.SecurityLevel.NONE;
  } catch {
    return false;
  }
}

/** Asks for the phone's fingerprint, face or PIN on opening and after a time without use. */
function Lock({ children }: { children: ReactNode }) {
  const styles = useStyles(makeStyles);
  const { state } = useApp();
  const limit = state.settings.main.lockMinutes * 60_000;
  const [locked, setLocked] = useState<boolean>();
  const lastUsed = useRef(Date.now());

  const unlock = async () => {
    const { success } = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock APEX Rental' });
    if (!success) return;
    lastUsed.current = Date.now();
    setLocked(false);
  };

  useEffect(() => {
    phoneHasLock().then((has) => {
      setLocked(has);
      if (has) unlock();
    });
    // Runs once, when the app opens.
  }, []);

  useEffect(() => {
    if (locked !== false) return;
    const check = async () => {
      if (Date.now() - lastUsed.current > limit && (await phoneHasLock())) setLocked(true);
    };
    const timer = setInterval(check, CHECK_EVERY);
    const subscription = AppState.addEventListener('change', (next) => next === 'active' && check());
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [locked, limit]);

  if (locked === undefined) return <View style={styles.root} />;
  return (
    <View style={styles.root} onTouchStart={() => (lastUsed.current = Date.now())}>
      {/* Kept mounted behind the lock, so a half-filled form is not lost. */}
      <LockContext.Provider value={locked}>
        <View
          style={[styles.root, locked && styles.hidden]}
          accessibilityElementsHidden={locked}
          importantForAccessibility={locked ? 'no-hide-descendants' : 'auto'}>
          {children}
        </View>
      </LockContext.Provider>
      {locked && (
        <View style={[StyleSheet.absoluteFill, styles.cover]}>
          <EmptyState
            icon="lock-outline"
            title="APEX Rental is locked"
            message="Use your fingerprint, face or phone PIN."
            action={{ label: 'Unlock', onPress: unlock }}
          />
        </View>
      )}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    hidden: { opacity: 0 },
    cover: { justifyContent: 'center', backgroundColor: colors.bg },
  });
