import { useEffect, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useApp } from '../data/AppData';
import type { Attachment, AttachmentKind, IdSide } from '../domain/types';
import { useSubmit } from '../lib/useSubmit';
import { useStyles } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { pick, type Picked } from './Attachments';
import { Button } from './Button';
import { Section } from './Card';
import { Icon } from './Icon';
import { Pressable } from './Pressable';
import { Sheet } from './Sheet';
import { Text } from './Text';

export interface ProofSlot {
  kind: AttachmentKind;
  side: IdSide;
  /** Full name, used as the sheet title, file name and screen reader label. */
  label: string;
  /** Short name under the photo. */
  caption: string;
  need?: 'required' | 'optional';
}

export interface ProofGroup {
  title?: string;
  slots: ProofSlot[];
}

export type SlotKey = `${AttachmentKind}:${IdSide}`;
/** Photos chosen but not saved yet. `null` means remove the saved photo. */
export type ProofChanges = Partial<Record<SlotKey, Picked | null>>;
type Owner = Attachment['ownerType'];

const keyOf = (slot: ProofSlot): SlotKey => `${slot.kind}:${slot.side}`;

function savedPhoto(attachments: Record<string, Attachment>, ownerId: string | undefined, key: SlotKey) {
  if (!ownerId) return undefined;
  const [kind, side] = key.split(':');
  return Object.values(attachments).find(
    (a) => a.ownerId === ownerId && a.kind === kind && a.side === side && !a.deleted,
  );
}

/** Saves chosen photos to a record, replacing any photo already in the same slot. */
export function useSaveProofPhotos(ownerType: Owner, groups: ProofGroup[]) {
  const { state, attach, detach } = useApp();
  return async (ownerId: string, changes: ProofChanges) => {
    for (const slot of groups.flatMap((g) => g.slots)) {
      const key = keyOf(slot);
      if (!(key in changes)) continue;
      const photo = changes[key];
      const old = savedPhoto(state.attachments, ownerId, key);
      if (old) await detach(old);
      if (!photo) continue;
      await attach(
        { ownerType, ownerId, kind: slot.kind, side: slot.side, fileName: `${slot.label}.jpg`, mime: photo.mime },
        photo.uri,
      );
    }
  };
}

interface Props {
  title: string;
  groups: ProofGroup[];
  ownerId?: string;
  changes: ProofChanges;
  onChange: (key: SlotKey, photo: Picked | null) => void | Promise<void>;
  note?: string;
}

