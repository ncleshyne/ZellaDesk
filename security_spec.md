# Delta Zero Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict Workspace Ownership:** Every subcollection document (`trades`, `playbooks`, `tags`, `dailyJournals`) under `/users/{userId}` belongs exclusively to `userId == request.auth.uid`, with `request.auth.token.email_verified == true`.
2. **Master Gate Sync:** Every single-document subcollection operation (`get`, `create`, `update`, `delete`) verifies that `/users/{userId}` exists and `uid == request.auth.uid`.
3. **No PII Exposure:** `/users/{userId}` stores only `{ uid, seeded, startingBalance?, createdAt, updatedAt }` with `allow list: if false;`.
4. **Immutable Ownership & Identity:** `id`, `ownerId`, and `createdAt` cannot be modified after document creation; `symbol`, `assetClass`, `side`, `broker`, and `isSample` are also immutable on trade updates.
5. **Server Timestamp Integrity:** `createdAt == request.time` on creation and `updatedAt == request.time` on every write.
6. **Bounded Payloads & Arrays:** All strings enforce `.size()` bounds, all IDs match `^[a-zA-Z0-9_\-]+$`, `executions` is bounded (`<= 500`), `setupTags`/`mistakeTags` (`<= 20`), `rules` (`<= 50`), and `screenshots` (`<= 5`, max 250KB each).
7. **Zero-Trust List Queries:** All `allow list` rules explicitly enforce `resource.data.ownerId == request.auth.uid` without `get()`/`exists()` calls.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read/Write:** Request with `request.auth == null` reading `/users/u1/trades`. -> `PERMISSION_DENIED`
2. **Unverified Email Write:** Request with `email_verified: false` creating `/users/u1/trades/t1`. -> `PERMISSION_DENIED`
3. **Cross-Tenant Identity Spoofing:** Signed-in user `u2` attempting to read or write `/users/u1/trades/t1`. -> `PERMISSION_DENIED`
4. **OwnerId Hijack on Create:** Signed-in user `u1` creating `/users/u1/trades/t1` with `ownerId: "u2"`. -> `PERMISSION_DENIED`
5. **Shadow / Ghost Field Injection:** Creating a trade with an unexpected field `isAdmin: true` or `shadow: 1`. -> `PERMISSION_DENIED`
6. **ID Poisoning:** Creating a trade at `/users/u1/trades/invalid..id/with/../../1500chars` or mismatching `data.id != tradeId`. -> `PERMISSION_DENIED`
7. **Immutable Owner Mutation:** Updating `/users/u1/trades/t1` to change `ownerId` or `createdAt` or `symbol`. -> `PERMISSION_DENIED`
8. **Forged Timestamp:** Creating or updating a trade with client-supplied ISO string or past timestamp instead of `request.time`. -> `PERMISSION_DENIED`
9. **Array / Payload Exhaustion (Denial of Wallet):** Submitting `setupTags` with 25 items or `executions` with 501 items or a `preMarketPlan` string > 10,000 chars. -> `PERMISSION_DENIED`
10. **Invalid Enum Injection:** Submitting `assetClass: "MEMECOIN"`, `side: "BOTH"`, `status: "PENDING"`, or `mood: "RECKLESS"`. -> `PERMISSION_DENIED`
11. **Users Collection Enumeration:** Calling `list` on `/users` to scrape workspace IDs. -> `PERMISSION_DENIED`
12. **Blanket List Without Owner Filter:** Attempting a list query on `/users/u1/trades` by another user `u2` even with a forged query. -> `PERMISSION_DENIED`
