(() => {
  const search = document.getElementById("resultStudentSearch");
  if (search) {
    search.addEventListener("input", () => {
      const query = search.value.trim().toLowerCase();
      document.querySelectorAll("[data-result-row]").forEach((row) => {
        row.hidden = !row.dataset.search.includes(query);
      });
    });
  }

  const form = document.querySelector(".exam-mark-form");
  if (!form) return;

  const rows = Array.from(form.querySelectorAll("tbody tr[data-result-row]"));
  const reason = document.getElementById("correctionReason");

  const updateTotal = (row) => {
    const ca = row.querySelector('input[name*="[ca]"]');
    const exam = row.querySelector('input[name*="[exam]"]');
    const target = row.querySelector("[data-total-score]");
    if (!target || !ca || !exam) return;
    if (ca.value.trim() === "" || exam.value.trim() === "") {
      target.textContent = "—";
      return;
    }
    const total = Number(ca.value) + Number(exam.value);
    target.textContent = Number.isFinite(total) ? String(Math.round(total * 100) / 100) : "—";
  };

  rows.forEach((row) => {
    row.querySelectorAll(".exam-score-input").forEach((input) => {
      input.addEventListener("input", () => updateTotal(row));
    });
  });

  form.addEventListener("submit", (event) => {
    const invalidPair = rows.some((row) => {
      const ca = row.querySelector('input[name*="[ca]"]');
      const exam = row.querySelector('input[name*="[exam]"]');
      return (ca.value.trim() && !exam.value.trim()) ||
        (!ca.value.trim() && exam.value.trim());
    });

    if (invalidPair) {
      event.preventDefault();
      window.alert("Enter both CA and examination marks for a student, or leave both fields blank.");
      return;
    }

    const changedExistingResult = rows.some((row) => {
      const ca = row.querySelector('input[name*="[ca]"]');
      const exam = row.querySelector('input[name*="[exam]"]');
      const originalCa = ca.dataset.originalScore || "";
      const originalExam = exam.dataset.originalScore || "";
      return originalCa !== "" &&
        originalExam !== "" &&
        ca.value.trim() !== "" &&
        exam.value.trim() !== "" &&
        (ca.value.trim() !== originalCa || exam.value.trim() !== originalExam);
    });

    if (changedExistingResult && reason && !reason.value.trim()) {
      event.preventDefault();
      window.alert("Add a correction reason before changing saved marks.");
      reason.focus();
    }
  });
})();
