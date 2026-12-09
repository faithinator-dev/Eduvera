(() => {
  const selects = Array.from(document.querySelectorAll("[data-status-select]"));
  const countNodes = new Map(
    Array.from(document.querySelectorAll("[data-count]")).map((node) => [
      node.dataset.count,
      node,
    ]),
  );

  const updateCounts = () => {
    const counts = { present: 0, absent: 0, late: 0, excused: 0, unmarked: 0 };
    selects.forEach((select) => {
      const value = select.value;
      if (Object.prototype.hasOwnProperty.call(counts, value)) counts[value] += 1;
      else counts.unmarked += 1;
    });

    Object.entries(counts).forEach(([status, count]) => {
      const node = countNodes.get(status);
      if (node) node.textContent = String(count);
    });
  };

  document.querySelectorAll("[data-mark-all]").forEach((button) => {
    button.addEventListener("click", () => {
      const status = button.dataset.markAll;
      selects.forEach((select) => {
        select.value = status;
      });
      updateCounts();
    });
  });

  selects.forEach((select) => select.addEventListener("change", updateCounts));

  const search = document.getElementById("studentSearch");
  if (search) {
    search.addEventListener("input", () => {
      const query = search.value.trim().toLowerCase();
      document.querySelectorAll("[data-student-row]").forEach((row) => {
        row.hidden = !row.dataset.search.includes(query);
      });
    });
  }

  const form = document.querySelector("[data-attendance-form]");
  if (form) {
    form.addEventListener("submit", (event) => {
      const hasCorrection = selects.some((select) => {
        const original = select.dataset.originalStatus || "";
        return original && select.value && original !== select.value;
      });

      const reason = document.getElementById("correctionReason");
      if (hasCorrection && reason && !reason.value.trim()) {
        event.preventDefault();
        window.alert("Add a correction reason before changing a saved attendance status.");
        reason.focus();
      }
    });
  }

  updateCounts();
})();
