# EDUVERA STRUCTURE

eduvera/
│
├── app.js
├── .env
│
├── config/
│   └── db.js
│
├── middleware/
│   └── auth.js
│
├── models/
│   ├── School.js
│   └── User.js
│
├── routes/
│   ├── auth.js
│   └── admin.js
│
├── public/
│   ├── css/
│   │   ├── style.css
│   │   ├── auth.css
│   │   └── admin.css
│   │
│   └── js/
│       ├── app.js
│       └── admin.js
│
└── views/
    ├── index.ejs
    │
    ├── auth/
    │   ├── login.ejs
    │   └── register-school.ejs
    │
    └── admin/
        ├── dashboard.ejs
        ├── layout/
        │   ├── sidebar.ejs
        │   └── topbar.ejs
        └── settings.ejs
