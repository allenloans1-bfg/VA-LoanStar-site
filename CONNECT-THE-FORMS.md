# Connect the website forms to a Google Sheet + email

Every form on the site is ready. It just needs a free Google backend so each
submission (1) lands in a spreadsheet and (2) emails John. Setup takes about
15 minutes, costs nothing, and you only do it once.

Forms covered: **Get a Quick Quote** (sidebar on many pages), **Contact**, the
**Purchase / Refinance questionnaires** (step-by-step forms on `home-purchase.html` and
`home-refinance.html`), the calculators' **Get Prequalified**, and **Leave a Review**
(with an optional photo).

You'll need a Google account. **The notification emails are sent *from* this account**,
and the spreadsheet and review photos live in its Google Drive. A dedicated account
(e.g. a "VA Loan Star" Gmail) is cleaner than someone's personal one. Share the sheet
with John afterwards (Step 7).

---

## Step 1: Make the spreadsheet

1. Go to **sheets.google.com** and create a **Blank spreadsheet**.
2. Name it something like **"VA Loan Star — Website Leads."**
   You don't need to add any columns. The script creates them.

## Step 2: Add the script

1. In that spreadsheet, click **Extensions → Apps Script**. A code editor opens.
2. Delete whatever sample code is there.
3. Open **`assets/docs/google-apps-script.gs`** from the website folder, copy **all** of
   it, and paste it into the editor.
4. Check the settings at the top:
   - `NOTIFY`: who gets the emails (`jallen@barrettfinancial.com`). To notify more
     people, comma-separate them: `"jallen@...,someone@..."`.
   - The other settings (sender name, tab names, photo folder) can stay as they are.
5. Click the **Save** icon (💾).

## Step 3: Run the setup test (permissions + email check)

1. In the toolbar's function dropdown, pick **`testSetup`**, then click **Run**.
2. Google asks you to **Review permissions**. Approve with the same Google account. You
   may see an "unverified app" screen: click **Advanced → Go to … (unsafe)**. It's your own
   script, so this is expected. The script asks for three things:
   - **Spreadsheets** — to save submissions
   - **Send email as you** — to notify John
   - **Google Drive** — to save reviewers' photos
3. When it finishes, the spreadsheet has two tabs, **Leads** and **Reviews**, with column
   headers. Your Drive has a folder called **"VA Loan Star - Review Photos."**
4. **Have John check his email now.** A message titled *"VA Loan Star website - test
   email"* was sent to him.
   - **In his Inbox?** Good, you're done with this step.
   - **In Junk, or missing?** John's mailbox is Microsoft 365 (Barrett Financial), and it
     may treat mail from a Gmail address as junk. Have John open **Junk Email**, mark the
     message **Not junk**, and add the sender address to **Safe senders** (Outlook →
     Settings → Mail → Junk email). If it isn't in Junk either, Barrett's IT may have
     quarantined it. Ask them to release it and allow-list the sender.
   - Run `testSetup` again until the email lands in the Inbox. **Don't go live until it
     does.** Leads are always saved to the sheet either way, but John won't hear about them.

## Step 4: Deploy it as a web app

1. Click **Deploy → New deployment**.
2. Click the gear ⚙ next to "Select type" and choose **Web app**.
3. Set:
   - **Description:** `VA Loan Star forms`
   - **Execute as:** **Me**
   - **Who has access:** **Anyone**. Not "Anyone with Google account": with that
     setting, every visitor's submission fails.
4. Click **Deploy** and copy the **Web app URL**. It looks like:
   `https://script.google.com/macros/s/AKfycb..................../exec`

## Step 5: Paste the URL into the site

1. Open **`assets/js/forms.js`** in the website folder.
2. On the line near the top, paste your URL between the quotes:
   ```js
   var FORM_ENDPOINT = "https://script.google.com/macros/s/AKfycb....../exec";
   ```
3. Save the file and re-upload it to your host.

## Step 6: Test on the live site

1. **Contact page:** submit a test message. Within a few seconds you should see a row on
   the **Leads** tab and an email to John.
2. **Home Purchase page:** click through the questionnaire and submit. The row should
   include the answers (military service, purchase price, etc.).
3. **Review Us page:** submit a review with a photo. You should get a row on the **Reviews**
   tab (Status: *Pending*) with a link to the photo, and an email with the photo attached
   and **Publish on website** / **Don't publish** buttons. Click **Publish on website**, then
   the confirm button: the review appears on the Testimonials page.
4. Delete the test rows afterwards.

## Step 7: Share with John

Share the spreadsheet with John (**Share** button, top right). If he'll want the review
photos, share the **"VA Loan Star - Review Photos"** Drive folder too.

---

### How it works

- **Every field is saved.** Known fields get friendly column names. If a form later sends
  a field the sheet hasn't seen before, a new column is added for it automatically.
- **Questionnaires only send the steps the visitor actually answered.** Refinance
  questions aren't sent with a purchase, for example, so John never sees slider default
  values the visitor never touched.
- **Reviews go to their own tab** and are **not** posted on the website until John publishes
  them. Each review email has **Publish on website** / **Don't publish** buttons, and a
  **Manage all reviews** link that opens the dashboard's **Website reviews** page
  (`/admin/reviews.html`, also a **★ Website reviews** button in `/admin/`) listing every
  review with the same buttons. That page's key is kept only in the browser that opened the
  email link, never in the site's (public) files. The Testimonials page shows the published ones. John can also change the
  **Status** cell (Pending / Published / Not published), or fix the **Name on Website** or
  **Review** text, right in the sheet; the site picks that up within 5 minutes.
- **Review photos** are resized in the visitor's browser (to about 1600 px) and saved to the
  Drive folder, private. Publishing a review makes its photo viewable by link so the website
  can show it; un-publishing makes it private again.
- **Reviews from elsewhere** (Google, Zillow, a text message) can be added by hand in the
  dashboard at `/admin/` → **Testimonials** (steps in `ADD-A-BLOG-POST.md`).
- **Visitors only see "Thank you" when the sheet actually saved their submission.** If
  something fails (the script is down, the wrong access setting, no internet), they see an
  error with John's phone number and email instead. What they typed stays in the form so
  they can try again. A retry never creates a duplicate row.
- **If an email fails** (for example, Gmail's daily sending limit is reached), the row is
  still saved and the visitor still sees "Thank you." Check the sheet if you suspect a
  missed email. Failures show under **Executions** in the Apps Script editor.
- **The reply-to address is the visitor's own**, so John can just hit Reply.
- **If you ever change the script**, paste in the new code, **Save**, run **`testSetup`** once
  (approve any new permission it asks for), then click **Deploy → Manage deployments → ✏️
  Edit → Version: New version → Deploy** so the changes go live. The URL stays the same.
- **Keep these forms to lead info only.** Anything sensitive (SSN, full financials) should
  go through the secure application link, not these forms.
