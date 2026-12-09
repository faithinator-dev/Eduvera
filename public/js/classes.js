document.addEventListener("DOMContentLoaded", () => {
  const searchInput = document.getElementById("classSearch");

  const cards = Array.from(document.querySelectorAll(".class-card"));

  const emptyState = document.getElementById("noSearchResults");

  if (!searchInput || !cards.length) {
    return;
  }

  searchInput.addEventListener("input", (event) => {
    const query = event.target.value.trim().toLowerCase();

    let visible = 0;

    cards.forEach((card) => {
      const data = card.dataset.search || "";

      const matches = !query || data.includes(query);

      card.style.display = matches ? "" : "none";

      if (matches) {
        visible++;
      }
    });

    if (emptyState) {
      emptyState.classList.toggle("hidden", visible !== 0);
    }
  });
});
