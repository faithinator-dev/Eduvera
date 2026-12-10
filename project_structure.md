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
│   └── AssessmentResult.js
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
│   └── examinations.js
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
│   │   └── examinations.css
│   └── js/
│       ├── app.js
│       ├── admin.js
│       ├── students.js
│       ├── subjects.js
│       ├── teachers.js
│       ├── attendance.js
│       └── examinations.js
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
    │   └── examinations/
    │       ├── index.ejs
    │       ├── new.ejs
    │       ├── view.ejs
    │       ├── marks.ejs
    │       ├── grading.ejs
    │       ├── report-cards.ejs
    │       └── report-card.ejs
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