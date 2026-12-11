/**
 * Amagi LOI backend (Google Apps Script web app).
 *
 * Replaces Tally + Portant:
 *   1. The form at forms.amagi.life/loi POSTs a submission here.
 *   2. We copy the LOI template Doc into a per-project folder, fill in every
 *      {{placeholder}}, add the project's signature and an audit trail,
 *      save a [PENDING] PDF, log the row in the "Amagi LOI Form" sheet,
 *      and email Amagi a countersign link.
 *   3. The countersign page POSTs Amagi's signature; we add it, save the
 *      [SIGNED] PDF, update the sheet, and email the signed copy to the project.
 *
 * Deploy: Deploy > New deployment > Web app
 *         Execute as: Me   ·   Who has access: Anyone
 */

const CONFIG = {
  TEMPLATE_DOC_ID: '1ZwkVg_-X4sro4zSW8iED-kz_mz2zGqrD4Mq20fkyrgc', // "LOI Template - web form" (copy of the Project Form template with signature markers)
  PARENT_FOLDER_ID: '16klne0iD5l8COGwDwNOVrLAWss-kfu6J',          // LOI 2025: Project SPV LOIs
  SHEET_ID: '1KH3ya9MOKarTfTRzKFG4evC0XoDiFomr_74gSjpqNb4',        // Amagi LOI Form
  ADMIN_EMAIL: 'ofer@amagi.life',
  ADMIN_NAME: 'Ofer Rotem',
  ADMIN_TITLE: 'Director',
  SITE_URL: 'https://forms.amagi.life',
  TIMEZONE: 'UTC',
  DOC_TITLE: 'LOI - SPV Partnership with Amagi Shared Equity Model - Project Form',
  MAX_FILE_BYTES: 10 * 1024 * 1024,
};

// Sheet columns A–Y match the original Tally export; Z onward are new.
const SHEET_HEADERS = [
  'Submission ID', 'Respondent ID', 'Submitted at', 'Company/Individual Name', 'Company/Project Name',
  'Street Address', 'Country', 'Untitled email field', 'Phone number', 'Project Type:', 'Project Stage:',
  'Expected Timeline:', 'Project Mission:', 'Residential Units:', 'Expected Residents:', 'Land Area:',
  'Total Development Cost:', 'Capital Raise Required:', 'Target Launch Date:', 'Committed Residents:\n',
  'Committed Deposits:\n', 'Untitled signature', 'Title (if applicable):', 'Project Testimonial Letter',
  'Project Overview/Business Plan Summary',
  'Status', 'Folder', 'LOI Doc', 'Signed PDF', 'Countersigned at', 'Source',
];

const AMAGI_SIG_PENDING = '[awaiting Amagi countersignature]';
const AMAGI_DATE_PENDING = '[on countersignature]';

const REQUIRED = ['individualName', 'projectName', 'streetAddress', 'country', 'email', 'projectType',
  'projectStage', 'expectedTimeline', 'projectMission', 'residentialUnits', 'expectedResidents', 'landArea',
  'totalDevelopmentCost', 'capitalRaiseRequired', 'targetLaunchDate'];

/* ------------------------------------------------------------------ */
/* HTTP entry points                                                   */
/* ------------------------------------------------------------------ */

