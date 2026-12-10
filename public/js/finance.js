(function () {
  const form = document.getElementById("feeStructureForm");
  if (form) {
    const list = document.getElementById("feeItems");
    const total = document.getElementById("feeTotal");
    const addButton = document.getElementById("addFeeItem");
    const classSelect = document.getElementById("classId");
    const sessionDisplay = document.getElementById("sessionDisplay");

    const updateTotal = () => {
      const amount = Array.from(list.querySelectorAll("[data-fee-amount]"))
        .reduce((sum, input) => sum + (Number(input.value) > 0 ? Number(input.value) : 0), 0);
      total.textContent = amount.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    };

    const renumberItems = () => {
      Array.from(list.querySelectorAll("[data-fee-row]")).forEach((row, index) => {
        row.querySelectorAll("input").forEach((input) => {
          const field = input.name.match(/\[(name|amount|description)\]$/)?.[1];
          if (field) input.name = "items[" + index + "][" + field + "]";
        });
      });
      updateTotal();
    };

    const addItem = (item = {}) => {
      const index = list.querySelectorAll("[data-fee-row]").length;
      const row = document.createElement("div");
      row.className = "finance-fee-item";
      row.setAttribute("data-fee-row", "");
      row.innerHTML =
        '<div class="finance-field"><label>Charge name</label><input name="items[' + index + '][name]" required maxlength="100" placeholder="e.g. Tuition"></div>' +
        '<div class="finance-field"><label>Amount (₦)</label><input name="items[' + index + '][amount]" type="number" step="0.01" min="0.01" required placeholder="0.00" data-fee-amount></div>' +
        '<div class="finance-field"><label>Description</label><input name="items[' + index + '][description]" maxlength="250" placeholder="Optional"></div>' +
        '<button type="button" class="finance-remove-item" data-remove-fee aria-label="Remove fee item">×</button>';
      list.appendChild(row);
      if (item.name) row.querySelector('input[name$="[name]"]').value = item.name;
      if (item.amount) row.querySelector('input[name$="[amount]"]').value = item.amount;
      if (item.description) row.querySelector('input[name$="[description]"]').value = item.description;
      updateTotal();
    };

    addButton?.addEventListener("click", () => {
      if (list.querySelectorAll("[data-fee-row]").length >= 30) {
        window.alert("A fee structure can contain up to 30 items.");
        return;
      }
      addItem();
    });

    list?.addEventListener("click", (event) => {
      const button = event.target.closest("[data-remove-fee]");
      if (!button) return;
      const rows = list.querySelectorAll("[data-fee-row]");
      if (rows.length <= 1) {
        window.alert("Keep at least one fee item in the structure.");
        return;
      }
      button.closest("[data-fee-row]").remove();
      renumberItems();
    });

    list?.addEventListener("input", (event) => {
      if (event.target.matches("[data-fee-amount]")) updateTotal();
    });

    classSelect?.addEventListener("change", () => {
      const option = classSelect.options[classSelect.selectedIndex];
      sessionDisplay.value = option?.dataset.session || "";
    });

    const selected = classSelect?.options[classSelect.selectedIndex];
    if (selected?.dataset.session) sessionDisplay.value = selected.dataset.session;
    updateTotal();
  }

  document.querySelectorAll("form[data-confirm]").forEach((formElement) => {
    formElement.addEventListener("submit", (event) => {
      if (!window.confirm(formElement.dataset.confirm || "Continue?")) {
        event.preventDefault();
      }
    });
  });
})();
