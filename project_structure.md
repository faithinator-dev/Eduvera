# Eduvera Project Structure

eduvera/
├── app.js
├── .env
├── package.json
├── config/
│   └── db.js
├── middleware/
│   └── auth.js
├── models/
│   ├── School.js
│   ├── User.js
│   ├── Student.js
│   ├── Class.js
│   ├── Subject.js
│   ├── ClassSubject.js
│   ├── TeacherProfile.js
│   ├── AttendanceRecord.js
│   ├── TimetablePeriod.js
│   ├── TimetableEntry.js
│   ├── Examination.js
│   ├── ExaminationSubject.js
│   ├── AssessmentResult.js
│   ├── FeeStructure.js
│   ├── FeeInvoice.js
│   ├── FeePayment.js
│   ├── ParentStudent.js
│   ├── Announcement.js
│   ├── Notification.js
│   ├── CommunicationThread.js
│   ├── CommunicationMessage.js
│   ├── LibraryBook.js
│   ├── LibraryCopy.js
│   ├── LibraryLoan.js
│   ├── LibrarySetting.js
│   ├── DigitalBook.js
│   ├── StaffProfile.js
│   └── StaffLeave.js
├── routes/
│   ├── auth.js
│   ├── admin.js
│   ├── students.js
│   ├── classes.js
│   ├── subjects.js
│   ├── teachers.js
│   ├── teacher.js
│   ├── attendance.js
│   ├── timetable.js
│   ├── examinations.js
│   ├── finance.js
│   ├── portal.js
│   ├── communications.js
│   ├── library.js
│   ├── digitalLibrary.js
│   └── hr.js
├── public/
│   ├── css/
│   │   ├── style.css
│   │   ├── auth.css
│   │   ├── admin.css
│   │   ├── students.css
│   │   ├── classes.css
│   │   ├── subjects.css
│   │   ├── teachers.css
│   │   ├── teacher-portal.css
│   │   ├── attendance.css
│   │   ├── timetable.css
│   │   ├── examinations.css
│   │   ├── finance.css
│   │   ├── portal.css
│   │   ├── communications.css
│   │   ├── library.css
│   │   ├── digital-library.css
│   │   └── hr.css
│   └── js/
│       ├── app.js
│       ├── admin.js
│       ├── students.js
│       ├── subjects.js
│       ├── teachers.js
│       ├── attendance.js
│       ├── examinations.js
│       ├── finance.js
│       ├── portal.js
│       └── communications.js
└── views/
    ├── index.ejs
    ├── auth/
    │   ├── login.ejs
    │   └── register-school.ejs
    ├── admin/
    │   ├── dashboard.ejs
    │   ├── partials/
    │   │   ├── sidebar.ejs
    │   │   └── topbar.ejs
    │   ├── students/
    │   │   ├── index.ejs
    │   │   ├── new.ejs
    │   │   ├── view.ejs
    │   │   └── edit.ejs
    │   ├── classes/
    │   │   ├── index.ejs
    │   │   ├── new.ejs
    │   │   ├── view.ejs
    │   │   └── edit.ejs
    │   ├── subjects/
    │   │   ├── index.ejs
    │   │   ├── new.ejs
    │   │   ├── view.ejs
    │   │   └── edit.ejs
    │   ├── teachers/
    │   │   ├── index.ejs
    │   │   ├── new.ejs
    │   │   ├── view.ejs
    │   │   └── edit.ejs
    │   ├── attendance/
    │   │   ├── index.ejs
    │   │   ├── register.ejs
    │   │   ├── reports.ejs
    │   │   └── history.ejs
    │   ├── timetable/
    │   │   ├── index.ejs
    │   │   ├── entry-form.ejs
    │   │   └── settings.ejs
    │   ├── examinations/
    │   │   ├── index.ejs
    │   │   ├── new.ejs
    │   │   ├── view.ejs
    │   │   ├── marks.ejs
    │   │   ├── grading.ejs
    │   │   ├── report-cards.ejs
    │   │   └── report-card.ejs
    │   ├── finance/
    │       ├── index.ejs
    │       ├── fees.ejs
    │       ├── fee-form.ejs
    │       ├── fee-view.ejs
    │       ├── invoices.ejs
    │       ├── invoice-view.ejs
    │       ├── receipt.ejs
    │       └── reports.ejs
    │   ├── communications/
    │   │   ├── index.ejs
    │   │   └── new.ejs
    │   └── library/
    │       └── index.ejs
    ├── portal/
    │   ├── dashboard.ejs
    │   ├── section.ejs
    │   ├── password.ejs
    │   ├── receipt.ejs
    │   ├── communications.ejs
    │   └── thread.ejs
    └── teacher/
        ├── dashboard.ejs
        ├── attendance/
        │   ├── index.ejs
        │   └── register.ejs
        ├── timetable/
        │   └── index.ejs
        └── examinations/
            ├── index.ejs
            └── marks.ejs

