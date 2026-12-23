import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { useEffect, useState } from 'react';
import { Image, Linking, Platform, StyleSheet, View } from 'react-native';
import { useApp } from '../data/AppData';
import { RuleError } from '../domain/ledger';
import type { Attachment, AttachmentKind } from '../domain/types';
import { useSubmit } from '../lib/useSubmit';
import { useStyles } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Button } from './Button';
import { Section } from './Card';
import { Icon } from './Icon';
import { Choice } from './Inputs';
import { Pressable } from './Pressable';
import { Sheet } from './Sheet';
import { Text } from './Text';

const LABELS: Record<AttachmentKind, string> = {
  customer_photo: 'Customer photo',
  nic: 'NIC or passport',
  driving_licence: 'Driving licence',
  agreement: 'Agreement',
  handover_photo: 'Handover photo',
  return_photo: 'Return photo',
  receipt: 'Receipt or bill',
  insurance: 'Insurance',
  revenue_licence: 'Revenue licence',
  purchase: 'Purchase document',
  finance: 'Finance document',
  bike_photo: 'Bike photo',
  registration: 'Registration (CR)',
  odometer: 'Mileage photo',
  engine_number: 'Engine number',
  chassis_number: 'Chassis number',
  service: 'Service record',
  other: 'Other',
};

const QUALITY = 0.6;
type Source = 'camera' | 'library' | 'pdf';

export interface Picked {
  uri: string;
  mime: string;
  name: string;
}

/** Asks for a photo or PDF. `crop` offers cropping where the phone allows any shape (Android). */
export async function pick(source: Source, { crop = false } = {}): Promise<Picked | undefined> {
  if (source === 'pdf') {
    const result = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    const asset = result.assets?.[0];
    return asset && { uri: asset.uri, mime: 'application/pdf', name: asset.name };
  }
  if (source === 'camera') {
    const { granted } = await ImagePicker.requestCameraPermissionsAsync();
    if (!granted) throw new RuleError('Allow camera access in your phone’s settings to take photos.');
  }
  const open = source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  const asset = (
    await open({
      mediaTypes: 'images',
      quality: QUALITY,
      allowsEditing: crop && Platform.OS === 'android',
    })
  ).assets?.[0];
  return (
    asset && {
      uri: asset.uri,
      mime: asset.mimeType ?? 'image/jpeg',
      name: asset.fileName ?? 'Photo',
    }
  );
}

interface Props {
  ownerType: Attachment['ownerType'];
  ownerId: string;
  /** Document types offered, most likely first. */
  kinds: AttachmentKind[];
  title?: string;
}

/** Photos and PDFs linked to one record. */
export function Attachments({ ownerType, ownerId, kinds, title = 'Documents' }: Props) {
  const styles = useStyles(makeStyles);
  const { state, attach, openUri, detach } = useApp();
  const { submit, busy, error } = useSubmit();
  const [kind, setKind] = useState(kinds[0]);
  const [viewing, setViewing] = useState<Attachment>();
  const files = Object.values(state.attachments).filter((a) => a.ownerId === ownerId && !a.deleted && !a.side);

  const add = (source: Source) =>
    submit(async () => {
      const picked = await pick(source);
      if (picked)
        await attach(
          {
            ownerType,
            ownerId,
            kind,
            fileName: picked.name,
            mime: picked.mime,
          },
          picked.uri,
        );
    });

  const open = async (file: Attachment) => {
    const uri = await openUri(file);
    if (Platform.OS === 'web' || uri.startsWith('http')) await Linking.openURL(uri);
    else await Sharing.shareAsync(uri, { mimeType: file.mime });
  };

  return (
    <Section title={title}>
      {files.length > 0 && (
        <View style={styles.files}>
          {files.map((file) => (
            <Pressable
              key={file.id}
              label={`${LABELS[file.kind]}, ${file.fileName}`}
              onPress={() => setViewing(file)}
              style={styles.file}>
              <Thumbnail file={file} />
              <Text variant="caption" color="textMuted" numberOfLines={2} style={styles.caption}>
                {LABELS[file.kind]}
              </Text>
            </Pressable>
          ))}
        </View>
      )}
      {kinds.length > 1 && (
        <Choice
          label="Add a document"
          options={kinds.map((id) => ({ id, label: LABELS[id] }))}
          value={kind}
          onChange={setKind}
        />
      )}
      <View style={styles.buttons}>
        {(
          [
            ['camera', 'Camera'],
            ['library', 'Photos'],
            ['pdf', 'PDF'],
          ] as const
        ).map(([source, label]) => (
          <Button
            key={source}
            label={label}
            variant="secondary"
            disabled={busy}
            onPress={() => add(source)}
            style={styles.button}
          />
        ))}
      </View>
      {error && <Text color="danger">{error}</Text>}

      {viewing && (
        <Sheet
          visible
          title={LABELS[viewing.kind]}
          message={viewing.fileName}
          confirmLabel="Delete document"
          danger
          onConfirm={async () => {
            await detach(viewing);
            setViewing(undefined);
          }}
          onClose={() => setViewing(undefined)}>
          <Button label="Open or share" icon="open-in-new" onPress={() => submit(() => open(viewing))} />
          {error && <Text color="danger">{error}</Text>}
        </Sheet>
      )}
    </Section>
  );
}

function Thumbnail({ file }: { file: Attachment }) {
  const styles = useStyles(makeStyles);
  const { openUri } = useApp();
  const [uri, setUri] = useState<string>();
  const isImage = file.mime.startsWith('image/');
  useEffect(() => {
    if (!isImage || uri) return;
    // A new photo's file can be stored a moment after its record appears, so try once more.
    const retry = setTimeout(() => openUri(file).then(setUri, () => {}), 1000);
    openUri(file).then(
      (found) => {
        clearTimeout(retry);
        setUri(found);
      },
      () => {},
    );
    return () => clearTimeout(retry);
  }, [file, isImage, openUri, uri]);

  if (uri) return <Image source={{ uri }} style={styles.thumbnail} />;
  return (
    <View style={[styles.thumbnail, styles.placeholder]}>
      <Icon name={isImage ? 'image-outline' : 'file-pdf-box'} size="iconXl" color="accentText" />
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    files: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
    file: { width: sizes.thumbnail, gap: spacing.xs },
    thumbnail: {
      width: sizes.thumbnail,
      height: sizes.thumbnail,
      borderRadius: radius.sm,
      backgroundColor: colors.surfaceRaised,
    },
    placeholder: { alignItems: 'center', justifyContent: 'center' },
    caption: { textAlign: 'center' },
    buttons: { flexDirection: 'row', gap: spacing.sm },
    button: { flex: 1, paddingHorizontal: spacing.sm },
  });
