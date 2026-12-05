# Content reports (US-028 / US-029)

Content feedback is separate from scoring feedback. All authenticated users can POST `/api/v1/reports` with `{entryId, reason, description?}`. Reasons: `INCORRECT_CONTENT`, `INCORRECT_VIDEO`, `INAPPROPRIATE`, `OTHER`; description is trimmed, capped at 1000 characters, required for OTHER. Entry must be PUBLISHED. Identity comes from the session. Unknown fields are rejected. Limit: 20 submissions per user per minute. Creation returns 201 `{report,duplicate:false}`; an existing active report for the same reporter and entry returns 200 `{report,duplicate:true}` without replacing it. A user transaction serializes simultaneous submissions, including before indexes are provisioned.

STAFF/ADMIN require `staff:access` and `content:publish` for GET/PATCH `/api/v1/staff/reports`. GET accepts page (1..100000), limit (1..100), status, entryId, literal entry-title search (<=100 characters), and returns `{items,total,pagination}`. Items include reason/description, reporter display name only, stable entryId, entryTitle, entryDeleted, handledBy/handlerName/handledAt and resolutionNote. Removed entries show “Mục từ đã xóa”; deleted reporters show “Người dùng đã xóa”. No email, credentials or nested user records are joined into the result.

PATCH `/:id`: `{status,expectedStatus?,resolutionNote?}`. `notes` and `note` are accepted aliases for existing saved requests; clients use resolutionNote. OPEN -> IN_REVIEW / RESOLVED / REJECTED; IN_REVIEW -> RESOLVED / REJECTED. Terminal reports remain searchable and cannot be reopened. Terminal states require a nonblank note <=1000 characters. Every transition records actor/time and an audit action `CONTENT_REPORT_UPDATE` in the same transaction. Conditional status update plus optional expectedStatus rejects stale or losing concurrent handlers with 409 `REPORT_CONFLICT`; clients refresh to see the winner. Missing report: 404. No report action changes the dictionary entry; use its existing edit/moderation tools and permissions.

`GET /admin/stats` requires `admin:access`. STAFF dashboards use the existing `/staff/stats`; content counts retain total/published/pending and users/sessions remain permission scoped. Both endpoints include `reports: {open,inReview,resolved,rejected}` when the caller has content:publish. Counts are fresh aggregation results with zeros for absent states. This follows US-029 FR-05, BR-02, AC-04; STAFF gets 403 at the admin endpoint.

## Index maintenance

ContentReport uses autoIndex:false and autoCreate:false; no startup index DDL or migration was added. Provision these declared indexes through an explicitly scheduled maintenance operation, after checking existing data for duplicates:

- `{reporterId:1,entryId:1}`, unique with partialFilterExpression `{active:true}` (OPEN and IN_REVIEW have active:true).
- `{status:1,createdAt:-1,_id:-1}` for stable paginated status lists.
- `{entryId:1,createdAt:-1}` for entry-specific lookup.

Only POST/PATCH update the active flag. Closed reports allow a new report by the same user for that entry; closed history is retained. Existing account deletion leaves report history with the deleted-reporter placeholder, consistent with staff traceability; no account cleanup policy or migration was changed here.

Web overview and Flutter AdminDashboardScreen (also used for staff navigation) show reports only with content:publish. Their detail actions open existing staff entry screens, preserving dictionary:write/content:publish checks. Learner sign details have a report action. Fixtures and tests use disposable data; no production database was accessed.
