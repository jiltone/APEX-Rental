import { Children, createContext, Fragment, isValidElement, useContext, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import type { Status } from '../domain/insights';
import type { Entry } from '../domain/types';
import { formatDate } from '../lib/dates';
import { formatLKR } from '../lib/money';
import { useStyles } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Colors, type Theme } from '../theme/tokens';
import { Badge } from './Badge';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

interface Props {
  icon?: IconName;
  title: string;
  subtitle?: string;
  value?: string;
  valueColor?: keyof Colors;
  badge?: Status;
  onPress?: () => void;
}

/** Compact row for menus and long lists. */
export function ListRow({ icon, title, subtitle, value, valueColor = 'text', badge, onPress }: Props) {
  const styles = useStyles(makeStyles);
  const grouped = useContext(Grouped);
  const rowStyle = grouped ? [styles.row, styles.inGroup] : styles.row;
  const content = (
    <>
      {icon && (
        <View style={styles.icon}>
          <Icon name={icon} size="iconMd" color="onAccent" />
        </View>
      )}
      <View style={styles.text}>
        <Text variant="bodyStrong" numberOfLines={2}>
          {title}
        </Text>
        {!!subtitle && (
          <Text variant="caption" color="textMuted" numberOfLines={2}>
            {subtitle}
          </Text>
        )}
        {badge && (
          <View style={styles.badge}>
            <Badge {...badge} />
          </View>
        )}
      </View>
      {value !== undefined && (
        <Text variant="bodyStrong" color={valueColor}>
          {value}
        </Text>
      )}
      {onPress && value === undefined && <Icon name="chevron-right" size="iconLg" color="borderStrong" />}
    </>
  );
  if (!onPress) return <View style={rowStyle}>{content}</View>;
  const label = [title, subtitle, value, badge?.label].filter(Boolean).join(', ');
  return (
    <Pressable label={label} onPress={onPress} style={rowStyle}>
      {content}
    </Pressable>
  );
}

const Grouped = createContext(false);

/** Rows joined into one rounded block with thin separators, as in iOS Settings. */
export function Group({ children }: { children: ReactNode }) {
  const styles = useStyles(makeStyles);
  const rows = Children.toArray(children);
  return (
    <View style={styles.group}>
      <Grouped.Provider value>
        {rows.map((row, index) => {
          const hasIcon = isValidElement<Props>(row) && !!row.props.icon;
          return (
            <Fragment key={isValidElement(row) && row.key !== null ? row.key : index}>
              {index > 0 && <View style={[styles.separator, hasIcon && styles.separatorAfterIcon]} />}
              {row}
            </Fragment>
          );
        })}
      </Grouped.Provider>
    </View>
  );
}

/** Joins each run of consecutive list rows into a `Group`; anything else passes through unchanged. */
export function groupRows(children: ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  let run: ReactNode[] = [];
  const flush = () => {
    if (run.length > 0) out.push(<Group key={`group-${out.length}`}>{run}</Group>);
    run = [];
  };
  for (const child of Children.toArray(children)) {
    if (isValidElement(child) && (child.type === ListRow || child.type === EntryRow)) run.push(child);
    else {
      flush();
      out.push(child);
    }
  }
  flush();
  return out;
}

export function EntryRow({ entry, onPress }: { entry: Entry; onPress: () => void }) {
  const details = [formatDate(entry.date), entry.no, entry.method].filter(Boolean).join(' · ');
  return <ListRow title={entry.memo} subtitle={details} value={formatLKR(entry.amount)} onPress={onPress} />;
}

const makeStyles = ({ colors, elevation }: Theme) =>
  StyleSheet.create({
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.md,
      minHeight: sizes.control,
      paddingHorizontal: spacing.lg,
      paddingVertical: spacing.md,
      backgroundColor: colors.surface,
      borderRadius: radius.lg,
      ...elevation,
    },
    inGroup: { backgroundColor: 'transparent', borderRadius: 0, shadowOpacity: 0 },
    group: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', ...elevation },
    separator: { height: StyleSheet.hairlineWidth, marginLeft: spacing.lg, backgroundColor: colors.borderStrong },
    separatorAfterIcon: { marginLeft: spacing.lg + sizes.iconTile + spacing.md },
    // A small rounded square of colour behind the icon, as in iOS Settings.
    icon: {
      width: sizes.iconTile,
      height: sizes.iconTile,
      borderRadius: 7,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.accent,
    },
    text: { flex: 1 },
    badge: { marginTop: spacing.xs, alignItems: 'flex-start' },
  });
