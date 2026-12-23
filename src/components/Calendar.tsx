import { useState } from 'react';
import { Pressable as DayPressable, StyleSheet, View } from 'react-native';
import { formatDate, formatMonth, isoDate, parts, today } from '../lib/dates';
import { haptics } from '../lib/haptics';
import { useStyles } from '../theme/ThemeContext';
import { opacity, radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Card } from './Card';
import { Icon, type IconName } from './Icon';
import { Pressable } from './Pressable';
import { Text } from './Text';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

interface MonthProps {
  /** Date whose month is shown first. */
  initial: string;
  isSelected: (day: string) => boolean;
  inRange?: (day: string) => boolean;
  onPick: (day: string) => void;
}

/** One month of days, with buttons to move by month or year. */
export function MonthGrid({ initial, isSelected, inRange = () => false, onPick }: MonthProps) {
  const styles = useStyles(makeStyles);
  const [view, setView] = useState(() => parts(initial));
  const now = today();
  const shift = (months: number) => setView((v) => parts(isoDate(v.year, v.month + months, 1)));

  // Monday-first grid padded with blanks to whole weeks.
  const blanks = (new Date(view.year, view.month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
  const weekCount = Math.ceil((blanks + daysInMonth) / 7);

  return (
    <View style={styles.grid}>
      <View style={styles.month}>
        <MonthButton icon="chevron-double-left" label="Previous year" onPress={() => shift(-12)} />
        <MonthButton icon="chevron-left" label="Previous month" onPress={() => shift(-1)} />
        <Text variant="bodyStrong" numberOfLines={1} style={styles.monthName}>
          {formatMonth(view.year, view.month)}
        </Text>
        <MonthButton icon="chevron-right" label="Next month" onPress={() => shift(1)} />
        <MonthButton icon="chevron-double-right" label="Next year" onPress={() => shift(12)} />
      </View>
      <View style={styles.week}>
        {WEEKDAYS.map((name) => (
          <Text key={name} variant="caption" color="textFaint" style={styles.weekday} maxFontSizeMultiplier={1}>
            {name}
          </Text>
        ))}
      </View>
      {Array.from({ length: weekCount }, (_, week) => (
        <View key={week} style={styles.week}>
          {WEEKDAYS.map((name, column) => {
            const number = week * 7 + column - blanks + 1;
            if (number < 1 || number > daysInMonth) return <View key={name} style={styles.day} />;
            const day = isoDate(view.year, view.month, number);
            const selected = isSelected(day);
            const between = inRange(day);
            return (
              <DayPressable
                key={name}
                accessibilityRole="button"
                accessibilityLabel={`${formatDate(day)}${day === now ? ', today' : ''}`}
                aria-selected={selected || between}
                onPress={() => {
                  haptics.select();
                  onPick(day);
                }}
                style={({ pressed }) => [
                  styles.day,
                  between && styles.inRange,
                  selected && styles.edge,
                  pressed && { opacity: opacity.pressed },
                ]}>
                <Text
                  variant="bodyStrong"
                  maxFontSizeMultiplier={1.2}
                  color={selected ? 'onAccent' : between || day === now ? 'accentText' : 'text'}>
                  {number}
                </Text>
                {day === now && <View style={[styles.todayDot, selected && styles.todayDotOnEdge]} />}
              </DayPressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

interface RangeProps {
  startDate: string;
  endDate: string;
  onChange: (startDate: string, endDate: string) => void;
  /** Fixes the start date, as for a rental already under way. */
  lockStart?: boolean;
}

/** Start and return date picker: choose which date to set, then tap a day. */
export function RangeCalendar({ startDate, endDate, onChange, lockStart }: RangeProps) {
  const styles = useStyles(makeStyles);
  const [editing, setEditing] = useState<'start' | 'end'>(lockStart ? 'end' : 'start');

  const pick = (day: string) => {
    if (editing === 'start') {
      onChange(day, day > endDate ? day : endDate);
      setEditing('end');
    } else if (day >= startDate) {
      onChange(startDate, day);
    } else if (!lockStart) {
      onChange(day, startDate);
    }
  };

  return (
    <Card>
      <View style={styles.edges}>
        <EdgeTab
          label="Start date"
          value={startDate}
          active={editing === 'start'}
          disabled={lockStart}
          onPress={() => setEditing('start')}
        />
        <EdgeTab label="Return date" value={endDate} active={editing === 'end'} onPress={() => setEditing('end')} />
      </View>
      <MonthGrid
        initial={lockStart ? endDate : startDate}
        isSelected={(day) => day === startDate || day === endDate}
        inRange={(day) => day > startDate && day < endDate}
        onPick={pick}
      />
    </Card>
  );
}

function MonthButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable label={label} onPress={onPress} style={styles.monthButton}>
      <Icon name={icon} size="iconLg" color="textMuted" />
    </Pressable>
  );
}

interface EdgeTabProps {
  label: string;
  value: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
}

function EdgeTab({ label, value, active, disabled, onPress }: EdgeTabProps) {
  const styles = useStyles(makeStyles);
  return (
    <Pressable
      role="radio"
      label={`${label}, ${formatDate(value)}`}
      checked={active}
      disabled={disabled}
      onPress={onPress}
      style={[styles.edgeTab, active && styles.edgeTabActive]}>
      <Text variant="caption" color={active ? 'accentText' : 'textMuted'}>
        {label}
      </Text>
      <Text variant="bodyStrong">{formatDate(value)}</Text>
    </Pressable>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    edges: { flexDirection: 'row', gap: spacing.md },
    edgeTab: {
      flex: 1,
      minHeight: sizes.control,
      padding: spacing.md,
      borderRadius: radius.sm,
      borderWidth: sizes.hairline,
      borderColor: colors.border,
    },
    edgeTabActive: { borderColor: colors.accentText, backgroundColor: colors.accentSoft },
    month: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    monthName: { flex: 1, textAlign: 'center' },
    monthButton: { width: sizes.touch, height: sizes.touch, alignItems: 'center', justifyContent: 'center' },
    // Pulls the grid into the card padding so days stay 44pt wide on small phones.
    grid: { marginHorizontal: -spacing.sm },
    week: { flexDirection: 'row', marginBottom: spacing.xxs },
    weekday: { flex: 1, textAlign: 'center' },
    day: { flex: 1, height: sizes.touch, alignItems: 'center', justifyContent: 'center' },
    inRange: { backgroundColor: colors.accentSoft },
    edge: { backgroundColor: colors.accent, borderRadius: radius.sm },
    todayDot: {
      position: 'absolute',
      bottom: spacing.xs,
      width: spacing.xs,
      height: spacing.xs,
      borderRadius: radius.pill,
      backgroundColor: colors.accentText,
    },
    todayDotOnEdge: { backgroundColor: colors.onAccent },
  });
