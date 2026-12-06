/**
 * VA Loan Star — website forms backend (Google Apps Script)
 *
 * Every form on the website posts here. Each submission is saved as a row in
 * this spreadsheet and emailed to John:
 *   • "Leads" tab   — Quick Quote, Contact, Purchase/Refinance questionnaire,
 *                     and the calculators' "Get Prequalified"
 *   • "Reviews" tab — "Leave a Review" (photos are saved to a Google Drive folder)
 *
 * Reviews are NOT shown on the website until John publishes them: the review
 * email has "Publish" / "Don't publish" buttons, and there's a "Manage reviews"
 * page listing every review. The Testimonials page shows the published ones.
 *
 * Every field a form sends is kept. Known fields get friendly column names; if a
 * form ever sends a new field, a column for it is added automatically.
 *
 * Setup steps are in CONNECT-THE-FORMS.md. You only edit the settings below.
 */

// ---- SETTINGS -------------------------------------------------------------
var NOTIFY = "jallen@barrettfinancial.com";          // who gets the emails (comma-separate for more)
var SENDER_NAME = "VA Loan Star Website";            // the "From" name on those emails
var LEADS_SHEET = "Leads";                           // tab for loan inquiries
var REVIEWS_SHEET = "Reviews";                       // tab for reviews
var PHOTO_FOLDER = "VA Loan Star - Review Photos";   // Google Drive folder for reviewers' photos
// This script's Web app URL (Deploy ▸ Manage deployments). Same URL as in assets/js/forms.js.
var WEB_APP_URL = "https://script.google.com/macros/s/AKfycbz5JuW6linqV74KD2n9kS5Mv_9MJerKwBHtQ5NglxrkrNuAXmiPSpE_yiYQ8b5fH7Xq/exec";
var SITE_URL = "https://valoanstar.com";             // the website (its /admin/reviews.html shows the Manage page)
// ---------------------------------------------------------------------------

// Column order and friendly names. [field the website sends, column header]
var LEAD_COLUMNS = [
  ["timestamp", "Timestamp"],
  ["form_key", "Form"],
  ["first_name", "First Name"],
  ["last_name", "Last Name"],
  ["email", "Email"],
  ["home_phone", "Phone"],
  ["loan_type", "Loan Type"],
  ["comments", "Message"],
  ["loan_amount", "Loan Amount"],
  ["property_value", "Property Value"],
  ["credit_score_ranking", "Credit Score"],
  ["description", "Calculator Scenario"],
  ["military_service", "Military Service"],
  ["property_type", "Property Type"],
  ["property_use", "Property Use"],
  ["credit_history", "Credit (self-rated)"],
  ["found_home", "Found a Home?"],
  ["estimated_purchase_price", "Purchase Price"],
  ["expect_to_buy", "Buying Within"],
  ["first_time_homebuyer", "First-Time Buyer"],
  ["bankruptcy", "Bankruptcy (7 yrs)"],
  ["annual_household_income", "Annual Household Income"],
  ["monthly_expenses", "Monthly Debt Payments"],
  ["employment_status", "Employment"],
  ["loan_purpose", "Refinance Purpose"],
  ["mortgage_balance_one", "1st Mortgage Balance"],
  ["mortgage_rate_one", "1st Mortgage Rate"],
  ["have_second_mortgage", "Has 2nd Mortgage"],
  ["mortgage_balance_two", "2nd Mortgage Balance"],
  ["mortgage_interest_two", "2nd Mortgage Rate"],
  ["late_mortgage_payments", "Late Mortgage Payments"],
  ["foreclosure", "Foreclosure (7 yrs)"],
  ["fha_loan", "Current FHA Loan"],
  ["property_address", "Property Address"],
  ["property_city", "Property City"],
  ["property_state", "Property State"],
  ["property_zip", "Property Zip"],
  ["page", "Page"],
  ["submission_id", "Submission ID"]
];
var REVIEW_COLUMNS = [
  ["timestamp", "Timestamp"],
  ["status", "Status"],                    // Pending / Published / Not published
  ["name", "Name"],
  ["display_name", "Name on Website"],     // filled in as "First L." — edit it to change what's shown
  ["location", "City, State"],
  ["email", "Email"],
  ["rating", "Rating"],
  ["review", "Review"],
  ["photo", "Photo"],
  ["page", "Page"],
  ["submission_id", "Submission ID"]
];
var FORM_NAMES = {
  "quick-quote": "Quick Quote",
  "contact": "Contact",
  "short-app": "Purchase/Refinance Questionnaire",
  "calculator-prequalify": "Calculator - Get Prequalified",
  "testimonial": "Review"
};
// Sent by the website but not stored as columns.
var NOT_COLUMNS = { photo_data: 1, photo_type: 1, photo_name: 1, _token: 1, form_id: 1 };
var MAX_CELL = 5000; // characters kept per field

