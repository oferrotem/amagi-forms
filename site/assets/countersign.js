(function () {
  var cfg = window.AMAGI_CONFIG || {};
  var qs = new URLSearchParams(location.search);
  var id = qs.get('id'), t = qs.get('t');
  var statusEl = document.getElementById('status');
  var errBox = document.getElementById('csError');
  var paper = document.getElementById('paper');
  var signSection = document.getElementById('signSection');
  var btn = document.getElementById('csBtn');
  var data = null;
  var meta = { ua: navigator.userAgent };
  fetch('https://api.ipify.org?format=json').then(function (r) { return r.json(); }).then(function (j) { meta.ip = j.ip; }).catch(function () {});

  var LABELS = [
    ['individualName', 'Signed by'], ['title', 'Title'], ['projectName', 'Project'], ['email', 'Email'], ['phone', 'Phone'],
    ['country', 'Country'], ['streetAddress', 'Location'], ['projectType', 'Project type'], ['projectStage', 'Stage'],
    ['expectedTimeline', 'Timeline'], ['projectMission', 'Mission'], ['residentialUnits', 'Residential units'],
    ['expectedResidents', 'Expected residents'], ['landArea', 'Land area'], ['totalDevelopmentCost', 'Development cost'],
    ['capitalRaiseRequired', 'Capital raise'], ['targetLaunchDate', 'Target launch'], ['committedResidents', 'Committed residents'],
    ['committedDeposits', 'Committed deposits'],
  ];

  function fail(msg) { errBox.textContent = msg; errBox.classList.add('is-on'); statusEl.textContent = 'Unavailable'; }
  function call(body) {
    return fetch(cfg.APPS_SCRIPT_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); });
  }

  var sigPad = new SigPad(document.getElementById('sigPad'), function () { draw(); });
  document.getElementById('sigClear').addEventListener('click', function () { sigPad.clear(); });

  function draw() {
    if (!data) return;
    var f = Object.assign({ date: data.stamp ? data.stamp.split(' ')[0] : '' }, data.fields);
    paper.innerHTML = window.renderLetter(f, { project: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40"><text x="0" y="28" font-family="Arial" font-size="12" fill="#406155">Signed by the Project ✓</text></svg>'), amagi: sigPad.isEmpty() ? '' : sigPad.toPNG() });
  }

  function show(res) {
    data = res;
    document.getElementById('csTitle').textContent = res.fields.projectName || 'Letter of Intent';
    document.getElementById('docLink').href = res.docUrl;
    document.getElementById('folderLink').href = res.folderUrl;
    var kv = document.getElementById('kv');
    kv.innerHTML = '';
    LABELS.forEach(function (pair) {
      var val = res.fields[pair[0]];
      if (!val) return;
      var dt = document.createElement('dt'); dt.textContent = pair[1];
      var dd = document.createElement('dd'); dd.textContent = val;
      kv.appendChild(dt); kv.appendChild(dd);
    });
    if (res.status === 'signed') {
      statusEl.textContent = 'Signed by both parties'; statusEl.classList.add('ok');
      document.getElementById('csLede').textContent = 'This letter is already countersigned. The signed PDF is in the project folder.';
    } else {
      statusEl.textContent = 'Awaiting your countersignature';
      signSection.hidden = false;
      sigPad.resize();
      if (res.savedSignature) sigPad.loadImage(res.savedSignature);
    }
    draw();
  }

  if (!cfg.APPS_SCRIPT_URL) {
    // Demo data so the page can be reviewed before the backend is connected
    show({
      status: 'pending', stamp: '11/12/2026 09:00am', docUrl: '#', folderUrl: '#', savedSignature: '',
      fields: { individualName: 'Juan Ignacio Arroyo', projectName: 'La Impact', title: 'Co-founder', email: 'juani@example.org', country: 'Argentina', streetAddress: 'Buenos Aires', projectType: 'Co-living club and community network', projectStage: 'Operating, second house opening', expectedTimeline: 'TBD', projectMission: 'Demo data', residentialUnits: 'TBD', expectedResidents: 'TBD', landArea: 'TBD', totalDevelopmentCost: 'TBD', capitalRaiseRequired: 'TBD', targetLaunchDate: '2027-03-01' },
    });
  } else if (!id || !t) {
    fail('This countersign link is incomplete. Please open it from the email.');
  } else {
    call({ action: 'get', id: id, t: t }).then(function (res) {
      if (!res.ok) throw new Error(res.error);
      show(res);
    }).catch(function (e) { fail('Could not load this letter: ' + e.message); });
  }

  btn.addEventListener('click', function () {
    errBox.classList.remove('is-on');
    if (sigPad.isEmpty()) { errBox.textContent = 'Please sign first.'; errBox.classList.add('is-on'); return; }
    btn.disabled = true; btn.querySelector('.btn-label').textContent = 'Signing…';
    var payload = { action: 'countersign', id: id, t: t, signature: sigPad.toPNG(), saveSignature: document.getElementById('saveSig').checked, meta: meta };
    var p = cfg.APPS_SCRIPT_URL ? call(payload) : new Promise(function (r) { setTimeout(function () { r({ ok: true, demo: true }); }, 600); });
    p.then(function (res) {
      if (!res.ok) throw new Error(res.error);
      signSection.hidden = true;
      statusEl.textContent = 'Signed by both parties'; statusEl.classList.add('ok');
      document.getElementById('csLede').innerHTML = res.demo ? 'Demo mode: nothing was sent.' :
        'Done. The signed PDF is saved and has been emailed to the project. <a href="' + res.signedPdfUrl + '" target="_blank" rel="noopener">Open the signed PDF</a>';
    }).catch(function (e) {
      errBox.textContent = 'Countersigning failed: ' + e.message; errBox.classList.add('is-on');
      btn.disabled = false; btn.querySelector('.btn-label').textContent = 'Countersign and send';
    });
  });
})();
