/* ==========================================================================
   Public screens: sign-in, SME registration, application tracker
   ========================================================================== */

function viewLogin() {
  const btn = (a, own) => `<button type="button" data-act="fill-login" data-domain="${esc(a.domainId)}" data-login="${esc(a.loginId)}"${own ? ' data-own="1"' : ''}>
      <b>${esc(a.name || a.loginId)}</b> — ${esc(a.role)}${a.tradingName ? ' · ' + esc(a.tradingName) : ''}
      <small>${esc(a.domainId)} / ${esc(a.loginId)}</small></button>`;
  const demo = DB.logins.filter(a => a.demo && a.active !== false);
  const staff = demo.filter(a => a.domainId === 'AD2').sort((a, b) => (DB.roles.find(r => r.id === a.role)?.order || 0) - (DB.roles.find(r => r.id === b.role)?.order || 0));
  const users = demo.filter(a => a.role === 'SME User'), applicants = demo.filter(a => a.role === 'SME Applicant');
  const masters = demo.filter(a => a.role === MASTER_ROLE);
  const registered = DB.logins.filter(a => !a.demo);
  const group = (title, list, open, own) => list.length ? `<details ${open ? 'open' : ''}><summary>${esc(title)} (${list.length})</summary>${list.map(a => btn(a, own)).join('')}</details>` : '';
  const passHint = API.mode === 'local'
    ? 'Offline demo — any value is accepted.'
    : API.passcodeRequired ? 'Demo accounts use the passcode for this deployment. Registered businesses use their own password.'
                           : 'Demo accounts use the passcode <b>demo</b>. Registered businesses use their own password.';

  return `${simBanner()}<div class="login-wrap">
    <div class="login-art">
      <h2>Trade remittance for small and mid-sized exporters and importers</h2>
      <p>Onboard once, then transact: outward payments, inward disposal, bill lodgement and knock-off in a single portal.</p>
      <div class="feats">
        <div><span>1</span>Digital onboarding, priced by the AD2 maker and approved by AD2 Compliance</div>
        <div><span>2</span>AIR, DIR and OTT payments with the documents each purpose code needs</div>
        <div><span>3</span>Every transaction verified, authorised and released by three different people</div>
        <div><span>4</span>Export proceeds disposed against lodged bills, with the FIRC issued on credit</div>
      </div>
    </div>
    <div class="login-panel">
      <div class="logo">Remit<b>4</b>Me</div>
      <div class="sub">AD2 Trade Remittance</div>
      <h1>Sign In</h1>
      <form class="f fields" data-act="do-login" autocomplete="on">
        <div class="f"><label for="li-domain">Domain ID<span class="req">*</span></label>
          <input id="li-domain" name="domain" type="text" placeholder="Domain ID" autocomplete="organization" required>
          <div class="err">Enter a Domain ID.</div></div>
        <div class="f"><label for="li-user">Login ID<span class="req">*</span></label>
          <input id="li-user" name="login" type="text" placeholder="Login ID" autocomplete="username" required>
          <div class="err">Enter a Login ID.</div></div>
        <div class="f"><label for="li-pass">Password<span class="req">*</span></label>
          <input id="li-pass" name="pass" type="password" placeholder="Password" autocomplete="current-password" required>
          <div class="hint">${passHint}</div></div>
        <button class="btn btn-primary" type="submit">Sign in</button>
      </form>
      <div class="login-door">
        <b>New to Remit4Me?</b>
        <span>Register your business online in about ten minutes, or check where an application you sent has got to.</span>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">
          <a class="btn btn-plain" href="#/register">Register your business</a>
          <a class="btn btn-link" href="#/status">Track an application</a>
        </div>
      </div>
      <div class="demo-note"><b>Demo accounts — click to fill</b>
        ${masters.length ? `<div class="mt-login">${masters.map(a => `<button type="button" data-act="fill-login" data-domain="${esc(a.domainId)}" data-login="${esc(a.loginId)}">
            <b>Master test user</b> — every role, one sign-in<small>${esc(a.domainId)} / ${esc(a.loginId)}</small></button>`).join('')}
          <span>One sign-in to test everything: opens any customer or AD2 user in one click and walks each item to the person who takes the next step.</span></div>` : ''}
        ${group('AD2 staff', staff, true)}
        ${group('Businesses', users, true)}
        ${group('Applications in progress', applicants, false)}
        ${group('Registered through the portal', registered, false, true)}
      </div>
    </div>
  </div>`;
}

/* ---------- registration (9 pages + review) -------------------------------
   Constitution first, then documents: what a document carries is read off it
   and filled in on the later pages (the travel portal's flow, 18–19 Dec). */
