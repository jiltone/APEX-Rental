import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { Button } from '../components/Button';
import { Card, Row, Section } from '../components/Card';
import { Screen } from '../components/Screen';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { cloudConfigured } from '../data/firebase';
import type { State } from '../domain/types';
import { dateOf, plural } from '../lib/dates';
import { useSubmit } from '../lib/useSubmit';
import type { ScreenProps } from '../navigation/types';
import { backupJson, readBackup } from '../output/backup';
import { readText, shareFile } from '../output/share';

/** Picks a backup file, shows what is in it, and restores it after confirmation. */
export function RestoreButton({ label }: { label: string }) {
  const { restore, state } = useApp();
  const { submit, busy, error } = useSubmit();
  const [found, setFound] = useState<State>();
  const hasData = Object.keys(state.entries).length + Object.keys(state.bikes).length > 0;
  const count = (name: 'bikes' | 'bookings' | 'entries') => Object.keys(found?.[name] ?? {}).length;

  const choose = async () => {
    const result = await DocumentPicker.getDocumentAsync({ type: ['application/json', '*/*'], copyToCacheDirectory: true });
    const asset = result.assets?.[0];
    if (asset) setFound(readBackup(await readText(asset)));
  };

  return (
    <>
      <Button label={label} icon="backup-restore" variant="secondary" disabled={busy} onPress={() => submit(choose)} />
      {error && <Text color="danger">{error}</Text>}
      <Sheet
        visible={!!found}
        title="Restore this backup?"
        message={`It has ${plural(count('bikes'), 'bike')}, ${plural(count('bookings'), 'booking')} and ${count('entries')} transactions.${
          hasData ? ' Everything now on this phone will be replaced.' : ''
        }`}
        confirmLabel="Restore"
        danger={hasData}
        onConfirm={async () => {
          await restore(found!);
          setFound(undefined);
        }}
        onClose={() => setFound(undefined)}
      />
    </>
  );
}

export function BackupScreen(_: ScreenProps<'Backup'>) {
  const { state, user, online, leave } = useApp();
  const { submit, busy, error } = useSubmit();
  const [leaving, setLeaving] = useState(false);
  const waiting = Object.values(state.attachments).filter((a) => !a.uploaded && !a.deleted).length;

  const save = () => {
    const now = new Date();
    return shareFile(`APEX-Rental-backup-${dateOf(now)}.json`, 'application/json', backupJson(state, now));
  };

  return (
    <Screen>
      <Section title="Cloud">
        <Card>
          {user ? (
            <>
              <Row label="Signed in as" value={user.email} />
              <Row
                label="Status"
                value={online ? 'Saved to the cloud' : 'No connection'}
                color={online ? 'success' : 'warning'}
              />
              {waiting > 0 && <Row label="Documents still to upload" value={String(waiting)} color="warning" />}
            </>
          ) : (
            <Text color="textMuted">
              Cloud backup is not set up. Your data is only on this phone. If the phone is lost, only a backup file can
              bring it back.
            </Text>
          )}
        </Card>
      </Section>

      <Section title="Backup file">
        <Text color="textMuted">
          A backup file holds every record, including customer details. Keep it somewhere private. Photos and PDFs are not
          in it.
        </Text>
        <Button label="Save a backup file" icon="download" disabled={busy} onPress={() => submit(save)} />
        {cloudConfigured ? (
          <Text variant="caption" color="textMuted">
            To restore a backup, sign in with a new, empty account. Records already in the cloud cannot be overwritten.
          </Text>
        ) : (
          <RestoreButton label="Restore a backup file" />
        )}
        {error && <Text color="danger">{error}</Text>}
      </Section>

      {user && <Button label="Sign out" variant="danger" onPress={() => setLeaving(true)} />}
      <Sheet
        visible={leaving}
        title="Sign out?"
        message={
          waiting > 0
            ? `${plural(waiting, 'document')} on this phone has not been uploaded and will be lost. Connect to the internet and wait for the upload first.`
            : 'The copy on this phone is removed. Your data stays in the cloud.'
        }
        confirmLabel="Sign out"
        danger
        onConfirm={leave}
        onClose={() => setLeaving(false)}
      />
    </Screen>
  );
}
