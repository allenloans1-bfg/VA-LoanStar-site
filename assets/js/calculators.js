/* VA Loan Star — self-contained mortgage calculators (no external dependencies).
 * A page includes:  <div id="vls-calc" data-calc="payment"></div>
 * data-calc: "payment" | "affordability" | "refinance" | "extra-payment"
 * The "Get Prequalified" form posts through forms.js to John's Google Sheet + email.
 */
(function () {
  "use strict";

  // ---- helpers ----------------------------------------------------------
  function money(n) { if (!isFinite(n)) n = 0; return "$" + Math.round(n).toLocaleString("en-US"); }
  function money2(n) { if (!isFinite(n)) n = 0; return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function num(v) { v = parseFloat(String(v).replace(/[^0-9.\-]/g, "")); return isFinite(v) ? v : 0; }
  function pmt(L, r, n) { if (n <= 0) return 0; if (r === 0) return L / n; return (L * r) / (1 - Math.pow(1 + r, -n)); }
  function yrsMos(months) { months = Math.round(months); var y = Math.floor(months / 12), m = months % 12; return (y ? y + " yr " : "") + m + " mo"; }

  // ---- calculator definitions ------------------------------------------
  var CALCS = {
    payment: {
      title: "Mortgage Payment Calculator",
      blurb: "Estimate your total monthly payment, including taxes and insurance.",
      loanType: "Purchase",
      hasChart: true,
      fields: [
        { k: "ltype", label: "Loan type", type: "select", options: ["VA", "FHA", "Conventional"], v: "VA" },
        { k: "price", label: "Home price", unit: "$", v: 600000, step: 1000 },
        { k: "down", label: "Down payment", unit: "$", v: 0, step: 1000, hint: "VA loans often allow $0 down." },
        { k: "rate", label: "Interest rate", unit: "%", v: 6.5, step: 0.125 },
        { k: "term", label: "Loan term", unit: "yrs", v: 30, step: 1 },
        { k: "tax", label: "Property tax", unit: "%/yr", v: 1.1, step: 0.05 },
        { k: "ins", label: "Home insurance", unit: "$/yr", v: 1500, step: 100 },
        { k: "hoa", label: "HOA dues", unit: "$/mo", v: 0, step: 25 }
      ],
      compute: function (f) {
        var loan = Math.max(0, f.price - f.down);
        var r = f.rate / 100 / 12, n = f.term * 12;
        var pi = pmt(loan, r, n);
        var taxM = f.price * f.tax / 100 / 12, insM = f.ins / 12;
        // Mortgage insurance depends on loan type: VA none, FHA ~0.55%/yr MIP,
        // Conventional ~0.5%/yr PMI only when the down payment is under 20%.
        var ltv = f.price > 0 ? loan / f.price : 0, miM = 0, note;
        if (f.ltype === "FHA") {
          miM = loan * 0.0055 / 12;
          note = "FHA loans include a monthly mortgage insurance premium (MIP), estimated here at 0.55%/yr of the loan amount.";
        } else if (f.ltype === "Conventional") {
          if (ltv > 0.8) {
            miM = loan * 0.005 / 12;
            note = "Conventional loans with less than 20% down include PMI (estimated at 0.5%/yr). It typically drops off once you reach 20% equity.";
          } else {
            note = "With 20% or more down, a conventional loan doesn’t require monthly mortgage insurance.";
          }
        } else {
          note = "VA loans require no monthly mortgage insurance (PMI), so it isn’t included here.";
        }
        var total = pi + taxM + insM + miM + f.hoa;
        return {
          headline: ["Estimated monthly payment", money2(total)],
          rows: [
            ["Principal & interest", money2(pi)],
            ["Property tax", money2(taxM)],
            ["Home insurance", money2(insM)],
            ["Mortgage insurance", money2(miM)],
            ["HOA dues", money2(f.hoa)],
            ["Loan amount", money(loan)]
          ],
          chart: {
            type: "donut", title: "Monthly payment breakdown", center: "per month",
            segments: [
              { label: "Principal & interest", value: pi, color: "#2a78d6" },
              { label: "Property tax", value: taxM, color: "#eda100" },
              { label: "Home insurance", value: insM, color: "#e34948" },
              { label: "Mortgage insurance", value: miM, color: "#1baf7a" },
              { label: "HOA dues", value: f.hoa, color: "#4a3aa7" }
            ]
          },
          note: note,
          lead: { property_value: f.price, loan_amount: loan, summary: f.ltype + " payment calc — home " + money(f.price) + ", down " + money(f.down) + ", " + f.rate + "% / " + f.term + "yr → " + money2(total) + "/mo" }
        };
      }
    },
    affordability: {
      title: "How Much Home Can I Afford?",
      blurb: "See an estimated price range based on your income and monthly debts.",
      loanType: "Purchase",
      hasChart: true,
      fields: [
        { k: "income", label: "Annual income", unit: "$", v: 90000, step: 1000 },
        { k: "debts", label: "Monthly debts", unit: "$", v: 500, step: 50, hint: "Car, credit cards, student loans, etc." },
        { k: "down", label: "Down payment", unit: "$", v: 0, step: 1000 },
        { k: "rate", label: "Interest rate", unit: "%", v: 6.5, step: 0.125 },
        { k: "term", label: "Loan term", unit: "yrs", v: 30, step: 1 },
        { k: "dti", label: "Max debt-to-income", unit: "%", v: 43, step: 1 },
        { k: "taxins", label: "Taxes + insurance", unit: "%/yr", v: 1.35, step: 0.05 }
      ],
      compute: function (f) {
        var maxPITI = f.income / 12 * (f.dti / 100) - f.debts;
        if (maxPITI <= 0) {
          return { headline: ["Estimated home price", "—"], rows: [["", "Try lowering monthly debts or raising the DTI to see a result."]], lead: { loan_amount: 0, property_value: 0, summary: "Affordability calc — income " + money(f.income) + ", debts " + money(f.debts) } };
        }
        var r = f.rate / 100 / 12, n = f.term * 12;
        var pf = r === 0 ? 1 / n : r / (1 - Math.pow(1 + r, -n));
        var ti = f.taxins / 100 / 12;
        var price = (maxPITI + f.down * pf) / (pf + ti);
        var loan = Math.max(0, price - f.down);
        var pi = pmt(loan, r, n);
        var tiM = price * ti; // monthly taxes + insurance in dollars
        return {
          headline: ["Estimated home price you can afford", money(price)],
          rows: [
            ["Estimated loan amount", money(loan)],
            ["Estimated monthly payment", money2(maxPITI)],
            ["Principal & interest", money2(pi)],
            ["Taxes & insurance", money2(tiM)],
            ["Down payment used", money(f.down)]
          ],
          chart: {
            type: "donut", title: "Monthly payment breakdown", center: "per month",
            segments: [
              { label: "Principal & interest", value: pi, color: "#2a78d6" },
              { label: "Taxes & insurance", value: tiM, color: "#eda100" }
            ]
          },
          note: "An estimate based on a " + f.dti + "% debt-to-income ratio. Your actual approval depends on credit, program, and full underwriting.",
          lead: { property_value: Math.round(price), loan_amount: Math.round(loan), summary: "Affordability calc — income " + money(f.income) + ", debts " + money(f.debts) + " → up to ~" + money(price) }
        };
      }
    },
    refinance: {
      title: "Refinance Calculator",
      blurb: "Estimate your new payment, monthly savings, and break-even point.",
      loanType: "Refinance",
      hasChart: true,
      fields: [
        { k: "balance", label: "Current loan balance", unit: "$", v: 400000, step: 1000 },
        { k: "curRate", label: "Current interest rate", unit: "%", v: 7.5, step: 0.125 },
        { k: "curTerm", label: "Years remaining", unit: "yrs", v: 27, step: 1 },
        { k: "newRate", label: "New interest rate", unit: "%", v: 6.0, step: 0.125 },
        { k: "newTerm", label: "New loan term", unit: "yrs", v: 30, step: 1 },
        { k: "costs", label: "Closing costs", unit: "$", v: 6000, step: 250 }
      ],
      compute: function (f) {
        var curPI = pmt(f.balance, f.curRate / 100 / 12, f.curTerm * 12);
        var newPI = pmt(f.balance, f.newRate / 100 / 12, f.newTerm * 12);
        var savings = curPI - newPI;
        var rows = [
          ["Current payment (P&I)", money2(curPI)],
          ["New payment (P&I)", money2(newPI)],
          ["Monthly savings", (savings >= 0 ? "" : "-") + money2(Math.abs(savings))]
        ];
        if (savings > 0) rows.push(["Break-even on costs", yrsMos(f.costs / savings)]);
        else rows.push(["Break-even on costs", "No monthly savings at these terms"]);
        return {
          headline: [savings > 0 ? "Estimated monthly savings" : "Estimated monthly change", (savings >= 0 ? "" : "-") + money2(Math.abs(savings))],
          rows: rows,
          chart: {
            type: "bars", title: "Monthly payment (P&I)", format: "money",
            bars: [
              { label: "Current", value: curPI, color: "#8a94a6" },
              { label: "New", value: newPI, color: "#2a78d6" }
            ],
            caption: savings > 0 ? "About " + money(savings) + "/mo lower" : (savings < 0 ? "About " + money(-savings) + "/mo higher" : "Same payment")
          },
          note: "A streamlined VA IRRRL may lower your rate with less paperwork. Ask John if you qualify.",
          lead: { property_value: f.balance, loan_amount: f.balance, summary: "Refi calc — balance " + money(f.balance) + ", " + f.curRate + "%→" + f.newRate + "%, save ~" + money2(savings) + "/mo" }
        };
      }
    },
    "extra-payment": {
      title: "Extra Payment Calculator",
      blurb: "See how much time and interest an extra monthly payment could save you.",
      loanType: "Refinance",
      hasChart: true,
      fields: [
        { k: "balance", label: "Loan balance", unit: "$", v: 400000, step: 1000 },
        { k: "rate", label: "Interest rate", unit: "%", v: 6.5, step: 0.125 },
        { k: "term", label: "Years remaining", unit: "yrs", v: 30, step: 1 },
        { k: "extra", label: "Extra monthly payment", unit: "$", v: 200, step: 25 }
      ],
      compute: function (f) {
        var r = f.rate / 100 / 12, n = f.term * 12;
        var pi = pmt(f.balance, r, n);
        var baseInterest = pi * n - f.balance;
        // simulate with extra
        var bal = f.balance, pay = pi + f.extra, months = 0, interest = 0, guard = n + 1200;
        while (bal > 0 && months < guard) {
          var i = bal * r; var principal = pay - i;
          if (principal <= 0) { months = Infinity; break; }
          if (principal >= bal) { interest += i; bal = 0; months++; break; }
          bal -= principal; interest += i; months++;
        }
        var timeSaved = isFinite(months) ? n - months : 0;
        var interestSaved = isFinite(months) ? baseInterest - interest : 0;
        var chart = isFinite(months) ? {
          type: "bars", title: "Total interest paid", format: "money",
          bars: [
            { label: "Without extra", value: baseInterest, color: "#8a94a6" },
            { label: "With extra", value: interest, color: "#2a78d6" }
          ],
          caption: interestSaved > 0 ? "Save about " + money(interestSaved) + " in interest" : ""
        } : null;
        return {
          headline: ["Interest you could save", money(Math.max(0, interestSaved))],
          rows: [
            ["New payoff time", isFinite(months) ? yrsMos(months) : "—"],
            ["Time saved", timeSaved > 0 ? yrsMos(timeSaved) : "—"],
            ["Monthly payment (with extra)", money2(pi + f.extra)],
            ["Original payoff time", yrsMos(n)]
          ],
          chart: chart,
          note: "VA loans have no prepayment penalty — you can pay extra anytime.",
          lead: { property_value: f.balance, loan_amount: f.balance, summary: "Extra-payment calc — balance " + money(f.balance) + ", +" + money(f.extra) + "/mo, save ~" + money(interestSaved) }
        };
      }
    }
  };

  // ---- rendering --------------------------------------------------------
  function render(host, key) {
    var def = CALCS[key];
    if (!def) { host.innerHTML = "<p>Calculator not found.</p>"; return; }

    var inputs = def.fields.map(function (f) {
      var control;
      if (f.type === "select") {
        control = '<select class="calc-select" data-k="' + f.k + '">' +
          f.options.map(function (o) {
            return '<option value="' + o + '"' + (o === f.v ? ' selected' : '') + '>' + o + '</option>';
          }).join("") + '</select>';
      } else {
        control = '<input type="number" step="' + (f.step || 1) + '" data-k="' + f.k + '" value="' + f.v + '">';
      }
      return '<div class="calc-field">' +
        '<label>' + f.label + (f.unit ? ' <span class="calc-unit">(' + f.unit + ')</span>' : '') + '</label>' +
        control +
        (f.hint ? '<small class="calc-hint">' + f.hint + '</small>' : '') +
        '</div>';
    }).join("");

    var showLead = host.getAttribute("data-lead") !== "off";
    var resultsCard = '<div class="calc-results" id="calc-results"></div>';
    // Calcs with a chart show it in a card above the always-visible results card.
    var output = def.hasChart
      ? '<div class="calc-output">' +
          '<div class="calc-chartcard"><div id="calc-chart"></div></div>' +
          resultsCard +
        '</div>'
      : '<div class="calc-output">' + resultsCard + '</div>';
    host.innerHTML =
      '<div class="calc-wrap">' +
        '<div class="calc-inputs"><h2 class="h4 font-bold mb-1">' + def.title + '</h2>' +
          '<p class="text-muted mb-4">' + def.blurb + '</p>' + inputs + '</div>' +
        output +
      '</div>' +
      (showLead ? leadFormHtml() : "");

    var state = {};
    def.fields.forEach(function (f) { state[f.k] = f.v; });

    function recompute() {
      def.fields.forEach(function (f) {
        var el = host.querySelector('[data-k="' + f.k + '"]');
        state[f.k] = f.type === "select" ? el.value : num(el.value);
      });
      var out = def.compute(state);
      // Map each visible doughnut segment's colour to its label, so the matching result rows
      // can carry a colour square (the chart's colour key lives here, not under the chart).
      var colorFor = {};
      if (out.chart && out.chart.type === "donut") {
        out.chart.segments.forEach(function (s) { if (s.value > 0) colorFor[s.label] = s.color; });
      }
      var rows = out.rows.map(function (r) {
        var sq = colorFor[r[0]] ? '<span class="calc-sq" style="background:' + colorFor[r[0]] + '"></span>' : '';
        return '<div class="calc-row"><span>' + sq + r[0] + '</span><span>' + r[1] + '</span></div>';
      }).join("");
      host.querySelector("#calc-results").innerHTML =
        '<div class="calc-headline"><span>' + out.headline[0] + '</span><strong>' + out.headline[1] + '</strong></div>' +
        rows + (out.note ? '<p class="calc-note">' + out.note + '</p>' : '');
      // breakdown chart (doughnut or comparison bars), updated in place so it animates
      if (def.hasChart) paintChart(host, out.chart);
      // keep the lead form's hidden fields current
      setHidden("loan_type", def.loanType);
      setHidden("loan_amount", out.lead.loan_amount || "");
      setHidden("property_value", out.lead.property_value || "");
      setHidden("description", out.lead.summary || "");
    }
    function setHidden(name, v) { var el = host.querySelector('form.form-widget [name="' + name + '"]'); if (el) el.value = v; }

    host.addEventListener("input", function (e) { if (e.target.matches("[data-k]")) recompute(); });
    host.addEventListener("change", function (e) { if (e.target.matches("[data-k]")) recompute(); });
    recompute();
    if (window.VLSForms && window.VLSForms.enable) window.VLSForms.enable(host);
  }

  function leadFormHtml() {
    return '' +
      '<div class="calc-lead">' +
        '<h3 class="h5 font-bold mb-1">Like what you see?</h3>' +
        '<p class="text-muted mb-3">Get prequalified with John Allen — no obligation, no impact to your credit to start.</p>' +
        '<form class="form-widget" method="post">' +
          '<input type="hidden" name="form_key" value="calculator-prequalify">' +
          '<input type="hidden" name="loan_type" value="">' +
          '<input type="hidden" name="loan_amount" value="">' +
          '<input type="hidden" name="property_value" value="">' +
          '<input type="hidden" name="description" value="">' +
          '<div class="calc-lead-grid">' +
            '<input class="form-control" name="first_name" placeholder="First name*">' +
            '<input class="form-control" name="last_name" placeholder="Last name*">' +
            '<input class="form-control" name="email" placeholder="Email*">' +
            '<input class="form-control" name="home_phone" placeholder="Phone*">' +
          '</div>' +
          '<button type="submit" class="btn btn-primary mt-3">Get Prequalified</button>' +
        '</form>' +
      '</div>';
  }

  // ---- charts (inline SVG / HTML, no dependencies) ---------------------
  // Doughnut geometry: radius 15.9155 makes the circumference ~100, so dash lengths are percentages.
  // 25 puts the first segment at 12 o'clock; each following segment starts where the last ended.
  function dashFor(segs, total) {
    var GAP = segs.length > 1 ? 0.9 : 0; // % of ring left blank between segments
    var cum = 0;
    return segs.map(function (s) {
      var pct = total > 0 ? s.value / total * 100 : 0;
      var len = Math.max(0.5, pct - GAP);
      var off = 25 - cum; if (off < 0) off += 100;
      cum += pct;
      return { da: len.toFixed(2) + " " + (100 - len).toFixed(2), off: off.toFixed(2) };
    });
  }

  // Doughnut: big centered ring. The colour key lives beside the matching rows in the results card.
  function donutHtml(chart, segs, total, d) {
    var arcs = segs.map(function (s, i) {
      return '<circle class="calc-donut-seg" cx="21" cy="21" r="15.9155" fill="none" ' +
        'stroke="' + s.color + '" stroke-width="5.5" ' +
        'stroke-dasharray="' + d[i].da + '" stroke-dashoffset="' + d[i].off + '"></circle>';
    }).join("");
    return '<h3 class="calc-chart-title">' + chart.title + '</h3>' +
      '<div class="calc-donut-wrap">' +
        '<svg class="calc-donut" viewBox="0 0 42 42" role="img" aria-label="' + chart.title + '">' +
          '<circle cx="21" cy="21" r="15.9155" fill="none" stroke="#eef1f5" stroke-width="5.5"></circle>' +
          arcs +
        '</svg>' +
        '<div class="calc-donut-center"><strong>' + money(total) + '</strong><span>' + (chart.center || "") + '</span></div>' +
      '</div>';
  }

  function barFmt(chart) { return chart.format === "time" ? yrsMos : money; }

  // Comparison bars: two or more separate totals (e.g. current vs new payment), each a labeled row.
  function barsHtml(chart) {
    var max = 0;
    chart.bars.forEach(function (b) { if (b.value > max) max = b.value; });
    var fmt = barFmt(chart);
    var rows = chart.bars.map(function (b) {
      var w = max > 0 ? b.value / max * 100 : 0;
      return '<div class="calc-bar-row">' +
        '<div class="calc-bar-top"><span class="calc-bar-label">' + b.label + '</span>' +
        '<span class="calc-bar-value">' + fmt(b.value) + '</span></div>' +
        '<div class="calc-bar-track"><span class="calc-bar-fill" style="width:' + w.toFixed(1) + '%;background:' + b.color + '"></span></div>' +
      '</div>';
    }).join("");
    return '<h3 class="calc-chart-title">' + chart.title + '</h3>' +
      '<div class="calc-bars">' + rows + '</div>' +
      '<p class="calc-bar-caption">' + (chart.caption || "") + '</p>';
  }

  // Render a chart spec into #calc-chart. When the structure is unchanged (same labels), marks are
  // updated in place so CSS transitions animate them instead of snapping to the new position.
  function paintChart(host, chart) {
    var el = host.querySelector("#calc-chart");
    if (!el) return;
    var card = el.parentNode;
    if (!chart) { el.innerHTML = ""; el.removeAttribute("data-sig"); if (card) card.style.display = "none"; return; }
    if (card) card.style.display = "";

    if (chart.type === "bars") {
      var sigB = "bars|" + chart.bars.map(function (b) { return b.label; }).join("|");
      if (el.getAttribute("data-sig") === sigB) {
        var max = 0; chart.bars.forEach(function (b) { if (b.value > max) max = b.value; });
        var fmt = barFmt(chart);
        var fills = el.querySelectorAll(".calc-bar-fill");
        var vals = el.querySelectorAll(".calc-bar-value");
        chart.bars.forEach(function (b, i) {
          if (fills[i]) fills[i].style.width = (max > 0 ? b.value / max * 100 : 0).toFixed(1) + "%";
          if (vals[i]) vals[i].textContent = fmt(b.value);
        });
        var cap = el.querySelector(".calc-bar-caption");
        if (cap) cap.textContent = chart.caption || "";
      } else {
        el.innerHTML = barsHtml(chart);
        el.setAttribute("data-sig", sigB);
      }
      return;
    }

    // doughnut
    var segs = chart.segments.filter(function (s) { return s.value > 0; });
    var total = segs.reduce(function (a, s) { return a + s.value; }, 0);
    if (!segs.length || total <= 0) {
      el.innerHTML = '<p class="calc-chart-empty">Enter your details to see the breakdown.</p>';
      el.removeAttribute("data-sig");
      return;
    }
    var sig = "donut|" + segs.map(function (s) { return s.label; }).join("|");
    var d = dashFor(segs, total);
    if (el.getAttribute("data-sig") === sig && el.querySelector(".calc-donut")) {
      var circles = el.querySelectorAll(".calc-donut-seg");
      segs.forEach(function (s, i) {
        if (circles[i]) { circles[i].setAttribute("stroke-dasharray", d[i].da); circles[i].setAttribute("stroke-dashoffset", d[i].off); }
      });
      var center = el.querySelector(".calc-donut-center strong");
      if (center) center.textContent = money(total);
    } else {
      el.innerHTML = donutHtml(chart, segs, total, d);
      el.setAttribute("data-sig", sig);
    }
  }

  function init() {
    var host = document.getElementById("vls-calc");
    if (host) render(host, host.getAttribute("data-calc") || "payment");
  }
  if (document.readyState !== "loading") init();
  else document.addEventListener("DOMContentLoaded", init);
})();
