'use strict';
// Navigation targets and drafts are deliberately outside the stored profile.
function createEducationProfile(host) {
  const key = 'excraft.education-profile.v1';
  const valid = value => typeof value === 'string' && /^(?:[5-9]|1[012])$/.test(value);
  let current = '12';
  const listeners = new Set();
  function store(grade) {
    try { host.localStorage.setItem(key, JSON.stringify({schema_version:1, grade})); }
    catch { /* Private browsing keeps the current tab usable. */ }
  }
  function read() {
    let raw;
    try {
      raw = host.localStorage.getItem(key);
      if (raw === null) {
        const old = JSON.parse(host.localStorage.getItem('projection-context-v1'));
        const grade = valid(old?.grade) ? old.grade : '12';
        store(grade);
        return grade;
      }
    } catch { return current; }
    try {
      const data = JSON.parse(raw);
      if (data?.schema_version === 1 && valid(data.grade)) return data.grade;
    } catch {}
    return '12';
  }
  function apply(grade) {
    if (current !== grade) {
      current = grade;
      for (const listener of listeners) listener(current);
    }
    return current;
  }
  function write(value) {
    const grade = valid(value) ? value : '12';
    store(grade);
    return apply(grade);
  }
  const refresh = () => apply(read());
  refresh();
  host.addEventListener('storage', e => { if (!e.key || e.key === key) refresh(); });
  for (const name of ['pageshow','focus']) host.addEventListener(name, refresh);
  return {key, valid, write, refresh, get grade(){return current;},
    subscribe(fn){listeners.add(fn);return () => listeners.delete(fn);}};
}
if (typeof window !== 'undefined') window.educationProfile = createEducationProfile(window);
