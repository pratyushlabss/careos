const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const DATES = ['Dec 2024', 'Dec 2025', 'Jun 2026', 'Dec 2026'];
const P = { home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', add: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4', ask: 'M4 5h16v11H11l-5 4v-4H4z', share: 'M8 12h8M13 8l4 4-4 4M4 4h16v16H4z', ok: 'M5 12l5 5 9-10', warn: 'M12 4l9 16H3zM12 10v4M12 17v.5', stop: 'M8 3h8l5 5v8l-5 5H8l-5-5V8zM12 8v5M12 16v.5', file: 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5' };
const icon = k => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[k]}"/></svg>`;
const T = {
  hba1c: { name: 'HbA1c', unit: '%', values: [5.5, 5.6, 5.9, 6.2], hi: 5.6, edge: 6.4, min: 4.6, max: 6.8, cap: 'purple', group: 'Diabetes', step: .3, about: 'Your average blood sugar over about the last three months.' },
  ldl: { name: 'LDL cholesterol', unit: ' mg/dL', values: [142, 131, 127, 118], hi: 129, edge: 159, min: 90, max: 175, cap: 'gold', group: 'Heart', step: 15, about: 'The kind of cholesterol that can build up in artery walls.' },
  hb: { name: 'Haemoglobin', unit: ' g/dL', values: [12.6, 12.4, 12.1, 11.4], lo: 12, hi: 15, min: 10, max: 16, cap: 'purple', group: 'Blood count', step: .8, about: 'The protein in red blood cells that carries oxygen.' },
  glu: { name: 'Fasting glucose', unit: ' mg/dL', values: [92, 94, 95, 96], hi: 99, lo: 70, edge: 125, min: 60, max: 140, cap: 'grey', group: 'Diabetes', step: 10, about: 'Your blood sugar after not eating overnight.' },
};
const VITD = { name: 'Vitamin D', unit: ' ng/mL', values: [24], lo: 30, hi: 100, min: 0, max: 110, cap: 'gold', group: 'Bone', step: 6, about: 'Helps your body take in calcium.' };
const show = (t, v) => `${v}${t.unit}`;
const last = t => t.values.at(-1);
const status = (t, v) => t.lo != null && v < t.lo ? 'out' : v <= t.hi ? 'in' : t.edge && v <= t.edge ? 'bo' : 'out';
const WORD = { in: 'In range', bo: 'Borderline', out: 'Out of range' };
const chip = s => `<span class="chip ${s}">${icon({ in: 'ok', bo: 'warn', out: 'stop' }[s])}${WORD[s]}</span>`;
const range = t => t.lo != null ? `${t.lo} to ${t.hi}${t.unit}` : `up to ${t.hi}${t.unit}`;
const change = t => { const a = t.values; if (a.length < 2) return 'First result'; const d = +(a.at(-1) - a.at(-2)).toFixed(1); return d ? `${d > 0 ? 'Up' : 'Down'} ${Math.abs(d)} since June` : 'No change since June'; };
const moved = t => { const d = last(t) - t.values[0]; return Math.abs(d) + 1e-9 < t.step ? 'stayed about the same' : d > 0 ? 'risen' : 'fallen'; };
const COL = { in: 'var(--good)', bo: 'var(--warn)', out: 'var(--bad)' };
const bar = t => { const x = v => Math.max(0, Math.min(100, (v - t.min) / (t.max - t.min) * 100)), a = x(t.lo ?? t.min), b = x(t.hi), v = last(t); return `<span class="bar" role="img" aria-label="${t.name} ${show(t, v)}, ${WORD[status(t, v)].toLowerCase()}, normal ${range(t)}"><i style="left:${a}%;width:${b - a}%;background:var(--goodz)"></i>${t.edge ? `<i style="left:${b}%;width:${x(t.edge) - b}%;background:var(--warnz)"></i>` : ''}<u style="left:${Math.max(3, Math.min(97, x(v)))}%;background:${COL[status(t, v)]}"></u></span>`; };

