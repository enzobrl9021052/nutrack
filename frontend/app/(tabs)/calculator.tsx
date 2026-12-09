import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { api } from '@/src/api';
import { colors, radius, spacing, type } from '@/src/theme';

export default function CalculatorScreen() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const reset = () => {
    setName('');
    setKcal('');
    setProtein('');
    setCarbs('');
    setFat('');
  };

  const submit = async () => {
    if (!name.trim() || !kcal.trim()) {
      Alert.alert('Champs requis', 'Merci de renseigner un nom et les kcal.');
      return;
    }
    setSubmitting(true);
    try {
      await api.addMeal({
        name: name.trim(),
        kcal: parseFloat(kcal) || 0,
        protein: parseFloat(protein) || 0,
        carbs: parseFloat(carbs) || 0,
        fat: parseFloat(fat) || 0,
        source: 'manual',
      });
      reset();
      router.push('/(tabs)');
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Ajout impossible');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']} testID="calculator-screen">
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={{ paddingBottom: 160 }} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Text style={styles.title}>Ajouter un aliment</Text>
            <Text style={styles.subtitle}>Saisis les valeurs nutritionnelles</Text>
          </View>

          <Field label="Nom de l'aliment" testID="calc-name">
            <TextInput
              testID="calc-name-input"
              value={name}
              onChangeText={setName}
              placeholder="Ex : Poulet grillé"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
          </Field>
          <Field label="Calories (kcal)" testID="calc-kcal">
            <TextInput
              testID="calc-kcal-input"
              value={kcal}
              onChangeText={setKcal}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
          </Field>
          <View style={styles.row}>
            <Field label="Protéines (g)" flex testID="calc-protein">
              <TextInput
                testID="calc-protein-input"
                value={protein}
                onChangeText={setProtein}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.muted}
                style={styles.input}
              />
            </Field>
            <Field label="Glucides (g)" flex testID="calc-carbs">
              <TextInput
                testID="calc-carbs-input"
                value={carbs}
                onChangeText={setCarbs}
                keyboardType="decimal-pad"
                placeholder="0"
                placeholderTextColor={colors.muted}
                style={styles.input}
              />
            </Field>
          </View>
          <Field label="Lipides (g)" testID="calc-fat">
            <TextInput
              testID="calc-fat-input"
              value={fat}
              onChangeText={setFat}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={colors.muted}
              style={styles.input}
            />
          </Field>
        </ScrollView>

        <View style={styles.bottomBar}>
          <Pressable
            testID="calc-submit"
            style={[styles.submit, submitting && { opacity: 0.7 }]}
            disabled={submitting}
            onPress={submit}
          >
            {submitting ? (
              <ActivityIndicator color={colors.onBrandPrimary} />
            ) : (
              <Text style={styles.submitText}>Ajouter au journal</Text>
            )}
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Field({ label, children, flex, testID }: any) {
  return (
    <View style={[styles.field, flex && { flex: 1 }]} testID={testID}>
      <Text style={styles.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  title: { fontSize: type.xxl, fontWeight: '700', color: colors.onSurface },
  subtitle: { fontSize: type.base, color: colors.muted, marginTop: 2 },
  field: { marginHorizontal: spacing.lg, marginTop: spacing.md },
  fieldLabel: { fontSize: type.sm, fontWeight: '600', color: colors.onSurface, marginBottom: 6 },
  input: {
    backgroundColor: colors.surfaceSecondary,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: 14,
    fontSize: type.lg,
    color: colors.onSurface,
  },
  row: { flexDirection: 'row', gap: spacing.md, paddingRight: spacing.lg, marginRight: -spacing.lg },
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    padding: spacing.lg,
    paddingBottom: spacing.xl,
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    borderTopWidth: 0.5,
  },
  submit: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 16,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  submitText: { color: colors.onBrandPrimary, fontWeight: '700', fontSize: type.lg },
});