var STATUS = { pending: "Pending", published: "Published", rejected: "Not published" };
var REVIEWS_CACHE_KEY = "published-reviews-v1";
var REVIEWS_CACHE_SECONDS = 300; // the site picks up spreadsheet edits within 5 minutes


function doPost(e) {
  try {
    var p = flatten_(e);
    var isReview = p.form_key === "testimonial";

    // A retry of a submission that was already saved (its reply got lost) — don't double it.
    var cache = CacheService.getScriptCache();
    var dedupeKey = p.submission_id ? "sub:" + String(p.submission_id).slice(0, 100) : "";
    if (dedupeKey && cache.get(dedupeKey)) return json_({ ok: true, duplicate: true });

    if (isReview) {
      // Set here, never taken from the visitor: every review starts unpublished.
      p.status = STATUS.pending;
      p.display_name = shortName_(p.name);
      // The ID goes into the Publish links, so keep it to safe characters.
      if (!/^[\w-]{1,100}$/.test(String(p.submission_id || ""))) p.submission_id = Utilities.getUuid();
    }

    var photoBlob = null;
    if (isReview && p.photo_data) {
      try {
        var saved = savePhoto_(p);
        p.photo = saved.url;
        photoBlob = saved.blob;
      } catch (photoErr) {
        console.error("Photo save failed: " + photoErr);
        p.photo = "(photo upload failed)";
      }
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      var sheet = ss.getSheetByName(isReview ? REVIEWS_SHEET : LEADS_SHEET) ||
                  ss.insertSheet(isReview ? REVIEWS_SHEET : LEADS_SHEET);
      var columns = isReview ? REVIEW_COLUMNS : LEAD_COLUMNS;
      var headers = ensureHeaders_(sheet, columns, p);
      var byLabel = valuesByLabel_(columns, p);
      var row = headers.map(function (h) { return h === "Timestamp" ? new Date() : clean_(byLabel[h]); });
      var r = sheet.getLastRow() + 1;
      if (row.length > 1) sheet.getRange(r, 2, 1, row.length - 1).setNumberFormat("@"); // keep phones/zips as typed
      sheet.getRange(r, 1, 1, row.length).setValues([row]);
      if (isReview) statusDropdown_(sheet.getRange(r, headers.indexOf("Status") + 1));
    } finally {
      lock.releaseLock();
    }
    if (dedupeKey) cache.put(dedupeKey, "1", 21600); // 6 hours

    // The row is saved; a failed email shouldn't make the visitor think it wasn't.
    try {
      notify_(ss, p, columns, isReview, photoBlob);
    } catch (mailErr) {
      console.error("Email notification failed: " + mailErr);
    }

    return json_({ ok: true });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: String(err) });
  }
}

/**
 * ?action=reviews  → published reviews as JSON (the website's Testimonials page reads this)
 * ?action=review   → one review with Publish / Don't publish buttons (linked from the email)
 * ?action=manage   → every review with Publish / Don't publish buttons (link in each review email)
 * no action        → a plain "running" message, to confirm the web app is live
 */
