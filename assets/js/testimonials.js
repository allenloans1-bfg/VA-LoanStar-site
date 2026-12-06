/* VA Loan Star — testimonials renderer (no build step, no external services).
 * Shows reviews from two places:
 *  - the "Leave a Review" form: John publishes these from the review email or the
 *    "Manage reviews" page; they're read from the forms' Apps Script (?action=reviews)
 *  - data/testimonials.json: reviews John types in himself at /admin/ → Testimonials
 * Nothing from the form appears until John publishes it.
 */
(function () {
  "use strict";

  var mount = document.getElementById("testimonials-list");
  if (!mount || !window.fetch) return;

  function esc(s) {
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
      .replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function paragraphs(s) {
    return String(s || "").replace(/\r\n/g, "\n").split(/\n{2,}/).map(function (p) {
      p = p.trim();
      return p ? "<p>" + esc(p).replace(/\n/g, "<br>") + "</p>" : "";
    }).join("");
  }
  function monthYear(iso) {
    var d = new Date(String(iso || "").slice(0, 10) + "T00:00:00");
    return isNaN(d) ? "" : d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }
  function stars(n) {
    n = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
    if (!n) return "";
    var html = "";
    for (var i = 1; i <= 5; i++) html += '<i class="fa-solid fa-star' + (i <= n ? " is-on" : "") + '" aria-hidden="true"></i>';
    return '<div class="testimonial-stars" role="img" aria-label="' + n + ' out of 5 stars">' + html + "</div>";
  }

  function card(t) {
    var meta = [t.location, monthYear(t.date)].filter(Boolean).join(" · ");
    return '<div class="testimonial vls-testimonial">' +
      (t.photo ? '<img class="vls-testimonial-photo" src="' + esc(t.photo) + '" alt="Photo from ' + esc(t.name) + '" loading="lazy" referrerpolicy="no-referrer">' : "") +
      '<div class="p-4">' +
        stars(t.rating) +
        '<div class="vls-testimonial-text">' + paragraphs(t.review) + "</div>" +
        '<div class="vls-testimonial-by"><strong>' + esc(t.name) + "</strong>" +
          (meta ? "<span>" + esc(meta) + "</span>" : "") +
        "</div>" +
      "</div>" +
    "</div>";
  }

  // Two sources, shown together: reviews John publishes from the review emails / "Manage reviews"
  // page (served by the forms' Google Apps Script), and any he types into the dashboard.
  var all = { site: [], sheet: [] };

  function render() {
    var list = all.site.concat(all.sheet).filter(function (t) {
      return t && t.show !== false && t.name && t.review;
    }).sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
    if (!list.length) return; // keep "Be the first one to give us a review."
    var sub = document.querySelector(".testimonials--sub-title");
    if (sub) sub.textContent = "Here's what our clients have to say.";
    mount.innerHTML = list.map(card).join("");
  }

  function load(url, key) {
    fetch(url, { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) { all[key] = (data && data.testimonials) || []; render(); })
      .catch(function () { /* leave the page as-is */ });
  }

  load(mount.getAttribute("data-src") || "data/testimonials.json", "site");
  if (window.FORM_ENDPOINT) load(window.FORM_ENDPOINT + "?action=reviews", "sheet");
})();