/** Named photo slots, such as both sides of a licence or a bike's insurance certificate. */
export function ProofPhotos({ title, groups, ownerId, changes, onChange, note }: Props) {
  const styles = useStyles(makeStyles);
  const { state } = useApp();
  const { submit, busy, error } = useSubmit();
  const [viewing, setViewing] = useState<ProofSlot>();
  // Shows a new photo straight away: its record can appear a moment before its file is stored.
  const [recent, setRecent] = useState<ProofChanges>({});
  const change = async (key: SlotKey, photo: Picked | null) => {
    setRecent((all) => ({ ...all, [key]: photo }));
    try {
      await onChange(key, photo);
    } catch (failure) {
      setRecent(({ [key]: _, ...rest }) => rest);
      throw failure;
    }
  };

  const photoOf = (slot: ProofSlot) => {
    const key = keyOf(slot);
    if (key in changes) return changes[key] ?? undefined;
    if (key in recent) return recent[key] ?? undefined;
    return savedPhoto(state.attachments, ownerId, key);
  };
  const take = (slot: ProofSlot, source: 'camera' | 'library') =>
    submit(async () => {
      const picked = await pick(source, { crop: true });
      if (picked) {
        await change(keyOf(slot), picked);
        setViewing(undefined);
      }
    });
  const viewed = viewing && photoOf(viewing);

  return (
    <Section title={title}>
      {groups.map((group, index) => (
        <View key={group.title ?? index} style={styles.group}>
          {group.title && <Text variant="bodyStrong">{group.title}</Text>}
          <View style={styles.grid}>
            {group.slots.map((slot) => {
              const photo = photoOf(slot);
              return (
                <View key={keyOf(slot)} style={styles.slot}>
                  {photo ? (
                    <Pressable label={`View ${slot.label}`} onPress={() => setViewing(slot)} style={styles.card}>
                      <Photo photo={photo} />
                    </Pressable>
                  ) : (
                    <View style={[styles.card, styles.empty]}>
                      <Pressable
                        label={`Take photo of ${slot.label}`}
                        disabled={busy}
                        onPress={() => take(slot, 'camera')}
                        style={styles.action}>
                        <Icon name="camera-outline" size="iconLg" color="accentText" />
                      </Pressable>
                      <Pressable
                        label={`Choose photo of ${slot.label}`}
                        disabled={busy}
                        onPress={() => take(slot, 'library')}
                        style={styles.action}>
                        <Icon name="image-outline" size="iconLg" color="accentText" />
                      </Pressable>
                    </View>
                  )}
                  <Text
                    variant="caption"
                    color={photo ? 'success' : slot.need === 'required' ? 'warning' : 'textMuted'}
                    style={styles.caption}>
                    {photo ? `${slot.caption} added` : slot.need ? `${slot.caption}, ${slot.need}` : slot.caption}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      ))}
      {note && (
        <Text variant="caption" color="textMuted">
          {note}
        </Text>
      )}
      {error && <Text color="danger">{error}</Text>}

      {viewing && (
        <Sheet
          visible
          title={viewing.label}
          confirmLabel="Remove photo"
          danger
          onConfirm={async () => {
            await change(keyOf(viewing), null);
            setViewing(undefined);
          }}
          onClose={() => setViewing(undefined)}>
          <View style={styles.large}>{viewed && <Photo photo={viewed} large />}</View>
          <View style={styles.buttons}>
            <Button
              label="Retake"
              icon="camera-outline"
              variant="secondary"
              disabled={busy}
              onPress={() => take(viewing, 'camera')}
              style={styles.button}
            />
            <Button
              label="Choose"
              icon="image-outline"
              variant="secondary"
              disabled={busy}
              onPress={() => take(viewing, 'library')}
              style={styles.button}
            />
          </View>
        </Sheet>
      )}
    </Section>
  );
}

function Photo({ photo, large }: { photo: Picked | Attachment; large?: boolean }) {
  const styles = useStyles(makeStyles);
  const { openUri } = useApp();
  const saved = 'kind' in photo ? photo : undefined;
  const [uri, setUri] = useState(saved ? undefined : (photo as Picked).uri);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!saved) {
      setUri((photo as Picked).uri);
      return;
    }
    // A new photo's file can be stored a moment after its record appears, so try once more before giving up.
    let retry: ReturnType<typeof setTimeout> | undefined;
    openUri(saved).then(setUri, () => {
      retry = setTimeout(() => openUri(saved).then(setUri, () => setFailed(true)), 1000);
    });
    return () => clearTimeout(retry);
  }, [photo, saved, openUri]);

  if (uri) return <Image source={{ uri }} resizeMode={large ? 'contain' : 'cover'} style={StyleSheet.absoluteFill} />;
  return (
    <View style={[StyleSheet.absoluteFill, styles.empty]}>
      <Icon name={failed ? 'cloud-off-outline' : 'image-outline'} size="iconXl" color="textFaint" />
      {failed && (
        <Text variant="caption" color="textMuted">
          On another phone
        </Text>
      )}
    </View>
  );
}

/** ID cards are 85.6 by 54 mm; the same shape suits documents and bike photos in a small tile. */
const CARD_RATIO = 85.6 / 54;

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    group: { gap: spacing.sm },
    grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.md },
    // Two equal tiles a row, the same width when a row has only one.
    slot: { width: '48%', gap: spacing.xs },
    card: {
      aspectRatio: CARD_RATIO,
      borderRadius: radius.sm,
      overflow: 'hidden',
      backgroundColor: colors.surfaceRaised,
    },
    empty: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.sm,
      borderWidth: sizes.hairline,
      borderStyle: 'dashed',
      borderColor: colors.borderStrong,
    },
    action: {
      width: sizes.touch,
      height: sizes.touch,
      borderRadius: radius.sm,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accentSoft,
    },
    caption: { textAlign: 'center' },
    large: {
      aspectRatio: CARD_RATIO,
      borderRadius: radius.sm,
      overflow: 'hidden',
      backgroundColor: colors.surfaceRaised,
    },
    buttons: { flexDirection: 'row', gap: spacing.sm },
    button: { flex: 1, paddingHorizontal: spacing.sm },
  });
