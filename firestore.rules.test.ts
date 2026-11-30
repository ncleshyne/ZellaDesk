/**
 * Phase 0 TDD Adversarial Test Vectors ("Dirty Dozen") & Rule Invariant Assertions.
 * Mirrors the exact constraints enforced in firestore.rules and firebase-blueprint.json.
 */

export interface AdversarialVector {
  name: string;
  collection: 'users' | 'trades' | 'playbooks' | 'tags' | 'dailyJournals';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_VECTORS: AdversarialVector[] = [
  {
    name: '1. Unauthenticated read on trades',
    collection: 'trades',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '2. Unverified email create on trades',
    collection: 'trades',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'trd_1', ownerId: 'u1', symbol: 'XAUUSD' },
  },
  {
    name: '3. Cross-tenant access by another UID',
    collection: 'trades',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '4. OwnerId mismatch on create',
    collection: 'trades',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'trd_1', ownerId: 'attacker_uid', symbol: 'EURUSD' },
  },
  {
    name: '5. Shadow field injection (isAdmin)',
    collection: 'playbooks',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'pb_1', ownerId: 'u1', name: 'Test', isAdmin: true },
  },
  {
    name: '6. Invalid document ID poisoning',
    collection: 'tags',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'bad id with spaces!!', ownerId: 'u1', name: 'FOMO' },
  },
  {
    name: '7. Mutating immutable symbol/ownerId on trade update',
    collection: 'trades',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerId: 'u2', symbol: 'BTCUSD' },
  },
  {
    name: '8. Client-forged createdAt timestamp instead of request.time',
    collection: 'dailyJournals',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'daily_2026-11-29', ownerId: 'u1', createdAt: '2020-01-01T00:00:00Z' },
  },
  {
    name: '9. Oversized array (> 20 setupTags)',
    collection: 'trades',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: {
      setupTags: Array.from({ length: 25 }, (_, i) => `tag_${i}`),
    },
  },
  {
    name: '10. Invalid enum value in mood or assetClass',
    collection: 'dailyJournals',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { id: 'daily_2026-11-29', ownerId: 'u1', mood: 'YOLO' },
  },
  {
    name: '11. Enumerating /users collection via list',
    collection: 'users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    name: '12. Oversized screenshot (> 250KB) in journal',
    collection: 'trades',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: {
      journal: {
        screenshots: ['x'.repeat(260000)],
      },
    },
  },
];
