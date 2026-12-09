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
│   └── AttendanceRecord.js
├── routes/
│   ├── auth.js
│   ├── admin.js
│   ├── students.js
│   ├── classes.js
│   ├── subjects.js
│   ├── teachers.js
│   ├── teacher.js
│   └── attendance.js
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
│   │   └── attendance.css
│   └── js/
│       ├── app.js
│       ├── admin.js
│       ├── students.js
│       ├── subjects.js
│       ├── teachers.js
│       └── attendance.js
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
    │   └── attendance/
    │       ├── index.ejs
    │       ├── register.ejs
    │       ├── reports.ejs
    │       └── history.ejs
    └── teacher/
        ├── dashboard.ejs
        └── attendance/
            ├── index.ejs
            └── register.ejs

## Subject relationships

- A Subject belongs to one school and is stored once in that school catalogue.
- A ClassSubject connects a subject to a class for an academic session.
- Each class-subject offering can have its own assigned teacher.
- Subject, class, teacher, and student operations are scoped to the authenticated school.
- A subject cannot be deleted while class allocations exist.
- A class cannot be deleted while students or subject allocations exist.

## Teacher relationships

- A teacher signs in through the existing User model with role teacher.
- A TeacherProfile stores school employment information and belongs to one teacher account.
- Class leadership assignments use Class.classTeacher.
- Subject teaching assignments use ClassSubject.teacher.
- Deactivating a teacher disables sign-in without deleting their staff profile or assignment history.
- Teacher account, profile, class and subject queries are scoped to the authenticated school.

## Attendance relationships

- An AttendanceRecord is scoped to a school, class, student and UTC calendar date.
- A unique index prevents duplicate attendance entries for the same student in the same class on the same date.
- Attendance statuses are present, absent, late and excused.
- Teachers can mark attendance only for active classes where they are the class teacher or have an active subject allocation.
- School administrators can view all active school classes, review reports and access student attendance history.
- Changes to a saved status require a reason and append a user-attributed audit event; earlier entries remain in the record history.
- Attendance-rate reports count present and late as attended and exclude excused records from the denominator.