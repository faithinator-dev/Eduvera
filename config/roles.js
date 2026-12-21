const SCHOOL_ROLES = [
  "school_super_admin",
  "school_admin",
  "teacher",
  "sub_teacher",
  "bursar",
  "librarian",
  "student",
  "parent"
];

const ROLE_LABELS = {
  school_super_admin: "School Super Admin — Proprietor / Board",
  school_admin: "School Admin — Principal / Headmaster",
  teacher: "Teacher",
  sub_teacher: "Sub-teacher",
  bursar: "Bursar",
  librarian: "Librarian",
  student: "Student",
  parent: "Parent",
  staff: "Staff (legacy)"
};

const STAFF_ROLES = ["teacher", "sub_teacher", "bursar", "librarian", "staff"];
const ADMIN_ROLES = ["school_super_admin", "school_admin"];

const PORTAL_ROLES = {
  admin: ADMIN_ROLES,
  staff: STAFF_ROLES,
  student: ["student"],
  parent: ["parent"]
};

const roleCanAccess = (userRole, allowedRoles, requestPath = "") => {
  if (!userRole || !Array.isArray(allowedRoles)) return false;
  if (allowedRoles.includes(userRole)) return true;

  // A school proprietor/board member has the authority of a school admin.
  if (allowedRoles.includes("school_admin") && userRole === "school_super_admin") {
    return true;
  }

  // Preserve the legacy staff dashboard only for legacy staff accounts.
  if (allowedRoles.includes("staff") && userRole === "staff") {
    return true;
  }

  // All employee categories can use their own leave and payslip pages.
  if (
    allowedRoles.includes("staff") &&
    STAFF_ROLES.includes(userRole) &&
    /^\\/(staff|teacher)\\/(leave|payslips)(?:\\/|$)/.test(requestPath)
  ) {
    return true;
  }

  // Bursars can work in the finance area without receiving general admin access.
  if (userRole === "bursar" && requestPath.startsWith("/admin/finance")) {
    return true;
  }

  // Librarians can work in the library area without receiving general admin access.
  if (
    userRole === "librarian" &&
    (requestPath.startsWith("/admin/library") || requestPath === "/library" || requestPath.startsWith("/library/"))
  ) {
    return true;
  }

  return false;
};

module.exports = {
  SCHOOL_ROLES,
  ROLE_LABELS,
  STAFF_ROLES,
  ADMIN_ROLES,
  PORTAL_ROLES,
  roleCanAccess
};
