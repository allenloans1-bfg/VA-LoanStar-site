/* VA Loan Star — website form handler.
 * Sends every form on the site — "Get a Quick Quote", Contact, the Purchase /
 * Refinance questionnaires, the calculators' "Get Prequalified", and "Leave a
 * Review" (with optional photo) — to a Google Apps Script web app, which saves
 * it to a Google Sheet and emails John.
 *
 * SETUP: paste your deployed Apps Script URL between the quotes below, then
 * re-upload this file. Full steps are in CONNECT-THE-FORMS.md.
 */
var FORM_ENDPOINT = "https://script.google.com/macros/s/AKfycbz5JuW6linqV74KD2n9kS5Mv_9MJerKwBHtQ5NglxrkrNuAXmiPSpE_yiYQ8b5fH7Xq/exec"; // <-- e.g. "https://script.google.com/macros/s/AKfyc.../exec"

(function () {
  "use strict";

  var CONTACT = "Please try again, or call (619) 778-3339 or email jallen@barrettfinancial.com.";
  // Checked only on forms that have the field (e.g. "name"/"review" exist only on the review form).
  var REQUIRED = ["first_name", "last_name", "name", "email", "home_phone", "location", "review"];
  var SKIP = { _token: 1, form_id: 1 };   // leftovers from the old site, meaningless now
  var TIMEOUT_MS = 45000;                   // Apps Script can take a few seconds to wake up
  var PHOTO_MAX_SIDE = 1600;                // review photos are resized to fit this (px)
  var PHOTO_MAX_BYTES = 4 * 1024 * 1024;    // hard cap if the photo can't be resized

  function ready(fn) {
    if (document.readyState !== "loading") fn();
    else document.addEventListener("DOMContentLoaded", fn);
  }
  function each(list, fn) { Array.prototype.forEach.call(list, fn); }

  // Enable submit buttons the old mirror shipped as disabled (buttons only, so
  // the disabled "- Select an option -" placeholders in dropdowns stay disabled).
  function enable(root) {
    each((root || document).querySelectorAll("form.form-widget button[disabled], form.form-widget .button-disabled"), function (el) {
      el.removeAttribute("disabled");
      el.classList.remove("button-disabled");
    });
  }
  window.VLSForms = { enable: enable }; // calculators.js calls this after injecting its form

  ready(function () { enable(document); });

  // Capture phase on window: runs before anything bound on the form itself. The
  // old theme bundle (app.js) binds a submit handler that re-submits the form
  // natively, which navigates the visitor away to an error page and can cancel
  // our request mid-flight — so stop the event here, before it gets there.
  // Native "required" validation has already passed by the time submit fires.
  window.addEventListener("submit", function (e) {
    var form = e.target && e.target.closest ? e.target.closest("form.form-widget") : null;
    if (!form) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    onSubmit(form);
  }, true);

  function field(form, name) { return form.querySelector('[name="' + name + '"]'); }
  function val(form, name) {
    var el = field(form, name);
    return el ? String(el.value || "").trim() : "";
  }

  function onSubmit(form) {
    if (form.__vlsSending) return;
    clearError(form);

    for (var i = 0; i < REQUIRED.length; i++) {
      if (field(form, REQUIRED[i]) && !val(form, REQUIRED[i])) {
        return showError(form, "Please fill in all required fields.");
      }
    }
    if (field(form, "email") && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(val(form, "email"))) {
      return showError(form, "Please enter a valid email address.");
    }
    if (!FORM_ENDPOINT) {
      return showError(form, "This form isn’t connected yet. Please call (619) 778-3339 or email jallen@barrettfinancial.com.");
    }

    var btn = form.querySelector("button");
    var btnText = btn ? btn.textContent : "";
    form.__vlsSending = true;
    if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
    function done() {
      form.__vlsSending = false;
      if (btn) { btn.disabled = false; btn.textContent = btnText; }
    }

    // One id per form, reused on retry, so the script can ignore a duplicate if
    // an earlier attempt was saved but its reply never made it back.
    form.__vlsId = form.__vlsId || Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

    readPhoto(form)
      .then(function (photo) { return send(collect(form, photo)); })
      .then(function () { done(); thanks(form); })
      .catch(function (err) {
        done();
        if (window.console) console.error("[VLSForms] submit failed:", err);
        showError(form, err && err.userMessage ? err.userMessage
          : "Sorry — we couldn’t send your request. " + CONTACT);
      });
  }

  // ---- what gets sent -----------------------------------------------------

  function collect(form, photo) {
    var skipped = skippedFields(form);
    var params = new URLSearchParams();
    new FormData(form).forEach(function (v, k) {
      if (typeof v !== "string" || SKIP[k] || skipped[k]) return; // files go via readPhoto
      params.append(k, v.trim());
    });
    // Dropdowns: send what the visitor saw ("$450,000 - $475,000"), not the
    // internal option code ("450k_475k"), so the sheet and email read naturally.
    each(form.querySelectorAll("select[name]"), function (sel) {
      var o = sel.options[sel.selectedIndex];
      if (o && o.value !== "" && params.has(sel.name)) params.set(sel.name, o.text.trim());
    });
    params.append("page", location.pathname);
    params.append("submission_id", form.__vlsId);
    if (photo) {
      params.append("photo_data", photo.data);
      params.append("photo_type", photo.type);
      params.append("photo_name", photo.name);
    }
    return params;
  }

  // Multi-step questionnaires hide steps that don't apply (e.g. refinance questions
  // on a purchase). Their slider inputs still carry default values, so drop every
  // field inside a step whose condition isn't met — otherwise John would see
  // numbers the visitor never entered. Repeats until stable for nested conditions.
  function skippedFields(form) {
    var groups = form.querySelectorAll("[data-condition]");
    var skipped = {}, changed = true, guard = 0;
    while (changed && guard++ < 10) {
      changed = false;
      each(groups, function (g) {
        var c;
        try { c = JSON.parse(g.getAttribute("data-condition")); } catch (e) { return; }
        if (!c || !c.field) return;
        var current = skipped[c.field] ? "" : choiceValue(form, c.field);
        if (current === String(c.value)) return;
        each(g.querySelectorAll("[name], [data-id]"), function (el) {
          var n = el.getAttribute("name") || el.getAttribute("data-id");
          if (n && !skipped[n]) { skipped[n] = 1; changed = true; }
        });
      });
    }
    return skipped;
  }
  function choiceValue(form, name) {
    var checked = form.querySelector('[name="' + name + '"]:checked');
    if (checked) return checked.value;
    var el = field(form, name);
    return el && el.type !== "radio" && el.type !== "checkbox" ? String(el.value || "") : "";
  }

  // Optional photo on the review form: shrink it in the browser (phone photos are
  // huge) and send it as base64; the script saves it to Google Drive.
  function readPhoto(form) {
    var input = form.querySelector('input[type="file"]');
    var file = input && input.files && input.files[0];
    if (!file) return Promise.resolve(null);
    if (!/^image\//.test(file.type)) {
      return Promise.reject(userError("Please choose a photo (JPG or PNG) — or leave the photo blank."));
    }
    return shrink(file)
      .catch(function () { return null; })          // can't decode (e.g. HEIC) — use the original
      .then(function (blob) {
        var out = blob || file;
        if (out.size > PHOTO_MAX_BYTES) {
          throw userError("That photo is too large. Please choose one under 4 MB — or leave the photo blank.");
        }
        return toBase64(out).then(function (data) {
          var name = (file.name || "photo").replace(/\.[^.]+$/, "") + (blob ? ".jpg" : (file.name.match(/\.[^.]+$/) || [""])[0]);
          return { data: data, type: blob ? "image/jpeg" : file.type, name: name };
        });
      });
  }
  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(url);
        var scale = Math.min(1, PHOTO_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * scale));
        c.height = Math.max(1, Math.round(img.naturalHeight * scale));
        var ctx = c.getContext("2d");
        ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); // transparent PNG -> white, not black
        ctx.drawImage(img, 0, 0, c.width, c.height);
        c.toBlob(function (b) { b ? resolve(b) : reject(new Error("toBlob failed")); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("decode failed")); };
      img.src = url;
    });
  }
  function toBase64(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(",")[1] || ""); };
      r.onerror = function () { reject(r.error); };
      r.readAsDataURL(blob);
    });
  }

  // ---- sending --------------------------------------------------------------

  // A plain form-encoded POST is a CORS "simple request", so the Apps Script's
  // JSON reply is readable. Only {"ok": true} counts as sent — anything else
  // (script error, wrong deployment settings, network down, timeout) shows the
  // visitor an error with John's phone/email instead of a false "Thank you".
  function send(params) {
    var ctrl = window.AbortController ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS) : null;
    return fetch(FORM_ENDPOINT, { method: "POST", body: params, signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { return r.text(); })
      .then(function (text) {
        clearTimeout(timer);
        var j = null;
        try { j = JSON.parse(text); } catch (e) { /* not JSON = not our script answering */ }
        if (!j || j.ok !== true) throw new Error((j && j.error) || "Unexpected reply: " + String(text).slice(0, 200));
        return j;
      }, function (err) { clearTimeout(timer); throw err; });
  }

  // ---- messages -------------------------------------------------------------

  function thanks(form) {
    var review = val(form, "form_key") === "testimonial";
    form.innerHTML =
      '<div class="text-center py-4" role="status">' +
      '<i class="fa-solid fa-circle-check fa-2x text-primary mb-3"></i>' +
      '<h4 class="font-bold mb-2">Thank you!</h4>' +
      '<p class="mb-0">' + (review
        ? "Thanks for sharing your experience — John truly appreciates it."
        : "Your request has been sent. John will be in touch shortly.") + "</p>" +
      "</div>";
    var r = form.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) form.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  function userError(msg) { var e = new Error(msg); e.userMessage = msg; return e; }

  function showError(form, msg) {
    clearError(form);
    var d = document.createElement("div");
    d.className = "form-error alert alert-danger mt-3";
    d.setAttribute("role", "alert");
    d.textContent = msg;
    // Multi-step forms: put the message in the visible (final) step, not the hidden ones.
    var host = form.querySelector(".multi-step-row.active") || form;
    host.appendChild(d);
  }
  function clearError(form) {
    each(form.querySelectorAll(".form-error"), function (e) { e.parentNode.removeChild(e); });
  }
})();
