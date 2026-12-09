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
│   └── TimetableEntry.js
├── routes/
│   ├── auth.js
│   ├── admin.js
│   ├── students.js
│   ├── classes.js
│   ├── subjects.js
│   ├── teachers.js
│   ├── teacher.js
│   ├── attendance.js
│   └── timetable.js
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
│   │   └── timetable.css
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
    │   ├── attendance/
    │   │   ├── index.ejs
    │   │   ├── register.ejs
    │   │   ├── reports.ejs
    │   │   └── history.ejs
    │   └── timetable/
    │       ├── index.ejs
    │       ├── entry-form.ejs
    │       └── settings.ejs
    └── teacher/
        ├── dashboard.ejs
        ├── attendance/
        │   ├── index.ejs
        │   └── register.ejs
        └── timetable/
            └── index.ejs

## Timetable relationships

- TimetablePeriod defines shared school-wide lesson and break time slots with non-overlapping times and an explicit display order.
- TimetableEntry links a class, class-subject allocation, subject, assigned teacher, period, school day, academic session and optional room.
- Each class can have only one lesson in a period on a school day for an academic session.
- A teacher and a named room can each be booked only once per period on a school day for an academic session.
- School days are configurable in School.timetableSettings.schoolDays; Monday to Friday is the default.
- Teachers can view their personal weekly timetable. Only school administrators create or change schedule entries and period settings.
- A subject allocation with a scheduled lesson cannot have its teacher changed or be removed until those timetable lessons are removed.
- Time periods cannot overlap, and a period used by timetable lessons cannot be deleted.