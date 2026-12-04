/**
 * VA Loan Star — website forms backend (Google Apps Script)
 *
 * Every form on the website posts here. Each submission is saved as a row in
 * this spreadsheet and emailed to John:
 *   • "Leads" tab   — Quick Quote, Contact, Purchase/Refinance questionnaire,
 *                     and the calculators' "Get Prequalified"
 *   • "Reviews" tab — "Leave a Review" (photos are saved to a Google Drive folder)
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
  ["name", "Name"],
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


function doPost(e) {
  try {
    var p = flatten(e);
    var isReview = p.form_key === "testimonial";

    // A retry of a submission that was already saved (its reply got lost) — don't double it.
    var cache = CacheService.getScriptCache();
    var dedupeKey = p.submission_id ? "sub:" + String(p.submission_id).slice(0, 100) : "";
    if (dedupeKey && cache.get(dedupeKey)) return json({ ok: true, duplicate: true });

    var photoBlob = null;
    if (isReview && p.photo_data) {
      try {
        var saved = savePhoto(p);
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
      var headers = ensureHeaders(sheet, columns, p);
      var byLabel = valuesByLabel(columns, p);
      var row = headers.map(function (h) { return h === "Timestamp" ? new Date() : clean(byLabel[h]); });
      var r = sheet.getLastRow() + 1;
      if (row.length > 1) sheet.getRange(r, 2, 1, row.length - 1).setNumberFormat("@"); // keep phones/zips as typed
      sheet.getRange(r, 1, 1, row.length).setValues([row]);
    } finally {
      lock.releaseLock();
    }
    if (dedupeKey) cache.put(dedupeKey, "1", 21600); // 6 hours

    // The row is saved; a failed email shouldn't make the visitor think it wasn't.
    try {
      notify(ss, p, columns, isReview, photoBlob);
    } catch (mailErr) {
      console.error("Email notification failed: " + mailErr);
    }

    return json({ ok: true });
  } catch (err) {
    console.error(err);
    return json({ ok: false, error: String(err) });
  }
}

// Lets you confirm the web app is live by visiting its URL in a browser.
function doGet() {
  return ContentService.createTextOutput("VA Loan Star form endpoint is running.");
}

/**
 * Run this once from the Apps Script editor (select "testSetup" ▸ Run) BEFORE
 * deploying. It asks for the permissions the script needs, creates both tabs,
 * and sends a test email so you can check it lands in John's inbox, not Junk.
 */
function testSetup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  [[LEADS_SHEET, LEAD_COLUMNS], [REVIEWS_SHEET, REVIEW_COLUMNS]].forEach(function (t) {
    ensureHeaders(ss.getSheetByName(t[0]) || ss.insertSheet(t[0]), t[1], {});
  });
  photoFolder(); // creates the Drive folder (and asks for Drive permission)
  MailApp.sendEmail({
    to: NOTIFY,
    name: SENDER_NAME,
    subject: "VA Loan Star website - test email",
    body: "This is a test from the VA Loan Star website forms.\n\n" +
          "If you're reading this in your Inbox, website leads will reach you. " +
          "If it went to Junk/Quarantine, mark it \"Not junk\" and add the sender to Safe Senders.\n\n" +
          "Leads spreadsheet: " + ss.getUrl()
  });
  Logger.log("Done. Test email sent to " + NOTIFY + ". Emails left today: " + MailApp.getRemainingDailyQuota());
}


// ---- helpers ----------------------------------------------------------------

// e.parameters has every value (checkbox groups can send several); join them.
function flatten(e) {
  var out = {}, all = (e && e.parameters) || {}, one = (e && e.parameter) || {};
  Object.keys(one).forEach(function (k) { out[k] = one[k]; });
  Object.keys(all).forEach(function (k) {
    var v = all[k];
    out[k] = Array.isArray(v) ? v.join(", ") : v;
  });
  return out;
}

function labelFor(columns, key) {
  for (var i = 0; i < columns.length; i++) if (columns[i][0] === key) return columns[i][1];
  // Unknown field: "some_new_field" -> "Some New Field"
  return String(key).replace(/[_-]+/g, " ").replace(/\b\w/g, function (c) { return c.toUpperCase(); }).trim();
}

