const sidebar = document.getElementById("sidebar");
const menuButton = document.getElementById("menuButton");
const sidebarClose = document.getElementById("sidebarClose");
const mobileOverlay = document.getElementById("mobileOverlay");

function openSidebar() {
  sidebar.classList.add("open");
  mobileOverlay.classList.add("active");
  document.body.classList.add("sidebar-open");
}

function closeSidebar() {
  sidebar.classList.remove("open");
  mobileOverlay.classList.remove("active");
  document.body.classList.remove("sidebar-open");
}

if (menuButton) {
  menuButton.addEventListener("click", openSidebar);
}

if (sidebarClose) {
  sidebarClose.addEventListener("click", closeSidebar);
}

if (mobileOverlay) {
  mobileOverlay.addEventListener("click", closeSidebar);
}

document.querySelectorAll(".nav-item").forEach((item) => {
  item.addEventListener("click", () => {
    if (window.innerWidth <= 900) {
      closeSidebar();
    }
  });
});

window.addEventListener("resize", () => {
  if (window.innerWidth > 900) {
    closeSidebar();
  }
});


// Account menu: close on outside click or Escape.
const adminProfileMenu = document.getElementById("adminProfileMenu");

if (adminProfileMenu) {
  document.addEventListener("click", (event) => {
    if (!adminProfileMenu.contains(event.target)) {
      adminProfileMenu.removeAttribute("open");
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && adminProfileMenu.open) {
      adminProfileMenu.removeAttribute("open");
      adminProfileMenu.querySelector("summary")?.focus();
    }
  });
}
