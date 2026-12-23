import { StyleSheet, ScrollView, View } from 'react-native';
import { useApp } from '../data/AppData';
import { financialYear, type Range } from '../domain/statements';
import { addDays, addMonths, formatDate, monthEnd, monthOf, monthStart } from '../lib/dates';
import { usePatch } from '../lib/usePatch';
import { spacing } from '../theme/tokens';
import { Chip } from './Chip';
import { DateField, type Option } from './Inputs';
import { Text } from './Text';

interface FilterProps<T extends string> {
  label: string;
  options: Option<T>[];
  value: T;
  onChange: (id: T) => void;
}

/** One line of filter chips that scrolls sideways. */
export function FilterRow<T extends string>({ label, options, value, onChange }: FilterProps<T>) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={styles.row}
      contentContainerStyle={styles.chips}>
      {options.map(({ id, ...option }) => (
        <Chip key={id} {...option} selected={id === value} onPress={() => onChange(id)} />
      ))}
    </ScrollView>
  );
}

export type Preset = 'day' | 'week' | 'month' | 'lastMonth' | 'year' | 'lastYear' | 'any' | 'custom';

const PRESETS: Record<Preset, string> = {
  day: 'Today',
  week: 'Last 7 days',
  month: 'This month',
  lastMonth: 'Last month',
  year: 'This financial year',
  lastYear: 'Last financial year',
  any: 'Any date',
  custom: 'Choose dates',
};

export interface Period {
  preset: Preset;
  from: string;
  to: string;
  range: Range;
  set: (patch: { preset?: Preset; from?: string; to?: string }) => void;
}

/** A chosen date range. Presets follow the calendar; custom dates stay as entered. */
export function usePeriod(initial: Preset): Period {
  const { state, today } = useApp();
  const [value, set] = usePatch({ preset: initial, from: monthStart(monthOf(today)), to: today });
  const settings = state.settings.main;
  const month = monthOf(today);
  const ranges: Record<Preset, () => Range> = {
    day: () => ({ from: today, to: today }),
    week: () => ({ from: addDays(today, -6), to: today }),
    month: () => ({ from: monthStart(month), to: monthEnd(month) }),
    lastMonth: () => ({ from: monthStart(addMonths(month, -1)), to: monthEnd(addMonths(month, -1)) }),
    year: () => financialYear(settings, today),
    lastYear: () => financialYear(settings, addDays(financialYear(settings, today).from, -1)),
    any: () => ({ from: '0000-01-01', to: '9999-12-31' }),
    custom: () => (value.from <= value.to ? value : { from: value.to, to: value.from }),
  };
  return { ...value, range: ranges[value.preset](), set };
}

interface PickerProps {
  period: Period;
  presets: Preset[];
  /** For reports that show one date's position instead of a range. */
  endOnly?: boolean;
}

export function PeriodPicker({ period, presets, endOnly }: PickerProps) {
  const { preset, from, to, range, set } = period;
  const names: Partial<Record<Preset, string>> = endOnly
    ? { lastMonth: 'End of last month', lastYear: 'End of last financial year', custom: 'Choose a date' }
    : {};
  return (
    <View style={styles.picker}>
      <FilterRow
        label="Period"
        options={presets.map((id) => ({ id, label: names[id] ?? PRESETS[id] }))}
        value={preset}
        onChange={(id) => set({ preset: id })}
      />
      {preset === 'custom' ? (
        <View style={styles.dates}>
          {!endOnly && (
            <View style={styles.date}>
              <DateField label="From" value={from} onChange={(date) => set({ from: date })} />
            </View>
          )}
          <View style={styles.date}>
            <DateField label={endOnly ? 'As of' : 'To'} value={to} onChange={(date) => set({ to: date })} />
          </View>
        </View>
      ) : (
        preset !== 'any' &&
        preset !== 'day' && (
          <Text variant="caption" color="textMuted">
            {endOnly ? `As of ${formatDate(range.to)}` : `${formatDate(range.from)} to ${formatDate(range.to)}`}
          </Text>
        )
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Runs edge to edge so chips slide under the screen margin.
  row: { marginHorizontal: -spacing.xl, flexGrow: 0 },
  chips: { paddingHorizontal: spacing.xl, gap: spacing.sm },
  picker: { gap: spacing.md },
  dates: { flexDirection: 'row', gap: spacing.md },
  date: { flex: 1 },
});
