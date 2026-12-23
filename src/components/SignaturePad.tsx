import { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useStyles, useTheme } from '../theme/ThemeContext';
import { radius, sizes, spacing, type Theme } from '../theme/tokens';
import { Button } from './Button';
import { Text } from './Text';

const BOX = { width: 300, height: 120 };
const STROKE = 2.5;

interface Props {
  label: string;
  value: string;
  onChange: (path: string) => void;
  /** Called while drawing so the page behind can stop scrolling. */
  onDrawing: (drawing: boolean) => void;
}

/** Finger signature, stored as SVG path data in a 300 x 120 box. */
export function SignaturePad({ label, value, onChange, onDrawing }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(makeStyles);
  const [size, setSize] = useState({ width: 1, height: 1 });
  // Strokes stay here until the finger lifts, so the whole form is not redrawn on every move.
  const path = useRef(value);
  const [drawn, setDrawn] = useState(value);

  const draw = (command: 'M' | 'L') => (event: GestureResponderEvent) => {
    const { locationX, locationY } = event.nativeEvent;
    const x = Math.round((locationX / size.width) * BOX.width);
    const y = Math.round((locationY / size.height) * BOX.height);
    path.current += `${command}${x} ${y}`;
    setDrawn(path.current);
  };
  const finish = () => {
    onChange(path.current);
    onDrawing(false);
  };

  return (
    <View style={styles.wrap}>
      <Text variant="label" color="textMuted">
        {label}
      </Text>
      <View
        accessible
        accessibilityLabel={`${label}, ${value ? 'signed' : 'not signed yet'}`}
        style={styles.pad}
        onLayout={(e) => setSize(e.nativeEvent.layout)}
        onStartShouldSetResponder={() => true}
        onMoveShouldSetResponder={() => true}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(e) => {
          onDrawing(true);
          draw('M')(e);
        }}
        onResponderMove={draw('L')}
        onResponderRelease={finish}
        onResponderTerminate={finish}>
        <View style={[StyleSheet.absoluteFill, styles.ink]}>
          <Svg width="100%" height="100%" viewBox={`0 0 ${BOX.width} ${BOX.height}`} preserveAspectRatio="none">
            <Path d={drawn} stroke={colors.ink} strokeWidth={STROKE} fill="none" strokeLinecap="round" />
          </Svg>
        </View>
      </View>
      {value !== '' && (
        <Button
          label="Clear signature"
          variant="secondary"
          onPress={() => {
            path.current = '';
            setDrawn('');
            onChange('');
          }}
        />
      )}
    </View>
  );
}

const makeStyles = ({ colors }: Theme) =>
  StyleSheet.create({
    wrap: { gap: spacing.sm },
    pad: { height: sizes.signature, borderRadius: radius.sm, backgroundColor: colors.paper, borderWidth: sizes.hairline, borderColor: colors.borderStrong, overflow: 'hidden' },
    // Touch positions must be relative to the pad, not to the drawing inside it.
    ink: { pointerEvents: 'none' },
  });
