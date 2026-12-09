import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@react-native-vector-icons/ionicons';
import { api } from '@/src/api';
import { colors, radius, spacing, type } from '@/src/theme';

const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

function pad(n: number) { return String(n).padStart(2, '0'); }
function ymd(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

function monthLabel(d: Date) {
  return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}

function getMonthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // JS: 0=Sun. We want Monday-first.
  const firstDay = (first.getDay() + 6) % 7;
  const cells: (Date | null)[] = [];
  for (let i = 0; i < firstDay; i++) cells.push(null);
  for (let day = 1; day <= daysInMonth; day++) {
    cells.push(new Date(year, month, day));
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export default function CalendarScreen() {
  const now = new Date();
  const [cursor, setCursor] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
  const [days, setDays] = useState<Record<string, any>>({});
  const [targets, setTargets] = useState<any>({});
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(ymd(now));

  const grid = useMemo(() => getMonthGrid(cursor.getFullYear(), cursor.getMonth()), [cursor]);
  const todayStr = ymd(new Date());

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const start = ymd(new Date(cursor.getFullYear(), cursor.getMonth(), 1));
      const end = ymd(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0));
      const res = await api.getCalendar(start, end);
      setDays(res.days || {});
      setTargets(res.targets || {});
    } catch (e) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  }, [cursor]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const nav = (delta: number) => {
    const n = new Date(cursor.getFullYear(), cursor.getMonth() + delta, 1);
    setCursor(n);
  };

  const detail = selected ? days[selected] : null;
  const targetKcal = targets.target_kcal || 0;

  return (
    <SafeAreaView style={styles.container} edges={['top']} testID="calendar-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: 100 }}>
        <View style={styles.header}>
          <Text style={styles.title}>Calendrier</Text>
          <Text style={styles.subtitle}>Suivi mois par mois</Text>
        </View>

        <View style={styles.monthNav}>
          <Pressable testID="cal-prev" hitSlop={12} onPress={() => nav(-1)}>
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </Pressable>
          <Text style={styles.monthLabel}>{monthLabel(cursor)}</Text>
          <Pressable testID="cal-next" hitSlop={12} onPress={() => nav(1)}>
            <Ionicons name="chevron-forward" size={22} color={colors.onSurface} />
          </Pressable>
        </View>

        <View style={styles.weekRow}>
          {WEEKDAYS.map((w, i) => (
            <Text key={i} style={styles.weekLabel}>{w}</Text>
          ))}
        </View>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 20 }} color={colors.brandPrimary} />
        ) : (
          <View style={styles.grid}>
            {grid.map((d, i) => {
              if (!d) return <View key={i} style={styles.cell} />;
              const key = ymd(d);
              const info = days[key];
              const pct = info && targetKcal ? Math.min(1, info.kcal / targetKcal) : 0;
              const isToday = key === todayStr;
              const isSelected = key === selected;
              return (
                <Pressable
                  key={i}
                  testID={`cal-day-${key}`}
                  style={[
                    styles.cell,
                    isSelected && styles.cellSelected,
                    isToday && styles.cellToday,
                  ]}
                  onPress={() => setSelected(key)}
                >
                  <Text style={[styles.cellDay, isSelected && { color: colors.onBrandPrimary }]}>
                    {d.getDate()}
                  </Text>
                  <View style={styles.dotWrap}>
                    <View
                      style={[
                        styles.dot,
                        {
                          backgroundColor:
                            pct === 0
                              ? colors.divider
                              : pct >= 0.85 && pct <= 1.1
                              ? colors.success
                              : pct > 1.1
                              ? colors.warning
                              : colors.brandSecondary,
                        },
                      ]}
                    />
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {selected ? (
          <View style={styles.detail} testID="cal-detail">
            <Text style={styles.detailDate}>{new Date(selected).toLocaleDateString('fr-FR', {
              weekday: 'long', day: 'numeric', month: 'long',
            })}</Text>
            {detail ? (
              <>
                <View style={styles.detailRow}>
                  <DetailItem label="Kcal" value={Math.round(detail.kcal)} target={Math.round(targetKcal)} />
                </View>
                <View style={styles.detailRow}>
                  <DetailItem label="Protéines" value={`${Math.round(detail.protein)}g`} target={`${Math.round(targets.target_protein || 0)}g`} color={colors.success} />
                  <DetailItem label="Glucides" value={`${Math.round(detail.carbs)}g`} target={`${Math.round(targets.target_carbs || 0)}g`} color={colors.warning} />
                  <DetailItem label="Lipides" value={`${Math.round(detail.fat)}g`} target={`${Math.round(targets.target_fat || 0)}g`} color={colors.info} />
                </View>
                <Text style={styles.repas}>{detail.count} repas enregistrés</Text>
              </>
            ) : (
              <Text style={styles.noData}>Aucune donnée pour ce jour</Text>
            )}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function DetailItem({ label, value, target, color }: any) {
  return (
    <View style={styles.detailItem}>
      <Text style={[styles.detailLabel, color && { color }]}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
      <Text style={styles.detailTarget}>/ {target}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  title: { fontSize: type.xxl, fontWeight: '700', color: colors.onSurface },
  subtitle: { fontSize: type.base, color: colors.muted, marginTop: 2 },
  monthNav: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  monthLabel: { fontSize: type.lg, fontWeight: '700', color: colors.onSurface, textTransform: 'capitalize' },
  weekRow: { flexDirection: 'row', paddingHorizontal: spacing.lg, marginBottom: 4 },
  weekLabel: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: type.sm, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.lg },
  cell: {
    width: `${100 / 7}%`,
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
  },
  cellSelected: { backgroundColor: colors.brandPrimary },
  cellToday: { borderWidth: 1, borderColor: colors.brandSecondary },
  cellDay: { fontSize: type.base, fontWeight: '600', color: colors.onSurface },
  dotWrap: { marginTop: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  detail: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  detailDate: { fontSize: type.lg, fontWeight: '700', color: colors.onSurface, textTransform: 'capitalize', marginBottom: spacing.md },
  detailRow: { flexDirection: 'row', gap: spacing.md, marginBottom: spacing.sm },
  detailItem: { flex: 1 },
  detailLabel: { fontSize: type.sm, color: colors.muted, fontWeight: '600' },
  detailValue: { fontSize: type.xl, fontWeight: '700', color: colors.onSurface, marginTop: 2 },
  detailTarget: { fontSize: type.sm, color: colors.muted },
  repas: { fontSize: type.sm, color: colors.brandSecondary, marginTop: spacing.sm, fontWeight: '600' },
  noData: { color: colors.muted, fontStyle: 'italic' },
});
