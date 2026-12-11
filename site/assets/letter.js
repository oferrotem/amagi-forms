/* Renders the LOI exactly as worded in the Google Doc template
   "LOI - SPV Partnership with Amagi Shared Equity Model - Project Form". */
(function () {
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function v(val, placeholder, opts) {
    opts = opts || {};
    var s = String(val == null ? '' : val).trim();
    if (opts.stripDollar) s = s.replace(/^\$\s*/, '');
    if (!s) return '<span class="v empty">' + esc(placeholder) + '</span>';
    return '<span class="v' + (opts.multi ? ' multi' : '') + '">' + esc(s) + '</span>';
  }
  function fmtDate(iso) {
    var m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? m[3] + '/' + m[2] + '/' + m[1] : iso;
  }
  function today() {
    var d = new Date();
    var pad = function (n) { return String(n).padStart(2, '0'); };
    return pad(d.getUTCDate()) + '/' + pad(d.getUTCMonth() + 1) + '/' + d.getUTCFullYear();
  }

  window.renderLetter = function (f, sig) {
    f = f || {};
    sig = sig || {};
    var name = v(f.individualName, 'Company / individual name');
    var project = v(f.projectName, 'Project name');
    var date = f.date || today();
    var projectSig = sig.project
      ? '<img src="' + sig.project + '" alt="Project signature">'
      : '<span class="pending">Signature</span>';
    var amagiSig = sig.amagi
      ? '<img src="' + sig.amagi + '" alt="Amagi signature">'
      : '<span class="pending">Countersignature by Amagi Life</span>';

    return '' +
      '<h3>LETTER OF INTENT</h3>' +
      '<p class="sub">SPV Partnership with Amagi Shared Equity Model</p>' +
      '<p>Date: ' + esc(date) + '</p>' +
      '<p class="addr">To: Amagi Life PTE LTD<br>160 Robinson Road, #14-04<br>Singapore Business Federation Center<br>Singapore 068914</p>' +
      '<p class="addr">From: ' + name + '<br>' + project + ' (the "Project")<br>' +
        v(f.streetAddress, 'Street address', { multi: true }) + '<br>' + v(f.country, 'Country') + '<br>' +
        v(f.email, 'Email') + (f.phone ? '<br>' + v(f.phone, '') : '') + '</p>' +

      '<h4>PROJECT OVERVIEW</h4>' +
      '<p>Project Name: ' + project + '</p>' +
      '<p>Project Type: ' + v(f.projectType, 'Project type') + '</p>' +
      '<p>Location: ' + v(f.streetAddress, 'Street address', { multi: true }) + ', ' + v(f.country, 'Country') + '</p>' +
      '<p>Project Stage: ' + v(f.projectStage, 'Project stage') + '</p>' +
      '<p>Expected Timeline: ' + v(f.expectedTimeline, 'Expected timeline', { multi: true }) + '</p>' +
      '<p>Project Mission: ' + v(f.projectMission, 'Project mission', { multi: true }) + '</p>' +
      '<p>Community Size:</p><ul>' +
        '<li>Residential Units: ' + v(f.residentialUnits, 'Residential units') + '</li>' +
        '<li>Expected Residents: ' + v(f.expectedResidents, 'Expected residents') + '</li>' +
        '<li>Land Area: ' + v(f.landArea, 'Land area') + '</li></ul>' +
      '<p>Financial Overview:</p><ul>' +
        '<li>Total Development Cost: $' + v(f.totalDevelopmentCost, 'Amount', { stripDollar: true }) + '</li>' +
        '<li>Capital Raise Required: $' + v(f.capitalRaiseRequired, 'Amount', { stripDollar: true }) + '</li>' +
        '<li>Target Launch Date: ' + v(fmtDate(f.targetLaunchDate), 'Target launch date') + '</li>' +
        '<li>Committed Residents: ' + v(f.committedResidents, '—') + '</li>' +
        '<li>Committed Deposits: ' + v(f.committedDeposits, '—') + '</li></ul>' +

      '<h4>PURPOSE AND INTENT</h4>' +
      '<p>' + name + ', representing ' + project + ' (the "Project"), having engaged with the Amagi team and reviewed the Amagi shared equity model materials, finds the approach highly appealing and aligned with our vision for emergent community development and regenerative economics.</p>' +
      '<p>The Project hereby expresses its non-binding intent to be considered as a Special Purpose Vehicle (SPV) within Amagi\'s shared equity model, as detailed in the Amagi Model Whitepaper, and to collaborate with the Amagi team in implementing this innovative approach to community-centered development.</p>' +

      '<h4>CONDITIONAL COLLABORATION FRAMEWORK</h4>' +
      '<p>Subject to the successful completion of Amagi\'s fundraising activities and the availability of sufficient capital to support this collaborative process, the Parties intend to enter into good faith negotiations to establish:</p>' +
      '<ol><li>Investment Structure: Terms for Amagi\'s potential investment in the Project</li>' +
      '<li>SPV Integration: Framework for the Project\'s participation as an SPV within the shared equity model</li>' +
      '<li>Operational Alignment: Guidelines and support mechanisms to ensure the Project meets Amagi\'s standards and values</li>' +
      '<li>Mutual Benefits: Collaborative terms that serve both parties\' missions and stakeholder communities</li></ol>' +

      '<h4>NON-BINDING NATURE</h4>' +
      '<p>This Letter of Intent is expressly non-binding and creates no legal obligations, commitments, or liabilities for either party. Any future collaboration will be subject to:</p>' +
      '<ul><li>Completion of due diligence by both parties</li>' +
      '<li>Execution of definitive agreements with mutually acceptable terms</li>' +
      '<li>Approval by respective governing bodies and stakeholders</li>' +
      '<li>Compliance with all applicable laws and regulations</li></ul>' +

      '<h4>NEXT STEPS</h4>' +
      '<p>Upon Amagi\'s successful fundraising milestone, the Parties agree to:</p>' +
      '<ol><li>Engage in detailed discussions regarding collaboration terms</li>' +
      '<li>Share relevant project information and documentation</li>' +
      '<li>Establish timeline and milestones for potential partnership</li>' +
      '<li>Work collaboratively toward mutually beneficial arrangements</li></ol>' +

      '<h4>COMMITMENT TO SHARED VALUES</h4>' +
      '<p>The Project affirms its alignment with Amagi\'s principles of sustainable development, community empowerment, and regenerative economics, and commits to upholding these values throughout any future collaboration.</p>' +

      '<h4>Acknowledged and Agreed:</h4>' +
      '<div class="sigblock">' +
        '<div><div class="who">' + project + '</div>' +
          '<div class="sigline">By: ' + projectSig + '</div>' +
          '<p>Name: ' + name + '</p>' +
          '<p>Title: ' + (f.title ? v(f.title, '') : '<span class="v empty">—</span>') + '</p>' +
          '<p>Date: ' + esc(date) + '</p></div>' +
        '<div><div class="who">Amagi Life PTE LTD</div>' +
          '<div class="sigline">By: ' + amagiSig + '</div>' +
          '<p>Name: Ofer Rotem</p><p>Title: Director</p>' +
          '<p>Date: ' + (sig.amagiDate ? esc(sig.amagiDate) : '<span class="v empty">On countersignature</span>') + '</p></div>' +
      '</div>' +
      '<p class="fine">This Letter of Intent may be executed in counterparts and electronic signatures shall be deemed valid and binding.</p>' +
      '<h4>ATTACHMENTS:</h4>' +
      '<ul><li>Project Testimonial Letter (Optional)' + (f._testimonial ? ': ' + v(f._testimonial, '') : '') + '</li>' +
      '<li>Project Overview/Business Plan Summary (Optional)' + (f._overview ? ': ' + v(f._overview, '') : '') + '</li></ul>';
  };
})();
