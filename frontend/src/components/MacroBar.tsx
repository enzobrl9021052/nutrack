import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, radius } from '@/src/theme';

type Props = {
  label: string;
  value: number;
  target: number;
  color: string;
  unit?: string;
};

export default function MacroBar({ label, value, target, color, unit = 'g' }: Props) {
  const pct = target > 0 ? Math.min(1, value / target) : 0;
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.numbers}>
          <Text style={styles.value}>{Math.round(value)}</Text>
          <Text style={styles.target}> / {Math.round(target)}{unit}</Text>
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 12 },
  row: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  label: { fontSize: 13, color: colors.onSurface, fontWeight: '600' },
  numbers: { fontSize: 13 },
  value: { color: colors.onSurface, fontWeight: '700' },
  target: { color: colors.muted, fontWeight: '500' },
  track: {
    height: 8,
    backgroundColor: colors.surfaceTertiary,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  fill: { height: '100%', borderRadius: radius.pill },
});