function doGet(e) {
  var q = (e && e.parameter) || {};
  if (q.action === "reviews") return json_(publishedReviews_());
  if (q.action === "review") return reviewPage_(q);
  if (q.action === "manage") return managePage_(q);
  return ContentService.createTextOutput("VA Loan Star form endpoint is running.");
}

/**
 * Run this once from the Apps Script editor (select "testSetup" ▸ Run) BEFORE
 * deploying, and again after pasting in a new version of this script. It asks
 * for the permissions the script needs, creates both tabs, and sends a test
 * email so you can check it lands in John's inbox, not Junk.
 */
function testSetup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  [[LEADS_SHEET, LEAD_COLUMNS], [REVIEWS_SHEET, REVIEW_COLUMNS]].forEach(function (t) {
    ensureHeaders_(ss.getSheetByName(t[0]) || ss.insertSheet(t[0]), t[1], {});
  });
  var reviews = ss.getSheetByName(REVIEWS_SHEET);
  var statusCol = ensureHeaders_(reviews, REVIEW_COLUMNS, {}).indexOf("Status") + 1;
  if (reviews.getMaxRows() > 1) statusDropdown_(reviews.getRange(2, statusCol, reviews.getMaxRows() - 1, 1));
  photoFolder_(); // creates the Drive folder (and asks for Drive permission)
  MailApp.sendEmail({
    to: NOTIFY,
    name: SENDER_NAME,
    subject: "VA Loan Star website - test email",
    body: "This is a test from the VA Loan Star website forms.\n\n" +
          "If you're reading this in your Inbox, website leads will reach you. " +
          "If it went to Junk/Quarantine, mark it \"Not junk\" and add the sender to Safe Senders.\n\n" +
          "Leads spreadsheet: " + ss.getUrl() + "\n\n" +
          "Manage website reviews (bookmark this): " + manageLink_()
  });
  Logger.log("Done. Test email sent to " + NOTIFY + ". Emails left today: " + MailApp.getRemainingDailyQuota());
  Logger.log("Manage reviews page: " + manageLink_());
  Logger.log("(Same page without the dashboard: " + manageDirectLink_() + ")");
}

/**
 * Called by the Publish / Don't publish buttons on the review pages.
 * Only works with the secret token that's in John's review links.
 */
function setReviewStatus(id, token, status) {
  id = String(id || "");
  if (!id || token !== sign_("review:" + id)) throw new Error("This link isn't valid.");
  var want = status === "published" ? "published" : "rejected";
  var review;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    review = findReview_(id);
    if (!review) throw new Error("That review is no longer in the spreadsheet.");
    var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(REVIEWS_SHEET);
    var headers = ensureHeaders_(sheet, REVIEW_COLUMNS, {});
    var cell = sheet.getRange(review.row, headers.indexOf("Status") + 1);
    statusDropdown_(cell);
    cell.setValue(STATUS[want]);
    var nameCell = sheet.getRange(review.row, headers.indexOf("Name on Website") + 1);
    if (!String(nameCell.getValue()).trim()) nameCell.setNumberFormat("@").setValue(clean_(review.shown));
  } finally {
    lock.releaseLock();
  }
  if (review.photoId) {
    try { sharePhoto_(review.photoId, want === "published"); } catch (e) { console.error("Photo sharing: " + e); }
  }
  CacheService.getScriptCache().remove(REVIEWS_CACHE_KEY);
  return {
    status: want,
    label: STATUS[want],
    message: want === "published"
      ? "Published. It's on the Testimonials page now."
      : "Done. This review won't be shown on the website."
  };
}


// ---- helpers ----------------------------------------------------------------

// e.parameters has every value (checkbox groups can send several); join them.
function flatten_(e) {
  var out = {}, all = (e && e.parameters) || {}, one = (e && e.parameter) || {};
  Object.keys(one).forEach(function (k) { out[k] = one[k]; });
  Object.keys(all).forEach(function (k) {
    var v = all[k];
    out[k] = Array.isArray(v) ? v.join(", ") : v;
  });
  return out;
}

