import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  Pressable,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import Ionicons from '@react-native-vector-icons/ionicons';
import ProgressRing from '@/src/components/ProgressRing';
import MacroBar from '@/src/components/MacroBar';
import { api } from '@/src/api';
import { useAuth } from '@/src/auth';
import { colors, radius, spacing, type } from '@/src/theme';

function todayLabel() {
  const d = new Date();
  return d.toLocaleDateString('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export default function HomeScreen() {
  const router = useRouter();
  const { profile } = useAuth();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<any>(null);

  const load = useCallback(async () => {
    try {
      const s = await api.getSummary();
      setData(s);
    } catch (e: any) {
      console.warn('summary error', e?.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  const onDelete = async (id: string) => {
    try {
      await api.deleteMeal(id);
      await load();
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Suppression échouée');
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.brandPrimary} />
      </SafeAreaView>
    );
  }

  const targets = data?.targets || {};
  const totals = data?.totals || { kcal: 0, protein: 0, carbs: 0, fat: 0 };
  const meals: any[] = data?.meals || [];
  const remaining = Math.max(0, (targets.target_kcal || 0) - (totals.kcal || 0));
  const kcalPct = targets.target_kcal ? totals.kcal / targets.target_kcal : 0;

  return (
    <SafeAreaView style={styles.container} edges={['top']} testID="home-screen">
      <ScrollView
        contentContainerStyle={{ paddingBottom: 120 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />}
      >
        <View style={styles.header}>
          <Text style={styles.hello} testID="home-greeting">Bonjour, {profile?.name || 'toi'}</Text>
          <Text style={styles.date}>{todayLabel()}</Text>
        </View>

        <View style={styles.heroCard}>
          <ProgressRing
            size={190}
            strokeWidth={14}
            progress={kcalPct}
            color={colors.brandPrimary}
            centerLabel="RESTANT"
            centerValue={`${Math.round(remaining)}`}
            centerSub={`sur ${Math.round(targets.target_kcal || 0)} kcal`}
          />
          <View style={styles.heroStats}>
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{Math.round(totals.kcal)}</Text>
              <Text style={styles.statLabel}>Consommé</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.statItem}>
              <Text style={styles.statValue}>{Math.round(targets.target_kcal || 0)}</Text>
              <Text style={styles.statLabel}>Objectif</Text>
            </View>
          </View>
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Macronutriments</Text>
          <MacroBar
            label="Protéines"
            value={totals.protein}
            target={targets.target_protein || 0}
            color={colors.success}
          />
          <MacroBar
            label="Glucides"
            value={totals.carbs}
            target={targets.target_carbs || 0}
            color={colors.warning}
          />
          <MacroBar
            label="Lipides"
            value={totals.fat}
            target={targets.target_fat || 0}
            color={colors.info}
          />
        </View>

        <View style={styles.mealsHeader}>
          <Text style={styles.cardTitle}>Repas du jour</Text>
          <Text style={styles.count}>{meals.length}</Text>
        </View>

        {meals.length === 0 ? (
          <View style={styles.empty} testID="home-empty">
            <Ionicons name="restaurant-outline" size={40} color={colors.muted} />
            <Text style={styles.emptyText}>Aucun repas ajouté aujourd'hui</Text>
            <Pressable
              testID="home-add-cta"
              style={styles.ctaBtn}
              onPress={() => router.push('/(tabs)/calculator')}
            >
              <Text style={styles.ctaBtnText}>Ajouter un repas</Text>
            </Pressable>
          </View>
        ) : (
          meals.map((m) => (
            <View key={m.id} style={styles.mealCard} testID={`meal-row-${m.id}`}>
              <View style={{ flex: 1 }}>
                <Text style={styles.mealName}>{m.name}</Text>
                <Text style={styles.mealMacros}>
                  {Math.round(m.kcal)} kcal · P {Math.round(m.protein)}g · G {Math.round(m.carbs)}g · L {Math.round(m.fat)}g
                </Text>
                {m.source === 'photo' ? (
                  <Text style={styles.mealTag}>· Analyse photo</Text>
                ) : null}
              </View>
              <Pressable
                testID={`meal-delete-${m.id}`}
                hitSlop={12}
                onPress={() => onDelete(m.id)}
              >
                <Ionicons name="trash-outline" size={20} color={colors.error} />
              </Pressable>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  hello: { fontSize: type.xxl, fontWeight: '700', color: colors.onSurface },
  date: { fontSize: type.base, color: colors.muted, marginTop: 2, textTransform: 'capitalize' },
  heroCard: {
    marginHorizontal: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    alignItems: 'center',
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heroStats: { flexDirection: 'row', marginTop: spacing.lg, alignItems: 'center' },
  statItem: { alignItems: 'center', paddingHorizontal: spacing.lg },
  statValue: { fontSize: type.xl, fontWeight: '700', color: colors.onSurface },
  statLabel: { fontSize: type.sm, color: colors.muted, marginTop: 2 },
  statDivider: { width: 1, height: 30, backgroundColor: colors.divider },
  card: {
    marginHorizontal: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    marginBottom: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  cardTitle: {
    fontSize: type.lg,
    fontWeight: '700',
    color: colors.onSurface,
    marginBottom: spacing.md,
  },
  mealsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.sm,
  },
  count: {
    fontSize: type.sm,
    color: colors.brandSecondary,
    fontWeight: '600',
    backgroundColor: colors.brandTertiary,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radius.pill,
  },
  empty: {
    marginHorizontal: spacing.lg,
    padding: spacing.xl,
    alignItems: 'center',
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  emptyText: { color: colors.muted, marginTop: spacing.sm, marginBottom: spacing.lg },
  ctaBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
  },
  ctaBtnText: { color: colors.onBrandPrimary, fontWeight: '700' },
  mealCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.lg,
    padding: spacing.lg,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: colors.border,
  },
  mealName: { fontSize: type.lg, fontWeight: '600', color: colors.onSurface },
  mealMacros: { fontSize: type.sm, color: colors.muted, marginTop: 4 },
  mealTag: { fontSize: 11, color: colors.brandSecondary, marginTop: 2 },
});
