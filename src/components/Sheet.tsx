import { useContext, type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable as Backdrop, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSubmit } from '../lib/useSubmit';
import { useStyles } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Button } from './Button';
import { LockContext } from './LockContext';
import { Text } from './Text';

interface Props {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  danger?: boolean;
  confirmDisabled?: boolean;
  /** Rejections are shown in the sheet, which stays open. */
  onConfirm: () => Promise<void>;
  onClose: () => void;
  children?: ReactNode;
}

/** Bottom sheet for a decision: details on top, then confirm and cancel. */
export function Sheet(props: Props) {
  const styles = useStyles(makeStyles);
  const { visible, title, message, confirmLabel, danger, confirmDisabled, onConfirm, onClose, children } = props;
  const insets = useSafeAreaInsets();
  const locked = useContext(LockContext);
  const { submit, busy, error, clearError } = useSubmit();

  const close = () => {
    if (busy) return;
    clearError();
    onClose();
  };

  return (
    <Modal
      visible={visible && !locked}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={close}>
      <KeyboardAvoidingView behavior="padding" style={styles.root}>
        <Backdrop style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom }]} accessibilityViewIsModal>
          <View style={styles.handle} />
          <ScrollView
            bounces={false}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
            style={styles.scroll}>
            <Text variant="title">{title}</Text>
            {message && <Text color="textMuted">{message}</Text>}
            {children}
            {error && (
              <Text color="danger" accessibilityLiveRegion="assertive">
                {error}
              </Text>
            )}
            <View style={styles.actions}>
              <Button
                label={confirmLabel}
                variant={danger ? 'danger' : 'primary'}
                disabled={busy || confirmDisabled}
                onPress={() => submit(onConfirm)}
              />
              <Button label="Cancel" variant="secondary" disabled={busy} onPress={close} />
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: colors.scrim },
    sheet: {
      width: '100%',
      maxWidth: sizes.sheetMaxWidth,
      maxHeight: '90%',
      backgroundColor: colors.surface,
      borderTopLeftRadius: radius.lg * 2,
      borderTopRightRadius: radius.lg * 2,
    },
    handle: {
      alignSelf: 'center',
      width: sizes.sheetHandle,
      height: 5,
      borderRadius: radius.pill,
      backgroundColor: colors.borderStrong,
      marginTop: spacing.sm,
    },
    scroll: { flexGrow: 0 },
    content: { padding: spacing.xl, gap: spacing.md },
    actions: { gap: spacing.md, marginTop: spacing.sm },
  });
