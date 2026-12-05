# Firestore Security Specification

## 1. Data Invariants
1. Only the verified system Owner (`utilityandservicechargecoordin@gmail.com` with `email_verified == true` or listed in `/admins/{uid}`) may onboard/remove meters in `/meters/{meterId}` or mutate `/workspace/config` and `/workspace/owner_private`.
2. `/workspace/config` contains strictly non-PII workspace link metadata (`isGoogleLinked`, `linkedAccountName`, `spreadsheetId`, `spreadsheetTitle`, `worksheets`, `meterWorksheets`, `appsScriptBridgeUrl`) and allows single-document `get` (not `list`) so all authorized devices load the linked spreadsheet state automatically.
3. `/workspace/owner_private` isolates owner PII (`linkedEmail`) and restricts both `read` and `write` strictly to `isAdmin()`.
4. All `/meters/{meterId}` document IDs must pass `isValidId(meterId)` (`^[a-zA-Z0-9_-]+$`, max 128 chars), enforce `createdByUid == request.auth.uid`, enforce server timestamps (`request.time`), and forbid arbitrary ghost fields via `hasAll` / `hasOnly`.

## 2. Dirty Dozen Attack Vectors (Verified Blocked)
1. Unauthenticated write to `/workspace/config` -> `PERMISSION_DENIED`
2. Unverified email claiming owner email (`email_verified: false`) -> `PERMISSION_DENIED`
3. Non-owner signed-in user attempting to onboard meter in `/meters/{meterId}` -> `PERMISSION_DENIED`
4. Non-owner attempting to read `/workspace/owner_private` (`linkedEmail`) -> `PERMISSION_DENIED`
5. Unauthenticated `list` query on `/workspace` -> `PERMISSION_DENIED`
6. Shadow/ghost field injection (`isVerified: true`) on `/meters/{meterId}` create or update -> `PERMISSION_DENIED`
7. Oversized `name` (> 120 chars) or `notes` (> 300 chars) DoS payload -> `PERMISSION_DENIED`
8. Malformed `meterId` (`../evil`, spaces, or > 128 chars) -> `PERMISSION_DENIED`
9. Client-spoofed `createdAt` or `updatedAt` timestamp != `request.time` -> `PERMISSION_DENIED`
10. Mutating immutable `createdByUid` or `createdAt` on `/meters/{meterId}` update -> `PERMISSION_DENIED`
11. Self-escalation write to `/admins/{uid}` -> `PERMISSION_DENIED`
12. Invalid `category` or `unit` enum injection in `/meters/{meterId}` -> `PERMISSION_DENIED`
