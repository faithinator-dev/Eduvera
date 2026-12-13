# Eduvera — Phase History

This document records the corrected separation of the school's operational modules. The phase numbering below supersedes the earlier combined Phase 12 / Phase 13 descriptions.

## Completed phases

- **Phase 1–5 — Core school platform foundation:** authentication, school setup, core student/class/subject/teacher administration and foundational academic workflows.
- **Phase 6 — Attendance Management:** daily registers, attendance history, authorised corrections and reporting.
- **Phase 7 — Timetable Management:** class, subject, teacher, day and period scheduling with conflict prevention.
- **Phase 8 — Examinations & Results:** examination setup, marks, grading, controlled corrections, publishing and report cards.
- **Phase 9 — Fees & Finance:** fee structures, invoices, discounts, payment records, receipts and finance reporting.
- **Phase 10 — Student & Parent Portals:** role-scoped, read-only academic and finance information for students and linked parents.
- **Phase 11 — Communications & Notifications:** administrator announcements, in-app notifications, private messaging, read receipts and temporary-account onboarding.

## Corrected operational phases

### Phase 12 — School Settings & Academic Administration

This phase owns the school's identity and academic-year configuration:

- School profile, contact details, logo/branding fields and school operating days.
- Academic sessions with date-range validation and planned, active and completed lifecycle.
- Academic terms contained within their parent session, with overlap prevention and active-term handling.
- Student promotion into a destination-session class, with capacity checks and retained promotion history.
- Historical attendance, published results, invoices and payments remain associated with their original academic records when a session changes.

**Admin area:** `/admin/operations#settings`

### Phase 13 — Hostel Management

This is a separate boarding and accommodation module, not part of School Settings:

- Hostel/boarding-house registry and accommodation policy.
- Room creation, room capacity and bed identification.
- Student hostel allocation with gender-policy, room-capacity and bed-occupancy checks.
- One active hostel allocation per student.
- Check-in and checkout records; checkout releases the bed while preserving allocation history.
- Student and parent portals display the selected student's active accommodation as read-only information.

**Admin area:** `/admin/operations#hostels`

### Phase 14 — Transport & School Bus Management

This is the school's transport module:

- School bus registry, registration numbers, capacity and driver/attendant details.
- Transport routes tied to buses and academic sessions, with ordered pickup/drop-off stops.
- Student route allocation with pickup/drop-off validation and bus-capacity checks.
- One active transport allocation per student; cancellation preserves history and releases the seat.
- Student and parent portals display active route, bus, stops and driver details as read-only information.
- Route fees are informational and are not automatically billed through the finance module.

**Admin area:** `/admin/transport`

## Next planned phase

### Phase 15 — Library Management

Planned scope: book catalogue, physical copies, lending and returns, overdue tracking, fine records and student/parent library visibility. This phase has not yet been implemented.

## Implementation note

The earlier codebase placed school settings, academic administration and hostel forms in a shared operations route and view. The corrected phase boundaries and navigation links now distinguish their responsibilities without duplicating or migrating existing records. The shared operations controller/view remains an implementation detail for now; the modules have separate navigation entry points and separate documented ownership. A later dedicated hostel screen can be extracted without changing the existing hostel models or allocation history.


### Phase 15 — Library Management System

- School-scoped book catalogue with optional ISBN uniqueness.
- Individual physical copies with unique accession numbers, shelf location, condition and inventory status.
- Student issue/return workflow with due dates, active-loan limits and one active loan per copy.
- Overdue tracking with estimated fines while borrowed and fixed fines at return, using the daily rate snapshotted at issue.
- Administrator-recorded fine payment or waiver; no automatic school-fee invoice/payment is created.
- Lost-book closure preserves the loan record and removes the physical copy from available inventory.
- Student and parent portals display the selected student's current loans and recent return/fine information as read-only records.

**Admin area:** `/admin/library`

**Implementation boundaries:** no payment gateway, no automatic finance integration, no student self-checkout and no physical book deletion. Library history is retained.


### Phase 16 — Digital Library & Free Book Discovery

