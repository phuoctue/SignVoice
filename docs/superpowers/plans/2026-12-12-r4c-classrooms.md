# R4C implementation plan

Goal: implement section 3 of the approved external TEACHER-FLOW-R4-2026-12-12.md, using CLASSROOM_API.md for classroom security and lifecycle.
Architecture: reuse TeacherApplication APPROVED/PENDING/REVOKED and existing userTransaction, notifications, SSE, streaming exports and startup job patterns. New Class models, access/service/routes isolate membership logic from collection routes. Teacher labels are private overrides; student classAlias remains self-owned.
Tech stack: Express/Mongoose/Zod, Next/React, one small MIT QR dependency.
Scope: no assignments, progress, camera or collection route changes. No push, production rollout or real user database mutation.

- [x] Backend: first run classroom API tests red; implement models/index checks, account onboarding, class CRUD/codes, join consent, memberships and invitations. Verify tenant isolation, independent caps, account/consent eligibility and rate limits.
- [x] Lifecycle: transactional removal markers/leave/pending expiry, archive retention, both purge paths, own-data exports, in-app notifications and SSE. Run affected integration tests and inspect diffs.
- [x] Website: localized teacher overview/onboarding/tab/actions, class management with QR, student join/consent/invitations/My classes. Add decoder/notification tests first and run website checks.
- [x] Handoff prepared: OpenAPI and API checks, full backend suite once, full website suite/build, Lead server request after final build, e2e and four VI viewport/theme screenshots. Review diff, README guard, commit with required trailer, write external report and worker_done.

Validation: final affected backend 117/117; website 804/804; three browser suites passed. The single full backend run recorded 1823 pass/17 fail before final fixes; every failed file passed in the final affected run. OpenAPI coverage retains 39 pre-existing omissions. Lead/Claude review and owner approval remain pending.
