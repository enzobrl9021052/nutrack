import React from 'react';
import Svg, { Circle } from 'react-native-svg';
import { View, Text, StyleSheet } from 'react-native';
import { colors } from '@/src/theme';

type Props = {
  size?: number;
  strokeWidth?: number;
  progress: number; // 0..1
  color?: string;
  bgColor?: string;
  centerLabel?: string;
  centerValue?: string;
  centerSub?: string;
};

export default function ProgressRing({
  size = 180,
  strokeWidth = 14,
  progress,
  color = colors.brandPrimary,
  bgColor = colors.surfaceTertiary,
  centerLabel,
  centerValue,
  centerSub,
}: Props) {
  const clamped = Math.max(0, Math.min(1, progress));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - clamped);

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size}>
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={bgColor}
          strokeWidth={strokeWidth}
          fill="none"
        />
        <Circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          stroke={color}
          strokeWidth={strokeWidth}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference}, ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      <View style={styles.center} pointerEvents="none">
        {centerLabel ? <Text style={styles.label}>{centerLabel}</Text> : null}
        {centerValue ? <Text style={styles.value}>{centerValue}</Text> : null}
        {centerSub ? <Text style={styles.sub}>{centerSub}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 12, color: colors.muted, marginBottom: 2, letterSpacing: 0.5 },
  value: { fontSize: 34, fontWeight: '700', color: colors.onSurface },
  sub: { fontSize: 12, color: colors.muted, marginTop: 2 },
});
