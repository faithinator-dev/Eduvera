const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), "utf8");

test("shared print assets provide A4 output and an accessible print action", () => {
  const css = read("public/css/print.css");
  const js = read("public/js/print.js");

  assert.match(css, /@page\s*\{\s*size:\s*A4/i);
  assert.match(css, /data-print-area/);
  assert.match(css, /visibility:\s*hidden/);
  assert.match(js, /data-print-button/);
  assert.match(js, /window\.print\(\)/);
  assert.match(js, /beforeprint/);
  assert.match(js, /afterprint/);
});

test("admin, teacher, parent and student documents expose print actions", () => {
  const templates = [
    "views/admin/students/index.ejs",
    "views/admin/students/view.ejs",
    "views/admin/teachers/index.ejs",
    "views/admin/finance/invoice-view.ejs",
    "views/admin/finance/receipt.ejs",
    "views/admin/attendance/register.ejs",
    "views/admin/attendance/reports.ejs",
    "views/admin/attendance/history.ejs",
    "views/admin/examinations/report-card.ejs",
    "views/admin/timetable/index.ejs",
    "views/teacher/attendance/register.ejs",
    "views/teacher/timetable/index.ejs",
    "views/portal/dashboard.ejs",
    "views/portal/section.ejs",
    "views/portal/receipt.ejs",
  ];

  for (const template of templates) {
    const html = read(template);
    assert.match(html, /data-print-area/, template + " must define a print area");
    assert.match(html, /data-print-button/, template + " must expose a print button");
    assert.match(html, /\/css\/print\.css/, template + " must load print styles");
    assert.match(html, /\/js\/print\.js/, template + " must load print behavior");
  }
});
