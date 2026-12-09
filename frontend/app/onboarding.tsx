import React, { useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@react-native-vector-icons/ionicons';
import { api } from '@/src/api';
import { useAuth } from '@/src/auth';
import { colors, radius, spacing, type } from '@/src/theme';

const ACTIVITY: { key: any; label: string; hint: string }[] = [
  { key: 'sedentary', label: 'Sédentaire', hint: 'Peu ou pas de sport' },
  { key: 'light', label: 'Léger', hint: '1-3 séances / semaine' },
  { key: 'moderate', label: 'Modéré', hint: '3-5 séances / semaine' },
  { key: 'active', label: 'Actif', hint: '6-7 séances / semaine' },
  { key: 'very_active', label: 'Très actif', hint: 'Sport intense quotidien' },
];

const GOALS: { key: any; label: string; hint: string; icon: any }[] = [
  { key: 'lose', label: 'Perdre du poids', hint: '- 400 kcal / jour', icon: 'trending-down-outline' },
  { key: 'maintain', label: 'Maintenir', hint: 'Équilibre', icon: 'remove-outline' },
  { key: 'gain', label: 'Prendre du poids', hint: '+ 400 kcal / jour', icon: 'trending-up-outline' },
];

function computeTargets(form: any) {
  const w = parseFloat(form.weight_kg) || 0;
  const h = parseFloat(form.height_cm) || 0;
  const a = parseInt(form.age, 10) || 0;
  const bmr = form.sex === 'male'
    ? 10 * w + 6.25 * h - 5 * a + 5
    : 10 * w + 6.25 * h - 5 * a - 161;
  const factors: any = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 };
  const tdee = bmr * (factors[form.activity_level] || 1.55);
  let kcal = tdee;
  if (form.goal === 'lose') kcal -= 400;
  if (form.goal === 'gain') kcal += 400;
  return {
    kcal: Math.round(kcal),
    protein: Math.round((kcal * 0.30) / 4),
    carbs: Math.round((kcal * 0.40) / 4),
    fat: Math.round((kcal * 0.30) / 9),
  };
}

const TOTAL_STEPS = 6;

