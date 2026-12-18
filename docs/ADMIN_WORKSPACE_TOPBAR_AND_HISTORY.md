# Admin workspace: topbar, profile and academic history

## Topbar controls
- The bell icon opens the existing Communications & Notifications inbox.
- The administrator identity control opens a keyboard-accessible account menu.
- The menu links to My Profile, Change Password, Communications, Academic History, School Settings and Subscription & Billing.
- Sign out continues to use the existing POST /logout route and CSRF middleware.
- The sidebar brand row and page topbar share the same 76px header height.

## Administrator profile
The administrator can update first name, last name, email address and phone number. Email is normalized to lowercase and must be globally unique across Eduvera because sign-in resolves accounts by email. Passwords are not displayed or modified on this page; password changes use the existing secure password route.

## Academic history explorer
The dashboard academic-session card and sidebar Academic History item open /admin/history. Administrators can select a saved AcademicSession belonging to their school and inspect:
- Class groups and reconstructed classmate rosters.
- Session-scoped attendance totals.
- Examinations saved for the selected session.

All history queries are constrained to the authenticated administrator's school. Opening an old session is read-only and does not activate it or alter the school's current session.

### Historical roster limitations
Class membership is reconstructed using Student.academicSession plus StudentPromotion records whose fromSession matches the selected session. This depends on enrollment/promotion records having been saved. Student names and admission numbers are read from the current Student profile, not historical snapshots; old values of changed personal details cannot be reconstructed by this version. Attendance and examination sections show records explicitly saved against the selected academic-session name.

## Verification checklist
1. Confirm the bell opens /admin/communications.
2. Open the account menu with mouse and keyboard; verify outside click and Escape close it.
3. Edit first/last name, email and phone; check duplicate email rejection and saved confirmation.
4. Open Academic History, select a different saved session and verify classmate rosters and session-scoped records.
5. Confirm switching the history selector does not change School.academicSession.
6. Run npm test and browser QA at desktop and mobile widths.
