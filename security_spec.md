# Security Specification — SOIE Product Finalisation Form

## 1. Data Invariants
1. A `UserPreference` document at `/users/{userId}` can only be read, created, or updated by the authenticated user whose `request.auth.uid == userId`.
2. A `ProductForm` at `/forms/{formId}` contains NO creator PII (`email`). It may be fetched individually (`get`) by anyone possessing the unguessable `formId` link, but `list` queries are strictly restricted to `resource.data.ownerId == request.auth.uid`.
3. A `FormAsset` at `/forms/{formId}/assets/{assetId}` is immutable after creation (`allow update: if false`), belongs strictly to the parent form's owner, and may only be fetched individually by ID. Maximum `dataUrl` size is 360,000 bytes to stay safely under Firestore's 1 MB document limit.
4. A `FormSubmission` at `/forms/{formId}/submissions/{submissionId}` contains customer PII (`customerName`, `customerEmail`). Therefore, `get`, `list`, and `delete` are strictly restricted to the parent form owner (`formOwnerId == request.auth.uid`). External unauthenticated customers may only `create` a submission when the parent form exists and has `status == 'active'`, with `isLocked == true`, `sheetSynced == false`, and `submittedAt == request.time`.
5. Once submitted, feedback content, garment specs, comments, reasons, color counts, and digital signature are **permanently immutable** (`allow update` only allows the form owner to toggle `sheetSynced` and `sheetSyncedRow`).
6. All `specItems` and `itemFeedback` arrays are bounded to `size() <= 12`.
7. All document IDs (`userId`, `formId`, `assetId`, `submissionId`) must satisfy `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `size() <= 128`).

## 2. The "Dirty Dozen" Attack Payloads
1. **Owner Spoofing on Form Create**: Authenticated User A creates `/forms/f1` with `ownerId: "userB"`. Expected: `PERMISSION_DENIED`.
2. **Unauthenticated Form Listing**: Anonymous user lists `/forms` to scrape all POs. Expected: `PERMISSION_DENIED`.
3. **Cross-Tenant Form Read (List)**: Authenticated User B queries `/forms` where `ownerId == "userA"`. Expected: `PERMISSION_DENIED`.
4. **Shadow Field Injection on Form**: Creator adds `isAdmin: true` to `/forms/f1`. Expected: `PERMISSION_DENIED` (`hasOnly`).
5. **Unauthenticated Asset Upload**: Anonymous user creates `/forms/f1/assets/a1` to replace garment photo. Expected: `PERMISSION_DENIED`.
6. **Asset Tampering (Update)**: Creator or customer tries to `update` an existing `/forms/f1/assets/a1`. Expected: `PERMISSION_DENIED` (`allow update: if false`).
7. **PII Leak on Submissions Get**: Anonymous user or User B tries to `get` or `list` `/forms/f1/submissions/s1` containing customer email. Expected: `PERMISSION_DENIED`.
8. **Unlocked Submission Forgery**: Customer creates submission with `isLocked: false`. Expected: `PERMISSION_DENIED`.
9. **Closed Form Submission**: Customer creates submission on a form whose parent `status == 'closed'`. Expected: `PERMISSION_DENIED`.
10. **Forged Owner Binding on Submission**: Customer creates submission under `f1` (owned by User A) with `formOwnerId: "userB"`. Expected: `PERMISSION_DENIED`.
11. **Post-Submit Feedback Mutation**: Customer or owner tries to modify `overallStatus`, `itemFeedback`, `customerEmail`, or `signatureDataUrl` after submission. Expected: `PERMISSION_DENIED`.
12. **Resource Poisoning (Oversized ID / Backdated Timestamp)**: Attacker writes a 300-char doc ID or sets `submittedAt` to a client timestamp in the past. Expected: `PERMISSION_DENIED`.