function newDraft() {
  return {
    constitution:'', legalName:'', tradingName:'', incorporationDate:'', regNumber:'',
    country:'India', address:'', domainId:'', ad2Name:'AD2 Trade Services', category:'SME',
    pan:'', gstin:'', iec:'', industry:'', description:'', importVolume:'', exportVolume:'',
    countries:[], requestedCurrencies:[], service:'',
    directors:[], signatories:[], banks:[], docs:{}, extractions:{}, edd:{},
    sourceOfFunds:'',
    loginId:'ADMIN', password:'', password2:'', subLogins:[],
    offline: isAD2(), step:0,
  };
}
const ONBOARD_STEPS = ['Your business','Documents','Business details','Identifiers','Directors','Signatories','Due diligence','Bank accounts','Sign-in','Review'];
const OB_LAST = ONBOARD_STEPS.length - 1;
const slugDomain = name => (name || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
/* "director", "partner", "proprietor", "karta" — the word follows the constitution */
const obWord = d => Engine.peopleWord(d.constitution || 'Private Limited');
const obCap = s => s[0].toUpperCase() + s.slice(1);
const obPeople = d => { const n = Engine.minPeople(DB, d.constitution), w = obWord(d); return n === 1 ? 'the ' + w : n + ' ' + w + 's'; };
const obStepName = (d, s) => s === 'Directors' ? obCap(obWord(d)) + (Engine.minPeople(DB, d.constitution) > 1 ? 's' : '') : s;

/* The application in progress is kept in this browser (without passwords)
   so a reload or a closed tab does not lose it. */
const obKey = () => 'ad2-ob-draft-' + (isAD2() ? 'offline' : 'digital');
function saveObDraft() {
  if (!DRAFT || EMBEDDED) return;
  const { password, password2, restored, ...keep } = DRAFT;
  keep.subLogins = (keep.subLogins || []).map(({ password: _, ...u }) => u);
  localSet(obKey(), { ...keep, savedAt: nowISO() });
}
function restoreObDraft() {
  const d = localGet(obKey());
  if (!d || !d.constitution && !d.legalName && !d.pan && !(d.banks || []).length) return null;
  return { ...newDraft(), ...d, password:'', password2:'', subLogins: (d.subLogins || []).map(u => ({ ...u, password:'' })),
    offline: isAD2(), restored: d.savedAt };
}
function clearObDraft() { try { localStorage.removeItem(obKey()); } catch (e) {} }

function viewRegister() {
  if (!DRAFT) DRAFT = restoreObDraft() || newDraft();
  const d = DRAFT, step = d.step;
  if (!d.domainId && d.legalName) d.domainId = slugDomain(d.legalName);
  saveObDraft();
  const steps = ONBOARD_STEPS.map((s, i) => `
    <button type="button" data-act="ob-step" data-i="${i}"
      ${i === step ? 'aria-current="step"' : ''} class="${i < step ? 'done' : ''}">
      <span class="n">${i < step ? '✓' : i + 1}</span>${esc(obStepName(d, s))}</button>`).join('');
  const bodies = [obStart, obDocs, obDetails, obIdent, obDirectors, obSignatories, obDiligence, obBanks, obSignIn, obReview];
  return `${publicTop(!d.offline)}
    ${d.offline ? '' : simBanner()}
    <div class="page" style="max-width:1080px;margin:0 auto">
      <div class="page-head"><div>
        <h1>${d.offline ? 'Offline application' : 'Register your business'}</h1>
        <p>${d.offline ? 'Captured by AD2 on the business’s behalf. The channel is recorded as Offline.'
                       : 'Digital onboarding. An AD2 maker reviews and prices your application, and AD2 Compliance approves it.'}</p></div>
        <div class="acts">
          <button class="btn btn-ghost btn-sm" type="button" data-act="ob-sample">Fill with a sample business</button>
          ${d.offline ? `<button class="btn btn-plain btn-sm" type="button" data-act="go" data-href="#/ad2/applications">Cancel</button>` : ''}
        </div></div>
      ${d.restored ? `<div class="note note-info" style="margin-bottom:16px"><span>We restored the application you were filling in (saved ${dmyt(d.restored)}).
        <button class="btn btn-link" type="button" data-act="ob-restart">Start again</button></span></div>` : ''}
      <div class="card">
        <div class="stepper">${steps}</div>
        <div class="card-body">${bodies[step](d)}</div>
        <div class="formfoot">
          <button class="btn btn-plain" type="button" data-act="ob-back" ${step === 0 ? 'disabled' : ''}>Back</button>
          <div class="spacer"></div>
          ${step < OB_LAST
            ? `<button class="btn btn-primary" type="button" data-act="ob-next">Next</button>`
            : `<button class="btn btn-primary" type="button" data-act="ob-submit">Submit application</button>`}
        </div>
      </div>
    </div>`;
}

const fld = (id, label, val, opts = {}) => `
  <div class="f" data-fld="${id}">
    <label for="ob-${id}">${esc(label)}${opts.required ? '<span class="req">*</span>' : ''}</label>
    ${opts.type === 'textarea'
      ? `<textarea id="ob-${id}" data-k="${id}">${esc(val)}</textarea>`
      : opts.options
        ? `<select id="ob-${id}" data-k="${id}"><option value="">Select…</option>${
            opts.options.map(o => `<option ${val === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
        : `<input id="ob-${id}" data-k="${id}" type="${opts.type || 'text'}" value="${esc(val)}"
             ${opts.readonly ? 'readonly disabled' : ''} placeholder="${esc(opts.ph || '')}" ${opts.auto ? `autocomplete="${opts.auto}"` : ''}>`}
    ${opts.hint ? `<div class="hint">${esc(opts.hint)}</div>` : ''}
    <div class="err">${esc(opts.err || 'This field is required.')}</div>
  </div>`;

/* the documents this kind of business uploads, as the AD2 Administrator set them */
const obChecklist = d => Engine.onboardChecklist(DB, d.constitution || 'Private Limited');
const kycReq = f => ((DB.settings || {}).kycRequired || {})[f] !== false;
const OB_LABELS = { legalName:'legal name', tradingName:'trading name', incorporationDate:'date of incorporation', regNumber:'registration number',
  pan:'PAN', gstin:'GSTIN', iec:'IEC', address:'address' };
const staffLoginsOn = () => (DB.settings || {}).staffLogins !== false;
const obDocName = (d, id) => (obChecklist(d).find(x => x.id === id) || {}).name || id;
/* "Taken off the …" — shown while the field still holds what the document said */
const obFrom = (d, f) => {
  const hit = Object.entries(d.extractions || {}).find(([, x]) => x.fields && x.fields[f] != null && String(x.fields[f]) === String(d[f] || ''));
  return hit ? `Taken off the ${obDocName(d, hit[0])}. Check it.` : '';
};

function obStart(d) {
  const list = d.constitution ? obChecklist(d) : [];
  const req = list.filter(x => x.required).map(x => x.name), opt = list.filter(x => !x.required).map(x => x.name);
  return `<div class="fields" style="max-width:480px">
      ${fld('constitution','How is your business constituted?',d.constitution,{required:true,options:DB.constitutions,
        hint:'This decides the documents we ask for. Partnership covers LLPs; HUF and Individual cover family entities and sole consultants.'})}
    </div>
    ${d.constitution ? `<div class="note note-info" style="margin-top:18px"><span>
      A ${esc(d.constitution)} uploads ${esc(req.join(', '))}${opt.length ? `, and if it has them, ${esc(opt.join(', '))}` : ''}.
      ${kycReq('directors') ? `KYC is needed for ${esc(obPeople(d))}.` : ''}
      Upload the documents next: we read them and fill in the later pages for you to check.</span></div>` : ''}`;
}

function obTaken(d, id) {
  const f = ((d.extractions || {})[id] || {}).fields || {};
  return Object.keys(f).map(k => k === 'directors' ? f[k].map(p => p.name).join(', ') : `${OB_LABELS[k] || k} ${f[k]}`).join(' · ');
}
function obDocs(d) {
  const list = obChecklist(d).map(x => ({ ...x, note: (x.required ? 'Required' : 'Optional') + (x.note ? ' · ' + x.note : '') }));
  return `<div class="note note-info" style="margin-bottom:16px"><span>Documents for a <b>${esc(d.constitution)}</b>.
      Those marked <b>Fills later pages</b> are read when you attach them, and what we took off them is filled in on the next pages.
      Anything you have already typed is left as it is.</span></div>` +
    docRows(list, d.docs, 'ob', { extra: doc => {
      const took = obTaken(d, doc.id);
      return took ? `<small class="took">What we took off it: ${esc(took)}</small>`
        : doc.prefill && !d.docs[doc.id] ? ' <span class="badge b-blue">Fills later pages</span>' : '';
    } }) +
    `<p style="color:var(--muted);font-size:var(--fs-sm);margin-top:14px">
      Only the file name and size are recorded in this demo — file contents never leave your device. Reading a document is simulated.</p>`;
}

function obDetails(d) {
  const reg = Engine.needsRegNumber(d.constitution);
  const curs = DB.currencies.map(c => `
    <label><input type="checkbox" data-k="requestedCurrencies" value="${c.code}"
      ${d.requestedCurrencies.includes(c.code) ? 'checked' : ''}> ${c.code}</label>`).join('');
  const svc = ['Import','Export','Both'].map(s => `
    <label><input type="radio" name="svc" data-k="service" value="${s}" ${d.service === s ? 'checked' : ''}> ${s}</label>`).join('');
  return `<div class="fields g2 grid">
    ${fld('legalName','Legal name',d.legalName,{required:true,hint:obFrom(d,'legalName')})}
    ${fld('tradingName','Trading name',d.tradingName,{hint:obFrom(d,'tradingName')})}
    ${fld('incorporationDate', reg ? 'Incorporation / registration date' : 'Date the business started',d.incorporationDate,{required:true,type:'date',hint:obFrom(d,'incorporationDate')})}
    ${reg ? fld('regNumber','Registration number (CIN / LLPIN / firm registration)',d.regNumber,{required:true,hint:obFrom(d,'regNumber')})
          : fld('regNumber','Udyam or Shop Act number',d.regNumber,{hint:'Optional. A proprietor, karta or individual has no company registration.'})}
    ${fld('country','Country',d.country,{required:true})}
    ${fld('industry','Industry',d.industry,{required:true})}
    <div class="span2">${fld('address','Registered address',d.address,{required:true,type:'textarea',hint:obFrom(d,'address')})}</div>
  </div>
  <div style="margin-top:20px">
    <label style="font-size:var(--fs-sm);font-weight:500;color:var(--ink-soft)">Requested currencies<span class="req">*</span></label>
    <div class="pillset" style="margin-top:6px" data-fld="requestedCurrencies">${curs}</div>
  </div>
  <div style="margin-top:20px">
    <label style="font-size:var(--fs-sm);font-weight:500;color:var(--ink-soft)">Requested service<span class="req">*</span></label>
    <div class="pillset" style="margin-top:6px" data-fld="service">${svc}</div>
    <p class="hint" style="margin-top:8px;font-size:var(--fs-xs);color:var(--muted)">Import opens outward payments and import bills. Export opens inward disposal and export bills.</p>
  </div>`;
}
function obIdent(d) {
  /* Each number comes off a document the applicant uploads; the field says
     which one, and stays editable. */
  const gstReq = Engine.needsGstin(DB, d.constitution);
  const panDoc = obChecklist(d).some(x => x.id === 'propPan') ? 'propPan' : 'pan';
  const from = (f, id, fallback) => obFrom(d, f) || (d[f] ? '' : fallback || `Upload the ${obDocName(d, id)} on Documents and we fill this in.`);
  return `<div class="fields g2 grid">
    ${fld('pan', panDoc === 'propPan' ? `PAN of the ${obWord(d)}` : 'PAN of the business',d.pan,{required:true, ph:'AAAAA9999A', hint:from('pan', panDoc)})}
    ${fld('gstin','GSTIN',d.gstin,{required:gstReq, ph:'27AAAAA9999A1Z5',
      hint:from('gstin', 'gst', gstReq ? '' : 'Optional for an individual. If you hold one, upload the GST certificate on Documents.')})}
    ${fld('iec','Importer Exporter Code (IEC)',d.iec,{required:true, ph:'10 characters',
      hint:from('iec', 'iec'), err:'IEC is mandatory for all regular transacting customers.'})}
  </div>
  ${obRegistryChecks(d)}`;
}
/* a registry result counts only for the value it was run on */
const obCheck = (d, kind) => {
  const c = (d.checks || {})[kind], v = String((kind === 'cin' ? d.regNumber : d[kind]) || '').trim().toUpperCase();
  return c && c.value === v ? c : null;
};
const chkNote = c => !c ? ' · not checked' : c.ok ? ' · verified with ' + c.source : ' · not found';
const obCheckBadge = c => !c ? '<span class="badge b-grey">Not checked</span>'
  : c.ok ? '<span class="badge b-green">Verified</span>' : '<span class="badge b-red">Not found</span>';
function obRegistryChecks(d) {
  const rows = [['pan', 'PAN', d.pan, 'Income Tax Department'], ['cin', 'CIN / LLPIN', d.regNumber, 'Ministry of Corporate Affairs'],
    ['iec', 'IEC', d.iec, 'DGFT']].filter(r => r[0] !== 'cin' || Engine.needsRegNumber(d.constitution));
  return `<div class="card" style="box-shadow:none;margin-top:22px">
    <div class="card-head"><h2>Registry checks</h2>
      <button class="btn btn-ghost btn-sm" type="button" data-act="ob-check-all">Verify all</button></div>
    <div class="card-body tight"><div class="tablewrap"><table class="dt">
      <thead><tr><th>Identifier</th><th>Number</th><th>Checked with</th><th>Result</th><th></th></tr></thead>
      <tbody>${rows.map(([k, label, v, src]) => { const c = obCheck(d, k); return `<tr>
        <td><b>${label}</b>${k === 'cin' ? '<br><span style="color:var(--muted);font-size:var(--fs-xs)">From business details</span>' : ''}</td>
        <td>${esc(v || '—')}</td><td>${src}</td>
        <td>${obCheckBadge(c)}${c ? `<br><span style="color:var(--muted);font-size:var(--fs-xs)">${esc(c.detail)}</span>` : ''}</td>
        <td>${c && c.ok ? '' : `<button class="btn btn-ghost btn-sm" type="button" data-act="ob-check" data-kind="${k}">Verify</button>`}</td></tr>`; }).join('')}</tbody>
    </table></div>
    <p class="hint" style="margin:10px 16px 14px;font-size:var(--fs-xs);color:var(--muted)">Checked in real time against each registry (simulated in this demo). The bank sees the same results.</p></div></div>`;
}

/* Directors (or partners, the proprietor, the karta). A row with a PAN is a KYC
   subject and needs its documents; a name-only row is recorded, not asked. */
const obDirDocs = d => Engine.onboardChecklist(DB, d.constitution || 'Private Limited', 'director');
const obKycDone = (d, g) => !!String(g.pan || '').trim() && obDirDocs(d).every(x => !x.required || (g.docs || {})[x.id]);
function obDirectors(d) {
  const w = obWord(d), W = obCap(w), dd = obDirDocs(d), min = Engine.minPeople(DB, d.constitution);
  const done = d.directors.filter(g => obKycDone(d, g)).length;
  const inp = (i, f, label, ph) => `<div class="f"><label for="dir-${i}-${f}">${label}</label>
    <input type="text" id="dir-${i}-${f}" data-dir="${i}" data-f="${f}" value="${esc(d.directors[i][f] || '')}" placeholder="${ph || ''}"></div>`;
  const cards = d.directors.map((g, i) => {
    const ok = g.verified && g.verified === Engine.directorKey(g);
    return `<div class="person">
      <div class="person-head"><b>${esc(g.name || W + ' ' + (i + 1))}</b>
        ${g.fromDocument ? '<span class="tick">From your documents</span>' : ''}
        <span class="spacer"></span>
        ${ok ? '<span class="badge b-green">Verified · eKYC against PAN</span>'
          : g.pan ? `<button class="btn btn-ghost btn-sm" type="button" data-act="ob-dir-verify" data-i="${i}">Verify</button>`
          : `<span class="badge b-grey">Name only</span>`}
        <button class="btn btn-link" type="button" data-act="ob-dir-del" data-i="${i}">Remove</button></div>
      <div class="grid g4 fields">${inp(i, 'name', 'Name')}${inp(i, 'designation', 'Designation')}${inp(i, 'pan', 'PAN', 'For KYC')}${inp(i, 'din', 'DIN', 'Optional')}</div>
      <div style="margin-top:12px">${docRows(dd.map(x => ({ ...x, required: !!g.pan && x.required })), g.docs || {}, 'obdir:' + i)}</div>
    </div>`;
  }).join('');
  return `<div class="note ${!kycReq('directors') || done >= min ? 'note-ok' : 'note-info'}" style="margin-bottom:16px"><span>
      ${kycReq('directors') ? `KYC is needed for <b>${esc(obPeople(d))}</b>: a PAN and their ${esc(dd.map(x => x.name).join(' and '))}.
      ${min > 1 ? `Anyone else the board resolution names can stay a name only — we record them but ask for nothing.` : ''}
      <b>${done} of ${min}</b> ${done === 1 ? 'has' : 'have'} what KYC needs.` : `KYC for ${esc(w)}s is optional for this bank. List them so the bank sees who runs the business.`}
      Uploading a PAN card fills in that person’s PAN.</span></div>
    ${cards || `<div class="empty"><h3>No ${esc(w)}s added</h3><p>Upload the board resolution on Documents to list them for you, or add them here.</p></div>`}
    <button class="btn btn-ghost" style="margin-top:4px" type="button" data-act="ob-dir-add">Add ${esc(w)}</button>`;
}

function obSignatories(d) {
  return `<div class="note note-info" style="margin-bottom:16px"><span>People authorised to sign remittance instructions.
      The signatory who signs singly is the bank’s contact for this application, so there is no separate contact to fill in.</span></div>
  <div class="card" style="box-shadow:none"><div class="tablewrap"><table class="dt sigs"><colgroup><col style="width:16%"><col style="width:15%"><col style="width:18%"><col style="width:14%"><col style="width:9%"><col style="width:10%"><col style="width:11%"><col style="width:7%"></colgroup>
    <thead><tr><th>Name</th><th>Designation</th><th>Email</th><th>Mobile</th><th>Signs</th><th>Limit (USD)</th><th>Verification</th><th></th></tr></thead>
    <tbody>${d.signatories.length ? d.signatories.map((g, i) => `<tr>
      ${['name','designation','email','mobile'].map(f => `<td><input class="alloc-in" data-sig="${i}" data-f="${f}" value="${esc(g[f] || '')}" aria-label="Signatory ${i + 1} ${f}"></td>`).join('')}
      <td><select data-sig="${i}" data-f="authority" aria-label="Signatory ${i + 1} signing authority">${['Singly','Jointly'].map(o => `<option ${g.authority === o ? 'selected' : ''}>${o}</option>`).join('')}</select></td>
      <td><input class="alloc-in" type="number" min="0" data-sig="${i}" data-f="limit" value="${esc(g.limit ?? '')}" placeholder="No limit" aria-label="Signatory ${i + 1} limit"></td>
      <td>${g.verified && g.verified === Engine.signatoryKey(g) ? '<span class="badge b-green">Verified</span><br><span style="color:var(--muted);font-size:var(--fs-xs)">eKYC and mobile OTP</span>'
        : `<button class="btn btn-ghost btn-sm" type="button" data-act="ob-sig-verify" data-i="${i}">Verify</button>`}</td>
      <td><button class="btn btn-link" type="button" data-act="ob-sig-del" data-i="${i}">Remove</button></td></tr>`).join('')
    : `<tr><td colspan="8"><div class="empty"><h3>No signatories added</h3><p>Add at least one person authorised to sign remittance instructions.</p></div></td></tr>`}</tbody>
  </table></div></div>
  <div style="display:flex;gap:8px;margin-top:14px">
    <button class="btn btn-ghost" type="button" data-act="ob-sig-add">Add signatory</button>
    ${d.directors.some(g => g.name) ? `<button class="btn btn-plain" type="button" data-act="ob-sig-copy">Copy from ${esc(obWord(d))}s</button>` : ''}
  </div>`;
}

const obMonths = iso => {
  const a = new Date(String(iso || '') + 'T00:00:00Z'), b = new Date(nowISO());
  if (!iso || isNaN(a)) return null;
  return (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth()) - (b.getUTCDate() < a.getUTCDate() ? 1 : 0);
};
/* No country is labelled high-risk here: that judgement is the bank's, and it
   is made on the reviewer's screen, not shown to the applicant. */
function obDiligence(d) {
  const m = obMonths(d.incorporationDate), win = Number((DB.settings || {}).newBusinessMonths) || 12;
  const picked = new Set(d.countries);
  return `<div class="kv" style="margin-bottom:18px"><div><div class="k">Time in business</div><div class="v">${m == null
      ? 'Enter the start date on Business details.'
      : `${Math.floor(m / 12)} years ${m % 12} months · worked out from the date on Business details`}</div></div></div>
    ${m != null && m < win ? `<div class="note note-info" style="margin-bottom:16px"><span>Businesses under ${win} months old get a closer review. It does not stop the application.</span></div>` : ''}
    <div class="fields grid g2">
      <div class="f span2" data-fld="countries"><label>Countries you trade with${kycReq('countries') ? '<span class="req">*</span>' : ''}</label>
        <div class="ctry-box">${(DB.countries || []).map(c => `<label class="ctry"><input type="checkbox" data-k="countries" value="${esc(c)}" ${picked.has(c) ? 'checked' : ''}> ${esc(c)}</label>`).join('')}</div>
        <div class="hint" id="ob-country-n">${obCountryNote(d)}</div></div>
      ${fld('importVolume','Expected annual import volume',d.importVolume,{ph:'e.g. USD 1,500,000',hint:'Required for Import or Both.'})}
      ${fld('exportVolume','Expected annual export volume',d.exportVolume,{ph:'e.g. USD 1,000,000',hint:'Required for Export or Both.'})}
      <div class="span2">${fld('sourceOfFunds','Where does the money for your payments come from?',d.sourceOfFunds,{required:kycReq('sourceOfFunds'),options:Engine.FUNDS})}</div>
      <div class="span2">${fld('description','Business description',d.description,{required:true,type:'textarea'})}</div>
    </div>
    <h3 style="font-size:var(--fs-md);margin:24px 0 4px">Photos of your premises<span class="req">*</span></h3>
    <p class="hint" style="margin:0 0 10px;font-size:var(--fs-sm);color:var(--muted)">At least one — the inside or the outside of where the business operates. Both help the bank most.</p>
    ${docRows(PREMISES, d.edd || {}, 'obedd')}`;
}
const PREMISES = [{ id:'inside', name:'Inside the premises', required:false, note:'The office, shop floor or warehouse' },
  { id:'outside', name:'Outside the premises', required:false, note:'The building, with the name board if there is one' }];
const obCountryNote = d => d.countries.length ? `${d.countries.length} selected: ${d.countries.join(', ')}` : 'Tick every country you buy from or sell to.';

function obBanks(d) {
  const rows = d.banks.length ? d.banks.map((b, i) => `
    <tr><td><b>${esc(b.bank)}</b><br><span style="color:var(--muted);font-size:var(--fs-sm)">${esc(b.branch || '')}</span></td>
      <td>${esc(b.accountNumber)}</td><td>${esc(b.ifsc)}</td><td>${esc(b.currency)} · ${esc(b.type)}</td>
      <td>${b.verified ? '<span class="badge b-green">Verified</span>' : `<button class="btn btn-ghost btn-sm" type="button" data-act="ob-penny" data-i="${i}">Verify (PennyDrop)</button>`}</td>
      <td><button class="btn btn-link" type="button" data-act="ob-bank-del" data-i="${i}">Remove</button></td></tr>`).join('')
    : `<tr><td colspan="6"><div class="empty"><h3>No accounts added</h3>
        <p>Add at least one INR account. It becomes your account master for debits and credits.</p></div></td></tr>`;
  return `<div class="note note-info" style="margin-bottom:16px"><span>
      Accounts added here form your account master. Payments debit, and export proceeds credit, a verified INR account from this list.</span></div>
    <div class="card" style="box-shadow:none"><div class="tablewrap"><table class="dt">
      <thead><tr><th>Bank</th><th>Account number</th><th>IFSC</th><th>Currency / type</th><th>Verification</th><th></th></tr></thead>
      <tbody>${rows}</tbody></table></div></div>
    <button class="btn btn-ghost" style="margin-top:14px" type="button" data-act="ob-bank-add">Add bank account</button>`;
}

const obPasswords = d => !d.offline && API.mode !== 'local';
function obSignIn(d) {
  const pw = obPasswords(d);
  return `<div class="note note-info" style="margin-bottom:16px"><span>
      Your Domain ID identifies your business when you sign in. It is generated from your legal name and you may change it.
      ${d.offline ? 'The business signs in with the demo passcode until it is issued its own credentials.' : 'Choose the Login ID and password you will use to sign in.'}</span></div>
    <div class="fields g2 grid">
      ${fld('ad2Name','AD2 name',d.ad2Name,{readonly:true})}
      ${fld('category','Category',d.category,{readonly:true})}
      ${fld('domainId','Domain ID',d.domainId || slugDomain(d.legalName),{required:true,
        hint:'3–12 capital letters or digits.', err:'Enter a Domain ID of 3–12 letters or digits.'})}
      ${fld('loginId','Login ID',d.loginId,{required:true, hint:'3–20 capital letters or digits.'})}
      ${pw ? `
        ${fld('password','Password',d.password,{required:true,type:'password',auto:'new-password',
          hint:'At least 8 characters with a letter and a digit.'})}
        ${fld('password2','Confirm password',d.password2,{required:true,type:'password',auto:'new-password'})}` : ''}
    </div>
    ${staffLoginsOn() ? `<h3 style="font-size:var(--fs-md);margin:26px 0 6px">Staff logins <small style="font-weight:400;color:var(--muted)">optional</small></h3>
    <p style="color:var(--muted);font-size:var(--fs-sm);margin:0 0 10px">Colleagues who will use the portal under this Domain ID.
      Their logins are created when the bank approves the application, as SME users.</p>
    <div class="card" style="box-shadow:none"><div class="tablewrap"><table class="dt">
      <thead><tr><th>Login ID</th><th>Name</th>${pw ? '<th>Password</th>' : ''}<th></th></tr></thead>
      <tbody>${d.subLogins.length ? d.subLogins.map((u, i) => `<tr>
        <td><input class="alloc-in" data-sub="${i}" data-f="loginId" value="${esc(u.loginId || '')}" placeholder="e.g. OPS" aria-label="Staff login ${i + 1} ID"></td>
        <td><input class="alloc-in" data-sub="${i}" data-f="name" value="${esc(u.name || '')}" aria-label="Staff login ${i + 1} name"></td>
        ${pw ? `<td><input class="alloc-in" type="password" autocomplete="new-password" data-sub="${i}" data-f="password" value="${esc(u.password || '')}" aria-label="Staff login ${i + 1} password"></td>` : ''}
        <td><button class="btn btn-link" type="button" data-act="ob-sub-del" data-i="${i}">Remove</button></td></tr>`).join('')
      : `<tr><td colspan="${pw ? 4 : 3}"><div class="empty"><p>No staff logins. You can add colleagues later too.</p></div></td></tr>`}</tbody>
    </table></div></div>
    <button class="btn btn-ghost" style="margin-top:14px" type="button" data-act="ob-sub-add">Add staff login</button>` : ''}`;
}

function obReview(d) {
  const missing = onboardMissing(d), m = obMonths(d.incorporationDate);
  /* label / value pairs; a blank optional value is left out, not shown as a dash */
  const rows = list => `<dl class="rv">${list.filter(([, v]) => v != null && String(v).trim() !== '')
    .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>`;
  const people = (list, none) => list.length ? `<ul class="rv-list">${list.map(([name, sub]) => `<li><b>${esc(name)}</b><span>${esc(sub)}</span></li>`).join('')}</ul>`
    : `<p class="rv-empty">${esc(none)}</p>`;
  const card = (title, step, body) => `<section class="rv-card"><header><h3>${esc(title)}</h3>
    <button class="btn btn-link" type="button" data-act="ob-step" data-i="${step}">Edit</button></header>${body}</section>`;
  const ok = kind => (obCheck(d, kind) || {}).ok ? ' · verified' : '';
  const list = obChecklist(d), up = list.filter(x => d.docs[x.id]);
  const photos = PREMISES.filter(x => (d.edd || {})[x.id]).map(x => x.name.replace(' the premises', '')).join(' and ');
  return `
    ${missing.length ? `<div class="note note-err" style="margin-bottom:16px"><span><b>Complete before submitting</b>
      <ul class="rv-missing">${missing.map(x => `<li>${esc(x)}</li>`).join('')}</ul></span></div>`
      : `<div class="note note-ok" style="margin-bottom:16px"><span>All required fields and documents are complete. Check the summary, then confirm below.</span></div>`}
    <div class="rv-grid">
      ${card('Business', 2, rows([['Legal name', d.legalName], ['Trading name', d.tradingName], ['Constitution', d.constitution],
        ['Registration no.', d.regNumber && d.regNumber + ok('cin')], ['Started', d.incorporationDate && dmy(d.incorporationDate)],
        ['Address', d.address], ['Industry', d.industry], ['Service', d.service], ['Currencies', d.requestedCurrencies.join(', ')]]))}
      ${card('Identifiers', 3, rows([['PAN', d.pan && d.pan + ok('pan')], ['GSTIN', d.gstin || (Engine.needsGstin(DB, d.constitution) ? '' : 'Not registered')],
        ['IEC', d.iec && d.iec + ok('iec')]]))}
      ${card(obCap(obWord(d)) + 's', 4, people(d.directors.map(g => [g.name || 'Unnamed', [g.designation, g.pan ? 'PAN ' + g.pan : 'name only',
        g.pan ? (obKycDone(d, g) ? 'KYC documents on file' : 'KYC documents missing') : '', g.verified && g.verified === Engine.directorKey(g) ? 'verified' : ''].filter(Boolean).join(' · ')]),
        'None added'))}
      ${card('Authorised signatories', 5, people(d.signatories.map(g => [g.name || 'Unnamed', [g.designation, 'signs ' + String(g.authority).toLowerCase() + (g.limit ? ' up to USD ' + money(+g.limit) : ''),
        g.verified && g.verified === Engine.signatoryKey(g) ? 'verified' : 'not verified'].filter(Boolean).join(' · ')]), 'None added'))}
      ${card('Due diligence', 6, rows([['Time in business', m == null ? '' : `${Math.floor(m / 12)} years ${m % 12} months`],
        ['Countries', d.countries.join(', ')], ['Import volume', d.importVolume], ['Export volume', d.exportVolume],
        ['Source of funds', d.sourceOfFunds], ['Premises photos', photos || 'None yet'], ['Description', d.description]]))}
      ${card('Documents', 1, people(list.map(x => [x.name, d.docs[x.id] ? 'Uploaded' : x.required ? 'Missing' : 'Not provided']), 'None needed')
        .replace('<ul class="rv-list">', `<p class="rv-empty" style="margin-bottom:8px">${up.length} of ${list.length} uploaded</p><ul class="rv-list rv-cols">`))}
      ${card('Bank accounts', 7, people(d.banks.map(b => [b.bank, `${b.accountNumber} · ${b.currency} · ${b.verified ? 'verified' : 'unverified'}`]), 'None added'))}
      ${card('Sign-in', 8, rows([['Domain ID', d.domainId], ['Login ID', d.loginId],
        ['Staff logins', staffLoginsOn() ? d.subLogins.filter(u => u.loginId).map(u => `${String(u.loginId).toUpperCase()} (${u.name || 'no name'})`).join(', ') || 'None' : '']]))}
    </div>
    <div class="checks" style="margin-top:24px">
      <label class="chk"><input type="checkbox" id="declare">
        <span>I confirm the information and documents provided are accurate and complete.
        <small>Required before submission.</small></span></label>
    </div>`;
}
function onboardMissing(d) {
  const m = [];
  if (!d.constitution) m.push('constitution');
  if (!d.legalName) m.push('legal name');
  if (!d.incorporationDate) m.push('incorporation date');
  if (!d.regNumber && Engine.needsRegNumber(d.constitution)) m.push('registration number');
  if (!d.address) m.push('registered address');
  if (!/^[A-Z0-9]{3,12}$/.test(d.domainId || '')) m.push('Domain ID (3–12 letters or digits)');
  if (!/^[A-Z0-9]{3,20}$/.test(String(d.loginId || '').toUpperCase())) m.push('Login ID');
  if (obPasswords(d)) {
    if ((d.password || '').length < 8) m.push('password of at least 8 characters');
    else if (d.password !== d.password2) m.push('matching password confirmation');
  }
  if (!d.pan) m.push('PAN');
  if (!d.gstin && Engine.needsGstin(DB, d.constitution)) m.push('GSTIN');
  if (!d.iec && kycReq('iec')) m.push('IEC (mandatory)');
  if (!d.industry || !d.description) m.push('industry and business description');
  if (kycReq('volumes') && d.service !== 'Export' && !d.importVolume) m.push('expected annual import volume');
  if (kycReq('volumes') && d.service !== 'Import' && !d.exportVolume) m.push('expected annual export volume');
  if (kycReq('countries') && !d.countries.length) m.push('countries traded with');
  if (kycReq('sourceOfFunds') && !d.sourceOfFunds) m.push('source of funds');
  if (!PREMISES.some(x => (d.edd || {})[x.id])) m.push('a photo of your premises, inside or outside');
  const w = obWord(d), min = Engine.minPeople(DB, d.constitution), done = d.directors.filter(g => obKycDone(d, g)).length;
  if (kycReq('directors') && done < min) m.push(`KYC for ${min === 1 ? 'the ' + w : min + ' ' + w + 's'} (a PAN and their documents; ${done} done)`);
  d.directors.filter(g => g.pan && !obKycDone(d, g)).forEach(g => m.push(`KYC documents for ${g.name || 'a ' + w}`));
  if (kycReq('signatories') && !d.signatories.length) m.push('at least one authorised signatory');
  else if (d.signatories.some(g => !g.name || !g.designation || !g.email || !g.mobile)) m.push('signatory name, designation, email and mobile');
  if (!d.requestedCurrencies.length) m.push('at least one requested currency');
  if (!d.service) m.push('requested service');
  if (!d.banks.length) m.push('at least one bank account');
  if (staffLoginsOn()) d.subLogins.forEach((u, i) => {
    if (!/^[A-Z0-9]{3,20}$/.test(String(u.loginId || '').toUpperCase()) || !u.name) m.push(`staff login ${i + 1}: a Login ID of 3–20 letters or digits and a name`);
    else if (obPasswords(d) && String(u.password || '').length < 8) m.push(`a password of at least 8 characters for ${String(u.loginId).toUpperCase()}`);
  });
  const docs = obChecklist(d).filter(x => x.required && !d.docs[x.id]).map(x => x.name);
  if (docs.length) m.push('documents: ' + docs.join(', '));
  return m;
}

/* A realistic, valid sample so a live demo does not stall on typing. */
function sampleBusiness() {
  const n = Math.floor(100 + Math.random() * 899);
  const dom = 'DECCAN' + n;
  const file = id => ({ filename: `${id}-${dom.toLowerCase()}.pdf`, size: (140 + n % 300) + ' KB', type:'application/pdf', at: nowISO() });
  const photo = id => ({ filename: `premises-${id}-${dom.toLowerCase()}.jpg`, size: (900 + n % 400) + ' KB', type:'image/jpeg', at: nowISO() });
  const con = 'Private Limited';
  const docs = Object.fromEntries(Engine.onboardChecklist(DB, con).filter(x => x.required).map(x => [x.id, file(x.id)]));
  const person = (name, designation, pan, din) => {
    const g = { name, designation, pan, din, docs: Object.fromEntries(Engine.onboardChecklist(DB, con, 'director').map(x => [x.id, file(x.id + '-' + pan.toLowerCase())])) };
    return { ...g, verified: Engine.directorKey(g) };
  };
  const mob = '+91 98450 ' + String(10000 + n * 7).slice(0, 5);
  return {
    constitution: con, legalName:`Deccan Precision Tools ${n} Private Limited`, tradingName:`Deccan Precision ${n}`,
    incorporationDate:'2017-03-14', regNumber:`U29220KA2017PTC100${n}`, country:'India',
    address:`Plot ${n}, Peenya Industrial Area, Bengaluru 560058`, domainId: dom,
    pan:`AAECD${1000 + n}K`.slice(0, 10), gstin:`29AAECD${1000 + n}K1Z${n % 10}`, iec:`07170${10000 + n}`.slice(0, 10),
    industry:'Machine tools', description:'Imports CNC tooling and inserts from Germany and Japan; exports precision fixtures to the EU and US.',
    importVolume:'USD 1,500,000', exportVolume:'USD 1,000,000', countries:['Germany','Japan','United States'],
    requestedCurrencies:['USD','EUR'], service:'Both',
    directors:[person('Anand Kulkarni', 'Managing Director', `AKKPK${1000 + n}L`, '0' + (7300000 + n)),
               person('Sunita Kulkarni', 'Director', `SKKPK${2000 + n}M`, '0' + (7400000 + n)),
               { name:'Ravi Menon', designation:'Independent Director', pan:'', din:'', docs:{} }],
    signatories:[{ name:'Anand Kulkarni', designation:'Managing Director', email:`anand@deccan${n}.example`, mobile: mob, authority:'Singly', limit:'' },
                 { name:'Priya Rao', designation:'Finance Controller', email:`priya@deccan${n}.example`, mobile:'+91 98860 ' + String(20000 + n).slice(0, 5), authority:'Jointly', limit:'250000' }],
    banks:[{ bank:'HDFC Bank', branch:'Peenya, Bengaluru', accountNumber:`502000${String(40000000 + n * 1111).slice(0, 8)}`, ifsc:'HDFC0000432', currency:'INR', type:'Current', verified:true }],
    docs, extractions:{}, edd:{ inside: photo('inside'), outside: photo('outside') },
    sourceOfFunds: Engine.FUNDS[0],
    subLogins:[{ loginId:'OPS', name:'Priya Rao', password:'' }],
  };
}

/* ---------- application tracker (public) ---------------------------------- */
let STATUS_Q = { app:'', domain:'', result:null, error:'' };
function viewStatus() {
  const r = STATUS_Q.result;
  return `${publicTop(true)}
    ${simBanner()}
    <div class="page" style="max-width:760px;margin:0 auto">
      <div class="page-head"><div><h1>Track an application</h1>
        <p>Enter the Application ID from your confirmation and your Domain ID.</p></div></div>
      <div class="card"><div class="card-body">
        <form data-act="status-lookup" class="grid g2 fields" style="align-items:end">
          <div class="f"><label for="st-app">Application ID</label><input id="st-app" type="text" placeholder="SME-1007" value="${esc(STATUS_Q.app)}"></div>
          <div class="f"><label for="st-dom">Domain ID</label><input id="st-dom" type="text" placeholder="YOURDOMAIN" value="${esc(STATUS_Q.domain)}"></div>
          <div class="span2"><button class="btn btn-primary" type="submit">Check status</button></div>
        </form>
        ${STATUS_Q.error ? `<div class="note note-err" style="margin-top:18px"><span>${esc(STATUS_Q.error)}</span></div>` : ''}
        ${r ? `<div class="kv" style="margin-top:22px">
            <div><div class="k">Application</div><div class="v">${esc(r.id)}</div></div>
            <div><div class="k">Business</div><div class="v">${esc(r.legalName)}</div></div>
            <div><div class="k">Channel</div><div class="v">${esc(r.source)}</div></div>
            <div><div class="k">Submitted</div><div class="v">${dmy(r.submittedAt)}</div></div>
            <div><div class="k">Status</div><div class="v">${badge(r.status)}</div></div>
            <div><div class="k">With</div><div class="v">${esc(r.pendingWith)}</div></div>
          </div>
          ${r.query ? `<div class="note note-warn" style="margin-top:16px"><span><b>AD2 needs:</b> ${esc(r.query)}<br>
            Sign in with your Domain ID to respond.</span></div>` : ''}
          ${r.status === 'Approved' ? `<div class="note note-ok" style="margin-top:16px"><span>Approved — sign in to start transacting.</span></div>` : ''}` : ''}
      </div></div>
    </div>`;
}
