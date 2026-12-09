# Eduvera Project Structure

```text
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
│   └── TeacherProfile.js
├── routes/
│   ├── auth.js
│   ├── admin.js
│   ├── students.js
│   ├── classes.js
│   ├── subjects.js
│   ├── teachers.js
│   └── teacher.js
├── public/
│   ├── css/
│   │   ├── style.css
│   │   ├── auth.css
│   │   ├── admin.css
│   │   ├── students.css
│   │   ├── classes.css
│   │   ├── subjects.css
│   │   ├── teachers.css
│   │   └── teacher-portal.css
│   └── js/
│       ├── app.js
│       ├── admin.js
│       ├── students.js
│       ├── subjects.js
│       └── teachers.js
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
    │   └── teachers/
    │       ├── index.ejs
    │       ├── new.ejs
    │       ├── view.ejs
    │       └── edit.ejs
    └── teacher/
        └── dashboard.ejs
```

## Subject relationships

- A `Subject` belongs to one school and is stored once in that school's catalogue.
- A `ClassSubject` connects a subject to a class for an academic session.
- Each class-subject offering can have its own assigned teacher.
- Subject, class, teacher, and student operations are scoped to the authenticated school.
- A subject cannot be deleted while class allocations exist.
- A class cannot be deleted while students or subject allocations exist.

## Teacher relationships

- A teacher signs in through the existing `User` model with role `teacher`.
- A `TeacherProfile` stores school employment information and belongs to one teacher account.
- Class leadership assignments use `Class.classTeacher`.
- Subject teaching assignments use `ClassSubject.teacher`.
- Deactivating a teacher disables sign-in without deleting their staff profile or assignment history.
- Teacher account, profile, class and subject queries are scoped to the authenticated school.
