(() => {
  if (window.__eduveraPrintReady) return;
  window.__eduveraPrintReady = true;
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-print-button]");
    if (!button) return;
    event.preventDefault();
    window.print();
  });
  window.addEventListener("beforeprint", () => {
    document.body.classList.add("eduvera-printing");
  });
  window.addEventListener("afterprint", () => {
    document.body.classList.remove("eduvera-printing");
  });
})();
