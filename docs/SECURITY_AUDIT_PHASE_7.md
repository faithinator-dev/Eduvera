# Security Audit — Phase 7: Authorization and School Data Isolation

## Scope

This phase reviews server-side authorization for school-scoped records, role-gated routes, parent/student portal relationships, and digital-library file delivery. It is a source-code review with focused automated tests, not a penetration test or a production security certification.

## Review observations

- Administrative student, class, subject, teacher, finance, attendance, timetable, examination, admissions, HR, payroll, library, transport, and communication record lookups generally include the authenticated school ID in their database filters.
- Teacher attendance operations validate the teacher's class or subject assignment before accessing attendance data.
- Parent portal records are resolved through active ParentStudent links scoped to the authenticated parent and school.
- Student portal records are resolved using the authenticated user's own portalUser link and school.
- Finance receipts are filtered by payment ID, school ID, and the resolved student ID.
- Digital-library file and cover endpoints resolve the current student/parent relationship and filter the book by school and active status before streaming a file.
- Administrative routes reviewed use explicit role middleware; teacher and student/parent portal routes also have role checks.

## SEC-010 — Parent portal populated-reference tenant validation

**Risk:** Defence-in-depth / low.

The parent portal queried active ParentStudent links using both the current school and parent account, but relied on the referenced Student record being consistent with the link's school. A malformed or legacy cross-school reference could cause the portal to include another school's student profile in the child selector.

**Change:** Added filterParentLinksToSchool() and applied it after population. A linked student is now included only when the referenced student's own school matches the authenticated parent's school. Missing or mismatched school references fail closed.

**Tests:** Added cases for same-school references, cross-school references, missing students, ObjectId-like references, and missing school context.

## Remaining verification

- Review every route and every model query whenever new modules are added; this audit is not a permanent guarantee.
- Run browser-level tests with separate school accounts and each role.
- Verify deployed storage permissions, MongoDB indexes, and production proxy configuration.
- Continue reviewing upload/download paths and any future API endpoints.

## Limitations

No live database penetration testing, external security assessment, or production deployment test was performed. Passing automated tests does not establish that the application is fully secure.
