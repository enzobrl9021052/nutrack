# MacroTrack — Product Requirements

## Vision
Application mobile Expo pour suivre les macros/kcal au quotidien avec analyse IA de photos de repas.

## Écrans (5 onglets)
1. **Accueil** — anneau de progression kcal + barres macros (protéines/glucides/lipides) + liste des repas du jour
2. **Calculatrice** — saisie manuelle d'un aliment (nom, kcal, P/G/L) ajouté au journal
3. **Photo** — capture / galerie → analyse Gemini 3 Flash → chips résultat → ajout au journal
4. **Calendrier** — grille mensuelle, indicateurs de progression par jour, détail au tap
5. **Compte** — profil (sexe, âge, taille, poids, activité, objectif) avec BMR/TDEE auto

## Stack
- **Frontend**: Expo Router (file-based), react-native-svg, expo-image-picker, expo-image
- **Backend**: FastAPI + Motor (MongoDB)
- **IA**: Gemini 3 Flash Preview via emergentintegrations (EMERGENT_LLM_KEY)

## Endpoints
- `GET/PUT /api/profile`
- `GET/POST/DELETE /api/meals`
- `GET /api/summary?date=`
- `GET /api/calendar?start=&end=`
- `POST /api/photo/analyze` (image_base64)

## Modèle utilisateur
MVP single-user (user_id = "me"), pas d'authentification.

## Design
Palette moderne/minimaliste (moss green #3A4036 + off-white #F9F9F8, couleurs sémantiques success/warning/info pour macros).

## Update (June 2026) — App 100% gratuite
- RevenueCat removed entirely (react-native-purchases, paywall screen, SubscriptionProvider).
- AI photo analysis and full calendar history unlocked for all users; Premium CTA removed from profile.
- Account deletion: DELETE /api/account (removes user, profile, meals, sessions); "Supprimer mon compte" button + confirmation modal at bottom of Profile tab.