function doGet() {
  return json_({ ok: true, service: 'amagi-loi', version: 1 });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents || '{}');
    switch (req.action) {
      case 'submit': return json_(handleSubmit_(req));
      case 'get': return json_(handleGet_(req));
      case 'countersign': return json_(handleCountersign_(req));
      default: return json_({ ok: false, error: 'Unknown action' });
    }
  } catch (err) {
    console.error(err && err.stack || err);
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

/* ------------------------------------------------------------------ */
/* Submit                                                              */
/* ------------------------------------------------------------------ */

function handleSubmit_(req) {
  const f = req.fields || {};
  if (req.website) return { ok: true, id: 'ignored' }; // honeypot
  const missing = REQUIRED.filter(k => !String(f[k] || '').trim());
  if (missing.length) return { ok: false, error: 'Missing required fields: ' + missing.join(', ') };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(f.email).trim())) return { ok: false, error: 'Invalid email' };
  if (!req.agree) return { ok: false, error: 'Agreement checkbox not ticked' };
  if (!req.signature || !/^data:image\/png;base64,/.test(req.signature)) return { ok: false, error: 'Signature missing' };

  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const now = new Date();
    const id = shortId_();
    const token = Utilities.getUuid().replace(/-/g, '');
    const stamp = fmtStamp_(now);                // 11/03/2026 06:34am (matches old file names)
    const clean = sanitize_(f);

    const parent = DriveApp.getFolderById(CONFIG.PARENT_FOLDER_ID);
    const folder = parent.createFolder(clean.individualName + ' - ' + clean.projectName);

    // Attachments
    const uploads = {};
    (req.files || []).forEach(file => {
      if (!file || !file.data || !file.field) return;
      const bytes = Utilities.base64Decode(file.data);
      if (bytes.length > CONFIG.MAX_FILE_BYTES) return;
      const blob = Utilities.newBlob(bytes, file.mimeType || 'application/octet-stream', file.name || file.field);
      const created = folder.createFile(blob);
      uploads[file.field] = { name: created.getName(), url: created.getUrl() };
    });

    // Signature image file (kept for the record)
    const sigBlob = dataUrlToBlob_(req.signature, 'signature - ' + clean.individualName + '.png');
    const sigFile = folder.createFile(sigBlob);

    // Copy + fill the template
    const docName = CONFIG.DOC_TITLE + ' - ' + stamp;
    const docFile = DriveApp.getFileById(CONFIG.TEMPLATE_DOC_ID).makeCopy(docName, folder);
    const doc = DocumentApp.openById(docFile.getId());
    const body = doc.getBody();

    const map = {
      '{{Date Submitted}}': stamp,
      '{{Individual Name}}': clean.individualName,
      '{{Project Name}}': clean.projectName,
      '{{Street Address}}': clean.streetAddress,
      '{{Country}}': clean.country,
      '{{Email #1}}': clean.email,
      '{{Hone Number #1}}': clean.phone, // template typo kept as-is
      '{{Phone Number #1}}': clean.phone,
      '{{Project Type:}}': clean.projectType,
      '{{Project Stage:}}': clean.projectStage,
      '{{Expected Timeline:}}': clean.expectedTimeline,
      '{{Project Mission:}}': clean.projectMission,
      '{{Residential Units:}}': clean.residentialUnits,
      '{{Expected Residents:}}': clean.expectedResidents,
      '{{Land Area:}}': clean.landArea,
      '{{Total Development Cost:}}': stripDollar_(clean.totalDevelopmentCost),
      '{{Capital Raise Required:}}': stripDollar_(clean.capitalRaiseRequired),
      '{{Target Launch Date:}}': fmtDateField_(clean.targetLaunchDate),
      '{{Committed Residents:}}': clean.committedResidents,
      '{{Committed Deposits:}}': clean.committedDeposits,
      '{{Title (if applicable):}}': clean.title,
    };
    Object.keys(map).forEach(ph => replaceLiteral_(body, ph, map[ph]));
    replaceLiteral_(body, '{{Project Testimonial Letter}}',
      uploads.testimonial ? uploads.testimonial.name : 'Not provided', uploads.testimonial && uploads.testimonial.url);
    replaceLiteral_(body, '{{Project Overview/Business Plan Summary}}',
      uploads.overview ? uploads.overview.name : 'Not provided', uploads.overview && uploads.overview.url);

    // Project signature replaces the {{Project Signature}} marker
    placeSignature_(body, '{{Project Signature}}', sigBlob);
    replaceLiteral_(body, '{{Amagi Signature}}', AMAGI_SIG_PENDING);
    replaceLiteral_(body, '{{Amagi Date}}', AMAGI_DATE_PENDING);

    // Audit trail
    appendAuditTrail_(body, {
      id, docName, now, stamp,
      signerName: clean.individualName, signerEmail: clean.email,
      ip: String(req.meta && req.meta.ip || ''), ua: String(req.meta && req.meta.ua || ''),
      tz: String(req.meta && req.meta.tz || ''),
    });
    doc.saveAndClose();

    const pendingPdf = folder.createFile(docFile.getAs('application/pdf').setName('[PENDING] ' + docName + '.pdf'));

    // Sheet row
    const sheet = ensureSheet_();
    sheet.appendRow(safeRow_([
      id, Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, clean.email.toLowerCase())
        .map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('').slice(0, 7),
      Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy-MM-dd H:mm:ss'),
      clean.individualName, clean.projectName, clean.streetAddress, clean.country, clean.email, clean.phone,
      clean.projectType, clean.projectStage, clean.expectedTimeline, clean.projectMission,
      clean.residentialUnits, clean.expectedResidents, clean.landArea,
      clean.totalDevelopmentCost, clean.capitalRaiseRequired, clean.targetLaunchDate,
      clean.committedResidents, clean.committedDeposits, sigFile.getUrl(), clean.title,
      uploads.testimonial ? uploads.testimonial.url : '', uploads.overview ? uploads.overview.url : '',
      'Pending countersignature', folder.getUrl(), docFile.getUrl(), '', '', 'forms.amagi.life',
    ]));
    const row = sheet.getLastRow();

    PropertiesService.getScriptProperties().setProperty('sub_' + id, JSON.stringify({
      token, docId: docFile.getId(), folderId: folder.getId(), pendingPdfId: pendingPdf.getId(), row,
      name: clean.individualName, project: clean.projectName, email: clean.email, title: clean.title,
      country: clean.country, stamp, docName, status: 'pending',
    }));

    const link = CONFIG.SITE_URL + '/loi/countersign/?id=' + encodeURIComponent(id) + '&t=' + token;
    MailApp.sendEmail({
      to: CONFIG.ADMIN_EMAIL,
      subject: 'LOI to countersign: ' + clean.projectName,
      htmlBody: emailShell_(
        'New Letter of Intent',
        '<p><b>' + esc_(clean.individualName) + '</b> signed the LOI for <b>' + esc_(clean.projectName) +
        '</b> (' + esc_(clean.country) + ').</p>' +
        '<p>' + esc_(clean.projectType) + '</p>' +
        '<p><a href="' + link + '" style="display:inline-block;background:#ffd34e;color:#1e272c;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:600">Review and countersign</a></p>' +
        '<p style="font-size:13px;color:#676e73">Folder: <a href="' + folder.getUrl() + '">' + esc_(folder.getName()) + '</a></p>' +
        '<p style="font-size:12px;color:#676e73;word-break:break-all">Countersign link: ' + link + '</p>'),
      body: 'New Letter of Intent from ' + clean.individualName + ' (' + clean.projectName + ').\nCountersign: ' + link + '\nFolder: ' + folder.getUrl(),
      attachments: [pendingPdf.getBlob().setName(attachName_('[PENDING]', clean.projectName))],
      name: 'Amagi Life',
    });
    MailApp.sendEmail({
      to: clean.email,
      subject: 'We received your Letter of Intent — Amagi Life',
      htmlBody: emailShell_(
        'Thank you, ' + esc_(firstName_(clean.individualName)),
        '<p>We’re excited to welcome <b>' + esc_(clean.projectName) + '</b> as part of the Amagi community of aligned projects.</p>' +
        '<p>We’ve received your signed Letter of Intent. Once we countersign it, you’ll get the fully signed copy by email.</p>' +
        '<p style="font-size:13px;color:#676e73">Reference: ' + id + ' · Submitted ' + stamp + ' UTC</p>'),
      name: 'Amagi Life',
      replyTo: CONFIG.ADMIN_EMAIL,
    });

    return { ok: true, id };
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------ */
/* Countersign                                                         */
/* ------------------------------------------------------------------ */

