/* Simulated registry checks (PAN, CIN/LLPIN, IEC) and signatory verification at onboarding. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Engine = require('../public/engine.js');
const { SEED } = require('../public/data.js');

const NOW = '2026-11-25T10:00:00.000Z';
const doc = n => ({ filename: n + '.pdf', size: '100 KB', type: 'application/pdf' });
const sig = { name: 'Meena Sundaram', designation: 'CFO', email: 'meena@coromandel.example', mobile: '+91 98400 12345', authority: 'Singly', limit: '' };
const application = over => ({
  legalName: 'Coromandel Leather Works Private Limited', constitution: 'Private Limited', incorporationDate: '2015-06-01',
  regNumber: 'U19100TN2015PTC100234', country: 'India', address: '12 Tannery Road, Chennai 600044', domainId: 'COROMANDEL',
  pan: 'AACCC1234F', gstin: '33AACCC1234F1Z5', iec: '0415009876', contactName: 'Meena Sundaram', designation: 'CFO',
  email: 'meena@coromandel.example', mobile: '+91 98400 12345', industry: 'Leather goods', description: 'Leather goods.',
  importVolume: 'USD 2,000,000', exportVolume: 'USD 1,000,000', countries: ['Italy'], requestedCurrencies: ['USD'], service: 'Both',
  signatories: [sig],
  banks: [{ bank: 'HDFC Bank', accountNumber: '50200099887766', ifsc: 'HDFC0000123', currency: 'INR', type: 'Current', verified: true }],
  docs: { coi: doc('coi'), pan: doc('pan'), gst: doc('gst'), iec: doc('iec'), addr: doc('addr'), board: doc('board'), ubo: doc('ubo') },
  directors: [{ name: 'Meena Sundaram', designation: 'Director', pan: 'ABCPS1234K', docs: { dirPan: doc('dp1'), dirId: doc('di1') } },
    { name: 'Ravi Sundaram', designation: 'Director', pan: 'ABCPS5678L', docs: { dirPan: doc('dp2'), dirId: doc('di2') } }],
  sourceOfFunds: 'Business revenue and export proceeds',
  premisesPhotos: { outside: doc('premises') },
  ...over,
});
const submit = (db, app) => Engine.execute(db, null, 'onboarding.submit', { application: app, password: 'Welcome123' }, { now: NOW, hashPassword: p => 'x$' + p });

test('registry checks: well-formed identifiers pass, malformed ones are not found', () => {
  const pan = Engine.registryCheck('pan', 'aaccc1234f', 'Coromandel');
  assert.equal(pan.ok, true); assert.equal(pan.value, 'AACCC1234F'); assert.match(pan.detail, /Company/);
  assert.equal(Engine.registryCheck('pan', 'AACC1234F').ok, false);
  assert.match(Engine.registryCheck('cin', 'L19100TN2015PLC100234').detail, /listed company registered in 2015/);
  assert.equal(Engine.registryCheck('cin', 'AAB-1234').ok, true);
  assert.equal(Engine.registryCheck('cin', 'U29220KA2017PTC10123').ok, false);   /* 20 characters */
  assert.equal(Engine.registryCheck('iec', '0415009876').ok, true);
  assert.equal(Engine.registryCheck('iec', '').ok, false);
});

test('signatory check needs a name and a mobile, and is tied to them', () => {
  assert.equal(Engine.signatoryCheck({ name: '', mobile: '+91 98400 12345' }).ok, false);
  assert.equal(Engine.signatoryCheck({ name: 'A', mobile: '12' }).ok, false);
  const r = Engine.signatoryCheck(sig);
  assert.equal(r.ok, true); assert.equal(r.key, Engine.signatoryKey(sig));
});

test('the application keeps checks only for the values submitted', () => {
  const db = Engine.freshState(SEED);
  const at = '2026-11-25T09:59:00.000Z';
  const ok = k => ({ ...Engine.registryCheck(k, k === 'cin' ? 'U19100TN2015PTC100234' : k === 'pan' ? 'AACCC1234F' : '0415009876'), at });
  const res = submit(db, application({
    checks: { pan: ok('pan'), cin: ok('cin'), iec: { ...ok('iec'), value: '9999999999' } },   /* IEC check ran on another number */
    signatories: [{ ...sig, verified: Engine.signatoryKey(sig) }, { ...sig, name: 'Ravi Iyer', verified: Engine.signatoryKey(sig) }],
  }));
  const s = db.smes.find(x => x.id === res.smeId);
  assert.deepEqual(Object.keys(s.checks).sort(), ['cin', 'pan']);
  assert.equal(s.checks.pan.source, 'Income Tax Department');
  assert.equal(s.checks.pan.at, at);
  assert.deepEqual(s.signatories.map(g => g.verified), [true, false]);   /* second row's check was for other details */
});

test('applications without checks still submit', () => {
  const db = Engine.freshState(SEED);
  const res = submit(db, application());
  const s = db.smes.find(x => x.id === res.smeId);
  assert.deepEqual(s.checks, {});
  assert.equal(s.signatories[0].verified, false);
});

