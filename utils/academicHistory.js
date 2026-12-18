const idOf = (value) => {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (typeof value.toString === "function") return value.toString();
  return "";
};

const classLabel = (classRecord) => {
  if (!classRecord) return "";
  const name = String(classRecord.name || "").trim();
  const section = String(classRecord.section || "").trim();
  return [name, section].filter(Boolean).join(" ");
};

/**
 * Reconstruct a session's class rosters from the current enrollment records
 * and saved StudentPromotion records. The caller must scope every database
 * query to one school before passing records into this helper.
 */
const buildHistoricalClassGroups = ({
  classes = [],
  currentStudents = [],
  promotions = [],
} = {}) => {
  const groups = new Map();

  const getGroup = (classId, label) => {
    const normalizedLabel = String(label || "Unassigned").trim() || "Unassigned";
    const key = classId || "label:" + normalizedLabel.toLocaleLowerCase("en");
    if (!groups.has(key)) {
      groups.set(key, {
        id: classId || "",
        name: normalizedLabel,
        students: new Map(),
      });
    }
    return groups.get(key);
  };

  for (const classRecord of classes) {
    const id = idOf(classRecord._id);
    getGroup(id, classLabel(classRecord) || classRecord.name || "Unnamed class");
  }

  const addStudent = (student, classId, label, source) => {
    if (!student || !idOf(student._id)) return;
    const group = getGroup(classId, label);
    const studentId = idOf(student._id);
    if (group.students.has(studentId)) return;

    group.students.set(studentId, {
      id: studentId,
      firstName: String(student.firstName || ""),
      lastName: String(student.lastName || ""),
      admissionNumber: String(student.admissionNumber || ""),
      status: String(student.status || "unknown"),
      source,
    });
  };

  for (const student of currentStudents) {
    const classRecord = student.class && typeof student.class === "object"
      ? student.class
      : null;
    const classId = idOf(classRecord?._id || student.class);
    const label = classLabel(classRecord) || student.className || "Unassigned";
    addStudent(student, classId, label, "enrollment");
  }

  for (const promotion of promotions) {
    const student = promotion.student;
    if (!student || !idOf(student._id)) continue;
    const priorClass = promotion.fromClass && typeof promotion.fromClass === "object"
      ? promotion.fromClass
      : null;
    const classId = idOf(priorClass?._id || promotion.fromClass);
    const label = String(promotion.fromClassName || classLabel(priorClass) || "Unassigned");
    addStudent(student, classId, label, "promotion");
  }

  return [...groups.values()]
    .map((group) => ({
      id: group.id,
      name: group.name,
      students: [...group.students.values()].sort((a, b) =>
        (a.lastName + " " + a.firstName).localeCompare(b.lastName + " " + b.firstName),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
};

module.exports = { buildHistoricalClassGroups };