function loadSub_(req) {
  const raw = PropertiesService.getScriptProperties().getProperty('sub_' + String(req.id || ''));
  if (!raw) throw new Error('Submission not found');
  const sub = JSON.parse(raw);
  if (!req.t || req.t !== sub.token) throw new Error('Invalid link');
  return sub;
}

function handleGet_(req) {
  const sub = loadSub_(req);
  const row = ensureSheet_().getRange(sub.row, 1, 1, SHEET_HEADERS.length).getValues()[0];
  const pick = i => String(row[i] == null ? '' : row[i]);
  const saved = PropertiesService.getScriptProperties().getProperty('admin_sig_file');
  let savedSig = '';
  if (saved) {
    try {
      const sf = DriveApp.getFileById(saved);
      if (!sf.isTrashed()) savedSig = 'data:image/png;base64,' + Utilities.base64Encode(sf.getBlob().getBytes());
    } catch (e) { }
  }
  return {
    ok: true,
    status: sub.status,
    stamp: sub.stamp,
    docUrl: 'https://docs.google.com/document/d/' + sub.docId + '/edit',
    folderUrl: 'https://drive.google.com/drive/folders/' + sub.folderId,
    admin: { name: CONFIG.ADMIN_NAME, title: CONFIG.ADMIN_TITLE },
    savedSignature: savedSig,
    fields: {
      individualName: pick(3), projectName: pick(4), streetAddress: pick(5), country: pick(6), email: pick(7),
      phone: pick(8), projectType: pick(9), projectStage: pick(10), expectedTimeline: pick(11),
      projectMission: pick(12), residentialUnits: pick(13), expectedResidents: pick(14), landArea: pick(15),
      totalDevelopmentCost: pick(16), capitalRaiseRequired: pick(17), targetLaunchDate: pick(18),
      committedResidents: pick(19), committedDeposits: pick(20), title: pick(22),
    },
  };
}

