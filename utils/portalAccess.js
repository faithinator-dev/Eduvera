const sameId = (left, right) => {
  if (!left || !right) return false;
  return String(left._id || left) === String(right._id || right);
};

/**
 * Validate the referenced Student independently of the ParentStudent link.
 * This prevents malformed or legacy cross-school links from exposing a
 * different school's student profile in the parent portal.
 */
const filterParentLinksToSchool = (links, schoolId) => {
  if (!Array.isArray(links) || !schoolId) return [];
  return links.filter((link) =>
    link?.student && sameId(link.student.school, schoolId)
  );
};

module.exports = { filterParentLinksToSchool };