function labelFor_(columns, key) {
  for (var i = 0; i < columns.length; i++) if (columns[i][0] === key) return columns[i][1];
  // Unknown field: "some_new_field" -> "Some New Field"
  return String(key).replace(/[_-]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }).trim();
}

function extraKeys_(columns, p) {
  var known = {};
  columns.forEach(function (c) { known[c[0]] = 1; });
  return Object.keys(p).filter(function (k) {
    return !known[k] && !NOT_COLUMNS[k] && k !== "form_key" && String(p[k]).trim() !== "";
  });
}

// Header row = standard columns + a column for any field never seen before.
function ensureHeaders_(sheet, columns, p) {
  var lastCol = sheet.getLastColumn();
  var have = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  var want = columns.map(function (c) { return c[1]; })
    .concat(extraKeys_(columns, p).map(function (k) { return labelFor_(columns, k); }));
  var missing = want.filter(function (w) { return have.indexOf(w) === -1; });
  if (missing.length) {
    sheet.getRange(1, have.length + 1, 1, missing.length).setValues([missing]).setFontWeight("bold");
    have = have.concat(missing);
    if (lastCol === 0) sheet.setFrozenRows(1);
  }
  return have;
}

function valuesByLabel_(columns, p) {
  var out = {};
  Object.keys(p).forEach(function (k) {
    if (NOT_COLUMNS[k]) return;
    var v = k === "form_key" ? (FORM_NAMES[p[k]] || p[k]) : p[k];
    out[labelFor_(columns, k)] = v;
  });
  return out;
}

// Plain text only: a value starting with = + - @ would otherwise run as a formula.
function clean_(v) {
  if (v === undefined || v === null) return "";
  var s = String(v).slice(0, MAX_CELL);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// Undo clean_() when reading a cell back.
function unclean_(v) {
  var s = String(v == null ? "" : v);
  return /^'[=+\-@]/.test(s) ? s.slice(1) : s;
}

// "mike roberts" -> "Mike R."  (first name + last initial, for the website)
function shortName_(name) {
  var parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "";
  var cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  if (parts.length === 1) return cap(parts[0]);
  return cap(parts[0]) + " " + parts[parts.length - 1].charAt(0).toUpperCase() + ".";
}

function statusDropdown_(range) {
  range.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList([STATUS.pending, STATUS.published, STATUS.rejected], true)
    .setAllowInvalid(true).build());
}

function photoFolder_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("PHOTO_FOLDER_ID");
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* deleted — make a new one */ }
  }
  var folder = DriveApp.createFolder(PHOTO_FOLDER);
  props.setProperty("PHOTO_FOLDER_ID", folder.getId());
  return folder;
}

function savePhoto_(p) {
  var type = String(p.photo_type || "image/jpeg");
  if (!/^image\/(jpeg|png|gif|webp|heic|heif)$/i.test(type)) throw new Error("Not an image: " + type);
  var who = String(p.name || "reviewer").replace(/[^\w .-]+/g, "").trim().slice(0, 60) || "reviewer";
  var ext = (String(p.photo_name || "").match(/\.[A-Za-z0-9]{2,5}$/) || [".jpg"])[0];
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HHmm");
  var blob = Utilities.newBlob(Utilities.base64Decode(p.photo_data), type, stamp + " " + who + ext);
  var file = photoFolder_().createFile(blob);
  return { url: file.getUrl(), blob: blob };
}

// Published photos are viewable by link (so the website can show them); others stay private.
function sharePhoto_(fileId, isPublic) {
  var file = DriveApp.getFileById(fileId);
  var access = file.getSharingAccess();
  if (isPublic && access !== DriveApp.Access.ANYONE_WITH_LINK) {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } else if (!isPublic && access !== DriveApp.Access.PRIVATE) {
    file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);
  }
}

