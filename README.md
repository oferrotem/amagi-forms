# Amagi forms

Static site for **forms.amagi.life** (GitHub Pages, served from `/docs`).

- `/loi/` — Letter of Intent form for projects joining the Amagi shared equity model as potential SPVs.
- `/loi/countersign/` — Amagi's countersign page (opened from the email link).
- `apps-script/` — Google Apps Script backend: fills the LOI Doc template, saves PDFs to Drive, logs the sheet, sends emails.

Set the backend URL in `docs/assets/config.js`.
