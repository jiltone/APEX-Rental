import { useLayoutEffect, useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Button } from '../components/Button';
import { Card, Section } from '../components/Card';
import { ListRow } from '../components/ListRow';
import { NotFound } from '../components/NotFound';
import { PeriodPicker, usePeriod, type Preset } from '../components/Period';
import { Screen } from '../components/Screen';
import { Text } from '../components/Text';
import { useApp } from '../data/AppData';
import { buildReport, REPORTS, type Cell, type Column, type PeriodType, type Section as Table } from '../domain/reports';
import { formatPlain } from '../lib/money';
import { useSubmit } from '../lib/useSubmit';
import type { ScreenProps } from '../navigation/types';
import { reportHtml } from '../output/html';
import { shareFile, sharePdf } from '../output/share';
import { reportXlsx } from '../output/xlsx';
import { useStyles } from '../theme/ThemeContext';
import { sizes, spacing, type Theme } from '../theme/tokens';

const GROUPS = [
  { title: 'Business', ids: ['daily', 'weekly', 'monthly', 'annual', 'bikes'] },
  { title: 'Money', ids: ['payments', 'outstanding', 'deposits', 'expenses', 'loans', 'finance'] },
  { title: 'Accounting', ids: ['profit', 'balance', 'cash', 'trial', 'ledger', 'depreciation', 'tax'] },
];

export function ReportsScreen({ navigation }: ScreenProps<'Reports'>) {
  return (
    <Screen>
      {GROUPS.map(({ title, ids }) => (
        <Section key={title} title={title}>
          {REPORTS.filter((r) => ids.includes(r.id)).map((r) => (
            <ListRow
              key={r.id}
              title={r.title}
              subtitle={r.about}
              onPress={() => navigation.navigate('ReportView', { id: r.id })}
            />
          ))}
        </Section>
      ))}
    </Screen>
  );
}

const START: Record<PeriodType, Preset> = {
  day: 'day', week: 'week', month: 'month', year: 'year', any: 'any', asOf: 'day', now: 'day',
};
const RANGES: Preset[] = ['day', 'week', 'month', 'lastMonth', 'year', 'lastYear', 'any', 'custom'];
const DATES: Preset[] = ['day', 'lastMonth', 'lastYear', 'custom'];
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function ReportViewScreen({ route, navigation }: ScreenProps<'ReportView'>) {
  const styles = useStyles(makeStyles);
  const { state, today } = useApp();
  const { submit, busy, error } = useSubmit();
  const type = REPORTS.find((r) => r.id === route.params.id);
  const period = usePeriod(START[type?.period ?? 'month']);
  const { from, to } = period.range;
  const report = useMemo(
    () => (type ? buildReport(state, type.id, { from, to }, today) : undefined),
    [state, type, from, to, today],
  );
  useLayoutEffect(() => {
    if (type) navigation.setOptions({ title: type.title });
  }, [navigation, type]);
  if (!type || !report) return <NotFound />;
  const name = `${report.title} ${report.period}`;

  return (
    <Screen>
      {type.period !== 'now' && (
        <PeriodPicker
          period={period}
          presets={type.period === 'asOf' ? DATES : RANGES}
          endOnly={type.period === 'asOf'}
        />
      )}
      <View style={styles.actions}>
        <Button
          label="PDF"
          icon="file-pdf-box"
          disabled={busy}
          onPress={() => submit(() => sharePdf(name, reportHtml(state, report)))}
          style={styles.action}
        />
        <Button
          label="Excel"
          icon="file-excel-outline"
          variant="secondary"
          disabled={busy}
          onPress={() =>
            submit(() => shareFile(`${name}.xlsx`, XLSX, reportXlsx(report, state.settings.main.businessName)))
          }
          style={styles.action}
        />
      </View>
      {error && <Text color="danger">{error}</Text>}
      <Text variant="caption" color="textMuted">{`${report.period}. Amounts in LKR.`}</Text>
      {report.sections.map((section, i) => (
        <ReportTable key={`${section.title}${i}`} table={section} />
      ))}
      {report.notes.map((note) => (
        <Text key={note} variant="caption" color="textMuted">
          {note}
        </Text>
      ))}
    </Screen>
  );
}

/** Long tables stay smooth on screen. Exports always contain every row. */
const MAX_ROWS = 150;

const show = (cell: Cell, column: Column) =>
  typeof cell === 'number' && column.type === 'money' ? formatPlain(cell) : String(cell);

function ReportTable({ table }: { table: Table }) {
  const styles = useStyles(makeStyles);
  const { title, columns, rows, empty } = table;
  const narrow = columns.length <= 2;
  const cell = (column: Column) => [
    column.type === 'text' ? styles.text : styles.number,
    narrow && column.type === 'text' && styles.grow,
  ];

  const body = (
    <View style={narrow ? styles.grow : undefined}>
      <View style={styles.row}>
        {columns.map((column) => (
          <Text key={column.label} variant="caption" color="textFaint" style={cell(column)}>
            {column.label}
          </Text>
        ))}
      </View>
      {rows.slice(0, MAX_ROWS).map((row, r) => (
        <View key={r} style={[styles.row, styles.line]}>
          {columns.map((column, c) => (
            <Text key={column.label} variant={row.strong ? 'bodyStrong' : 'caption'} style={cell(column)}>
              {show(row.cells[c] ?? '', column)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );

  return (
    <Card>
      {title && <Text variant="heading">{title}</Text>}
      {rows.length === 0 ? (
        <Text color="textMuted">{empty ?? 'Nothing to show.'}</Text>
      ) : narrow ? (
        body
      ) : (
        <ScrollView horizontal>{body}</ScrollView>
      )}
      {rows.length > MAX_ROWS && (
        <Text variant="caption" color="warning">
          {`Showing ${MAX_ROWS} of ${rows.length} rows. Share the PDF or Excel file to see them all.`}
        </Text>
      )}
    </Card>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    actions: { flexDirection: 'row', gap: spacing.md },
    action: { flex: 1 },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
    line: { borderTopWidth: sizes.hairline, borderTopColor: colors.border },
    text: { width: sizes.reportText },
    number: { width: sizes.reportNumber, textAlign: 'right' },
    grow: { flex: 1 },
  });
