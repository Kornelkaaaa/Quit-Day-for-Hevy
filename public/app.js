const $ = id => document.getElementById(id);
const PROBLEMS = {
  not_ready: 'Hevy sign-in isn’t switched on here yet. The sample below shows what you’ll get.',
  expired: 'That sign-in took too long. Tap Connect with Hevy to try again.',
  declined: 'You chose not to connect. Nothing was read.', hevy: 'Hevy didn’t finish the sign-in. Try again in a minute.',
};
const problem = t => { $('problem').textContent = t; $('problem').hidden = false; };
const days = n => `${n} day${n === 1 ? '' : 's'}`;

// The day to go back by, in plain words: today, tomorrow, Friday, or a date when it is more than six days away.
function goBy(r) {
  const deadline = Date.parse(r.last) + r.quitDay * 86_400_000, day = t => new Date(t).setHours(0, 0, 0, 0), left = Math.round((day(deadline) - day(Date.now())) / 86_400_000);
  if (left <= 0) return 'Go to the gym today.';
  if (left === 1) return 'Go to the gym by tomorrow.';
  return `Go to the gym by ${new Intl.DateTimeFormat('en-GB', left > 6 ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'long' }).format(deadline)}.`;
}
function runWords({ current, best, alive }, limit) {
  if (best < 2) return '';
  const record = `Your record is ${best} short breaks in a row.`;
  if (!alive) return `This break is longer than ${days(limit)}. Go today to start again. ${record}`;
  if (!current) return `Your last break was longer than ${days(limit)}. Keep this one short. ${record}`;
  const now = current === 1 ? `Your last break was ${days(limit)} or shorter.` : `Your last ${current} breaks were all ${days(limit)} or shorter.`;
  return `${now} ${current === best ? 'That’s your best run so far.' : `Your record is ${best} in a row.`}`;
}
function words(r) {
  const d = r.daysSinceLast, ago = d == null ? '' : `Your last workout was ${d ? `${days(d)} ago` : 'today'}. `;
  if (r.status === 'found') return [goBy(r), `${ago}When you skip more than ${days(r.quitDay)}, you often stay away for 10 or more.`,
    `${r.breaks - r.reached} of your ${r.breaks} breaks ended within ${days(r.quitDay)}. That’s normal rest. Of the ${r.reached} longer ones, ${r.longBreaks} lasted 10 days or more.`];
  if (r.status === 'steady') return ['You always come back.', `${ago}Only ${r.longBreaks} of your ${r.breaks} breaks lasted 10 days or more, so there’s nothing to warn you about.`];
  if (r.status === 'unclear') return ['Your breaks don’t follow a pattern.', `${ago}${r.longBreaks} of your ${r.breaks} breaks lasted 10 days or more, but we can’t see a day when they start to get long.`];
  return ['We need a few more workouts.', `We look at the breaks between your workouts. You have ${r.breaks} so far, and we need about 20.`];
}
// Draws a 1080 x 1920 picture for Stories, in the browser. It shows the day and the bars, never dates or workouts.
async function picture(r) {
  await Promise.all(['850 200px Archivo', '500 40px Archivo'].map(f => document.fonts.load(f)));
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  const g = c.getContext('2d'), ink = '#1B2340', found = r.status === 'found', left = 90, width = 900;
  g.fillStyle = '#EDF1F5'; g.fillRect(0, 0, 1080, 1920); g.fillStyle = ink;
  const text = (t, x, y, size, weight, stretch = 'normal') => { g.fontStretch = stretch;
    do g.font = `${weight} ${size}px Archivo`; while (g.measureText(t).width > width && (size -= 4) > 20);
    g.fillText(t, x, y);
  };
  if (found) {
    const n = String(r.quitDay); text('I can rest for', left, 330, 120, 850, 'semi-expanded'); text(n, left - 14, 700, 460, 850, 'semi-expanded');
    text(r.quitDay === 1 ? 'day.' : 'days.', left + g.measureText(n).width + 30, 700, 150, 850, 'semi-expanded'); text('After that, I quit the gym.', left, 850, 72, 850, 'semi-expanded');
  }
  else { text('I don’t', left, 440, 200, 850, 'semi-expanded'); text('quit.', left, 660, 200, 850, 'semi-expanded'); }
  const base = 1290, slot = width / r.bars.length, top = Math.max(1, ...r.bars.map(b => b.count));
  g.textAlign = 'center';
  r.bars.forEach((b, i) => {
    const h = b.count / top * 320, x = left + slot * i + slot / 2;
    g.fillStyle = found && b.day > r.quitDay ? '#E09A00' : '#2F4BDB';
    if (h) { g.beginPath(); g.roundRect(x - 29, base - h, 58, h, [8, 8, 0, 0]); g.fill(); }
    g.fillStyle = ink; text(b.day === r.bars.length ? `${b.day}+` : b.day, x, base + 52, 36, 500);
  });
  g.fillRect(left, base, width, 3); g.textAlign = 'left';
  text('Days between my workouts', left, base + 115, 40, 500);
  if (r.run?.best > 1) text(`My record: ${r.run.best} short breaks in a row`, left, base + 178, 40, 700);
  text('What’s your limit?', left, 1590, 92, 850, 'semi-expanded');
  text(location.host, left, 1660, 42, 600);
  return new Promise(done => c.toBlob(done, 'image/png'));
}
async function share(r) {
  const found = r.status === 'found';
  const text = found ? `I can rest for ${days(r.quitDay)}. After that, I quit the gym. What’s your limit?` : 'I don’t quit the gym. What’s your limit?';
  $('shared').textContent = '';
  try {
    const file = new File([await picture(r)], 'my-quit-day.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], text: `${text} ${location.origin}` });
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000); $('shared').textContent = 'Picture saved to your device';
  } catch (e) { if (e.name !== 'AbortError') $('shared').textContent = 'The picture couldn’t be made in this browser.'; }
}
const clock = (ms, tz) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', timeZone: tz }).format(ms);
const dayName = (key, tz) => {
  const keyAt = t => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
  if (key === keyAt(Date.now())) return 'today'; if (key === keyAt(Date.now() + 86_400_000)) return 'tomorrow';
  return `on ${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(Date.parse(`${key}T00:00:00Z`))}`;
};
const HOLIDAYS = ['12-24', '12-25', '12-26', '12-31', '01-01'];
const el = (tag, text, props = {}) => Object.assign(document.createElement(tag), { textContent: text }, props);
function hoursText(g, day) {
  if (g.closedForNow) return 'Google says this gym is closed for now.';
  if (!day) return 'Google has no opening hours for this gym.';
  if (!day.open.length) return 'Closed that day.';
  return day.allDay ? 'Open 24 hours' : `Open ${day.open.map(([a, b]) => `${clock(a, g.tz)} to ${clock(b, g.tz)}`).join(' and ')}`;
}
// Location stays on this device: distances are worked out here and never sent anywhere.
const NEAR_KM = 50;
let here = null, latest = null;
const remember = on => { try { on ? localStorage.setItem('near', '1') : localStorage.removeItem('near'); } catch { /* private window */ } };
const wantsNear = () => { try { return localStorage.getItem('near') === '1'; } catch { return false; } };
function km([a, b], [c, d]) {
  const r = Math.PI / 180, h = Math.sin((c - a) * r / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin((d - b) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
const distance = d => (d < 1 ? 'less than 1 km away' : `${Math.round(d).toLocaleString()} km away`);
function locate() {
  $('nearby').textContent = 'Finding you…';
  navigator.geolocation.getCurrentPosition(p => { here = [p.coords.latitude, p.coords.longitude]; remember(true); showVisit(latest); },
    () => { remember(false); $('nearby').textContent = 'We couldn’t get your location. Allow it in your browser, or type your city in the search bar below.'; }, { timeout: 10_000, maximumAge: 0 });
}
$('near').onclick = () => { if (here) { here = null; remember(false); showVisit(latest); } else locate(); };
$('tosearch').onclick = () => { $('query').value = ''; $('finder').scrollIntoView({ block: 'center' }); $('query').focus({ preventScroll: true }); };
async function send(path, data) {
  const res = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }), r = await res.json();
  if (!res.ok) throw new Error(r.error); return r;
}
// Suggests a sensible time: an hour from now, or early evening if the gym is open.
function planVisit(r, g, n) {
  const form = $('plan'), day = g?.days.find(d => d.key === n?.day);
  form.hidden = Boolean(r.sample) || !day; if (form.hidden) return;
  const at = ms => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: g.tz }).format(ms);
  const soon = Math.ceil((Date.now() + 1_800_000) / 1_800_000) * 1_800_000, fits = day.open.find(([a, b]) => soon >= a && soon + 3_600_000 <= b);
  const minutes = t => { const [h, m] = t.split(':'); return h * 60 + +m; };
  const evening = day.open.some(([a, b]) => 1080 >= minutes(at(a)) && 1140 <= minutes(at(a)) + (b - a) / 60_000);
  $('time').value = fits ? at(soon) : evening ? '18:00' : at(day.open[0][0]);
  $('planned').textContent = '';
  form.onsubmit = async e => {
    e.preventDefault(); $('planned').textContent = 'Checking the hours…';
    try { const v = await send('/api/visit', { id: g.id, day: n.day, time: $('time').value, remind: $('remind').value, quitDay: r.quitDay ?? null }); $('planned').textContent = ''; location.href = e.submitter?.value === 'google' ? v.google : v.ics; }
    catch (err) { $('planned').textContent = err.message; }
  };
}
function showVisit(r) {
  const v = r.visit; latest = r; $('visit').hidden = !v;
  if (r.gymProblem) problem(r.gymProblem);
  $('finder').hidden = Boolean(r.sample) || !r.gymsOn; $('plans').hidden = !v && $('finder').hidden;
  $('addlabel').textContent = !r.gymCount ? 'Find your gym' : r.gymCount < r.maxGyms ? 'Add another gym' : `You’ve saved ${r.maxGyms} gyms. Remove one to add another.`;
  if (!v) return;
  $('source').hidden = Boolean(r.sample);
  const list = v.gyms.map(x => ({ ...x, km: here && x.where ? km(here, x.where) : null }));
  let n = v.next, g = n && list[n.order], far = false;
  if (here) {
    list.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
    const near = list.filter(x => x.km != null && x.km <= NEAR_KM);
    g = near.find(x => x.next); n = g?.next; far = !near.length;
  }
  $('nonear').hidden = !far; $('why').hidden = far;
  $('near').hidden = Boolean(r.sample) || list.length < 2 || !navigator.geolocation;
  $('near').textContent = here ? 'Stop using my location' : 'Use the gym nearest me';
  $('nearby').textContent = here && g ? `Nearest open gym: ${g.name}. Your location stays on this phone.` : '';
  $('go').textContent = n ? `${g.name} is open ${dayName(n.day, n.tz)}.` : far ? 'No saved gym near you.' : 'We couldn’t find an open time this week.';
  $('why').textContent = !n ? (far ? '' : 'Check the hours with your gym, or add another one.')
    : `${hoursText(g, g.days.find(d => d.key === n.day))}. Pick a time that suits you.`;
  planVisit(r, g, n);
  $('gyms').replaceChildren(...list.map(x => {
    const li = document.createElement('li'), day = x.days.find(d => d.key === n?.day) || x.days[0];
    li.append(el('strong', x.name), el('span', [x.address.split(',')[0], x.km != null && distance(x.km)].filter(Boolean).join(', '), { className: 'place' }), hoursText(x, day));
    if (day?.special) li.append(' (special hours)');
    else if (!r.sample && day && HOLIDAYS.includes(day.key.slice(5))) li.append('. Google shows no holiday hours, so check before you go.');
    const links = el('div', '');
    if (x.site) links.append(el('a', 'Check on the gym’s site', { href: x.site, target: '_blank', rel: 'noopener' }));
    else if (x.maps) links.append(el('a', 'See it on Google Maps', { href: x.maps, target: '_blank', rel: 'noopener' }));
    if (!r.sample) links.append(el('button', 'Remove', { className: 'plain', ariaLabel: `Remove ${x.name}`, onclick: () => change('/api/gyms/remove', x.id) }));
    li.append(links); return li;
  }));
}
async function change(path, id) {
  try { await send(path, { id }); $('places').replaceChildren(); $('query').value = ''; $('found').textContent = ''; await load(); } catch (e) { $('found').textContent = e.message; }
}
$('finder').onsubmit = async e => {
  e.preventDefault(); $('found').textContent = 'Searching…'; $('places').replaceChildren();
  try {
    const { places } = await send('/api/gyms/search', { query: $('query').value });
    $('found').textContent = places.length ? 'Results from Google Maps. Tap yours to add it.' : 'No gym found. Check the spelling, or type just your city.';
    $('places').replaceChildren(...places.map(p => { const li = document.createElement('li'), b = el('button', '', { type: 'button', onclick: () => change('/api/gyms/add', p.id) }); b.append(el('strong', p.name), p.address); li.append(b); return li; }));
  } catch (err) { $('found').textContent = err.message; }
};
const date = iso => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long' }).format(Date.parse(iso));
const amount = e => {
  const each = e.reps ? `${e.reps} reps` : e.metres ? `${e.metres} m` : e.seconds < 90 ? `${e.seconds} seconds` : `${Math.round(e.seconds / 60)} minutes`;
  const w = e.weight; return `${e.count} × ${each}${w ? ` at ${w.value} ${w.unit}${w.value < w.was ? `, instead of ${w.was} ${w.unit}` : ''}` : ''}`;
};
// Offered only to people who have been away longer than their limit, or a week when we don't know it.
function showEasier(r) {
  const away = !r.sample && r.daysSinceLast != null && r.daysSinceLast >= (r.quitDay ? r.quitDay + 1 : 7), status = t => { $('easystatus').textContent = t; };
  $('easier').hidden = !away; $('makeeasy').hidden = false; $('whyaway').hidden = $('easyplan').hidden = true; status('');
  $('makeeasy').onclick = () => { $('makeeasy').hidden = true; $('whyaway').hidden = false; $('whyaway').querySelector('button').focus(); };
  for (const b of document.querySelectorAll('[data-why]')) b.onclick = async () => {
    status('Looking at your last workout…'); $('easyplan').hidden = true;
    for (const x of document.querySelectorAll('[data-why]')) x.setAttribute('aria-pressed', x === b);
    try {
      const plan = await send('/api/easier', { why: b.dataset.why }); status('');
      $('easynote').textContent = `${plan.why === 'sick' ? 'Only go if you feel well again. If you’re not sure, ask a doctor first. ' : ''}This is your workout from ${date(plan.date)}, with fewer sets and lighter weights.`;
      $('easylist').replaceChildren(...plan.exercises.map(e => { const li = document.createElement('li'); li.append(el('strong', e.title), amount(e)); return li; }));
      $('easyplan').hidden = false; $('addeasy').disabled = false;
      $('copyeasy').onclick = async () => {
        const list = `Easy first day back\n${plan.exercises.map(e => `${e.title}: ${amount(e).split(', instead')[0]}`).join('\n')}`;
        try { await navigator.clipboard.writeText(list); status('Copied. Paste it into your notes.'); } catch { status('Your browser blocked copying. Take a screenshot of the list instead.'); }
      };
      $('addeasy').onclick = async () => {
        $('addeasy').disabled = true; status('Adding it to Hevy…');
        try { const { saved } = await send('/api/easier/save', { why: plan.why }); $('whyaway').hidden = $('easyplan').hidden = true; status(`Done. Open Hevy and start the routine called “${saved}”.`); }
        catch (e) { $('addeasy').disabled = false; status(e.message); }
      };
    } catch (e) { status(e.message); }
  };
}
function show(r) {
  // Before someone connects, the sample sits in a closed tab. Their own result is always in the open.
  $('example').hidden = !r.sample;
  if (r.sample) $('example').append($('result')); else $('example').after($('result'));
  const [headline, proof, risk = ''] = words(r), found = r.status === 'found';
  $('tag').textContent = r.sample ? 'This is an invented athlete.' : ''; $('tag').hidden = !r.sample;
  $('headline').textContent = headline; $('proof').textContent = proof; $('risk').textContent = risk; $('risk').hidden = !risk;
  $('run').textContent = r.run ? runWords(r.run, r.quitDay) : ''; $('run').hidden = !$('run').textContent;
  const top = Math.max(1, ...r.bars.map(b => b.count));
  $('bars').replaceChildren(...r.bars.map(({ day, count }) => {
    const li = document.createElement('li'), bar = document.createElement('i'), label = document.createElement('b'), last = day === r.bars.length;
    if (found && day > r.quitDay) li.className = day === r.quitDay + 1 ? 'gone edge' : 'gone';
    bar.style.setProperty('--h', `${count / top * 10}rem`); label.textContent = last ? `${day}+` : day;
    li.setAttribute('aria-label', `${last ? `${day} or more days` : days(day)}: ${count} breaks`);
    li.append(count || '', bar, label); return li;
  }));
  $('key').textContent = found ? `Blue: you came back within ${days(r.quitDay)}. Yellow: you stayed away longer.` : '';
  $('reasonslabel').textContent = found ? `Why ${days(r.quitDay)}?` : 'How do you know?';
  $('share').onclick = () => share(r);
  $('share').hidden = Boolean(r.sample) || !['found', 'steady'].includes(r.status); showVisit(r); showEasier(r); $('result').hidden = false;
}
$('delete').onclick = async () => {
  const r = await fetch('/api/delete', { method: 'POST' }).catch(() => null);
  if (r?.ok) location.href = '/'; else problem('Your data wasn’t deleted. Try again.');
};
const p = new URLSearchParams(location.search).get('problem');
if (PROBLEMS[p]) { problem(PROBLEMS[p]); history.replaceState(null, '', '/'); }
async function load() {
  try {
    const res = await fetch('/api/result'), r = await res.json();
    if (!res.ok) throw new Error(r.error);
    if (r.connected) { $('intro').hidden = true; $('delete').hidden = false; show(r); } else show(await (await fetch('/api/demo')).json());
  } catch (e) { problem(e.message || 'We couldn’t load your result. Refresh the page.'); }
}
await load();
if (wantsNear() && latest?.visit && !latest.sample && navigator.geolocation) locate();
