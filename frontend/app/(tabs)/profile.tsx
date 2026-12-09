import React, { useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import Ionicons from '@react-native-vector-icons/ionicons';
import { api } from '@/src/api';
import { useAuth } from '@/src/auth';
import { colors, radius, spacing, type } from '@/src/theme';

const ACTIVITY: { key: any; label: string }[] = [
  { key: 'sedentary', label: 'Sédentaire' },
  { key: 'light', label: 'Léger' },
  { key: 'moderate', label: 'Modéré' },
  { key: 'active', label: 'Actif' },
  { key: 'very_active', label: 'Très actif' },
];

const GOALS: { key: any; label: string }[] = [
  { key: 'lose', label: 'Perdre' },
  { key: 'maintain', label: 'Maintenir' },
  { key: 'gain', label: 'Prendre' },
];

export default function ProfileScreen() {
  const { user, signOut, deleteAccount, refreshProfile } = useAuth();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const doDelete = async () => {
    setDeleting(true);
    try {
      await deleteAccount();
    } catch (e: any) {
      setDeleting(false);
      setConfirmDelete(false);
      Alert.alert('Erreur', e?.message || 'Suppression impossible');
    }
  };
  const [profile, setProfile] = useState<any>(null);
  const [targets, setTargets] = useState<any>(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await api.getProfile();
      setProfile(res.profile);
      setTargets(res.targets);
    } catch (e: any) {
      console.warn(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const update = (key: string, value: any) => {
    setProfile((p: any) => ({ ...p, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    try {
      const payload = {
        name: (profile.name || '').trim() || null,
        sex: profile.sex,
        age: Number(profile.age) || 0,
        height_cm: Number(profile.height_cm) || 0,
        weight_kg: Number(profile.weight_kg) || 0,
        activity_level: profile.activity_level,
        goal: profile.goal,
      };
      const res = await api.updateProfile(payload as any);
      setProfile(res.profile);
      setTargets(res.targets);
      await refreshProfile();
      Alert.alert('Enregistré', 'Ton profil a été mis à jour.');
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Sauvegarde impossible');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !profile) {
    return (
      <SafeAreaView style={styles.container} edges={['top']}>
        <ActivityIndicator style={{ marginTop: 40 }} color={colors.brandPrimary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['top']} testID="profile-screen">
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={{ paddingBottom: 160 }} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.title}>Mon compte</Text>
            <Text style={styles.subtitle}>Personnalise tes objectifs</Text>
          </View>

          {user ? (
            <View style={styles.userCard} testID="profile-user-card">
              <View style={styles.avatar}>
                <Ionicons name="person" size={20} color={colors.onBrandPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.userName} numberOfLines={1}>{user.name || user.email}</Text>
                <Text style={styles.userEmail} numberOfLines={1}>{user.email}</Text>
              </View>
              <Pressable testID="profile-signout" hitSlop={12} onPress={signOut}>
                <Ionicons name="log-out-outline" size={22} color={colors.error} />
              </Pressable>
            </View>
          ) : null}

          <View style={styles.summary} testID="profile-summary">
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>BMR</Text>
              <Text style={styles.summaryValue}>{targets?.bmr || 0}</Text>
              <Text style={styles.summaryUnit}>kcal</Text>
            </View>
            <View style={styles.sumDivider} />
            <View style={styles.summaryItem}>
              <Text style={styles.summaryLabel}>Objectif</Text>
              <Text style={styles.summaryValue}>{targets?.target_kcal || 0}</Text>
              <Text style={styles.summaryUnit}>kcal / jour</Text>
            </View>
          </View>

          <Section title="Prénom">
            <TextInput
              testID="profile-name-input"
              value={profile.name || ''}
              onChangeText={(v) => update('name', v)}
              placeholder="Ton prénom"
              placeholderTextColor={colors.muted}
              style={styles.nameInput}
            />
          </Section>

          <Section title="Sexe">
            <SegmentedRow
              testID="profile-sex"
              value={profile.sex}
              onChange={(v) => update('sex', v)}
              options={[
                { key: 'male', label: 'Homme' },
                { key: 'female', label: 'Femme' },
              ]}
            />
          </Section>

          <View style={styles.row}>
            <NumberField
              label="Âge"
              testID="profile-age"
              value={String(profile.age)}
              onChange={(v) => update('age', v)}
              suffix="ans"
            />
            <NumberField
              label="Taille"
              testID="profile-height"
              value={String(profile.height_cm)}
              onChange={(v) => update('height_cm', v)}
              suffix="cm"
            />
            <NumberField
              label="Poids"
              testID="profile-weight"
              value={String(profile.weight_kg)}
              onChange={(v) => update('weight_kg', v)}
              suffix="kg"
            />
          </View>

          <Section title="Niveau d'activité">
            <View style={styles.chipsRow}>
              {ACTIVITY.map((a) => {
                const active = profile.activity_level === a.key;
                return (
                  <Pressable
                    key={a.key}
                    testID={`activity-${a.key}`}
                    onPress={() => update('activity_level', a.key)}
                    style={[styles.chip, active && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextActive]}>{a.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </Section>

          <Section title="Objectif">
            <SegmentedRow
              testID="profile-goal"
              value={profile.goal}
              onChange={(v) => update('goal', v)}
              options={GOALS}
            />
          </Section>

          <Pressable
            testID="profile-delete-account"
            onPress={() => setConfirmDelete(true)}
            style={styles.deleteBtn}
          >
            <Ionicons name="trash-outline" size={18} color={colors.error} />
            <Text style={styles.deleteText}>Supprimer mon compte</Text>
          </Pressable>
        </ScrollView>

        <Modal visible={confirmDelete} transparent animationType="fade" onRequestClose={() => setConfirmDelete(false)}>
          <View style={styles.modalBackdrop}>
            <View style={styles.modalCard} testID="delete-modal">
              <Text style={styles.modalTitle}>Supprimer ton compte ?</Text>
              <Text style={styles.modalText}>
                Toutes tes données (profil, repas, historique) seront définitivement effacées. Cette action est irréversible.
              </Text>
              <View style={styles.modalRow}>
                <Pressable
                  testID="delete-cancel"
                  style={[styles.modalBtn, styles.modalCancel]}
                  onPress={() => setConfirmDelete(false)}
                  disabled={deleting}
                >
                  <Text style={styles.modalCancelText}>Annuler</Text>
                </Pressable>
                <Pressable
                  testID="delete-confirm"
                  style={[styles.modalBtn, styles.modalDanger, deleting && { opacity: 0.7 }]}
                  onPress={doDelete}
                  disabled={deleting}
                >
                  {deleting ? <ActivityIndicator color={colors.onBrandPrimary} /> : (
                    <Text style={styles.modalDangerText}>Supprimer</Text>
                  )}
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        <View style={styles.bottomBar}>
          <Pressable
            testID="profile-save"
            style={[styles.saveBtn, saving && { opacity: 0.7 }]}
            onPress={save}
            disabled={saving}
          >
            {saving ? <ActivityIndicator color={colors.onBrandPrimary} /> : (
              <Text style={styles.saveText}>Enregistrer</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Section({ title, children }: any) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

function SegmentedRow({ value, onChange, options, testID }: any) {
  return (
    <View style={styles.segment} testID={testID}>
      {options.map((o: any) => {
        const active = value === o.key;
        return (
          <Pressable
            key={o.key}
            testID={`${testID}-${o.key}`}
            onPress={() => onChange(o.key)}
            style={[styles.segmentBtn, active && styles.segmentBtnActive]}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function NumberField({ label, value, onChange, suffix, testID }: any) {
  return (
    <View style={styles.numField}>
      <Text style={styles.numLabel}>{label}</Text>
      <View style={styles.numInputWrap}>
        <TextInput
          testID={`${testID}-input`}
          value={value}
          onChangeText={onChange}
          keyboardType="numeric"
          style={styles.numInput}
        />
        {suffix ? <Text style={styles.numSuffix}>{suffix}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  title: { fontSize: type.xxl, fontWeight: '700', color: colors.onSurface },
  subtitle: { fontSize: type.base, color: colors.muted, marginTop: 2 },
  userCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  avatar: {
    width: 40, height: 40, borderRadius: 20,
    backgroundColor: colors.brandPrimary,
    alignItems: 'center', justifyContent: 'center',
  },
  userName: { fontSize: type.lg, fontWeight: '700', color: colors.onSurface },
  userEmail: { fontSize: type.sm, color: colors.muted, marginTop: 2 },
  nameInput: {
    backgroundColor: colors.surfaceSecondary,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    fontSize: type.lg,
    color: colors.onSurface,
  },
  summary: {
    flexDirection: 'row',
    marginHorizontal: spacing.lg,
    padding: spacing.lg,
    backgroundColor: colors.brandPrimary,
    borderRadius: radius.lg,
    marginTop: spacing.sm,
    alignItems: 'center',
  },
  summaryItem: { flex: 1, alignItems: 'center' },
  summaryLabel: { fontSize: type.sm, color: colors.brandTertiary, fontWeight: '600', letterSpacing: 0.5 },
  summaryValue: { fontSize: 28, color: colors.onBrandPrimary, fontWeight: '800', marginTop: 4 },
  summaryUnit: { fontSize: type.sm, color: colors.brandTertiary, marginTop: 2 },
  sumDivider: { width: 1, height: 40, backgroundColor: colors.brandSecondary },
  section: { marginHorizontal: spacing.lg, marginTop: spacing.lg },
  sectionTitle: { fontSize: type.base, fontWeight: '700', color: colors.onSurface, marginBottom: spacing.sm },
  segment: { flexDirection: 'row', backgroundColor: colors.surfaceTertiary, borderRadius: radius.pill, padding: 4 },
  segmentBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: radius.pill },
  segmentBtnActive: { backgroundColor: colors.brandPrimary },
  segmentText: { color: colors.onSurface, fontWeight: '600' },
  segmentTextActive: { color: colors.onBrandPrimary },
  row: { flexDirection: 'row', paddingHorizontal: spacing.lg, gap: spacing.sm, marginTop: spacing.md },
  numField: { flex: 1 },
  numLabel: { fontSize: type.sm, color: colors.onSurface, fontWeight: '600', marginBottom: 6 },
  numInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.surfaceSecondary,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
  },
  numInput: { flex: 1, paddingVertical: 12, fontSize: type.lg, color: colors.onSurface },
  numSuffix: { color: colors.muted, fontSize: type.sm, marginLeft: 4 },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceTertiary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipActive: { backgroundColor: colors.brandPrimary, borderColor: colors.brandPrimary },
  chipText: { color: colors.onSurface, fontWeight: '600' },
  chipTextActive: { color: colors.onBrandPrimary },
  bottomBar: {
    position: 'absolute',
    left: 0, right: 0, bottom: 0,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: 0.5,
  },
  saveBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 16,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  saveText: { color: colors.onBrandPrimary, fontWeight: '700', fontSize: type.lg },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    paddingVertical: 14,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.error,
  },
  deleteText: { color: colors.error, fontWeight: '700', fontSize: type.base },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
  },
  modalTitle: { fontSize: type.xl, fontWeight: '700', color: colors.onSurface },
  modalText: { fontSize: type.base, color: colors.muted, marginTop: spacing.sm, lineHeight: 22 },
  modalRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.lg },
  modalBtn: { flex: 1, paddingVertical: 14, borderRadius: radius.pill, alignItems: 'center' },
  modalCancel: { backgroundColor: colors.surfaceTertiary },
  modalCancelText: { color: colors.onSurface, fontWeight: '700' },
  modalDanger: { backgroundColor: colors.error },
  modalDangerText: { color: colors.onBrandPrimary, fontWeight: '700' },
});