function handleCountersign_(req) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sub = loadSub_(req);
    if (sub.status === 'signed') return { ok: true, already: true };
    if (!req.signature || !/^data:image\/png;base64,/.test(req.signature)) return { ok: false, error: 'Signature missing' };

    const now = new Date();
    const sigBlob = dataUrlToBlob_(req.signature, 'signature - ' + CONFIG.ADMIN_NAME + '.png');
    const folder = DriveApp.getFolderById(sub.folderId);

    if (req.saveSignature) {
      const props = PropertiesService.getScriptProperties();
      const old = props.getProperty('admin_sig_file');
      const parent = DriveApp.getFolderById(CONFIG.PARENT_FOLDER_ID);
      const f = parent.createFile(sigBlob.copyBlob().setName('_Amagi countersignature (used by LOI form).png'));
      props.setProperty('admin_sig_file', f.getId());
      if (old) { try { DriveApp.getFileById(old).setTrashed(true); } catch (e) { } }
    }

    const doc = DocumentApp.openById(sub.docId);
    const body = doc.getBody();
    placeSignature_(body, AMAGI_SIG_PENDING, sigBlob);
    replaceLiteral_(body, AMAGI_DATE_PENDING, fmtLong_(now));
    // Audit trail update
    replaceLiteral_(body, 'Status: Pending countersignature', 'Status: Completed');
    body.appendParagraph('Countersigned by Amagi Life PTE LTD').setHeading(DocumentApp.ParagraphHeading.HEADING4);
    auditLine_(body, 'Signer', CONFIG.ADMIN_NAME + ', ' + CONFIG.ADMIN_TITLE + ' (' + CONFIG.ADMIN_EMAIL + ')');
    auditLine_(body, 'Signed', fmtLong_(now) + ' UTC');
    if (req.meta && req.meta.ip) auditLine_(body, 'IP address', String(req.meta.ip));
    if (req.meta && req.meta.ua) auditLine_(body, 'Device', String(req.meta.ua).slice(0, 180));
    auditLine_(body, 'Completed', fmtLong_(now) + ' UTC');
    doc.saveAndClose();

    const signedPdf = folder.createFile(
      DriveApp.getFileById(sub.docId).getAs('application/pdf').setName('[SIGNED] ' + sub.docName + '.pdf'));

    const sheet = ensureSheet_();
    const statusCol = SHEET_HEADERS.indexOf('Status') + 1;
    sheet.getRange(sub.row, statusCol, 1, 5).setValues([[
      'Signed', folder.getUrl(), 'https://docs.google.com/document/d/' + sub.docId + '/edit', signedPdf.getUrl(),
      Utilities.formatDate(now, CONFIG.TIMEZONE, 'yyyy-MM-dd H:mm:ss'),
    ]]);

    sub.status = 'signed';
    sub.signedPdfId = signedPdf.getId();
    PropertiesService.getScriptProperties().setProperty('sub_' + req.id, JSON.stringify(sub));

    MailApp.sendEmail({
      to: sub.email,
      cc: CONFIG.ADMIN_EMAIL,
      subject: 'Your signed Letter of Intent — ' + sub.project + ' & Amagi Life',
      htmlBody: emailShell_(
        'Signed by both parties',
        '<p>Hi ' + esc_(firstName_(sub.name)) + ',</p>' +
        '<p>Attached is the fully signed Letter of Intent between <b>' + esc_(sub.project) + '</b> and Amagi Life PTE LTD.</p>' +
        '<p>Thank you for signalling your curiosity and willingness to explore this together. We’ll be in touch about next steps.</p>' +
        '<p>— ' + CONFIG.ADMIN_NAME + ', Amagi Life</p>'),
      attachments: [signedPdf.getBlob().setName(attachName_('[SIGNED]', sub.project))],
      name: 'Amagi Life',
      replyTo: CONFIG.ADMIN_EMAIL,
    });

    return { ok: true, signedPdfUrl: signedPdf.getUrl() };
  } finally {
    lock.releaseLock();
  }
}