## Subject relationships

- A Subject belongs to one school and is stored once in that school's catalogue.
- A ClassSubject connects a subject to a class for an academic session.
- Each class-subject offering can have its own assigned teacher.
- Subject, class, teacher and student operations are scoped to the authenticated school.
- A subject cannot be deleted while class allocations exist; a class cannot be deleted while students or subject allocations exist.

## Teacher relationships

- A teacher signs in through the existing User model with role teacher.
- A TeacherProfile stores school employment information and belongs to one teacher account.
- Class leadership assignments use Class.classTeacher; subject teaching assignments use ClassSubject.teacher.
- Deactivating a teacher disables sign-in without deleting the staff profile or assignment history.

## Attendance relationships

- An AttendanceRecord is scoped to a school, class, student and UTC calendar date.
- A unique index prevents duplicate attendance entries for the same student in the same class on the same date.
- Attendance statuses are present, absent, late and excused.
- Teachers can mark attendance only for active classes where they are the class teacher or have an active subject allocation.
- Changes to saved statuses require a reason and append a user-attributed audit event.
- Attendance-rate reports count present and late as attended and exclude excused records from the denominator.

## Timetable relationships

- TimetablePeriod defines shared school-wide lesson and break time slots with non-overlapping times and an explicit display order.
- TimetableEntry links a class, class-subject allocation, subject, assigned teacher, period, school day, academic session and optional room.
- Each class, teacher and named room can only have one lesson in a period on a school day for an academic session.
- School days are configurable in School.timetableSettings.schoolDays; Monday to Friday is the default.
- Teachers can view their personal weekly timetable. Only school administrators create or change schedule entries and period settings.
- A subject allocation with a scheduled lesson cannot have its teacher changed or be removed until those timetable lessons are removed.

## Examination relationships

- An Examination belongs to one school, one class, an academic session and a term.
- Each examination stores a snapshot of the school's grading scale so later grading changes do not rewrite older assessment grades.
- An ExaminationSubject connects an examination to an existing ClassSubject allocation and snapshots its assigned teacher and mark weighting.
- An AssessmentResult stores one student's CA and examination marks for one examination subject.
- A unique index prevents duplicate student results for the same examination subject.
- Teachers can enter marks only for examination subjects assigned to their account and only while the examination is open.
- Corrections to saved marks require a reason and retain previous marks, new marks, the user and timestamp.
- Publishing is blocked until every active student in the class has a result for every examination subject.
- Publishing snapshots the active class roster. Later student transfers or status changes do not remove already-published report-card rows.
- Published examinations are locked; report cards include weighted overall percentages, grades, remarks and class positions.
- Students with saved assessment results and classes with examination history are protected from hard deletion.
- Each school can configure its grading scale under School.academicSettings.gradingScale.

## Fees and finance relationships

- A FeeStructure belongs to one school and one class for a specific academic session and term. Its individual charge lines and total are the reusable billing definition.
- Activating a fee structure allows the administrator to generate one FeeInvoice for each active student in the selected class. Re-running generation skips students who already have an invoice under that structure.
- FeeInvoice stores a copy of the fee lines, student/class names, admission number, session, term, due date, gross amount and net amount. Later fee structure changes do not rewrite invoices already issued.
- Each invoice has at most one school-scoped invoice number and one invoice per student per fee structure. Discounts and scholarships are invoice-level concessions; every change requires a reason and is stored with the administrator and timestamp.
- FeePayment is an append-only receipt record linked to one invoice. Payment recording updates the invoice balance and creates the payment record in the same MongoDB transaction. Each payment keeps a snapshot of the invoice total, cumulative paid amount and balance immediately after that payment.
- Payment amounts cannot exceed the remaining invoice balance. Payment records are not edited or deleted through the finance interface; unpaid invoices may be cancelled with a recorded reason, while invoices with payments remain in the financial history.
- Fee structures, invoices and payments are school-scoped. A student with invoice history and a class with fee or invoice history cannot be hard-deleted.
- The finance portal is administrator-only and provides fee setup, invoice registers, payment receipts, outstanding and overdue balances, and session/term and class collection reports. The first release records Nigerian naira (NGN) payments manually; it does not connect to a bank or payment gateway.


## Student and parent portals

