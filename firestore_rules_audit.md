# Firestore Security Rules Verification Matrix

All rules in `firestore.rules` enforce the Dirty Dozen invariants from `security_spec.md`:

| # | Attack Scenario | Rule Gate | Result |
|---|-----------------|-----------|--------|
| 1 | Owner spoofing on form create (`ownerId != request.auth.uid`) | `incoming().ownerId == request.auth.uid` | DENIED |
| 2 | Unauthenticated list `/forms` | `isSignedIn() && resource.data.ownerId == request.auth.uid` | DENIED |
| 3 | Cross-tenant list `/forms` | `resource.data.ownerId == request.auth.uid` | DENIED |
| 4 | Shadow field injection (`isAdmin: true`) | `keys().hasOnly(...)` | DENIED |
| 5 | Unauthenticated upload to `/forms/{f}/assets/{a}` | `isVerifiedUser() && incoming().ownerId == request.auth.uid` | DENIED |
| 6 | Asset photo tampering (`update`) | `allow update: if false;` | DENIED |
| 7 | PII leak on submission `get` / `list` | `isSignedIn() && existing().formOwnerId == request.auth.uid` | DENIED |
| 8 | Unlocked submission forgery (`isLocked: false`) | `incoming().isLocked == true` | DENIED |
| 9 | Submission on closed form | `get(...).data.status == 'active'` | DENIED |
| 10 | Forged `formOwnerId` on submission | `incoming().formOwnerId == get(...).data.ownerId` | DENIED |
| 11 | Post-submit feedback edit | `affectedKeys().hasOnly(['sheetSynced', 'sheetSyncedRow'])` | DENIED |
| 12 | Oversized ID or client-forged timestamp | `isValidId()` + `== request.time` | DENIED |
