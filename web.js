'use strict';
/* د Android د پُل ویب بدیل */
(() => {
  const open = () => new Promise((ok, no) => {
    const r = indexedDB.open('asqa', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
  });
  const run = async (mode, fn) => {
    const d = await open();
    try {
      return await new Promise((ok, no) => {
        const t = d.transaction('kv', mode), q = fn(t.objectStore('kv'));
        t.oncomplete = () => ok(q.result); t.onabort = t.onerror = () => no(t.error);
      });
    } finally { d.close(); }
  };
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  window.Android = {
    load: async () => (await run('readonly', s => s.get('db'))) || '',
    save: async json => { try { await run('readwrite', s => s.put(json, 'db')); return true; } catch (e) { return false; } },
    randomHex: n => hex(crypto.getRandomValues(new Uint8Array(n))),
    pbkdf2: async (pw, salt) => {
      const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
      const bytes = new Uint8Array(salt.match(/../g).map(x => parseInt(x, 16)));
      return hex(await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt: bytes, iterations: 310000}, key, 256));
    },
    exportFile: (name, content) => {
      const file = new File([content], name, {type: 'application/json'});
      const download = () => {
        const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
      };
      if (navigator.canShare && navigator.canShare({files: [file]}))
        navigator.share({files: [file]}).catch(e => { if (e.name !== 'AbortError') download(); });
      else download();
    },
    importFile: () => {
      const i = document.createElement('input'); i.type = 'file'; i.style.display = 'none';
      i.onchange = async () => { const f = i.files[0]; i.remove(); if (f) window.onImport(await f.text()); };
      document.body.appendChild(i); i.click();
    },
    importPC: () => {
      const i = document.createElement('input'); i.type = 'file'; i.style.display = 'none';
      i.onchange = async () => {
        const f = i.files[0]; i.remove(); if (!f) return;
        let rows, file;
        try {
          const SQL = await initSqlJs({locateFile: n => n});
          file = new SQL.Database(new Uint8Array(await f.arrayBuffer()));
          const all = q => { const out = [], s = file.prepare(q); while (s.step()) out.push(s.getAsObject()); s.free(); return out; };
          const samples = all('SELECT record_id, sample_type, sample_name, sample_code FROM samples ORDER BY id');
          rows = all('SELECT id, asqa_code, record_date, result_information FROM records ORDER BY id').map(r => ({
            code: String(r.asqa_code), date: r.record_date || '', info: r.result_information || '',
            samples: samples.filter(s => s.record_id === r.id).map(s => ({name: s.sample_name || '', code: s.sample_code || '',
              result: s.sample_type === 'Negative' ? 'Negative' : 'Positive'}))
          }));
        } catch (e) { toast('دا د کمپیوټر پروګرام سم Backup (.db) نه دی.'); return; }
        finally { if (file) file.close(); }
        window.onPC(rows);
      };
      document.body.appendChild(i); i.click();
    },
    print: html => { document.getElementById('printarea').innerHTML = html.replace(/^<!DOCTYPE html><meta charset="utf-8">/, ''); window.print(); }
  };
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
})();