/* ------------------------------------------------------------------ */
/* Document helpers                                                    */
/* ------------------------------------------------------------------ */

function escRe_(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

/** Literal find/replace that tolerates $, newlines and empty values; optional link. */
function replaceLiteral_(body, placeholder, value, linkUrl) {
  value = value == null ? '' : String(value);
  let found = body.findText(escRe_(placeholder));
  let guard = 0;
  while (found && guard++ < 50) {
    const el = found.getElement().asText();
    const start = found.getStartOffset();
    const end = found.getEndOffsetInclusive();
    el.deleteText(start, end);
    if (value) {
      el.insertText(start, value);
      if (linkUrl) el.setLinkUrl(start, start + value.length - 1, linkUrl);
    }
    found = body.findText(escRe_(placeholder));
  }
}

/** Replace a marker (alone at the end of its paragraph, e.g. "By: {{Project Signature}}") with an image. */
function placeSignature_(body, marker, blob) {
  const found = body.findText(escRe_(marker));
  if (!found) return;
  const text = found.getElement().asText();
  text.deleteText(found.getStartOffset(), found.getEndOffsetInclusive());
  let para = text.getParent();
  while (para && para.getType() !== DocumentApp.ElementType.PARAGRAPH && para.getType() !== DocumentApp.ElementType.LIST_ITEM) {
    para = para.getParent();
  }
  const img = para.appendInlineImage(blob.copyBlob());
  const w = img.getWidth(), h = img.getHeight();
  const targetW = 170;
  if (w > 0) { img.setWidth(targetW); img.setHeight(Math.round(h * targetW / w)); }
}

function appendAuditTrail_(body, a) {
  body.appendPageBreak();
  body.appendParagraph('Audit Trail').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  auditLine_(body, 'Filename', a.docName);
  auditLine_(body, 'Submission ID', a.id);
  auditLine_(body, 'Created at', fmtLong_(a.now) + ' UTC');
  auditLine_(body, 'Created by', 'Amagi LOI form (forms.amagi.life/loi)');
  auditLine_(body, 'Status', 'Pending countersignature');
  body.appendParagraph('Signed by the Project').setHeading(DocumentApp.ParagraphHeading.HEADING4);
  auditLine_(body, 'Signer', a.signerName + ' (' + a.signerEmail + ')');
  auditLine_(body, 'Signed', fmtLong_(a.now) + ' UTC');
  if (a.ip) auditLine_(body, 'IP address', a.ip);
  if (a.ua) auditLine_(body, 'Device', a.ua.slice(0, 180));
  if (a.tz) auditLine_(body, 'Signer time zone', a.tz);
  auditLine_(body, 'Consent', 'Signer ticked: “I have read this Letter of Intent and agree to sign it electronically.”');
}

function auditLine_(body, label, value) {
  const p = body.appendParagraph('');
  const t = p.editAsText();
  if (label === 'Status') {
    t.setText('Status: ' + value);
    t.setBold(0, 6, true);
  } else {
    t.setText(label + ': ' + value);
    t.setBold(0, label.length, true);
  }
  t.setFontSize(9);
  return p;
}

/* ------------------------------------------------------------------ */
/* Misc helpers                                                        */
/* ------------------------------------------------------------------ */

function ensureSheet_() {
  const ss = SpreadsheetApp.openById(CONFIG.SHEET_ID);
  const sheet = ss.getSheets()[0];
  const lastCol = Math.max(sheet.getLastColumn(), 1);
  const header = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  if (header.length < SHEET_HEADERS.length || !header[SHEET_HEADERS.length - 1]) {
    if (sheet.getMaxColumns() < SHEET_HEADERS.length) {
      sheet.insertColumnsAfter(sheet.getMaxColumns(), SHEET_HEADERS.length - sheet.getMaxColumns());
    }
    const start = 26; // keep A–Y untouched
    sheet.getRange(1, start, 1, SHEET_HEADERS.length - start + 1).setValues([SHEET_HEADERS.slice(start - 1)]);
  }
  return sheet;
}

function sanitize_(f) {
  const keys = ['individualName', 'projectName', 'title', 'streetAddress', 'country', 'email', 'phone',
    'projectType', 'projectStage', 'expectedTimeline', 'projectMission', 'residentialUnits', 'expectedResidents',
    'landArea', 'totalDevelopmentCost', 'capitalRaiseRequired', 'targetLaunchDate', 'committedResidents',
    'committedDeposits'];
  const out = {};
  keys.forEach(k => {
    let v = String(f[k] == null ? '' : f[k]).replace(/\r\n?/g, '\n').trim();
    out[k] = v.slice(0, k === 'projectMission' || k === 'expectedTimeline' ? 4000 : 1500);
  });
  out.individualName = out.individualName.replace(/[\/\\]/g, '-');
  out.projectName = out.projectName.replace(/[\/\\]/g, '-');
  return out;
}

/** Stop the sheet treating user text like "+66…" or "=…" as a formula. */
function safeRow_(row) {
  return row.map(v => (typeof v === 'string' && /^[=+\-@]/.test(v)) ? "'" + v : v);
}

function attachName_(prefix, project) {
  return prefix + ' LOI - ' + String(project).replace(/[\\/:*?"<>|]/g, '-') + ' & Amagi Life.pdf';
}

function stripDollar_(v) { return String(v || '').replace(/^\s*\$\s*/, ''); }

function fmtDateField_(v) {
  const m = String(v || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? m[3] + '/' + m[2] + '/' + m[1] : String(v || '');
}

function fmtStamp_(d) {
  return Utilities.formatDate(d, CONFIG.TIMEZONE, 'dd/MM/yyyy hh:mma').toLowerCase();
}

function fmtLong_(d) {
  return Utilities.formatDate(d, CONFIG.TIMEZONE, 'dd MMMM yyyy hh:mma').replace(/AM$/, 'am').replace(/PM$/, 'pm');
}

function dataUrlToBlob_(dataUrl, name) {
  const b64 = dataUrl.split(',')[1];
  return Utilities.newBlob(Utilities.base64Decode(b64), 'image/png', name);
}

function shortId_() {
  const chars = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < 7; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
  return s;
}

function firstName_(n) { return String(n || '').split(/[ ,]/)[0] || 'there'; }

function esc_(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function emailShell_(title, inner) {
  return '<div style="background:#f9f6f1;padding:32px 16px;font-family:Arial,Helvetica,sans-serif;color:#263138">' +
    '<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:20px;padding:32px">' +
    '<div style="font-size:12px;letter-spacing:.12em;text-transform:uppercase;color:#406155;margin-bottom:12px">Amagi Life · Letter of Intent</div>' +
    '<h1 style="font-size:24px;line-height:1.2;margin:0 0 16px;font-weight:600">' + title + '</h1>' +
    '<div style="font-size:15px;line-height:1.6">' + inner + '</div></div>' +
    '<div style="text-align:center;font-size:12px;color:#676e73;margin-top:16px">Amagi Life PTE LTD · 160 Robinson Road, #14-04, Singapore 068914 · <a href="https://amagi.life" style="color:#406155">amagi.life</a></div></div>';
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the editor to grant permissions and check access to the template, folder and sheet. */
function setupCheck() {
  console.log('Template: ' + DriveApp.getFileById(CONFIG.TEMPLATE_DOC_ID).getName());
  console.log('Folder:   ' + DriveApp.getFolderById(CONFIG.PARENT_FOLDER_ID).getName());
  console.log('Sheet:    ' + SpreadsheetApp.openById(CONFIG.SHEET_ID).getName());
  ensureSheet_();
  console.log('Mail quota remaining today: ' + MailApp.getRemainingDailyQuota());
}
