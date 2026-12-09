import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, ActivityIndicator, Platform, Alert, Image } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@react-native-vector-icons/ionicons';
import * as AppleAuthentication from 'expo-apple-authentication';
import { useAuth } from '@/src/auth';
import { colors, radius, spacing, type } from '@/src/theme';

export default function LoginScreen() {
  const { signIn, signInWithApple } = useAuth();
  const [busy, setBusy] = useState(false);
  const [appleReady, setAppleReady] = useState(false);

  useEffect(() => {
    let mounted = true;
    if (Platform.OS === 'ios') {
      AppleAuthentication.isAvailableAsync()
        .then((v) => { if (mounted) setAppleReady(v); })
        .catch(() => {});
    }
    return () => { mounted = false; };
  }, []);

  const onGoogle = async () => {
    setBusy(true);
    try { await signIn(); } finally { setBusy(false); }
  };

  const onApple = async () => {
    setBusy(true);
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) {
        Alert.alert('Erreur', 'Aucun token reçu d\'Apple');
        return;
      }
      const fullName = credential.fullName
        ? [credential.fullName.givenName, credential.fullName.familyName].filter(Boolean).join(' ').trim()
        : null;
      await signInWithApple({
        identity_token: credential.identityToken,
        email: credential.email || null,
        full_name: fullName || null,
      });
    } catch (e: any) {
      if (e?.code === 'ERR_REQUEST_CANCELED') {
        // silent cancel
      } else {
        Alert.alert('Connexion Apple échouée', e?.message || 'Erreur inconnue');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} testID="login-screen">
      <View style={styles.top}>
        <Image
          source={require('../assets/images/nutrack-logo.png')}
          style={styles.logoImg}
          resizeMode="contain"
        />
        <Text style={styles.brand}>Nutrack</Text>
        <Text style={styles.tagline}>Suivi macros & kcal en toute simplicité</Text>
      </View>

      <View style={styles.middle}>
        <Feature icon="pie-chart-outline" title="Objectifs personnalisés" text="Calcul automatique BMR/TDEE" />
        <Feature icon="camera-outline" title="Analyse par photo" text="Estime les macros d'un plat en 1 clic" />
        <Feature icon="calendar-outline" title="Historique complet" text="Retour sur toutes tes journées" />
      </View>

      <View style={styles.bottom}>
        <Pressable
          testID="login-google-btn"
          style={[styles.googleBtn, busy && { opacity: 0.7 }]}
          disabled={busy}
          onPress={onGoogle}
        >
          {busy ? (
            <ActivityIndicator color={colors.onSurface} />
          ) : (
            <>
              <Ionicons name="logo-google" size={20} color={colors.onSurface} />
              <Text style={styles.googleText}>Continuer avec Google</Text>
            </>
          )}
        </Pressable>

        {Platform.OS === 'ios' && appleReady ? (
          <View style={{ marginTop: spacing.md }} testID="login-apple-wrap">
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
              cornerRadius={999}
              style={styles.appleBtn}
              onPress={onApple}
            />
          </View>
        ) : null}

        <Text style={styles.legal}>En continuant tu acceptes nos conditions d'utilisation.</Text>
      </View>
    </SafeAreaView>
  );
}

function Feature({ icon, title, text }: any) {
  return (
    <View style={styles.feature}>
      <View style={styles.featureIcon}>
        <Ionicons name={icon} size={20} color={colors.brandPrimary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.featureTitle}>{title}</Text>
        <Text style={styles.featureText}>{text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.surface, paddingHorizontal: spacing.lg },
  top: { alignItems: 'center', marginTop: spacing.xxxl },
  logoImg: { width: 104, height: 104, marginBottom: spacing.md },
  brand: { fontSize: 32, fontWeight: '800', color: colors.onSurface, letterSpacing: -0.5 },
  tagline: { fontSize: type.lg, color: colors.muted, marginTop: 6, textAlign: 'center' },
  middle: { flex: 1, justifyContent: 'center', gap: spacing.md },
  feature: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md,
    backgroundColor: colors.surfaceSecondary,
    borderRadius: radius.md, padding: spacing.lg,
    borderWidth: 1, borderColor: colors.border,
  },
  featureIcon: {
    width: 40, height: 40, borderRadius: radius.md,
    backgroundColor: colors.brandTertiary,
    alignItems: 'center', justifyContent: 'center',
  },
  featureTitle: { fontSize: type.base, fontWeight: '700', color: colors.onSurface },
  featureText: { fontSize: type.sm, color: colors.muted, marginTop: 2 },
  bottom: { paddingBottom: spacing.xl },
  googleBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: colors.surfaceSecondary,
    borderColor: colors.borderStrong, borderWidth: 1,
    paddingVertical: 16, borderRadius: radius.pill,
  },
  googleText: { fontSize: type.lg, fontWeight: '700', color: colors.onSurface },
  appleBtn: { width: '100%', height: 52 },
  legal: { fontSize: 11, color: colors.muted, textAlign: 'center', marginTop: spacing.md },
});
