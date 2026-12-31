# Security Specification — Ittefaq Homeo Clinic Firestore Rules

## 1. Data Invariants
1. **Default Deny**: Any unmatched collection or document is denied read and write.
2. **Verified Identity**: All reads and writes require a signed-in user with `request.auth.token.email_verified == true`.
3. **Clinic Isolation & PII Protection**: Patient PII (`patients`), receipts (`sales`), stock (`stock`), and purchases (`purchases`) under `/clinics/{clinicId}/...` are readable and writable ONLY by verified members listed in `/clinics/{clinicId}/members/{request.auth.uid}` (or the bootstrapped Clinic Admin for `ittefaq-homeo-main`).
4. **Role-Based Permissions**:
   - `admin`: Full access including clinic updates, inviting/removing members, and deleting patients/receipts/stock.
   - `doctor`: Read/create/update patients, visits, stock, purchases, sales; delete visits/stock; cannot manage staff or clinic ownership.
   - `staff`: Read patients/stock/sales/purchases; create sales, purchases, and stock adjustments; cannot delete patients or void sales receipts or manage staff.
5. **No Self-Assigned Privileges**: A user cannot assign themselves `admin` or join a clinic without an active, email-matching invite created by a clinic admin (except the bootstrapped admin `abdullaharian247@gmail.com` on `ittefaq-homeo-main`).
6. **Immutable Idempotency Ledger (`syncOps`)**: Operation markers cannot be updated or deleted, preventing duplicate replay of offline transactions.
7. **Strict Validation & Size Bounds**: Every document ID matches `^[a-zA-Z0-9_\-]+$` (<= 128 chars), every string has explicit length bounds, arrays are bounded (`visits <= 200`, `items <= 100`), `hasAll` + `hasOnly` prevents shadow fields, and server timestamps (`request.time`) enforce temporal integrity.

## 2. Adversarial Payloads ("Dirty Dozen")
1. **Unauthenticated PII Read**: Unauthenticated client calls `get(/clinics/ittefaq-homeo-main/patients/pat-1)` -> `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Signed-in user with `email_verified: false` claiming admin email attempts read/write -> `PERMISSION_DENIED`.
3. **Non-Member Cross-Clinic Scrape**: Signed-in verified user not in `members` runs `list(/clinics/ittefaq-homeo-main/patients)` -> `PERMISSION_DENIED`.
4. **Self-Privilege Escalation**: Signed-in `staff` member attempts `update` on `/clinics/ittefaq-homeo-main/members/{uid}` changing `role` to `'admin'` -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on Patient**: Member submits valid patient payload plus ghost field `isAdmin: true` -> `PERMISSION_DENIED` (`keys().hasOnly(...)`).
6. **Oversized ID Poisoning**: Member tries `create` at `/clinics/ittefaq-homeo-main/patients/${'a'.repeat(300)}` -> `PERMISSION_DENIED` (`isValidId`).
7. **Unbounded Array Resource Exhaustion**: Member submits patient with `visits` array of 201+ items -> `PERMISSION_DENIED`.
8. **Fake Server Timestamp**: Member submits `serverCreatedAt` set to past timestamp instead of `request.time` -> `PERMISSION_DENIED`.
9. **Immutable Field Tamper (`createdByUid` / `clinicId`)**: Member tries to change `clinicId` or `createdByUid` on `update` -> `PERMISSION_DENIED`.
10. **Staff Voiding Sale Receipt**: `staff` role attempts `delete` on `/clinics/ittefaq-homeo-main/sales/sale-1` -> `PERMISSION_DENIED`.
11. **Invite Hijack with Different Email**: User A attempts to claim an invite issued for User B's email -> `PERMISSION_DENIED`.
12. **Idempotency Marker Deletion/Overwrite**: Member tries `update` or `delete` on `/clinics/ittefaq-homeo-main/syncOps/op-1` -> `PERMISSION_DENIED`.