function driveId_(url) {
  var m = String(url || "").match(/\/d\/([\w-]{20,})/) || String(url || "").match(/[?&]id=([\w-]{20,})/);
  return m ? m[1] : "";
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function esc_(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;")
    .replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}


// ---- review approval ----------------------------------------------------------

// Secret used to sign the Publish links, created the first time it's needed.
function secret_() {
  var props = PropertiesService.getScriptProperties();
  var s = props.getProperty("REVIEW_SECRET");
  if (s) return s;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    s = props.getProperty("REVIEW_SECRET");
    if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty("REVIEW_SECRET", s); }
  } finally {
    lock.releaseLock();
  }
  return s;
}

function sign_(text) {
  return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(String(text), secret_()))
    .replace(/=+$/, "").slice(0, 32);
}

function reviewLink_(id) {
  return WEB_APP_URL + "?action=review&id=" + encodeURIComponent(id) + "&t=" + sign_("review:" + id);
}

// Opens the dashboard's "Website reviews" page, which remembers the key on that device.
// (The key is after the #, so it never reaches the web host's logs.)
function manageLink_() {
  return SITE_URL + "/admin/reviews.html#k=" + sign_("manage");
}

// The Manage page itself, served by this script (what the dashboard page shows inside it).
function manageDirectLink_() {
  return WEB_APP_URL + "?action=manage&k=" + sign_("manage");
}

function normStatus_(v) {
  var s = String(v || "").trim().toLowerCase();
  if (s === "published" || s === "approved" || s === "yes") return "published";
  if (s === "not published" || s === "rejected" || s === "denied" || s === "no" || s === "hidden") return "rejected";
  return "pending";
}

// Every review in the sheet that has a Submission ID (that's what the links point to).
function reviewRows_() {
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(REVIEWS_SHEET);
  if (!sheet || sheet.getLastRow() < 2) return [];
  var values = sheet.getDataRange().getValues();
  var head = values[0].map(String);
  var at = function (label) { return head.indexOf(label); };
  var c = {
    ts: at("Timestamp"), status: at("Status"), name: at("Name"), shown: at("Name on Website"),
    location: at("City, State"), rating: at("Rating"), review: at("Review"), photo: at("Photo"), id: at("Submission ID")
  };
  var out = [];
  for (var i = 1; i < values.length; i++) {
    var v = values[i];
    var get = function (k) { return c[k] >= 0 ? v[c[k]] : ""; };
    var id = String(get("id") || "").trim();
    if (!/^[\w-]{1,100}$/.test(id)) continue;
    var name = unclean_(get("name")).trim();
    out.push({
      row: i + 1,
      id: id,
      ts: get("ts") instanceof Date ? get("ts") : null,
      status: normStatus_(get("status")),
      name: name,
      shown: unclean_(get("shown")).trim() || shortName_(name),
      location: unclean_(get("location")).trim(),
      rating: Math.max(0, Math.min(5, Math.round(Number(get("rating")) || 0))),
      review: unclean_(get("review")).trim(),
      photoId: driveId_(get("photo"))
    });
  }
  return out;
}

