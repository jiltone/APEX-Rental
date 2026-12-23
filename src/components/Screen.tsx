import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { HeaderHeightContext } from '@react-navigation/elements';
import { useContext, type ReactNode } from 'react';
import { FlatList, KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStyles } from '../theme/ThemeContext';
import { sizes, spacing, type Theme } from '../theme/tokens';
import { Appear } from './Appear';
import { IconButton } from './Button';
import { groupRows } from './ListRow';
import { Text } from './Text';

/** Scrolling body for screens that sit under a navigation header. */
export function Screen({ children, scrollEnabled }: { children: ReactNode; scrollEnabled?: boolean }) {
  const styles = useStyles(makeStyles);
  const tabBar = useContext(BottomTabBarHeightContext) ?? 0;
  const header = useContext(HeaderHeightContext) ?? 0;
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={header} style={styles.root}>
      <ScrollView
        scrollEnabled={scrollEnabled}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.content, styles.gap, { paddingBottom: tabBar + spacing.xxl }]}>
        {groupRows(children)}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Scrolling body for screens shown outside the tabs, such as sign-in. */
export function PlainScreen({ children }: { children: ReactNode }) {
  const styles = useStyles(makeStyles);
  const { top } = useSafeAreaInsets();
  return (
    <View style={[styles.root, { paddingTop: top }]}>
      <Screen>{children}</Screen>
    </View>
  );
}

/** Scrolling body for a tab's first screen, which has no navigation header. */
export function TabScreen({ children, ...title }: TitleProps & { children: ReactNode }) {
  return (
    <PlainScreen>
      <ScreenTitle {...title} />
      {children}
    </PlainScreen>
  );
}

interface TitleProps {
  title: string;
  subtitle: string;
  action?: { label: string; onPress: () => void };
}

/** Large heading used at the top of each tab. */
export function ScreenTitle({ title, subtitle, action }: TitleProps) {
  const styles = useStyles(makeStyles);
  return (
    <View style={styles.title}>
      <View style={styles.titleText}>
        <Text variant="display" accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
          {title}
        </Text>
        <Text color="textMuted">{subtitle}</Text>
      </View>
      {action && <IconButton icon="plus" {...action} />}
    </View>
  );
}

interface ListProps<T> extends Partial<TitleProps> {
  /** Omit on screens that already have a navigation header. */
  title?: string;
  items: T[];
  renderItem: (item: T) => ReactNode;
  empty: ReactNode;
  /** Filters shown between the title and the list. */
  controls?: ReactNode;
}

/** List with an optional large title, filters and an empty state. */
export function ListScreen<T extends { id: string }>({
  items,
  renderItem,
  empty,
  controls,
  title,
  subtitle = '',
  action,
}: ListProps<T>) {
  const styles = useStyles(makeStyles);
  const tabBar = useContext(BottomTabBarHeightContext) ?? 0;
  const insets = useSafeAreaInsets();

  return (
    <FlatList
      style={styles.root}
      data={items}
      keyExtractor={(item) => item.id}
      renderItem={({ item, index }) => <Appear index={index}>{renderItem(item)}</Appear>}
      ItemSeparatorComponent={Separator}
      ListHeaderComponent={
        <View style={title || controls ? styles.top : undefined}>
          {title && <ScreenTitle title={title} subtitle={subtitle} action={action} />}
          {controls}
        </View>
      }
      keyboardShouldPersistTaps="handled"
      ListEmptyComponent={<>{empty}</>}
      contentContainerStyle={[
        styles.content,
        { paddingTop: title ? insets.top + spacing.lg : spacing.xl, paddingBottom: tabBar + spacing.xxl },
      ]}
    />
  );
}

function Separator() {
  const styles = useStyles(makeStyles);
  return <View style={styles.separator} />;
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: colors.bg },
    content: {
      width: '100%',
      maxWidth: sizes.contentMaxWidth,
      alignSelf: 'center',
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.xl,
    },
    gap: { gap: spacing.xl },
    title: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
    titleText: { flex: 1 },
    top: { gap: spacing.lg, marginBottom: spacing.xl },
    separator: { height: spacing.md },
  });
