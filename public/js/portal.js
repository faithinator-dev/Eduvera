(function () {
  const switcher = document.getElementById("childSwitcher");
  if (!switcher) return;

  switcher.addEventListener("change", function () {
    const root = document.body.dataset.portalRoot || "/parent";
    const section = document.body.dataset.portalSection || "dashboard";
    const studentId = this.value;
    if (!studentId) return;

    window.location.assign(
      root + "/" + section + "?studentId=" + encodeURIComponent(studentId),
    );
  });
})();