function findReview_(id) {
  var rows = reviewRows_();
  for (var i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
  return null;
}

function publishedReviews_() {
  var cache = CacheService.getScriptCache();
  var hit = cache.get(REVIEWS_CACHE_KEY);
  if (hit) return JSON.parse(hit);
  var tz = Session.getScriptTimeZone();
  var list = reviewRows_().filter(function (r) { return r.status === "published" && r.review; }).map(function (r) {
    var photo = "";
    if (r.photoId) {
      try {
        sharePhoto_(r.photoId, true);
        photo = "https://drive.google.com/thumbnail?id=" + r.photoId + "&sz=w1200";
      } catch (e) { console.error("Photo " + r.photoId + ": " + e); }
    }
    return {
      name: r.shown,
      location: r.location,
      date: r.ts ? Utilities.formatDate(r.ts, tz, "yyyy-MM-dd") : "",
      rating: r.rating,
      review: r.review,
      photo: photo
    };
  });
  var out = { testimonials: list };
  try { cache.put(REVIEWS_CACHE_KEY, JSON.stringify(out), REVIEWS_CACHE_SECONDS); } catch (e) { /* too big to cache */ }
  return out;
}

// A photo small enough to show inline on the private review pages (Drive keeps it private).
function photoDataUri_(fileId, full) {
  try {
    var file = DriveApp.getFileById(fileId);
    var blob = (full && file.getSize() < 1500000) ? file.getBlob() : file.getThumbnail();
    if (!blob) return "";
    return "data:" + (blob.getContentType() || "image/jpeg") + ";base64," + Utilities.base64Encode(blob.getBytes());
  } catch (e) {
    return "";
  }
}

function reviewPage_(q) {
  var r = q.id ? findReview_(String(q.id)) : null;
  if (!r || q.t !== sign_("review:" + r.id)) {
    return page_("Review not found", '<div class="card"><p>This review link isn\'t valid, or the review was deleted from the spreadsheet.</p></div>');
  }
  var reject = q["do"] === "reject";
  var ask = r.status === "published" ? (reject ? "Take this review off your website?" : "This review is on your website.")
          : r.status === "rejected" && reject ? "This review is not on your website."
          : reject ? "Keep this review off your website?" : "Publish this review on your website?";
  return page_("Review from " + r.name,
    "<h1>" + esc_(ask) + "</h1>" + reviewCard_(r, true, reject ? "rejected" : "published") +
    '<p class="foot"><a href="' + esc_(manageLink_()) + '" target="_top">See all reviews</a></p>');
}

function managePage_(q) {
  if (q.k !== sign_("manage")) {
    return page_("Not available", '<div class="card"><p>This link isn\'t valid. Use the "Manage all reviews" link from a review email.</p></div>');
  }
  var order = { pending: 0, published: 1, rejected: 2 };
  var rows = reviewRows_().sort(function (a, b) {
    return (order[a.status] - order[b.status]) || ((b.ts ? b.ts.getTime() : 0) - (a.ts ? a.ts.getTime() : 0));
  });
  var pending = rows.filter(function (r) { return r.status === "pending"; }).length;
  var body = "<h1>Website reviews</h1><p class=\"sub\">" +
    (pending ? pending + " waiting for you to decide." : "Nothing waiting. You're all caught up.") +
    " Published reviews show on the Testimonials page.</p>" +
    (rows.length ? rows.map(function (r) { return reviewCard_(r, false, ""); }).join("") : '<div class="card"><p>No reviews yet.</p></div>');
  return page_("Website reviews", body);
}

function reviewCard_(r, fullPhoto, primary) {
  var tz = Session.getScriptTimeZone();
  var stars = "";
  for (var i = 1; i <= 5; i++) stars += '<span class="' + (i <= r.rating ? "on" : "") + '">★</span>';
  var photo = r.photoId ? photoDataUri_(r.photoId, fullPhoto) : "";
  var pubCls = (primary === "rejected" ? "btn ghost" : "btn pub") + " b-pub";
  var rejCls = (primary === "rejected" ? "btn rej" : "btn ghost") + " b-rej";
  var tok = sign_("review:" + r.id);
  return '<div class="card ' + r.status + '">' +
    '<div class="top"><span class="badge">' + esc_(STATUS[r.status]) + "</span>" +
      (r.ts ? '<span class="date">' + esc_(Utilities.formatDate(r.ts, tz, "MMM d, yyyy")) + "</span>" : "") + "</div>" +
    (r.rating ? '<div class="stars" aria-label="' + r.rating + ' out of 5 stars">' + stars + "</div>" : "") +
    '<p class="text">' + esc_(r.review).replace(/\n/g, "<br>") + "</p>" +
    (photo ? '<img class="photo" src="' + photo + '" alt="">' : "") +
    '<p class="by"><b>' + esc_(r.shown) + "</b>" + (r.location ? " · " + esc_(r.location) : "") + "</p>" +
    '<p class="note">Shown on the website as "' + esc_(r.shown) + '". Full name: ' + esc_(r.name) +
      '. To change the name or fix a typo, edit the "Name on Website" or "Review" cell in the spreadsheet.</p>' +
    '<div class="actions">' +
      '<button class="' + pubCls + '"' + (r.status === "published" ? " hidden" : "") +
        ' onclick="decide(this,\'' + r.id + "','" + tok + '\',\'published\')">Publish on website</button>' +
      '<button class="' + rejCls + '"' + (r.status === "rejected" ? " hidden" : "") +
        ' onclick="decide(this,\'' + r.id + "','" + tok + '\',\'rejected\')">' +
        (r.status === "published" ? "Remove from website" : "Don&#39;t publish") + "</button>" +
    "</div>" +
    '<p class="msg" role="status"></p>' +
  "</div>";
}

function page_(title, body) {
  var html = '<!DOCTYPE html><html><head><base target="_top"><style>' +
    "body{font-family:Arial,Helvetica,sans-serif;background:#f3f5f9;color:#1d2a3b;margin:0;padding:24px 16px}" +
    ".wrap{max-width:640px;margin:0 auto}h1{font-size:22px;color:#162f4e;margin:0 0 8px}.sub{color:#56627a;margin:0 0 20px}" +
    ".card{background:#fff;border-radius:14px;box-shadow:0 2px 18px rgba(0,0,0,.07);padding:20px;margin:0 0 18px;border-left:6px solid #f6b421}" +
    ".card.published{border-left-color:#2e8b57}.card.rejected{border-left-color:#b8bfcc}" +
    ".top{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px}" +
    ".badge{font-size:12px;font-weight:bold;text-transform:uppercase;letter-spacing:.04em;padding:4px 10px;border-radius:99px;background:#fff4d6;color:#8a6100}" +
    ".published .badge{background:#e3f4ea;color:#1f6b40}.rejected .badge{background:#eceff4;color:#56627a}" +
    ".date{color:#56627a;font-size:13px}.stars{font-size:20px;color:#d9dde5;letter-spacing:2px}.stars .on{color:#f6b421}" +
    ".text{font-size:16px;line-height:1.55;margin:10px 0}.photo{display:block;max-width:100%;max-height:360px;border-radius:10px;margin:10px 0}" +
    ".by{margin:8px 0 4px}.note{font-size:13px;color:#56627a;margin:4px 0 14px}" +
    ".actions{display:flex;gap:10px;flex-wrap:wrap}.btn{font-size:16px;font-weight:bold;border-radius:99px;padding:12px 20px;cursor:pointer;border:2px solid transparent}" +
    ".pub{background:#367aca;color:#fff}.rej{background:#d41818;color:#fff}.ghost{background:#fff;color:#367aca;border-color:#367aca}" +
    ".btn:disabled{opacity:.5;cursor:default}.msg{font-weight:bold;color:#162f4e;min-height:1em;margin:12px 0 0}" +
    ".foot{text-align:center}.foot a{color:#367aca}" +
    "</style></head><body><div class=\"wrap\">" + body + "</div>" +
    "<script>" +
    "function decide(btn,id,t,status){var card=btn.closest('.card'),btns=card.querySelectorAll('button'),msg=card.querySelector('.msg');" +
    "btns.forEach(function(b){b.disabled=true});msg.textContent='Saving...';" +
    "google.script.run.withSuccessHandler(function(res){card.className='card '+res.status;card.querySelector('.badge').textContent=res.label;msg.textContent=res.message;btns.forEach(function(b){b.disabled=false});" +
    "var pub=card.querySelector('.b-pub'),rej=card.querySelector('.b-rej');pub.hidden=res.status==='published';rej.hidden=res.status==='rejected';" +
    "rej.textContent=res.status==='published'?'Remove from website':'Don\\'t publish';var h=document.querySelector('h1');if(h&&document.querySelectorAll('.card').length===1)h.textContent=res.status==='published'?'This review is on your website.':'This review is not on your website.'})" +
    ".withFailureHandler(function(err){msg.textContent='Something went wrong: '+(err&&err.message||err);btns.forEach(function(b){b.disabled=false})})" +
    ".setReviewStatus(id,t,status)}" +
    "</script></body></html>";
  return HtmlService.createHtmlOutput(html).setTitle(title)
    .addMetaTag("viewport", "width=device-width, initial-scale=1")
    // Lets the website's dashboard (/admin/reviews.html) show this page inside it.
    // Safe: every page and button still needs the secret key or a signed link.
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}


// ---- email ------------------------------------------------------------------

function notify_(ss, p, columns, isReview, photoBlob) {
  var byLabel = valuesByLabel_(columns, p);
  var lines = [];
  columns.forEach(function (c) {
    if (c[0] === "timestamp" || c[0] === "submission_id" || c[0] === "status") return;
    var v = byLabel[c[1]];
    if (v !== undefined && String(v).trim() !== "") lines.push(c[1] + ": " + v);
  });
  extraKeys_(columns, p).forEach(function (k) { lines.push(labelFor_(columns, k) + ": " + p[k]); });

  var name = isReview
    ? (p.name || "a visitor")
    : ((p.first_name || "") + " " + (p.last_name || "")).trim() || "Website visitor";
  var subject = isReview
    ? "New review from " + name + (p.rating ? " - " + p.rating + " stars" : "")
    : "New lead: " + name + " - " + (FORM_NAMES[p.form_key] || p.form_key || "Website");
  var intro = isReview
    ? "A visitor left a review on the VA Loan Star website. It is NOT on the website until you publish it."
    : "New lead from the VA Loan Star website. Reply to this email to answer them directly.";

  var msg = {
    to: NOTIFY,
    name: SENDER_NAME,
    subject: subject,
    body: intro + "\n\n" + lines.join("\n") + "\n\n" +
          "Received: " + new Date().toString() + "\n" +
          "All submissions: " + ss.getUrl()
  };
  if (isReview) {
    var link = reviewLink_(p.submission_id);
    msg.body += "\n\nPublish it on the website: " + link + "&do=publish" +
                "\nDon't publish: " + link + "&do=reject" +
                "\nManage all reviews: " + manageLink_();
    msg.htmlBody = reviewEmailHtml_(intro, lines, link, ss.getUrl());
  }
  if (/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(p.email || "")) msg.replyTo = p.email;
  if (photoBlob) msg.attachments = [photoBlob];
  MailApp.sendEmail(msg);
}

function reviewEmailHtml_(intro, lines, link, sheetUrl) {
  var btn = function (href, text, bg) {
    return '<a href="' + esc_(href) + '" style="display:inline-block;background:' + bg + ';color:#ffffff;' +
      'font:bold 16px Arial,sans-serif;text-decoration:none;padding:12px 22px;border-radius:24px;margin:0 8px 8px 0">' + text + "</a>";
  };
  return '<div style="font:15px/1.5 Arial,sans-serif;color:#1d2a3b;max-width:600px">' +
    "<p>" + esc_(intro) + "</p>" +
    "<p>" + btn(link + "&do=publish", "Publish on website", "#367aca") + btn(link + "&do=reject", "Don&#39;t publish", "#8a94a6") + "</p>" +
    '<p style="background:#f3f5f9;border-radius:10px;padding:14px 16px">' +
      lines.map(function (l) { return esc_(l).replace(/\n/g, "<br>"); }).join("<br>") + "</p>" +
    '<p style="font-size:13px;color:#56627a">You\'ll get a confirm button after clicking. ' +
      '<a href="' + esc_(manageLink_()) + '">Manage all reviews</a> · <a href="' + esc_(sheetUrl) + '">Spreadsheet</a></p>' +
  "</div>";
}