/* ---- carried over from the travel portal (18–19 Dec) ---------------------- */
const who = (d, l) => ({ domainId: d, loginId: l });
const run = (db, w, cmd, p) => Engine.execute(db, w, cmd, p, { now: NOW, hashPassword: x => 'x$' + x });
const dir = (name, pan) => ({ name, designation: 'Director', pan, docs: { dirPan: doc(name + '-pan'), dirId: doc(name + '-id') } });
const refuses = (fn, re) => assert.throws(fn, e => e instanceof Engine.EngineError && re.test(e.message));

test('the document list follows the constitution', () => {
  const db = Engine.freshState(SEED);
  const ids = c => Engine.onboardChecklist(db, c).map(d => d.id);
  assert.ok(ids('Private Limited').includes('coi') && ids('Private Limited').includes('ubo'));
  assert.ok(!ids('Proprietorship').includes('coi') && !ids('Proprietorship').includes('pan') && ids('Proprietorship').includes('propPan'));
  assert.ok(ids('Partnership').includes('deed') && ids('HUF').includes('hufDeed'));
  assert.deepEqual(Engine.onboardChecklist(db, 'Private Limited', 'director').map(d => d.id), ['dirPan', 'dirId']);
  assert.ok(!ids('Private Limited').includes('dirPan'), 'per-person documents are not on the business list');
});

test('director KYC: two for a company, one for a proprietor; names-only rows are recorded, not asked for documents', () => {
  const db = Engine.freshState(SEED);
  refuses(() => submit(db, application({ directors: [dir('Meena Sundaram', 'ABCPS1234K')] })), /at least 2 directors/);
  refuses(() => submit(db, application({ directors: [dir('A One', 'ABCPS1234K'), dir('B Two', 'ABCPS1234K')] })), /same PAN/);
  refuses(() => submit(db, application({ directors: [dir('A One', 'ABCPS1234K'), { ...dir('B Two', 'ABCPS5678L'), docs: {} }] })), /B Two\) is missing: PAN card, Photo ID/);
  const res = submit(db, application({ directors: [dir('A One', 'ABCPS1234K'), dir('B Two', 'ABCPS5678L'), { name: 'C Three', designation: 'Director' }] }));
  const s = db.smes.find(x => x.id === res.smeId);
  assert.deepEqual(s.directors.map(g => g.kyc), [true, true, false]);
  /* a proprietorship has one person to ask about */
  const prop = application({ constitution: 'Proprietorship', domainId: 'PROPONE', pan: 'ABCPK1234K', gstin: '33ABCPK1234K1Z5',
    docs: { propPan: doc('pp'), gst: doc('g'), iec: doc('i'), addr: doc('a') }, directors: [dir('Kiran Patil', 'ABCPK1234K')] });
  assert.ok(submit(db, prop).smeId);
  /* an individual has no registration number, and GSTIN is optional; a company needs both */
  const ind = application({ constitution: 'Individual', domainId: 'INDONE', pan: 'ABCPI1234K', gstin: '', regNumber: '',
    docs: { propPan: doc('pp'), iec: doc('i'), addr: doc('a') }, directors: [dir('Isha Iyer', 'ABCPI1234K')] });
  const indId = submit(db, ind).smeId;
  assert.equal(db.smes.find(x => x.id === indId).gstin, '');
  refuses(() => submit(db, application({ domainId: 'NOGST', pan: 'AACCN1234F', gstin: '' })), /GSTIN is required/);
  refuses(() => submit(db, application({ domainId: 'NOREG', pan: 'AACCN1234F', regNumber: '' })), /Registration number is required/);
  /* the Administrator can switch the rule off */
  run(db, who('AD2', 'ADMIN'), 'onboarding.setField', { field: 'directors', required: false });
  assert.ok(submit(db, application({ domainId: 'NODIRS', pan: 'AACCN1234F', directors: [] })).smeId);
});

test('due diligence: source of funds, a premises photo, the new-business window; contact comes from the signatory', () => {
  const db = Engine.freshState(SEED);
  refuses(() => submit(db, application({ sourceOfFunds: '' })), /where the money/i);
  /* a photo of the inside or the outside: at least one */
  refuses(() => submit(db, application({ premisesPhotos: {} })), /photo of your premises/);
  const res = submit(db, application({ contactName: '', designation: '', email: '', mobile: '', incorporationDate: '2026-05-01',
    premisesPhotos: { inside: doc('in'), outside: doc('out'), roof: doc('x') } }));
  const s = db.smes.find(x => x.id === res.smeId);
  assert.equal(s.contactName, sig.name); assert.equal(s.email, sig.email);
  assert.equal(s.monthsInBusiness, 6);
  assert.match(s.eddFlags.join(' | '), /6 months ago — under the 12-month/);
  assert.deepEqual(Object.keys(s.premisesPhotos), ['inside', 'outside']);
  assert.match(s.eddFlags.join(' | '), /2 of 2 directors were not verified/);
  /* the applicant never sees the flags */
  const mine = Engine.scopeState(db, who('COROMANDEL', 'ADMIN')).smes[0];
  assert.equal(mine.eddFlags, undefined);
});