- School administrators can upload PDF books (up to 20 MB) with optional JPG, PNG or WebP cover images (up to 3 MB).
- PDF and cover files are stored in MongoDB GridFS, not a public static folder. Uploads validate MIME type, file signature, file size and required metadata.
- Digital titles are school-scoped and can be previewed or deleted only by an administrator of that school. Student and parent access is read-only and requires the authenticated portal role plus a valid active student profile or active parent–student link.
- Students and linked parents can read school-uploaded PDFs in the browser. Digital books remain separate from physical inventory, borrowing limits and fines.
- Gutendex integration provides search and pagination for English-language Project Gutenberg books marked public domain in the United States. Eduvera links to provider-hosted HTML, EPUB or plain-text versions and does not copy those files into school storage.
- Open Library integration adds catalogue discovery with 15-minute in-process response caching. Open Library records may link to reading or borrowing where the provider offers it; a catalogue listing alone does not guarantee full-text access.
- Copyright status may differ by country. Schools must verify local rights before uploading or redistributing material.
- Admin area: /admin/library/digital
- Student/parent area: /student/library and /parent/library


### Phase 17 — Staff Management & Human Resources

- Adds a school-scoped HR directory that combines existing teacher accounts and non-teaching employee accounts without duplicating teacher identities.
- School administrators can create non-teaching employee accounts with unique school staff IDs, department, designation, employment type, hire date and optional contract end date.
- Adds a dedicated `staff` account role and sign-in destination at `/staff/dashboard`; existing teacher, student, parent and administrator login destinations remain unchanged.
- Staff and teachers can submit annual, sick, maternity, paternity, compassionate, study, unpaid or other leave requests, view their own request history and cancel pending requests.
- Leave requests validate date ranges, reject past starts and prevent overlap with the employee's existing pending or approved leave.
- School administrators can approve or reject pending leave. Rejections require a recorded reason; decisions retain the reviewer and timestamp.
- HR records and leave requests are school-scoped. Employees can only read and cancel their own requests; only school administrators can create non-teaching accounts or decide leave requests.
- **Admin area:** `/admin/hr`
- **Non-teaching staff area:** `/staff/dashboard` and `/staff/leave`
- **Teacher leave area:** `/teacher/leave`

**Implementation boundaries:** this phase does not include payroll, biometric clock-in, salary deductions, statutory tax/pension calculations, document uploads or automated leave-balance accrual. Existing teacher accounts and teacher profiles remain managed through the teacher module.


### Phase 18 — Payroll & Salary Management

- School administrators can configure a private salary structure for each active teacher and non-teaching employee, including base salary, named allowances, named deductions and internal notes.
- Monthly payroll generation creates one school-scoped run per month and snapshots employee identity, base salary, allowances, deductions, gross pay and net pay. Later salary edits affect future runs only; an existing run is not recalculated.
- Administrators can review the monthly register and record each salary payment with method, optional reference, reviewer and timestamp. Repeated payment marking is rejected.
- Teachers and non-teaching employees can view only payslips associated with their own authenticated account.
- Payroll is separate from student fee structures, invoices and collections. Currency is NGN only.
- **Admin area:** /admin/payroll
- **Employee areas:** /teacher/payslips and /staff/payslips

**Implementation boundaries:** no bank transfers or payment gateway, automated PAYE/pension/statutory calculations, payroll tax advice, salary advances, loan deductions, attendance-linked deductions, bulk bank-file export or automatic payslip email delivery. Schools must validate applicable employment and payroll obligations with qualified professionals.


### Phase 19 — Advanced School Analytics & Reporting

- Adds a consolidated, school-admin-only analytics centre at `/admin/analytics`.
- School overview includes active students, active classes, active teachers and non-teaching staff.
- Attendance summaries show saved present, absent, late and excused records plus an attendance rate that excludes excused records from its denominator.
- Academic summaries use published examinations only and show average percentage, unique students assessed, result-record count and grade distribution.
- Fee summaries report non-cancelled invoices, billed value, recorded collections, outstanding balances and payment methods.
- Payroll summaries use recorded payroll-run snapshots and distinguish gross, net and payments marked as paid.
- Staff leave counts include requests overlapping the selected reporting period.
- Reports support date-range and academic-session filters. CSV export uses the same school-scoped report calculations and protects spreadsheet cells from formula injection.
- **Admin area:** `/admin/analytics`
- **CSV export:** `/admin/analytics/export.csv`

