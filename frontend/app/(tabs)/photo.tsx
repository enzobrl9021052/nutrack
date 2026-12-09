import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ActivityIndicator,
  Alert,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import Ionicons from '@react-native-vector-icons/ionicons';
import { useRouter } from 'expo-router';
import { api } from '@/src/api';
import { colors, radius, spacing, type } from '@/src/theme';

export default function PhotoScreen() {
  const router = useRouter();
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [imageB64, setImageB64] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [result, setResult] = useState<any>(null);
  const [adding, setAdding] = useState(false);

  const pickFromLibrary = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission requise', 'Autorise l\'accès à la galerie pour continuer.');
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.7,
      base64: true,
    });
    if (!res.canceled && res.assets?.[0]) {
      handleAsset(res.assets[0]);
    }
  };

  const pickFromCamera = async () => {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission requise', 'Autorise l\'accès à l\'appareil photo.');
      return;
    }
    const res = await ImagePicker.launchCameraAsync({
      quality: 0.7,
      base64: true,
    });
    if (!res.canceled && res.assets?.[0]) {
      handleAsset(res.assets[0]);
    }
  };

  const handleAsset = (asset: ImagePicker.ImagePickerAsset) => {
    setImageUri(asset.uri);
    setImageB64(asset.base64 || null);
    setResult(null);
  };

  const analyze = async () => {
    if (!imageB64) {
      Alert.alert('Aucune image', 'Choisis ou prends une photo d\'abord.');
      return;
    }
    setAnalyzing(true);
    setResult(null);
    try {
      const r = await api.analyzePhoto(imageB64);
      setResult(r);
    } catch (e: any) {
      Alert.alert('Analyse échouée', e?.message || 'Erreur');
    } finally {
      setAnalyzing(false);
    }
  };

  const addToJournal = async () => {
    if (!result) return;
    setAdding(true);
    try {
      await api.addMeal({
        name: result.name,
        kcal: result.kcal,
        protein: result.protein,
        carbs: result.carbs,
        fat: result.fat,
        source: 'photo',
      });
      setImageUri(null);
      setImageB64(null);
      setResult(null);
      router.push('/(tabs)');
    } catch (e: any) {
      Alert.alert('Erreur', e?.message || 'Ajout impossible');
    } finally {
      setAdding(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} edges={['top']} testID="photo-screen">
      <ScrollView contentContainerStyle={{ paddingBottom: 160 }}>
        <View style={styles.header}>
          <Text style={styles.title}>Analyse par photo</Text>
          <Text style={styles.subtitle}>Prends une photo, l'IA estime les macros</Text>
        </View>

        <View style={styles.heroWrap}>
          {imageUri ? (
            <Image source={{ uri: imageUri }} style={styles.hero} contentFit="cover" testID="photo-preview" />
          ) : (
            <View style={[styles.hero, styles.heroPlaceholder]}>
              <Ionicons name="image-outline" size={56} color={colors.muted} />
              <Text style={styles.placeholderText}>Aucune photo sélectionnée</Text>
            </View>
          )}
        </View>

        <View style={styles.actionRow}>
          <Pressable testID="photo-camera-btn" style={styles.actionBtn} onPress={pickFromCamera}>
            <Ionicons name="camera-outline" size={22} color={colors.onSurface} />
            <Text style={styles.actionText}>Caméra</Text>
          </Pressable>
          <Pressable testID="photo-library-btn" style={styles.actionBtn} onPress={pickFromLibrary}>
            <Ionicons name="images-outline" size={22} color={colors.onSurface} />
            <Text style={styles.actionText}>Galerie</Text>
          </Pressable>
        </View>

        {imageUri && !result ? (
          <Pressable
            testID="photo-analyze-btn"
            style={[styles.analyzeBtn, analyzing && { opacity: 0.7 }]}
            onPress={analyze}
            disabled={analyzing}
          >
            {analyzing ? (
              <>
                <ActivityIndicator color={colors.onBrandPrimary} />
                <Text style={styles.analyzeText}>Analyse par IA en cours...</Text>
              </>
            ) : (
              <>
                <Ionicons name="sparkles-outline" size={20} color={colors.onBrandPrimary} />
                <Text style={styles.analyzeText}>Analyser avec Gemini</Text>
              </>
            )}
          </Pressable>
        ) : null}

        {result ? (
          <View style={styles.resultCard} testID="photo-result">
            <Text style={styles.resultName}>{result.name}</Text>
            {result.confidence ? (
              <Text style={styles.resultConf}>Confiance : {result.confidence}</Text>
            ) : null}
            <View style={styles.chipRow}>
              <Chip label="Kcal" value={Math.round(result.kcal)} />
              <Chip label="P" value={`${Math.round(result.protein)}g`} />
              <Chip label="G" value={`${Math.round(result.carbs)}g`} />
              <Chip label="L" value={`${Math.round(result.fat)}g`} />
            </View>
            {result.notes ? <Text style={styles.notes}>{result.notes}</Text> : null}
            <Pressable
              testID="photo-add-btn"
              style={[styles.addBtn, adding && { opacity: 0.7 }]}
              disabled={adding}
              onPress={addToJournal}
            >
              {adding ? (
                <ActivityIndicator color={colors.onBrandPrimary} />
              ) : (
                <Text style={styles.addBtnText}>Ajouter aux macros</Text>
              )}
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Chip({ label, value }: { label: string; value: any }) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipLabel}>{label}</Text>
      <Text style={styles.chipValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface },
  header: { paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.sm },
  title: { fontSize: type.xxl, fontWeight: '700', color: colors.onSurface },
  subtitle: { fontSize: type.base, color: colors.muted, marginTop: 2 },
  heroWrap: { paddingHorizontal: spacing.lg, marginTop: spacing.sm },
  hero: {
    width: '100%',
    height: 260,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceTertiary,
  },
  heroPlaceholder: { alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong },
  placeholderText: { color: colors.muted, marginTop: 8 },
  actionRow: { flexDirection: 'row', gap: spacing.md, paddingHorizontal: spacing.lg, marginTop: spacing.md },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.surfaceSecondary,
    paddingVertical: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
  },
  actionText: { fontWeight: '600', color: colors.onSurface },
  analyzeBtn: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    backgroundColor: colors.brandPrimary,
    paddingVertical: 16,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  analyzeText: { color: colors.onBrandPrimary, fontWeight: '700', fontSize: type.lg },
  resultCard: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceSecondary,
    borderWidth: 1,
    borderColor: colors.border,
  },
  resultName: { fontSize: type.xl, fontWeight: '700', color: colors.onSurface },
  resultConf: { fontSize: type.sm, color: colors.muted, marginTop: 2 },
  chipRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md, flexWrap: 'wrap' },
  chip: {
    backgroundColor: colors.brandTertiary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  chipLabel: { fontSize: 10, color: colors.brandPrimary, fontWeight: '600', letterSpacing: 0.5 },
  chipValue: { fontSize: type.base, color: colors.brandPrimary, fontWeight: '700' },
  notes: { marginTop: spacing.md, fontSize: type.sm, color: colors.muted, fontStyle: 'italic' },
  addBtn: {
    marginTop: spacing.lg,
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: radius.pill,
    alignItems: 'center',
  },
  addBtnText: { color: colors.onBrandPrimary, fontWeight: '700', fontSize: type.lg },
});