test('staff logins: hashed at submission, created at approval, hashes never sent to a browser', () => {
  const db = Engine.freshState(SEED);
  /* the Administrator can switch staff logins off: any sent are ignored */
  run(db, who('AD2', 'ADMIN'), 'settings.update', { staffLogins: false });
  const off = run(db, null, 'onboarding.submit', { application: application({ domainId: 'NOSTAFF', pan: 'AACCN1234F' }), password: 'Welcome123',
    subLogins: [{ loginId: 'OPS', name: 'X', password: 'Welcome123' }] });
  assert.equal(db.smes.find(x => x.id === off.smeId).subLogins, undefined);
  run(db, who('AD2', 'ADMIN'), 'settings.update', { staffLogins: true });
  refuses(() => run(db, null, 'onboarding.submit', { application: application(), password: 'Welcome123', subLogins: [{ loginId: 'ADMIN', name: 'X', password: 'Welcome123' }] }), /listed twice/);
  refuses(() => run(db, null, 'onboarding.submit', { application: application(), password: 'Welcome123', subLogins: [{ loginId: 'OPS', name: 'X', password: 'short' }] }), /8 characters for OPS/);
  const res = run(db, null, 'onboarding.submit', { application: application(), password: 'Welcome123',
    subLogins: [{ loginId: 'ops', name: 'Kavya Rao', password: 'Bookings9' }, { loginId: 'ACCTS', name: 'Dev Shah', password: 'Ledger123' }] });
  const s = db.smes.find(x => x.id === res.smeId);
  assert.deepEqual(s.subLogins.map(u => [u.loginId, u.pw]), [['OPS', 'x$Bookings9'], ['ACCTS', 'x$Ledger123']]);
  assert.ok(!db.logins.some(l => l.domainId === 'COROMANDEL' && l.loginId === 'OPS'), 'not created before approval');
  const seen = Engine.scopeState(db, who('AD2', 'MAKER')).smes.find(x => x.id === s.id);
  assert.deepEqual(seen.subLogins, [{ loginId: 'OPS', name: 'Kavya Rao' }, { loginId: 'ACCTS', name: 'Dev Shah' }]);
  /* someone took ACCTS in the meantime: it is skipped, not overwritten */
  db.logins.push({ domainId: 'COROMANDEL', loginId: 'ACCTS', role: 'SME User', smeId: 'SME-1001', name: 'Someone else' });
  run(db, who('AD2', 'MAKER'), 'onboarding.review', { smeId: s.id, submit: true, config: { permission: 'Both', currencies: ['USD'], margins: { USD: 50 }, effectiveDate: '2026-11-25' } });
  run(db, who('AD2', 'COMPLIANCE'), 'onboarding.approve', { smeId: s.id });
  const ops = db.logins.find(l => l.domainId === 'COROMANDEL' && l.loginId === 'OPS');
  assert.equal(ops.role, 'SME User'); assert.equal(ops.smeId, s.id); assert.equal(ops.pw, 'x$Bookings9');
  assert.equal(db.logins.find(l => l.domainId === 'COROMANDEL' && l.loginId === 'ACCTS').name, 'Someone else');
  assert.ok(db.audit.some(x => x.record === s.id && /ACCTS already existed/.test(x.action)));
});

test('document reading is deterministic, reads only what a document carries, and its values pass the registry checks', () => {
  const f = { filename: 'coi-scan.pdf' };
  const coi = Engine.extractOnboard('coi', f, { constitution: 'Private Limited' });
  assert.deepEqual(coi, Engine.extractOnboard('coi', f, { constitution: 'Private Limited' }));
  assert.deepEqual(Object.keys(coi.fields).sort(), ['incorporationDate', 'legalName', 'regNumber']);
  assert.equal(Engine.registryCheck('cin', coi.fields.regNumber).ok, true);
  assert.equal(coi.fields.regNumber.slice(8, 12), coi.fields.incorporationDate.slice(0, 4), 'the CIN carries the year of incorporation');
  const pan = Engine.extractOnboard('pan', { filename: 'pan.pdf' }, { constitution: 'Partnership' }).fields.pan;
  assert.equal(Engine.registryCheck('pan', pan).ok, true); assert.equal(pan[3], 'F');
  assert.equal(Engine.extractOnboard('gst', { filename: 'g.pdf' }, { pan }).fields.gstin.slice(2, 12), pan);
  assert.equal(Engine.extractOnboard('board', { filename: 'b.pdf' }).fields.directors.length, 3);
  assert.deepEqual(Engine.extractOnboard('fin', { filename: 'f.pdf' }).fields, {});
  /* a value the applicant changed after the read is shown to the reviewer */
  const db = Engine.freshState(SEED);
  const res = submit(db, application({ extractions: { coi: { fields: { legalName: 'Coromandel Leathers Pvt Ltd', regNumber: 'U19100TN2015PTC100234' } } } }));
  const s = db.smes.find(x => x.id === res.smeId);
  assert.deepEqual(s.fieldDiffs.map(d => d.field), ['legalName']);
});
