## Apple Sign-In Testing Notes

Real end-to-end Apple Sign-In requires:
- A real iOS device (Expo Go or standalone build)
- A real Apple ID
- A real `identityToken` from Apple's servers

For automated backend testing:
1. `POST /api/auth/apple` with invalid/malformed `identity_token` → 401
2. `POST /api/auth/apple` with missing token → 400/422
3. Seed a user + user_sessions row in MongoDB, then hit `/api/auth/me` with Bearer — verify authenticated flow (already covered by test_auth.py).

Environment variable:
- `APPLE_AUDIENCES` must include both the iOS bundle identifier and `host.exp.Exponent` (Expo Go). Current value: `com.emergent.macrotracker.mnmmb1,host.exp.Exponent`.

The `AppleAuthenticationButton` renders **only on iOS** where `AppleAuthentication.isAvailableAsync()` returns true. On Android/web it is hidden — only Google Auth is shown.