- Student portal access is linked directly from Student.portalUser to a single User account with the student role.
- A ParentStudent relationship links a parent account to one student. A parent account can therefore be linked to multiple children, and access to each child can be revoked independently by the school administrator.
- Student and parent portal routes require the matching account role, school ID and account linkage. Parent pages accept a child selection only when an active ParentStudent link exists for that parent and school.
- Student and parent views are read-only. They display published examination results, attendance history, class timetable entries, fee invoices and payment receipts; they cannot edit academic or finance records.
- New portal accounts are provisioned by the school administrator with an initial password. User.mustChangePassword forces the account holder to change that password before accessing portal pages.
- Student portal access is deactivated when the student record is changed to a non-active status. Administrators can reactivate portal login only after the student record is active again.
- Parent access is revoked per parent–student relationship, without deleting the parent's shared account or other child links.
- Student and parent receipt pages verify the payment belongs to the linked student and use the saved payment balance snapshot.
- Login rejects ambiguous email addresses that match multiple school accounts, preventing authentication against an arbitrary school account.


## Communications and notifications

- Announcements are created and published by school administrators. Each announcement has a category, priority, selected audience roles and optional class targeting.
- Publishing creates school-scoped notifications for active user accounts in the selected audience. Class-targeted student, parent and teacher delivery is resolved through student enrolment, active parent–student links, class leadership and active subject allocations.
- Each Notification belongs to one recipient in one school. Read state and read time are stored per recipient; one account cannot read or update another account's notification.
- CommunicationThread stores the two participants, optional student context, subject and latest-message summary. CommunicationMessage stores the sender, message body and per-user read markers.
- Parents may start a conversation with the selected child's assigned class teacher. Students may contact their own class teacher. Teachers may contact a parent only for a student in a class where the teacher is class teacher or has an active subject allocation, and only when that parent has an active ParentStudent link.
- School administrators may start a conversation with any active account in their own school. Every thread and message is school-scoped and thread pages require the current user to be a participant.
- Newly provisioned student and parent accounts receive an in-app onboarding notification explaining that the temporary password is the account holder's surname in lowercase and must be changed at first sign-in. The actual temporary password is not copied into notification or message history.
- Student and parent temporary passwords are set from their lowercase surname by a school administrator. User.mustChangePassword prevents use of the portal until the account holder creates a new password of at least eight characters.
- Student records can only be created by a school administrator through the administrator-protected student routes. Teachers, parents and students do not have student creation routes.
- The first release provides in-app announcements, inbox notifications and private messages. It does not send email, SMS or push notifications.


## School settings and academic administration (Phase 12)

- AcademicSession belongs to one school and has a unique session name, start/end dates and planned/active/completed lifecycle. Session date ranges cannot overlap within a school. Activating a planned session completes the previous active session and updates the legacy School.academicSession fields used by existing modules; it does not bulk-edit classes, attendance, examinations, results, invoices or payments.
- AcademicTerm belongs to one AcademicSession and has a unique First/Second/Third Term identity within that session. Term dates must fit inside the parent session and cannot overlap. Only a term in the active session can be activated; at most one term is active in a session.
- StudentPromotion is an append-only, school-scoped progression record containing the student, source/destination classes, source/destination sessions, previous status, administrator and timestamp. A promotion is permitted only to a class belonging to the destination session and below its configured capacity. Its unique index prevents the same student being promoted twice for the same session transition. The Student current class/session is updated; historic attendance, published results and fee invoices remain untouched.
- School settings include school contact/branding fields and configurable school days. The finance module remains denominated in NGN; no unsupported currency conversion is implied.
- Administrators manage school profile, academic sessions, terms and student promotions through the school administration area. These settings are separate from boarding-house operations.
- All settings and academic-administration routes require the school_admin role and scope lookups/writes to the authenticated user's school.


## Hostel management (Phase 13)

- Hostel stores school boarding houses and their gender accommodation policy. HostelRoom belongs to one school and hostel and has a configured bed capacity. HostelAllocation records the student, hostel, room, bed, session, check-in and checkout history. A student may have only one active allocation, active bed identifiers are unique per room, room capacity is checked, and hostel gender policy is enforced. Checkout retains the allocation record and releases the bed.
- School administrators manage hostels, rooms and allocations as a dedicated boarding-management function. Student and parent dashboards display the active boarding assignment when one exists. Hostel data is read-only in student/parent portals.
- Hostel routes require the school_admin role and scope lookups/writes to the authenticated user's school.


## School transport management (Phase 14)