/* state */
const S = Object.assign({ screen: 'home', test: 'hba1c', added: false, unit: '', val: '24', chat: [], days: 7, consent: false, link: false }, window.claude?.hot?.data ?? {});
window.claude?.hot?.snapshot?.(() => S);
const tests = () => S.added ? { ...T, vitd: { ...VITD, values: [+S.val] } } : T;

/* story */
let scene;
function story() {
  const key = T[S.test] ? S.test : 'hba1c', t = T[key], low = key === 'hb', lim = low ? t.lo : t.hi, v = last(t), st = status(t, v);
  $('#pick').innerHTML = Object.entries(T).map(([k, x]) => `<button type="button" data-t="${k}" aria-pressed="${k === key}">${x.name}</button>`).join('');
  $('#s2').textContent = low ? `Each tube is one report. For ${t.name}, blood below the shelf means the result is too low. The lab’s range starts at ${lim}${t.unit}.` : `Each tube is one report. For ${t.name}, blood above the shelf means the result is over the normal limit of ${lim}${t.unit}.`;
  const first = t.values.findIndex(x => status(t, x) !== 'in');
  const H = { hba1c: 'HbA1c passed the limit in June', ldl: 'LDL is back under the limit', hb: 'Haemoglobin dropped below the limit', glu: 'Fasting glucose is steady' };
  $('#s3h').textContent = H[key]; $('#s3p').textContent = `It went from ${show(t, t.values[0])} to ${show(t, v)} in two years and is now ${WORD[st].toLowerCase()}. ${st === 'in' ? 'One report alone would not show you that.' : 'One report alone would not show you that. This is not a diagnosis, so talk to your doctor.'}`;
  $('#say').textContent = `${t.name}: ${t.values.map((x, i) => `${DATES[i]}, ${show(t, x)}`).join('; ')}. Normal ${range(t)}.`;
  scene?.set({ values: t.values, show: x => key === 'hba1c' ? x + '%' : String(x), limit: lim, min: t.min, max: t.max, cap: t.cap, limitText: low ? `Normal from ${lim}` : `Normal up to ${lim}${key === 'hba1c' ? '%' : ''}`, status: x => status(t, x) });
}
const steps = [...document.querySelectorAll('.step')];
function onScroll() { const r = $('#story').getBoundingClientRect(), p = Math.max(0, Math.min(1, -r.top / (r.height - innerHeight))), n = p < .28 ? 0 : p < .66 ? 1 : 2; steps.forEach((s, i) => { s.classList.toggle('on', i === n); s.inert = i !== n; }); scene?.view(p < .15 ? 0 : p < .4 ? (p - .15) / .25 : p < .6 ? 1 : p < .85 ? 1 + (p - .6) / .25 : 2); }
$('#pick').addEventListener('click', e => { const k = e.target.dataset.t; if (k) { S.test = k; story(); render(); $(`#pick [data-t=${k}]`).focus({ preventScroll: true }); } });
$('#stage').addEventListener('keydown', e => { if (e.target.id === 'stage' && /^Arrow(Left|Right)$/.test(e.key)) { e.preventDefault(); scene?.turn(e.key === 'ArrowLeft' ? -.3 : .3); } });
addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll);

