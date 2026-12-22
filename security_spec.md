# Firestore Security Specification

## 1. Data Invariants
1. Only the verified system Owner (`utilityandservicechargecoordin@gmail.com` with `email_verified == true` or listed in `/admins/{uid}`) may onboard/remove meters in `/meters/{meterId}` or mutate `/workspace/config` and `/workspace/owner_private`.
2. `/workspace/config` contains strictly non-PII workspace link metadata (`isGoogleLinked`, `linkedAccountName`, `spreadsheetId`, `spreadsheetTitle`, `worksheets`, `meterWorksheets`, `appsScriptBridgeUrl`, `sensoryCalendarId`, `sensoryCalendarName`, `ebikeCalendarId`, `ebikeCalendarName`) and allows single-document `get` (not `list`) so all authorized devices load the linked workspace automatically.
3. `/workspace/owner_private` isolates owner PII (`linkedEmail`) and restricts both `read` and `write` strictly to `isAdmin()`.
4. All document IDs across `/meters/{meterId}`, `/guides/{guideId}`, `/sg_products/{productId}`, `/sg_bookings/{bookingId}`, `/sg_pos_sales/{saleId}`, and `/ebike_bookings/{bookingId}` must pass `isValidId(id)` (`^[a-zA-Z0-9_-]+$`, max 128 chars), enforce `createdByUid == request.auth.uid`, enforce server timestamps (`request.time`), keep `createdByUid` and `createdAt` immutable, and forbid shadow fields via `hasAll` / `hasOnly`.
5. Client booking records (`/sg_bookings`, `/ebike_bookings`) and POS sale records (`/sg_pos_sales`) isolate client PII (`clientName`, `clientPhone`, `clientEmail`): `get` and `list` are restricted strictly to `isAdmin()` or the creating verified staff member (`resource.data.createdByUid == request.auth.uid`).
6. Product stock deductions (`/sg_products/{productId}`) use Tiered Identity Logic: Tier 1 (`isAdmin()` or creator) can edit pricing/catalog attributes, while Tier 2 (`isVerifiedUser()`) may only execute stock adjustment updates (`stockQty`, `variantStock`, `lastRestockAt`, `updatedAt`).

## 2. Dirty Dozen Attack Vectors (Verified Blocked)
1. Unauthenticated write to `/workspace/config` -> `PERMISSION_DENIED`
2. Unverified email (`email_verified: false`) writing to any collection -> `PERMISSION_DENIED`
3. Non-owner signed-in user attempting to onboard meter in `/meters/{meterId}` -> `PERMISSION_DENIED`
4. Non-owner attempting to read `/workspace/owner_private` (`linkedEmail`) -> `PERMISSION_DENIED`
5. Non-owner attempting to `list` another staff member's `/sg_bookings` or `/ebike_bookings` -> `PERMISSION_DENIED`
6. Shadow/ghost field injection (`isVerified: true` or `role: 'admin'`) on create or update -> `PERMISSION_DENIED`
7. Oversized `clientName` / `notes` (> maxLength) or unbounded `assignedGuides` (> 10) payload -> `PERMISSION_DENIED`
8. Malformed document ID (`../evil`, spaces, or > 128 chars) -> `PERMISSION_DENIED`
9. Client-spoofed `createdAt` or `updatedAt` timestamp != `request.time` -> `PERMISSION_DENIED`
10. Mutating immutable `createdByUid` or `createdAt` on any update -> `PERMISSION_DENIED`
11. Tier 2 verified staff user attempting to alter `priceKsh` or `name` in `/sg_products/{productId}` -> `PERMISSION_DENIED`
12. Terminal state tampering: modifying pricing/participant counts on a `completed` or `cancelled` booking by non-admin -> `PERMISSION_DENIED`
