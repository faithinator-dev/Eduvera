document.addEventListener("DOMContentLoaded", () => {
  const searchInput = document.getElementById("subjectSearch");
  const tableBody = document.getElementById("subjectTableBody");
  const noResults = document.getElementById("subjectNoResults");

  if (!searchInput || !tableBody) return;

  const rows = Array.from(tableBody.querySelectorAll("tr"));

  searchInput.addEventListener("input", () => {
    const query = searchInput.value.trim().toLowerCase();
    let visibleCount = 0;

    rows.forEach((row) => {
      const matches = (row.dataset.search || "").includes(query);
      row.hidden = !matches;
      if (matches) visibleCount += 1;
    });

    if (noResults) {
      noResults.hidden = visibleCount !== 0;
    }
  });
});
