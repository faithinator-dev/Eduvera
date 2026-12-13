const FEATURES = [
  { id: "dashboard", name: "School Dashboard & Setup", description: "School overview, profile, branding and administration basics.", monthlyNgn: 500 },
  { id: "students", name: "Student Management", description: "Student records, enrolment profiles, class placement and student lifecycle.", monthlyNgn: 3000 },
  { id: "classes", name: "Classes & Subjects", description: "Class setup, subject catalogue and teacher-subject assignments.", monthlyNgn: 2000 },
  { id: "teachers", name: "Teacher Management", description: "Teacher accounts, profiles, assignments and teacher workspace.", monthlyNgn: 2500 },
  { id: "attendance", name: "Attendance Management", description: "Daily registers, attendance history, reports and correction audit.", monthlyNgn: 2500 },
  { id: "timetable", name: "Timetable Management", description: "Class timetables, periods and teacher/classroom conflict checks.", monthlyNgn: 2000 },
  { id: "exams", name: "Examinations & Results", description: "Exam setup, marks, grading, publishing and result reports.", monthlyNgn: 3500 },
  { id: "finance", name: "Fees & School Finance", description: "Fee structures, invoices, payments, receipts and finance reports.", monthlyNgn: 4000 },
  { id: "portals", name: "Student & Parent Portals", description: "Dedicated portals for students and guardians, including child switching.", monthlyNgn: 2500 },
  { id: "communications", name: "Communications & Notifications", description: "Announcements, inbox, direct messages and in-app notifications.", monthlyNgn: 2000 },
  { id: "school-operations", name: "School Settings & Academic Operations", description: "Academic sessions, terms, calendar, promotion workflows and school settings.", monthlyNgn: 2500 },
  { id: "hostel", name: "Hostel Management", description: "Hostels, rooms, bed allocations and boarding records.", monthlyNgn: 2000 },
  { id: "transport", name: "Transport & School Buses", description: "Bus registry, routes, stops, student allocations and route capacity.", monthlyNgn: 2500 },
  { id: "library", name: "Library Management", description: "Book catalogue, physical copies, loans, returns and fines.", monthlyNgn: 3000 },
  { id: "digital-library", name: "Digital Library & Book Discovery", description: "Protected PDF reading, school uploads and public-domain book discovery.", monthlyNgn: 2500 },
  { id: "hr", name: "Staff HR & Leave Management", description: "Staff directory, employee profiles and leave requests/approvals.", monthlyNgn: 3500 },
  { id: "payroll", name: "Payroll & Payslips", description: "Salary structures, payroll runs, payment records and private payslips.", monthlyNgn: 4000 },
  { id: "analytics", name: "Advanced Analytics & Reports", description: "School-wide performance, attendance, finance and HR analytics.", monthlyNgn: 3000 },
  { id: "admissions", name: "Admissions & Enrolment", description: "Public applications, tracking, review and approved student enrolment.", monthlyNgn: 4000 }
];

const STARTER = ["dashboard", "students", "classes", "teachers", "attendance", "timetable", "exams", "finance", "portals", "school-operations", "hostel"];
const GROWTH = [...STARTER, "communications", "transport", "library", "digital-library", "hr"];
const PROFESSIONAL = FEATURES.map(feature => feature.id);

const PLAN_FEATURES = {
  starter: STARTER,
  growth: GROWTH,
  professional: PROFESSIONAL,
  custom: []
};

const getFeatureMap = () => new Map(FEATURES.map(feature => [feature.id, feature]));
const normalizeFeatureIds = (values) => [...new Set((Array.isArray(values) ? values : [])
  .map(value => String(value || "").trim())
  .filter(id => getFeatureMap().has(id)))];

const calculateCustomMonthlyNgn = (featureIds) => normalizeFeatureIds(featureIds)
  .reduce((sum, id) => sum + getFeatureMap().get(id).monthlyNgn, 0);

const allocateNgn = (totalNgn, featureIds) => {
  const selected = normalizeFeatureIds(featureIds).map(id => getFeatureMap().get(id));
  const weightTotal = selected.reduce((sum, feature) => sum + feature.monthlyNgn, 0);
  if (!weightTotal || !totalNgn) return [];
  const raw = selected.map(feature => ({
    featureId: feature.id,
    featureName: feature.name,
    raw: totalNgn * feature.monthlyNgn / weightTotal
  }));
  const result = raw.map(item => ({ ...item, amountNgn: Math.floor(item.raw) }));
  let remainder = totalNgn - result.reduce((sum, item) => sum + item.amountNgn, 0);
  const ranked = [...result].sort((a, b) => (b.raw - Math.floor(b.raw)) - (a.raw - Math.floor(a.raw)));
  for (let index = 0; index < remainder; index += 1) ranked[index % ranked.length].amountNgn += 1;
  return result.map(({ featureId, featureName, amountNgn }) => ({ featureId, featureName, amountNgn }));
};

module.exports = { FEATURES, PLAN_FEATURES, normalizeFeatureIds, calculateCustomMonthlyNgn, allocateNgn };
