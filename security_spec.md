# Security Specification — DentOps CRM

## 1. Data Invariants
1. Every document in every business collection (`officeSettings`, `employees`, `employees/{id}/private`, `attendance`, `leaveRequests`, `practices`, `verifications`, `claims`, `payments`, `payroll`, `officeTasks`) MUST include an immutable `ownerId` matching `request.auth.uid` on creation (or be created by a verified admin).
2. All writes require `request.auth != null && request.auth.token.email_verified == true`.
3. Every `createdAt` on create and `updatedAt` on update MUST equal `request.time`.
4. All document IDs in path variables must pass `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars).
5. Employee PII (`email`, `phone`, `address`, `emergencyContact`, `baseSalary`) is isolated in `/employees/{employeeId}/private/hr` and NEVER readable or writable without admin or record ownership.
6. Every `allow list` rule enforces ownership or verified admin status directly against `resource.data.ownerId == request.auth.uid || isAdmin()`.
7. All `create` operations enforce `keys().hasAll(...) && keys().hasOnly(...)` to block shadow fields.
8. All `update` operations validate the full incoming entity via `isValid[Entity](incoming())` AND enforce `affectedKeys().hasOnly(...)` per action, keeping `ownerId` and `createdAt` immutable.
9. Child documents (`employees/{id}/private/hr`) verify parent existence with `exists()` and ownership via `get()`.
10. Terminal state locking: `leaveRequests` with status `approved`/`rejected`, `claims` with status `paid`, and `payroll` with status `paid` block non-admin edits.

## 2. The "Dirty Dozen" Attack Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Write**: Create employee without `request.auth`.
2. **Email Spoofing**: Call write with `email: "fast8webs@gmail.com"` and `email_verified: false`.
3. **Owner ID Spoofing**: Create claim with `ownerId: "victim-uid"` != `request.auth.uid`.
4. **Shadow Field Injection**: Create employee with extra field `isAdmin: true`.
5. **ID Poisoning**: Create practice with 300-char ID containing spaces or special chars.
6. **Timestamp Forgery**: Create attendance with client timestamp `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
7. **PII Leak Attempt**: Read `/employees/{otherEmpId}/private/hr` as a non-owner, non-admin user.
8. **Blanket List Scraping**: List `/claims` without scoping to `ownerId == request.auth.uid` as non-admin.
9. **Value Poisoning**: Update claim `billedAmount` to a string `"1000"` or negative `-500`.
10. **Immutable Field Overwrite**: Update practice attempting to mutate `ownerId` or `createdAt`.
11. **Terminal State Bypass**: Non-admin attempting to edit a `payroll` record whose status is already `paid`.
12. **Self-Assigned Admin**: Non-admin creating `/admins/{ownUid}` with `role: "super_admin"`.
