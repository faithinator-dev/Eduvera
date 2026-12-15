(() => {
  const menuButton = document.querySelector(".menu-button");
  const navigation = document.querySelector("#primary-navigation");

  if (!menuButton || !navigation) return;

  if (!navigation.querySelector(".login-link-mobile")) {
    const signIn = navigation.ownerDocument.createElement("a");
    signIn.className = "login-link-mobile";
    signIn.href = "/login";
    signIn.textContent = "Sign in";
    navigation.appendChild(signIn);

    const getStarted = navigation.ownerDocument.createElement("a");
    getStarted.className = "cta-link-mobile";
    getStarted.href = "/register-school";
    getStarted.textContent = "Get started";
    navigation.appendChild(getStarted);
  }

  const closeMenu = () => {
    menuButton.setAttribute("aria-expanded", "false");
    navigation.classList.remove("is-open");
  };

  menuButton.addEventListener("click", () => {
    const isOpen = menuButton.getAttribute("aria-expanded") === "true";
    menuButton.setAttribute("aria-expanded", String(!isOpen));
    navigation.classList.toggle("is-open", !isOpen);
  });

  navigation.addEventListener("click", (event) => {
    if (event.target.closest("a")) closeMenu();
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      closeMenu();
      menuButton.focus();
    }
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 900) closeMenu();
  });

  const sections = [...document.querySelectorAll("main section[id]")];
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      navigation.querySelectorAll("a[href^='#']").forEach((link) => link.removeAttribute("aria-current"));
      if (visible) {
        const active = navigation.querySelector('a[href="#' + visible.target.id + '"]');
        if (active) active.setAttribute("aria-current", "true");
      }
    }, { rootMargin: "-20% 0px -65%", threshold: [0.1, 0.3] });
    sections.forEach((section) => observer.observe(section));
  }
})();