/* demo */
const NAV = [['home', 'Home', 'home'], ['add', 'Add report', 'add'], ['ask', 'Ask', 'ask'], ['share', 'Share', 'share']];
const V = {
  home() {
    const all = tests(), t = all[S.test] || T.hba1c, need = Object.values(all).filter(x => status(x, last(x)) === 'out').map(x => x.name);
    const order = Object.entries(all).sort((a, b) => 'out bo in'.indexOf(status(a[1], last(a[1]))) - 'out bo in'.indexOf(status(b[1], last(b[1]))));
    const low = need.map(n => n === 'Vitamin D' ? 'vitamin D' : n.toLowerCase());
    return `<h3>Asha’s results</h3><div class="note">${icon('stop')}<div><b>${low.join(' and ').replace(/^./, c => c.toUpperCase())} ${low.length > 1 ? 'are' : 'is'} low</b><p class="small">HbA1c is also rising. Contact your doctor about ${low.length > 1 ? 'all three' : 'both'}.</p></div></div>
    <div class="cols"><div>${order.map(([k, x]) => `<button type="button" class="res" data-test="${k}" aria-pressed="${x.name === t.name}"><span class="tube" style="--c:${{ purple: '#5b3a8c', gold: '#d99a1c', grey: '#8a8798' }[x.cap]}"></span><b>${x.name}</b><strong>${show(x, last(x))}</strong>${bar(x)}<span class="st">${chip(status(x, last(x)))}${change(x)}</span></button>`).join('')}</div>
    <div style="display:grid;gap:16px;align-content:start"><h3>${t.values.length < 3 ? `${t.name} needs three results to show a trend` : `${t.name} has ${moved(t)} over two years`}</h3><svg id="chart" role="img" aria-label="${t.name}: ${t.values.map((v, i) => `${DATES[i + 4 - t.values.length]} ${show(t, v)}`).join(', ')}. Normal ${range(t)}."></svg><p>${t.about}</p><p class="small muted">Normal: ${range(t)}. MyCareOS explains results. It does not diagnose.</p></div></div>`;
  },
  add() {
    if (S.added) return `<h3>Report saved</h3><div class="note g">${icon('ok')}<div><b>Vitamin D added: ${esc(S.val)} ng/mL</b><p class="small">Normal is 30 to 100 ng/mL, so this is ${status({ ...VITD }, +S.val) === 'in' ? 'in range' : 'out of range'}.</p></div></div><div class="row"><button class="btn" data-go="home">See all results</button><button class="btn line" data-undo>Undo</button></div>`;
    const n = parseFloat(S.val), ok = S.unit === 'ng/mL' && n > 0 && n < 200;
    return `<h3>Check your report</h3><p>City Lab, 15 December 2026. We read 4 tests, and 1 needs your help.</p><div class="cols"><div class="note w" style="display:grid;gap:16px"><h3>Vitamin D has no unit</h3><div class="pair"><label class="field">Value<input id="val" inputmode="decimal" value="${esc(S.val)}"></label><label class="field">Unit<select id="unit" class="${S.unit === 'ng/mL' ? '' : 'fix'}"><option value="">Choose a unit</option>${['ng/mL', 'mg/dL'].map(u => `<option ${S.unit === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div><p class="small" id="help">${S.unit === 'mg/dL' ? 'Vitamin D is not measured in mg/dL. Look beside the value again.' : ok ? 'Ready to save.' : !(n > 0 && n < 200) ? 'Enter the number printed on the report.' : 'It is printed beside the value, often ng/mL.'}</p></div>
    <div><h3>Ready to save</h3>${[['HbA1c', 'Glyco Hb (HbA1c)', '6.2%'], ['LDL cholesterol', 'LDL Chol, Direct', '118 mg/dL'], ['Haemoglobin', 'Hb', '11.4 g/dL']].map(r => `<div class="item"><div><b>${r[0]}</b><p class="small muted">Printed as “${r[1]}”</p></div><b>${r[2]}</b></div>`).join('')}</div></div><div class="row"><button class="btn" id="save" ${ok ? '' : 'disabled'} aria-describedby="help">Confirm results</button></div>`;
  },
  ask: () => `<h3>Ask about your results</h3>${S.chat.map(c => `<p class="q">${esc(c.q)}</p><div class="a">${c.a.map(p => `<p>${esc(p)}</p>`).join('')}${c.src ? `<p class="small muted">From these reports</p><div class="row">${c.src.map(x => `<span class="src">${icon('file')}${x}</span>`).join('')}</div>` : ''}</div>`).join('')}<div class="row">${['How has my HbA1c changed?', 'Which results are out of range?', 'What does haemoglobin do?', 'Should I stop my iron tablets?'].filter(q => !S.chat.some(c => c.q === q)).map(q => `<button type="button" class="sugg" data-ask="${q}">${q}</button>`).join('')}</div><form id="askf" style="display:flex;gap:12px;align-items:end;flex-wrap:wrap"><label class="field" style="flex:1 1 220px">Your question<input id="question" maxlength="200" autocomplete="off"></label><button class="btn">Ask</button></form><p class="small muted">The demo answers from Asha’s results with set rules. The full app adds an AI model.</p>`,
  share() { const list = Object.values(tests()).sort((a, b) => 'out bo in'.indexOf(status(a, last(a))) - 'out bo in'.indexOf(status(b, last(b)))); return `<h3>Share with a doctor</h3><div class="cols"><div style="display:grid;gap:20px;align-content:start"><p>Your doctor gets a one-page summary to read. They cannot change anything.</p><label class="field">Link works for<select id="days">${[1, 7, 14, 30].map(d => `<option value="${d}" ${d == S.days ? 'selected' : ''}>${d} day${d > 1 ? 's' : ''}</option>`).join('')}</select></label><label class="tick"><input type="checkbox" id="consent" ${S.consent ? 'checked' : ''}><span>I agree to share this summary with anyone who has the link.</span></label>${S.link ? `<div class="note g">${icon('ok')}<div><b>Link is on for ${S.days} day${S.days > 1 ? 's' : ''}</b><p class="small">In this demo no real link is made.</p></div></div><div class="row"><button class="btn line" id="off">Turn off</button></div>` : `<div class="row"><button class="btn" id="mk" ${S.consent ? '' : 'disabled'}>Create link</button></div>${S.consent ? '' : '<p class="small muted">Tick the box to create a link.</p>'}`}</div><div class="doc"><header><b>Asha Raman, female, 52</b><p class="small" style="color:var(--lav)">What your doctor sees</p></header><div>${list.map(t => `<div class="item"><span>${t.name}</span><b style="margin-left:auto">${show(t, last(t))}</b>${chip(status(t, last(t)))}</div>`).join('')}<p class="small muted" style="padding-top:12px">Read from lab reports and confirmed by the patient.</p></div></div></div>`; },
};
function answer(q) {
  const s = q.toLowerCase(), all = tests(), two = ['City Lab, 15 Dec 2026', 'City Lab, 14 Jun 2026'];
  if (/chest pain|breath|stroke|overdose|unconscious|faint/.test(s)) return { a: ['This could be an emergency. Call 112 in India or 000 in Australia now.', 'Do not wait for an answer here.'] };
  if (/suicid|kill myself|want to die|end my life|self.?harm/.test(s)) return { a: ['I’m really glad you said this. If you might act on it, call 112 in India or 000 in Australia now.', 'You can also talk to someone at Tele-MANAS on 14416 (India) or Lifeline on 13 11 14 (Australia).'] };
  if (/(stop|start|change|increase|reduce|skip|take).*(tablet|medicine|dose|iron|insulin|pill|drug|vitamin)/.test(s)) return { a: ['MyCareOS can’t advise on starting, stopping or changing a medicine. Ask your doctor or pharmacist first.'] };
  if (/out of range|abnormal|wrong|bad|attention/.test(s)) { const o = Object.values(all).filter(t => status(t, last(t)) !== 'in'); return { a: [...o.map(t => `${t.name} is ${show(t, last(t))}, ${WORD[status(t, last(t))].toLowerCase()}. Normal is ${range(t)}.`), 'This is not a diagnosis. Talk to your doctor about these.'], src: two.slice(0, 1) }; }
  const k = [['hba1c', /a1c|sugar average|diabet/], ['ldl', /ldl|cholesterol/], ['hb', /h(a)?emoglobin|\bhb\b|iron|an(a)?emi/], ['glu', /glucose|sugar/], ['vitd', /vitamin d/]].find(([k, r]) => r.test(s) && all[k]);
  if (!k) return { a: ['I can only answer from Asha’s results: ' + Object.values(all).map(t => t.name).join(', ') + '. Try asking about one of those.'] };
  const t = all[k[0]], st = status(t, last(t)); return { a: [t.about, t.values.length > 1 ? `It went from ${show(t, t.values.at(-2))} in June to ${show(t, last(t))} in December and is ${WORD[st].toLowerCase()}. Normal is ${range(t)}.` : `Your first result is ${show(t, last(t))}, ${WORD[st].toLowerCase()}. Normal is ${range(t)}.`, ...(st === 'in' ? [] : ['This is not a diagnosis. Talk to your doctor about it.'])], src: t.values.length > 1 ? two : two.slice(0, 1) };
}
function chart() {
  const el = $('#chart'); if (!el) return; const t = tests()[S.test] || T.hba1c, W = el.clientWidth, H = el.clientHeight, a = t.values, L = 6, R = W - 14, B = H - 30, y = v => B - (v - t.min) / (t.max - t.min) * (B - 16), x = i => a.length < 2 ? W / 2 : L + 26 + i * (R - L - 52) / (a.length - 1), top = y(Math.min(t.hi, t.max)), bot = y(Math.max(t.lo ?? t.min, t.min));
  el.innerHTML = `<rect x="${L}" y="${top}" width="${R - L}" height="${bot - top}" fill="var(--goodt)"/><text x="${L + 8}" y="${bot - 9}" style="fill:var(--good)">Normal range</text><line x1="${L}" x2="${R}" y1="${B}" y2="${B}" stroke="var(--line)"/>${a.length > 1 ? `<polyline points="${a.map((v, i) => x(i) + ',' + y(v)).join(' ')}" fill="none" stroke="var(--pri)" stroke-width="3" stroke-linejoin="round"/>` : ''}${a.map((v, i) => `<circle cx="${x(i)}" cy="${y(v)}" r="7" fill="${COL[status(t, v)]}" stroke="#fff" stroke-width="2.5"/><text class="v" x="${x(i)}" y="${y(v) - 15}" text-anchor="middle">${v}</text><text x="${x(i)}" y="${H - 8}" text-anchor="middle">${DATES[i + 4 - a.length]}</text>`).join('')}`;
}
let ro; function render() { $('#nav').innerHTML = NAV.map(([k, l, i]) => `<button type="button" data-go="${k}" ${k === S.screen ? 'aria-current="page"' : ''}>${icon(i)}<span>${l}</span></button>`).join(''); $('#view').innerHTML = V[S.screen](); ro?.disconnect(); const c = $('#chart'); if (c) { ro = new ResizeObserver(chart); ro.observe(c); } }
const again = sel => { render(); $(sel)?.focus({ preventScroll: true }); };
$('.app').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.go) { S.screen = d.go; again(`#nav [data-go=${d.go}]`); } else if (d.test) { S.test = d.test; if (T[d.test]) story(); again(`[data-test=${d.test}]`); } else if (d.ask) { S.chat.push({ q: d.ask, ...answer(d.ask) }); again('#question'); } else if ('undo' in d) { S.added = false; if (S.test === 'vitd') S.test = 'hba1c'; again('#save'); } else if (b.id === 'save') { S.added = true; S.test = 'vitd'; again('[data-go=home].btn'); } else if (b.id === 'mk') { S.link = true; again('#off'); } else if (b.id === 'off') { S.link = false; again('#mk'); } });
$('.app').addEventListener('change', e => { const i = e.target.id; if (i === 'unit') { S.unit = e.target.value; again('#unit'); } if (i === 'days') { S.days = +e.target.value; again('#days'); } if (i === 'consent') { S.consent = e.target.checked; if (!S.consent) S.link = false; again('#consent'); } if (i === 'val') { S.val = e.target.value.replace(/[^\d.]/g, ''); render(); } });
$('.app').addEventListener('submit', e => { e.preventDefault(); const q = $('#question').value.trim(); if (q) { S.chat.push({ q, ...answer(q) }); again('#question'); } });

render(); story(); onScroll();
try {
  const { createTubes } = await import('./tubes.js');
  scene = createTubes($('#stage'), { dates: DATES, reduced: matchMedia('(prefers-reduced-motion: reduce)').matches }); story(); onScroll();
} catch (err) { console.warn('3D view unavailable', err); const d = document.createElement('div'); d.className = 'nogl'; d.innerHTML = T.hba1c.values.map((v, i) => `<div style="text-align:center"><b>${v}%</b><div style="width:44px;height:${(v - 4.6) * 130}px;background:var(--bad);border-radius:0 0 22px 22px;border-top:16px solid var(--pri)"></div>${DATES[i]}</div>`).join(''); $('#stage').append(d); }