**Reporting definitions and boundaries:** academic result averages use published assessment records whose result update timestamps fall inside the selected period. Fee invoice totals use non-cancelled invoices created during the period; payment collections use payment dates. Payroll totals use payroll runs created during the period. Attendance uses saved student-level registers. Staff leave counts are based on requests overlapping the period. The dashboard is an operational summary, not an audited financial statement; no cross-school comparisons or automated decisions are made.


### Phase 20 — Student Admissions & Enrolment Management

- Public school-specific application form at `/admissions/apply?school=<school-id>` collects applicant identity, date of birth, requested class/session and parent/guardian contact information.
- Each application receives a random tracking code. Guardians can check status at `/admissions/track` using the code and guardian email.
- School administrators review applications in `/admin/admissions`, move pending applications into review, and approve or reject them.
- Rejection requires a reason; reviewer and decision timestamps are retained.
- Approval creates a school-scoped active Student record with a generated admission number and guardian contact details. Optional class placement is restricted to an active class in the requested academic session and checks configured capacity.
- Student creation remains administrator-controlled. Portal accounts are not silently created; administrators use the existing portal-provisioning controls after admission.
- **Admin area:** `/admin/admissions`
- **Public application:** `/admissions/apply?school=<school-id>`
- **Application tracking:** `/admissions/track`

**Implementation boundaries:** no document uploads, application fees/payment gateway, automated email/SMS, entrance examination scheduling, automatic class assignment or portal account creation during approval. Schools share their application URL with prospective families.


### Phase 21 — Subscription & Billing

- Eduvera uses four paid subscription tiers: Starter, Growth, Professional and Custom / Enterprise. There is no free plan or trial.
- Newly registered schools begin in a pending-payment state and are directed to subscription checkout before accessing school operations.
- Subscription pricing is configurable through server environment variables for monthly and annual NGN prices; prices are not hard-coded into the application.
- Paystack checkout is initialized server-side. The callback verifies each transaction with Paystack before applying the subscription, checks school metadata, currency and exact configured amount, and uses a unique transaction reference to prevent duplicate activation.
- A signed Paystack charge-success webhook is supported. Transaction references, plan, billing period, amount, payment channel and timestamps are retained in school-scoped billing history.
- Monthly and annual subscription periods are calculated from the current active expiry date when a school renews early. Expired or unpaid schools are redirected to the billing page; subscription and callback routes remain available so payment can be completed.
- Custom / Enterprise requests capture the school's contact details, approximate student count and requirements for a tailored commercial quote.
- **Admin area:** /admin/subscription
- **Payment callback:** /billing/paystack/callback
- **Paystack webhook:** /billing/paystack/webhook

**Configuration:** set PAYSTACK_SECRET_KEY, APP_URL, and the six EDUVERA_PLAN_<PLAN>_<MONTHLY|ANNUAL>_NGN price variables. The Paystack dashboard webhook URL must point to /billing/paystack/webhook. No card or bank credentials are stored by Eduvera.

**Implementation boundaries:** subscriptions currently renew manually; automatic recurring charges, proration, refunds, tax invoices, platform-owner quote management and plan-specific feature/seat enforcement are not included. Custom requests are recorded for follow-up; a platform-level sales console and custom-plan activation workflow remain future work.

## Phase 22 — Feature Plans & Custom Subscription Pricing

- Published a complete Eduvera module catalogue and Starter/Growth/Professional feature matrix.
- Added fixed plan prices: Starter ₦10,000/month or ₦120,000/year; Growth ₦25,000/month or ₦300,000/year; Professional ₦50,000/month or ₦600,000/year.
- Added a Custom plan builder with live module selection and server-calculated monthly/annual checkout totals. Selecting all modules totals ₦50,000/month or ₦600,000/year.
- Added payment allocation records that distribute each verified payment proportionally across the included modules, with exact reconciliation after rounding.
- Enforced module entitlements in protected routes and public admission application forms.
- Added Node.js built-in tests for module catalogues, custom pricing, single selections, plan progression and allocation reconciliation.
- Paystack live/test checkout, webhook delivery and full browser/MongoDB integration tests remain to be completed locally.