export default function OnboardingScreen() {
  const { user, refreshProfile } = useAuth();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: user?.name || '',
    sex: 'male',
    age: '25',
    height_cm: '175',
    weight_kg: '70',
    activity_level: 'moderate',
    goal: 'maintain',
  });

  const targets = useMemo(() => computeTargets(form), [form]);

  const setField = (k: string, v: any) => setForm((f) => ({ ...f, [k]: v }));

  const canNext = () => {
    if (step === 0) return form.name.trim().length > 0;
    if (step === 1) return !!form.sex && parseInt(form.age, 10) > 0;
    if (step === 2) return parseFloat(form.height_cm) > 0 && parseFloat(form.weight_kg) > 0;
    if (step === 3) return !!form.activity_level;
    if (step === 4) return !!form.goal;
    return true;
  };

  const next = () => {
    if (!canNext()) return;
    if (step < TOTAL_STEPS - 1) setStep(step + 1);
  };
  const back = () => { if (step > 0) setStep(step - 1); };

  const finish = async () => {
    setSaving(true);
    try {
      await api.updateProfile({
        name: form.name.trim(),
        sex: form.sex as any,
        age: parseInt(form.age, 10),
        height_cm: parseFloat(form.height_cm),
        weight_kg: parseFloat(form.weight_kg),
        activity_level: form.activity_level as any,
        goal: form.goal as any,
        onboarded: true,
      } as any);
      await refreshProfile();
      // AuthGate will move to /(tabs)
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Sauvegarde impossible');
      setSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} testID="onboarding-screen">
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.topBar}>
          <Pressable
            testID="onboarding-back"
            onPress={back}
            style={[styles.iconBtn, step === 0 && { opacity: 0 }]}
            disabled={step === 0}
            hitSlop={12}
          >
            <Ionicons name="chevron-back" size={22} color={colors.onSurface} />
          </Pressable>
          <View style={styles.progressWrap}>
            {Array.from({ length: TOTAL_STEPS }).map((_, i) => (
              <View
                key={i}
                style={[
                  styles.progressDot,
                  i <= step && { backgroundColor: colors.brandPrimary, width: 22 },
                ]}
              />
            ))}
          </View>
          <View style={styles.iconBtn} />
        </View>

        <ScrollView
          contentContainerStyle={{ paddingBottom: 120 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {step === 0 && (
            <StepBlock title="Comment tu t'appelles ?" subtitle="On s'en servira pour te dire bonjour">
              <TextInput
                testID="onb-name-input"
                value={form.name}
                onChangeText={(v) => setField('name', v)}
                placeholder="Ton prénom"
                placeholderTextColor={colors.muted}
                style={styles.bigInput}
                autoFocus
                returnKeyType="next"
                onSubmitEditing={next}
              />
            </StepBlock>
          )}

          {step === 1 && (
            <StepBlock title="Parle-nous de toi" subtitle="Sexe et âge — pour un calcul précis">
              <Text style={styles.miniLabel}>Sexe</Text>
              <View style={styles.segment}>
                {[
                  { key: 'male', label: 'Homme' },
                  { key: 'female', label: 'Femme' },
                ].map((o) => {
                  const active = form.sex === o.key;
                  return (
                    <Pressable
                      key={o.key}
                      testID={`onb-sex-${o.key}`}
                      onPress={() => setField('sex', o.key)}
                      style={[styles.segmentBtn, active && styles.segmentBtnActive]}
                    >
                      <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.miniLabel, { marginTop: spacing.lg }]}>Âge</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  testID="onb-age-input"
                  value={form.age}
                  onChangeText={(v) => setField('age', v.replace(/[^0-9]/g, ''))}
                  keyboardType="numeric"
                  placeholder="25"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
                <Text style={styles.suffix}>ans</Text>
              </View>
            </StepBlock>
          )}

          {step === 2 && (
            <StepBlock title="Ta morphologie" subtitle="Taille et poids actuels">
              <Text style={styles.miniLabel}>Taille</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  testID="onb-height-input"
                  value={form.height_cm}
                  onChangeText={(v) => setField('height_cm', v.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="175"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
                <Text style={styles.suffix}>cm</Text>
              </View>

              <Text style={[styles.miniLabel, { marginTop: spacing.lg }]}>Poids</Text>
              <View style={styles.inputWrap}>
                <TextInput
                  testID="onb-weight-input"
                  value={form.weight_kg}
                  onChangeText={(v) => setField('weight_kg', v.replace(/[^0-9.]/g, ''))}
                  keyboardType="decimal-pad"
                  placeholder="70"
                  placeholderTextColor={colors.muted}
                  style={styles.input}
                />
                <Text style={styles.suffix}>kg</Text>
              </View>
            </StepBlock>
          )}

          {step === 3 && (
            <StepBlock title="Ton niveau d'activité" subtitle="Choisis celui qui te correspond le mieux">
              <View style={{ gap: spacing.sm }}>
                {ACTIVITY.map((a) => {
                  const active = form.activity_level === a.key;
                  return (
                    <Pressable
                      key={a.key}
                      testID={`onb-activity-${a.key}`}
                      onPress={() => setField('activity_level', a.key)}
                      style={[styles.optionCard, active && styles.optionCardActive]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{a.label}</Text>
                        <Text style={[styles.optionHint, active && { color: colors.brandTertiary }]}>{a.hint}</Text>
                      </View>
                      {active ? <Ionicons name="checkmark-circle" size={22} color={colors.onBrandPrimary} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </StepBlock>
          )}

          {step === 4 && (
            <StepBlock title="Quel est ton objectif ?" subtitle="On adaptera ton apport calorique">
              <View style={{ gap: spacing.sm }}>
                {GOALS.map((g) => {
                  const active = form.goal === g.key;
                  return (
                    <Pressable
                      key={g.key}
                      testID={`onb-goal-${g.key}`}
                      onPress={() => setField('goal', g.key)}
                      style={[styles.optionCard, active && styles.optionCardActive]}
                    >
                      <View style={[styles.goalIcon, active && { backgroundColor: colors.brandSecondary }]}>
                        <Ionicons name={g.icon} size={20} color={active ? colors.onBrandPrimary : colors.brandPrimary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionLabel, active && styles.optionLabelActive]}>{g.label}</Text>
                        <Text style={[styles.optionHint, active && { color: colors.brandTertiary }]}>{g.hint}</Text>
                      </View>
                      {active ? <Ionicons name="checkmark-circle" size={22} color={colors.onBrandPrimary} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            </StepBlock>
          )}

          {step === 5 && (
            <StepBlock
              title={`Parfait, ${form.name.trim() || 'toi'} !`}
              subtitle="Voici tes objectifs quotidiens personnalisés"
            >
              <View style={styles.summaryCard} testID="onb-summary">
                <View style={styles.summaryTop}>
                  <Text style={styles.summaryKcalLabel}>Calories quotidiennes</Text>
                  <Text style={styles.summaryKcalValue}>{targets.kcal}</Text>
                  <Text style={styles.summaryKcalUnit}>kcal / jour</Text>
                </View>

                <View style={styles.macroGrid}>
                  <MacroPill label="Protéines" value={targets.protein} color={colors.success} />
                  <MacroPill label="Glucides" value={targets.carbs} color={colors.warning} />
                  <MacroPill label="Lipides" value={targets.fat} color={colors.info} />
                </View>

                <Text style={styles.summaryNote}>
                  Calculs basés sur la formule Mifflin-St Jeor. Tu peux modifier tous ces objectifs à tout moment
                  depuis l'onglet Compte.
                </Text>
              </View>
            </StepBlock>
          )}
        </ScrollView>

        <View style={styles.bottomBar}>
          {step < TOTAL_STEPS - 1 ? (
            <Pressable
              testID="onboarding-next"
              onPress={next}
              disabled={!canNext()}
              style={[styles.primaryBtn, !canNext() && { opacity: 0.4 }]}
            >
              <Text style={styles.primaryBtnText}>Continuer</Text>
              <Ionicons name="arrow-forward" size={18} color={colors.onBrandPrimary} />
            </Pressable>
          ) : (
            <Pressable
              testID="onboarding-finish"
              onPress={finish}
              disabled={saving}
              style={[styles.primaryBtn, saving && { opacity: 0.7 }]}
            >
              {saving ? (
                <ActivityIndicator color={colors.onBrandPrimary} />
              ) : (
                <>
                  <Text style={styles.primaryBtnText}>C'est parti</Text>
                  <Ionicons name="checkmark" size={18} color={colors.onBrandPrimary} />
                </>
              )}
            </Pressable>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function StepBlock({ title, subtitle, children }: any) {
  return (
    <View style={styles.step}>
      <Text style={styles.stepTitle}>{title}</Text>
      <Text style={styles.stepSubtitle}>{subtitle}</Text>
      <View style={{ marginTop: spacing.xl }}>{children}</View>
    </View>
  );
}

function MacroPill({ label, value, color }: any) {
  return (
    <View style={styles.macroPill}>
      <View style={[styles.macroDot, { backgroundColor: color }]} />
      <Text style={styles.macroPillLabel}>{label}</Text>
      <Text style={styles.macroPillValue}>{value}g</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  iconBtn: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  progressWrap: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  progressDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.surfaceTertiary },
  step: { paddingHorizontal: spacing.lg, paddingTop: spacing.lg },
  stepTitle: { fontSize: 28, fontWeight: '800', color: colors.onSurface, letterSpacing: -0.5 },
  stepSubtitle: { fontSize: type.lg, color: colors.muted, marginTop: spacing.sm },
  miniLabel: { fontSize: type.sm, fontWeight: '700', color: colors.onSurface, marginBottom: spacing.sm, letterSpacing: 0.3 },
  bigInput: {
    fontSize: 24,
    fontWeight: '600',
    color: colors.onSurface,
    borderBottomWidth: 2,
    borderBottomColor: colors.brandPrimary,
    paddingVertical: 12,
  },
  segment: { flexDirection: 'row', backgroundColor: colors.surfaceTertiary, borderRadius: radius.pill, padding: 4 },
  segmentBtn: { flex: 1, paddingVertical: 12, alignItems: 'center', borderRadius: radius.pill },
  segmentBtnActive: { backgroundColor: colors.brandPrimary },
  segmentText: { color: colors.onSurface, fontWeight: '600' },
  segmentTextActive: { color: colors.onBrandPrimary },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSecondary,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
  },
  input: { flex: 1, paddingVertical: 14, fontSize: type.xl, color: colors.onSurface, fontWeight: '600' },
  suffix: { color: colors.muted, fontSize: type.base, marginLeft: 4 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.lg,
    backgroundColor: colors.surfaceSecondary,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    gap: spacing.md,
  },
  optionCardActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  optionLabel: { fontSize: type.lg, fontWeight: '700', color: colors.onSurface },
  optionLabelActive: { color: colors.onBrandPrimary },
  optionHint: { fontSize: type.sm, color: colors.muted, marginTop: 2 },
  goalIcon: {
    width: 40, height: 40, borderRadius: radius.md,
    backgroundColor: colors.brandTertiary,
    alignItems: 'center', justifyContent: 'center',
  },
  summaryCard: {
    padding: spacing.lg,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  summaryTop: { alignItems: 'center', paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: colors.divider, marginBottom: spacing.lg },
  summaryKcalLabel: { fontSize: type.sm, color: colors.muted, letterSpacing: 0.5, fontWeight: '600' },
  summaryKcalValue: { fontSize: 48, fontWeight: '800', color: colors.brandPrimary, marginTop: 4 },
  summaryKcalUnit: { fontSize: type.base, color: colors.muted, marginTop: 2 },
  macroGrid: { flexDirection: 'row', gap: spacing.sm },
  macroPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  macroDot: { width: 8, height: 8, borderRadius: 4, marginBottom: 6 },
  macroPillLabel: { fontSize: type.sm, color: colors.muted, fontWeight: '600' },
  macroPillValue: { fontSize: type.xl, fontWeight: '800', color: colors.onSurface, marginTop: 2 },
  summaryNote: { fontSize: type.sm, color: colors.muted, marginTop: spacing.lg, lineHeight: 20 },
  bottomBar: {
    position: 'absolute', left: 0, right: 0, bottom: 0,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: 0.5,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.brandPrimary,
    paddingVertical: 16,
    borderRadius: radius.pill,
  },
  primaryBtnText: { color: colors.onBrandPrimary, fontWeight: '700', fontSize: type.lg },
});
