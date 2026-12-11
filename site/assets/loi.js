(function () {
  var cfg = window.AMAGI_CONFIG || {};
  var form = document.getElementById('loiForm');
  var paper = document.getElementById('paper');
  var progress = document.getElementById('progress');
  var errBox = document.getElementById('formError');
  var submitBtn = document.getElementById('submitBtn');
  var mode = 'draw';
  var files = {};
  var meta = { ua: navigator.userAgent, tz: (Intl.DateTimeFormat().resolvedOptions().timeZone || '') };

  // Countries
  var sel = document.getElementById('country');
  (window.AMAGI_COUNTRIES || []).forEach(function (c) {
    var o = document.createElement('option'); o.value = c; o.textContent = c; sel.appendChild(o);
  });

  // Best-effort IP for the audit trail
  fetch('https://api.ipify.org?format=json').then(function (r) { return r.json(); })
    .then(function (j) { meta.ip = j.ip; }).catch(function () {});

  // Restore draft
  var DRAFT = 'amagi-loi-draft-v1';
  try {
    var saved = JSON.parse(localStorage.getItem(DRAFT) || '{}');
    Object.keys(saved).forEach(function (k) { if (form.elements[k] && form.elements[k].type !== 'file' && form.elements[k].type !== 'checkbox') form.elements[k].value = saved[k]; });
  } catch (e) {}

  var REQUIRED = Array.prototype.slice.call(form.querySelectorAll('[required]')).map(function (el) { return el.name; });

  function values() {
    var out = {};
    Array.prototype.forEach.call(form.elements, function (el) {
      if (!el.name || el.type === 'file' || el.type === 'checkbox' || el.name === 'website') return;
      out[el.name] = el.value;
    });
    if (files.testimonial) out._testimonial = files.testimonial.name;
    if (files.overview) out._overview = files.overview.name;
    return out;
  }

  var sigPad = new SigPad(document.getElementById('sigPad'), render);
  document.getElementById('sigClear').addEventListener('click', function () { sigPad.clear(); });
  var typed = document.getElementById('sigTyped');
  typed.addEventListener('input', render);

  function signaturePNG() {
    if (mode === 'type') return window.typedSignaturePNG(typed.value);
    return sigPad.isEmpty() ? '' : sigPad.toPNG();
  }

  var raf = null;
  function render() {
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(function () {
      var f = values();
      paper.innerHTML = window.renderLetter(f, { project: signaturePNG() });
      var done = REQUIRED.filter(function (k) { return String(f[k] || '').trim(); }).length;
      progress.textContent = done + ' of ' + REQUIRED.length + ' required fields';
      try {
        var keep = Object.assign({}, f); delete keep._testimonial; delete keep._overview;
        localStorage.setItem(DRAFT, JSON.stringify(keep));
      } catch (e) {}
    });
  }
  form.addEventListener('input', function (e) {
    var fld = e.target.closest('.field');
    if (fld && fld.classList.contains('is-invalid') && e.target.value.trim()) fld.classList.remove('is-invalid');
    render();
  });
  form.addEventListener('change', render);

  // Signature tabs
  Array.prototype.forEach.call(document.querySelectorAll('[data-sigtab]'), function (btn) {
    btn.addEventListener('click', function () {
      mode = btn.getAttribute('data-sigtab');
      document.querySelectorAll('[data-sigtab]').forEach(function (b) { b.setAttribute('aria-selected', String(b === btn)); });
      document.querySelectorAll('[data-sigpanel]').forEach(function (p) { p.hidden = p.getAttribute('data-sigpanel') !== mode; });
      if (mode === 'draw') sigPad.resize();
      if (mode === 'type' && !typed.value) typed.value = form.elements.individualName.value.split(',')[0].trim();
      render();
    });
  });

  // File uploads
  Array.prototype.forEach.call(document.querySelectorAll('[data-drop]'), function (drop) {
    var key = drop.getAttribute('data-drop');
    var input = drop.querySelector('input');
    var label = drop.querySelector('.drop__text');
    var original = label.innerHTML;
    function setFile(file) {
      if (file && file.size > 10 * 1024 * 1024) { alertMsg('“' + file.name + '” is over 10 MB. Please upload a smaller file or share a link in your mission text.'); return; }
      files[key] = file || null;
      if (file) {
        label.innerHTML = '<b>' + escapeHtml(file.name) + '</b><span>' + Math.max(1, Math.round(file.size / 1024)) + ' KB</span>';
        var clr = document.createElement('button'); clr.type = 'button'; clr.className = 'drop__clear'; clr.textContent = 'Remove';
        clr.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); input.value = ''; setFile(null); });
        drop.appendChild(clr);
      } else {
        label.innerHTML = original;
        var c = drop.querySelector('.drop__clear'); if (c) c.remove();
      }
      render();
    }
    input.addEventListener('change', function () { var old = drop.querySelector('.drop__clear'); if (old) old.remove(); setFile(input.files[0]); });
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('is-drag'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('is-drag'); }); });
    drop.addEventListener('drop', function (e) { var f = e.dataTransfer.files[0]; if (f) { var old = drop.querySelector('.drop__clear'); if (old) old.remove(); setFile(f); } });
  });

  // Mobile preview toggle
  var preview = document.getElementById('preview');
  var toggle = document.getElementById('previewToggle');
  toggle.addEventListener('click', function () {
    var collapsed = preview.classList.toggle('is-collapsed');
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.textContent = collapsed ? 'Show letter' : 'Hide letter';
  });

  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function alertMsg(m) { errBox.textContent = m; errBox.classList.add('is-on'); }

  function validate() {
    var first = null;
    REQUIRED.forEach(function (name) {
      var el = form.elements[name];
      var ok = String(el.value || '').trim() !== '';
      if (name === 'email') ok = ok && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(el.value.trim());
      var fld = el.closest('.field');
      fld.classList.toggle('is-invalid', !ok);
      if (!ok && !first) first = el;
    });
    var sig = signaturePNG();
    var sigOk = !!sig;
    document.getElementById('sigPad').classList.toggle('is-invalid', !sigOk && mode === 'draw');
    var agree = document.getElementById('agree').checked;
    document.getElementById('consentLabel').classList.toggle('is-invalid', !agree);
    if (first) { first.focus({ preventScroll: false }); first.scrollIntoView({ behavior: 'smooth', block: 'center' }); return 'Please complete the highlighted fields.'; }
    if (!sigOk) return 'Please add your signature.';
    if (!agree) return 'Please tick the box to confirm you agree to sign electronically.';
    return '';
  }

  function readFile(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result).split(',')[1]); };
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    errBox.classList.remove('is-on');
    var problem = validate();
    if (problem) { alertMsg(problem); return; }

    submitBtn.disabled = true;
    submitBtn.querySelector('.btn-label').textContent = 'Sending…';
    var f = values(); delete f._testimonial; delete f._overview;
    var keys = Object.keys(files).filter(function (k) { return files[k]; });

    Promise.all(keys.map(function (k) {
      return readFile(files[k]).then(function (b64) { return { field: k, name: files[k].name, mimeType: files[k].type, data: b64 }; });
    })).then(function (fileList) {
      var payload = {
        action: 'submit', fields: f, files: fileList, signature: signaturePNG(),
        agree: true, website: form.elements.website.value, meta: meta,
      };
      if (!cfg.APPS_SCRIPT_URL) {
        console.info('[demo mode] payload', payload);
        return new Promise(function (r) { setTimeout(function () { r({ ok: true, id: 'demo123', demo: true }); }, 700); });
      }
      return fetch(cfg.APPS_SCRIPT_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
      }).then(function (r) { return r.json(); });
    }).then(function (res) {
      if (!res || !res.ok) throw new Error(res && res.error || 'Something went wrong.');
      try { localStorage.removeItem(DRAFT); } catch (e) {}
      document.getElementById('formView').hidden = true;
      var done = document.getElementById('doneView');
      done.hidden = false;
      document.getElementById('doneEmail').textContent = f.email;
      document.getElementById('doneRef').textContent = 'Reference ' + res.id + (res.demo ? ' (demo mode, nothing was sent)' : '');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      done.focus();
    }).catch(function (err) {
      alertMsg('We couldn’t send your letter: ' + err.message + ' Your answers are saved in this browser. Please try again, or email ofer@amagi.life.');
      submitBtn.disabled = false;
      submitBtn.querySelector('.btn-label').textContent = 'Sign and send';
    });
  });

  render();
})();