function extraKeys(columns, p) {
  var known = {};
  columns.forEach(function (c) { known[c[0]] = 1; });
  return Object.keys(p).filter(function (k) {
    return !known[k] && !NOT_COLUMNS[k] && k !== "form_key" && String(p[k]).trim() !== "";
  });
}

// Header row = standard columns + a column for any field never seen before.
function ensureHeaders(sheet, columns, p) {
  var lastCol = sheet.getLastColumn();
  var have = lastCol ? sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(String) : [];
  var want = columns.map(function (c) { return c[1]; })
    .concat(extraKeys(columns, p).map(function (k) { return labelFor(columns, k); }));
  var missing = want.filter(function (w) { return have.indexOf(w) === -1; });
  if (missing.length) {
    sheet.getRange(1, have.length + 1, 1, missing.length).setValues([missing]).setFontWeight("bold");
    have = have.concat(missing);
    if (lastCol === 0) sheet.setFrozenRows(1);
  }
  return have;
}

function valuesByLabel(columns, p) {
  var out = {};
  Object.keys(p).forEach(function (k) {
    if (NOT_COLUMNS[k]) return;
    var v = k === "form_key" ? (FORM_NAMES[p[k]] || p[k]) : p[k];
    out[labelFor(columns, k)] = v;
  });
  return out;
}

// Plain text only: a value starting with = + - @ would otherwise run as a formula.
function clean(v) {
  if (v === undefined || v === null) return "";
  var s = String(v).slice(0, MAX_CELL);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function photoFolder() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("PHOTO_FOLDER_ID");
  if (id) {
    try { return DriveApp.getFolderById(id); } catch (e) { /* deleted — make a new one */ }
  }
  var folder = DriveApp.createFolder(PHOTO_FOLDER);
  props.setProperty("PHOTO_FOLDER_ID", folder.getId());
  return folder;
}

function savePhoto(p) {
  var type = String(p.photo_type || "image/jpeg");
  if (!/^image\/(jpeg|png|gif|webp|heic|heif)$/i.test(type)) throw new Error("Not an image: " + type);
  var who = String(p.name || "reviewer").replace(/[^\w .-]+/g, "").trim().slice(0, 60) || "reviewer";
  var ext = (String(p.photo_name || "").match(/\.[A-Za-z0-9]{2,5}$/) || [".jpg"])[0];
  var stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd HHmm");
  var blob = Utilities.newBlob(Utilities.base64Decode(p.photo_data), type, stamp + " " + who + ext);
  var file = photoFolder().createFile(blob);
  return { url: file.getUrl(), blob: blob };
}

function notify(ss, p, columns, isReview, photoBlob) {
  var byLabel = valuesByLabel(columns, p);
  var lines = [];
  columns.forEach(function (c) {
    if (c[0] === "timestamp" || c[0] === "submission_id") return;
    var v = byLabel[c[1]];
    if (v !== undefined && String(v).trim() !== "") lines.push(c[1] + ": " + v);
  });
  extraKeys(columns, p).forEach(function (k) { lines.push(labelFor(columns, k) + ": " + p[k]); });

  var name = isReview
    ? (p.name || "a visitor")
    : ((p.first_name || "") + " " + (p.last_name || "")).trim() || "Website visitor";
  var subject = isReview
    ? "New review from " + name + (p.rating ? " - " + p.rating + " stars" : "")
    : "New lead: " + name + " - " + (FORM_NAMES[p.form_key] || p.form_key || "Website");
  var intro = isReview
    ? "A visitor left a review on the VA Loan Star website. It is NOT posted on the site automatically."
    : "New lead from the VA Loan Star website. Reply to this email to answer them directly.";

  var msg = {
    to: NOTIFY,
    name: SENDER_NAME,
    subject: subject,
    body: intro + "\n\n" + lines.join("\n") + "\n\n" +
          "Received: " + new Date().toString() + "\n" +
          "All submissions: " + ss.getUrl()
  };
  if (/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(p.email || "")) msg.replyTo = p.email;
  if (photoBlob) msg.attachments = [photoBlob];
  MailApp.sendEmail(msg);
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
