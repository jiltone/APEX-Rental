import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { formatCompact, formatLKR, type Cents } from '../lib/money';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Card } from './Card';
import { Pressable } from './Pressable';
import { Text } from './Text';

interface Series {
  name: string;
  color: 'chartA' | 'chartB';
  values: Cents[];
}

interface Props {
  title: string;
  labels: string[];
  series: Series[];
}

const MAX_BAR = 18;
const GAP = 2;
const CORNER = 4;

/** Bar with rounded corners at the value end only, so it sits flat on the zero line. */
function barPath(x: number, zero: number, width: number, height: number): string {
  const size = Math.abs(height);
  const r = Math.min(CORNER, width / 2, size);
  const up = height >= 0 ? -1 : 1;
  const end = zero + up * size;
  return `M${x} ${zero}V${end - up * r}Q${x} ${end} ${x + r} ${end}H${x + width - r}Q${x + width} ${end} ${x + width} ${end - up * r}V${zero}Z`;
}

/** Grouped columns on one axis. Tap a column to read its exact figures. */
export function BarChart({ title, labels, series }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState(labels.length - 1);
  const all = series.flatMap((s) => s.values);
  const top = Math.max(0, ...all);
  const bottom = Math.min(0, ...all);
  const span = top - bottom || 1;
  const height = sizes.chart;
  const y = (value: Cents) => spacing.sm + ((top - value) / span) * (height - spacing.lg);
  const zero = y(0);
  const slot = width / labels.length;
  const bar = Math.min(MAX_BAR, (slot * 0.7 - GAP * (series.length - 1)) / series.length);
  const group = bar * series.length + GAP * (series.length - 1);

  return (
    <Card>
      <Text variant="bodyStrong">{title}</Text>
      <View style={styles.legend}>
        {series.map((s) => (
          <View key={s.name} style={styles.legendItem}>
            {series.length > 1 && <View style={[styles.swatch, { backgroundColor: colors[s.color] }]} />}
            <Text variant="caption" color="textMuted">
              {series.length > 1 ? `${s.name}, ` : ''}
              {labels[selected]}: <Text variant="label">{formatLKR(s.values[selected] ?? 0)}</Text>
            </Text>
          </View>
        ))}
      </View>
      <View style={styles.plot} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <Svg width={width} height={height}>
            {top > 0 && <Line x1={0} x2={width} y1={y(top)} y2={y(top)} stroke={colors.border} strokeWidth={1} />}
            <Line x1={0} x2={width} y1={zero} y2={zero} stroke={colors.borderStrong} strokeWidth={1} />
            {labels.flatMap((label, i) =>
              series.map((s, n) =>
                s.values[i] === 0 ? null : (
                  <Path
                    key={`${label}${s.name}`}
                    d={barPath(slot * i + (slot - group) / 2 + n * (bar + GAP), zero, bar, (s.values[i] / span) * (height - spacing.lg))}
                    fill={colors[s.color]}
                    opacity={i === selected ? 1 : 0.65}
                  />
                ),
              ),
            )}
          </Svg>
        )}
        {top > 0 && (
          <Text variant="caption" color="textFaint" style={styles.max}>
            {formatCompact(top)}
          </Text>
        )}
        <View style={[StyleSheet.absoluteFill, styles.hits]}>
          {labels.map((label, i) => (
            <Pressable
              key={label}
              label={`${label}: ${series.map((s) => `${s.name} ${formatLKR(s.values[i])}`).join(', ')}`}
              onPress={() => setSelected(i)}
              style={styles.hit}>
              {null}
            </Pressable>
          ))}
        </View>
      </View>
      <View style={styles.hits}>
        {labels.map((label, i) => (
          <Text
            key={label}
            variant="caption"
            color={i === selected ? 'text' : 'textFaint'}
            numberOfLines={1}
            maxFontSizeMultiplier={1}
            style={styles.label}>
            {label}
          </Text>
        ))}
      </View>
    </Card>
  );
}

interface RankProps {
  title: string;
  rows: { id: string; label: string; value: Cents }[];
  onPress: (id: string) => void;
}

/** Horizontal bars for comparing named items, each with its value written beside it. */
export function RankChart({ title, rows, onPress }: RankProps) {
  const styles = useStyles(makeStyles);
  const top = Math.max(1, ...rows.map((r) => r.value));
  return (
    <Card>
      <Text variant="bodyStrong">{title}</Text>
      {rows.map((row) => (
        <Pressable
          key={row.id}
          label={`${row.label}, ${formatLKR(row.value)}`}
          onPress={() => onPress(row.id)}
          style={styles.rank}>
          <View style={styles.rankText}>
            <Text variant="caption">{row.label}</Text>
            <Text variant="label">{formatLKR(row.value)}</Text>
          </View>
          <View style={styles.track}>
            <View style={[styles.fill, { width: `${(Math.max(0, row.value) / top) * 100}%` }]} />
          </View>
        </Pressable>
      ))}
    </Card>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    legend: { gap: spacing.xs },
    legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    swatch: { width: spacing.md, height: spacing.md, borderRadius: spacing.xs },
    plot: { height: sizes.chart },
    max: { position: 'absolute', right: 0, top: spacing.md },
    hits: { flexDirection: 'row' },
    hit: { flex: 1 },
    label: { flex: 1, textAlign: 'center' },
    rank: { minHeight: sizes.touch, justifyContent: 'center', gap: spacing.xs },
    rankText: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
    track: { height: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.surfaceRaised },
    fill: { height: spacing.sm, borderRadius: radius.pill, backgroundColor: colors.chartA },
  });