- TransportBus belongs to one school and stores vehicle identity, registration number, seat capacity, driver and attendant details, status and notes. Registration numbers are unique within a school.
- TransportRoute belongs to one school and one bus. It stores a route code, academic session, service direction, session fee and ordered pickup/drop-off stops with optional times. A bus can be assigned to only one active route at a time; route codes are unique within a school.
- TransportAllocation links one active student to a route and bus for the route's academic session, with a validated pickup and drop-off stop. A student can have only one active transport allocation. Route occupancy cannot exceed the assigned bus capacity; cancelling an allocation preserves its history and releases the seat.
- School administrators manage buses, routes, stops and student allocations from /admin/transport. All transport writes and lookups are school-scoped and administrator-only.
- Student and parent dashboards display the selected student's active bus, route, pickup/drop-off stops and driver contact details. Portal views are read-only; parents only see the child selected through an active ParentStudent link.
- Transport fees are stored on the route for reference; this phase does not automatically create invoices or record payments. Finance billing remains a separate administrator workflow.


## Library management (Phase 15)

- LibraryBook is a school-scoped catalogue title. ISBN is optional and, when supplied, unique within the school.
- LibraryCopy represents an individual physical item with a school-unique accession number, shelf location, condition and inventory status. One title may have multiple physical copies.
- LibraryLoan records each issue, due date, return or lost-book closure, responsible administrators and fine outcome. Loan history is retained; an active loan is unique per physical copy.
- LibrarySetting stores each school's maximum active loans per student, default loan duration and daily overdue fine. New loans snapshot the configured daily fine rate so later policy changes do not rewrite existing loans.
- Only school administrators can create catalogue records, register copies, issue/return books, close lost-book loans, change library policy and record fine payment or waiver. All library lookups and writes are scoped to the authenticated school.
- Active students may borrow up to the school's configured limit. Copies are reserved with an atomic available-to-borrowed update before a loan is created. Returns release the copy; lost copies remain unavailable.
- Overdue fines are estimated while a book is borrowed and fixed when it is returned. Fine payment and waiver are explicitly recorded with an administrator; fines do not automatically create invoices or payments in Fees & Finance.
- Student and parent dashboards show the selected student's active loans and recent returned-book fine status as read-only information. Parent visibility follows the existing active ParentStudent link and selected-child checks.


## Digital library relationships (Phase 16)

- DigitalBook stores school-scoped digital titles and GridFS identifiers for the PDF and optional cover image. Binary files are stored in MongoDB rather than the application's public static directory.
- Only school administrators can upload or delete digital books. Uploads accept PDF files up to 20 MB and optional JPG, PNG or WebP covers up to 3 MB; file signatures are checked before storage.
- Student and parent reading routes require an authenticated active portal account, the matching school and a valid student profile or active parent–student relationship. File and cover streams are served through these protected routes.
- The school digital collection is read-only for students and parents. Uploaded books are not automatically added to physical-copy inventory or loan records.
- Gutendex integration provides English-language Project Gutenberg titles marked public domain in the United States. Eduvera links to provider-hosted HTML, EPUB or text resources and does not rehost those books.
- Open Library provides additional catalogue discovery. Search responses are cached in process for 15 minutes; a catalogue record does not guarantee a free full-text copy.
- Public-domain status can differ by country. Schools are responsible for checking local copyright and distribution rights before uploading or redistributing any book.
- The digital library requires MongoDB GridFS and the Multer dependency. Uploaded content is not dependent on an ephemeral application filesystem.


## Staff and HR relationships (Phase 17)

- Teacher identities remain User accounts with the teacher role and existing TeacherProfile records. Non-teaching employee identities use the staff role and a StaffProfile record.
- StaffProfile is school-scoped and stores the employee identifier, department, designation, employment type, hire date and optional contract end date. Staff identifiers are unique within a school.
- StaffLeave links one staff or teacher User to one school and stores leave type, date range, reason, status, decision note, reviewer and decision timestamp.
- Employees can create and view only their own leave requests. They can cancel only requests that are still pending.
- School administrators can view the school's HR directory and leave requests, create non-teaching employee accounts, and approve or reject pending requests. A rejection requires a reason.
- Pending and approved leave date ranges cannot overlap for the same employee. HR data is not shared across schools.


## Admissions relationships (Phase 20)

- AdmissionApplication belongs to one school and stores applicant/guardian details, academic session, tracking code, status and review/decision audit data.
- Public status lookup requires both the randomly generated tracking code and matching guardian email.
- Only a school administrator can review or decide applications and create a Student record from an approved application.
- Optional class placement must use an active class in the same academic session and respect configured class capacity.
- Portal accounts are provisioned separately through the existing administrator-controlled workflow.
