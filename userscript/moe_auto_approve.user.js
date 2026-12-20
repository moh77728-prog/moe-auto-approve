// ==UserScript==
// @name         اعتماد النتيجة تلقائياً لكل المواد + تقرير غير المعتمد
// @namespace    moe-auto-approve
// @author       برمجة وتطوير — محمد سالم البوسعيدي — أخصائي أنظمة مدرسية
// @version      4.5
// @description  الضغط على "اعتمد النتيجة" لكل المواد في صفحة الاعتماد الداخلي للمدرسة، والضغط "نعم" على رسالة عدم اكتمال الدرجات، ثم تقرير بالمواد التي لم تعتمد
// @match        *://moe.gov.om/*SchoolInternalApproval.aspx*
// @match        *://*.moe.gov.om/*SchoolInternalApproval.aspx*
// @match        https://re.moe.gov.om/ReportEngine/ViewReportPage.aspx*
// @match        http://re.moe.gov.om/ReportEngine/ViewReportPage.aspx*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // ===== نافذة التقرير (re.moe.gov.om): نقرأ كل الصفحات ونرسل الأسماء للصفحة الأم =====
  if (location.host === 're.moe.gov.om') {
    if (!/isNoMarksReport=1/.test(location.search)) return;
    if (window !== window.top) return;
    // اعتماد يدوي من المستخدم: لا نقرأ ولا نغلق شيئاً
    if (!/(?:^|;\s*)moeAutoRun=1/.test(document.cookie)) return;
    const sleep2 = (ms) => new Promise((r) => setTimeout(r, ms));
    const docs = () => { const o = [document]; document.querySelectorAll('iframe').forEach((f) => { try { if (f.contentDocument) o.push(f.contentDocument); } catch (e) { /* ignore */ } }); return o; };
    const clean = (t) => t.replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/\s+/g, ' ').trim();
    // الصفوف مرسومة بمواضع مطلقة: نقرن رقم الشعبة بالاسم الذي في نفس الارتفاع
    const readRows = () => {
      const out = [];
      docs().forEach((d) => {
        const L = [...d.querySelectorAll('*')].filter((e) => !e.children.length && e.innerText && e.innerText.trim()).map((e) => {
          const r = e.getBoundingClientRect(); return { t: clean(e.innerText), x: r.left, y: r.top };
        });
        const nums = L.filter((i) => /^\d{1,2}$/.test(i.t) && i.x < 300);
        const names = L.filter((i) => /[\u0600-\u06ff]/.test(i.t) && i.t.split(' ').length >= 3);
        nums.forEach((n) => { const nm = names.find((x) => Math.abs(x.y - n.y) < 6 && x.x > n.x); if (nm) out.push([n.t, nm.t]); });
      });
      return out;
    };
    const pageNo = () => { const r = readRows(); return r.length ? r[0][1] + '#' + r.length : ''; };
    // زر الصفحة التالية: بالعنوان أو النص، وإلا بخانة رقم الصفحة
    const nextBtn = () => [...document.querySelectorAll('img[id$="nextPg"],img,a,button,div,span,input')].find((e) => /next|التالي|التالية/i.test((e.title || e.alt || e.getAttribute('aria-label') || '')));
    const goNext = async (cur) => {
      // "2 of 2" بلا علامة + معناها آخر صفحة: لا ننتظر
      const sel = document.querySelector('input[id$="selectPg"]'); const pm = sel && String(sel.value).match(/^\s*(\d+)\s+of\s+(\d+)(\+?)\s*$/);
      if (pm && pm[1] === pm[2] && !pm[3]) return false;
      const b = nextBtn();
      if (b) b.click();
      else {
        const inp = [...document.querySelectorAll('input[type=text]')].find((i) => /of|من|\d+/.test((i.value || '')) && !/Find/i.test(i.value));
        if (!inp) return false;
        inp.focus(); inp.value = String(Number(cur) + 1);
        ['keydown', 'keypress', 'keyup'].forEach((t) => inp.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', keyCode: 13, which: 13, bubbles: true })));
      }
      for (let i = 0; i < 80; i++) { await sleep2(150); if (pageNo() !== cur) return true; }
      return false;
    };
    (async () => {
      for (let i = 0; i < 40 && !readRows().length; i++) await sleep2(150);
      const seen = new Set(); const rows = []; let pages = 0;
      for (let i = 0; i < 60; i++) {
        const cur = pageNo();
        const r = readRows(); let added = 0;
        r.forEach((x) => { const k = cur + '|' + x[0] + '|' + x[1]; if (!seen.has(k)) { seen.add(k); rows.push(x); added++; } });
        pages++;
        if (!(await goNext(cur))) break;
        if (!added && i > 0) break;
      }
      const sample = [(document.body.innerText || '').slice(0, 300)];
      // اسم المادة من رأس التقرير: النص الذي في نفس ارتفاع كلمة "المادة"
      let subject = '';
      docs().forEach((d) => {
        const L = [...d.querySelectorAll('*')].filter((e) => !e.children.length && e.innerText && e.innerText.trim()).map((e) => { const r = e.getBoundingClientRect(); return { t: clean(e.innerText), x: r.left, y: r.top }; });
        const lab = L.find((i) => /^المـ+ادة\s*:?$/.test(i.t));
        if (lab) { const v = L.find((i) => Math.abs(i.y - lab.y) < 8 && i !== lab && !/:/.test(i.t)); if (v) subject = v.t; }
      });
      // القناة المضمونة: كوكيز على النطاق الأب (مشتركة بين re.moe.gov.om و moe.gov.om)
      const counts = {}; rows.forEach((x) => { counts[x[0]] = (counts[x[0]] || 0) + 1; });
      const sid = (location.search.match(/localSubjectName=(\d+)/) || [])[1] || '';
      const nm = (subject || '').replace(/\s+/g, '') || ('id' + sid);
      try { document.cookie = 'moeRep_' + encodeURIComponent(nm) + '=' + encodeURIComponent(JSON.stringify({ c: counts, n: rows.length, p: pages })) + '; domain=.moe.gov.om; path=/; max-age=86400'; } catch (e) { /* ignore */ }
      // قناة احتياطية: رسالة للنوافذ الأم المحتملة
      try { const targets = [window.opener]; try { targets.push(window.opener.top); targets.push(window.opener.parent); } catch (e) { /* ignore */ } targets.filter(Boolean).forEach((t) => { try { t.postMessage({ type: 'moeReport', rows, sample, pages, subject }, '*'); } catch (e) { /* ignore */ } }); } catch (e) { /* ignore */ }
      if (rows.length) setTimeout(() => window.close(), 500);
    })();
    return;
  }
  const VERSION = '4.5';
  const CREDIT = ['برمجة وتطوير', 'محمد سالم البوسعيدي', 'أخصائي أنظمة مدرسية'];
  const AUTHOR = CREDIT.join(' — ');
  const KEY = 'moeAutoApprove';
  const REPORT = 'moeAutoApproveReport';
  const GRID = '[id$="schoolApprovalsGridView"]';
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const load = () => { try { return JSON.parse(sessionStorage.getItem(KEY)); } catch (e) { return null; } };
  const runFlag = (on) => { try { document.cookie = 'moeAutoRun=' + (on ? '1' : '') + '; domain=.moe.gov.om; path=/; max-age=' + (on ? 7200 : 0); } catch (e) { /* ignore */ } };
  const save = (s) => { sessionStorage.setItem(KEY, JSON.stringify(s)); runFlag(!!(s && s.running)); };
  const loadAll = () => { try { return JSON.parse(localStorage.getItem(REPORT)) || []; } catch (e) { return []; } };
  const saveAll = (a) => localStorage.setItem(REPORT, JSON.stringify(a));

  // ---- اعتراض رسالة التأكيد: نضغط "نعم" ونسجل أنها ظهرت ----
  const origConfirm = window.confirm;
  window.confirm = function (msg) {
    if (/لم يتم ادخال جميع الدرجات|استعراض تقرير/.test(String(msg))) {
      const s = load();
      if (s && s.running) { s.msg = String(msg); save(s); }
      return true; // نعم
    }
    return origConfirm.apply(this, arguments);
  };

  // ---- اعتراض فتح تقرير الأسماء إن فُتح في نافذة جديدة ----
  const origOpen = window.open;
  window.open = function () {
    const w = origOpen.apply(this, arguments);
    const s = load();
    if (s && s.running && w) {
      s.popup = true; save(s);
      setTimeout(() => {
        try {
          const rows = [...w.document.querySelectorAll('tr')].map((tr) =>
            [...tr.children].map((c) => c.innerText.trim()));
          const cur = load() || s;
          cur.reportRows = cur.reportRows || {};
          cur.reportRows[cur.current] = rows;
          save(cur);
          w.close();
        } catch (e) { /* قد يُمنع الوصول */ }
      }, 2500);
    }
    return w;
  };

  window.addEventListener('message', (ev) => {
    if (!/^https?:\/\/re\.moe\.gov\.om$/.test(ev.origin) || !ev.data || ev.data.type !== 'moeReport') return;
    const st = load(); if (!st) return;
    st.reportRows = st.reportRows || {};
    const key = (ev.data.subject || '').replace(/\s+/g, '') || st.current || '';
    if (!key) return;
    st.reportRows[key] = ev.data.rows;
    save(st);
  });

  const cookieReports = () => {
    const o = {};
    document.cookie.split(/;\s*/).forEach((c) => {
      const i = c.indexOf('='); if (i < 0 || c.indexOf('moeRep_') !== 0) return;
      try { o[decodeURIComponent(c.slice(7, i))] = JSON.parse(decodeURIComponent(c.slice(i + 1))); } catch (e) { /* ignore */ }
    });
    return o;
  };
  const clearReports = () => {
    document.cookie.split(/;\s*/).forEach((c) => {
      const k = c.split('=')[0]; if (k.indexOf('moeRep_') !== 0) return;
      document.cookie = k + '=; domain=.moe.gov.om; path=/; max-age=0';
      document.cookie = k + '=; path=/; max-age=0';
    });
  };
  const grid = () => document.querySelector(GRID);
  const rows = () => {
    const g = grid(); if (!g) return [];
    return [...g.querySelectorAll(':scope > tbody > tr, :scope > tr')].slice(1).map((tr) => {
      const c = tr.children;
      return {
        subject: c[0].innerText.trim(),
        date: c[3] ? c[3].innerText.trim() : '',
        link: c[c.length - 1].querySelector('a'),
        op: c[c.length - 1].innerText.trim(),
      };
    }).filter((r) => r.subject);
  };
  const hasDate = (r) => !!r.date && !/^[-—\s]+$/.test(r.date);
  const isApproved = (r) => /إلغاء|الغاء/.test(r.op);

  // ---- قوائم الصفحة: المرحلة والصف والفصل والاختبار ----
  const SELS = { stage: '[id$="schoolFilter_ddlStages"]', grade: '[id$="schoolFilter_ddlGrades"]', term: '[id$="ddlTerm"]', exam: '[id$="ddlExam"]' };
  const selEl = (k) => document.querySelector('select' + SELS[k]);
  const selText = (k) => { const e = selEl(k); return e && e.selectedIndex >= 0 ? e.options[e.selectedIndex].text.trim() : ''; };
  const ctxInfo = () => { const term = selText('term'), exam = selText('exam'), grade = selText('grade'); return { term, exam, grade, key: [term, exam, grade].filter(Boolean).join(' — ') || 'غير محدد' }; };
  const context = () => ctxInfo().key;
  const cat = (r) => (isApproved(r) ? 1 : hasDate(r) ? 2 : 3);
  const CAT_L = { 1: 'مكتملة ومعتمدة', 2: 'مكتملة لكن غير معتمدة', 3: 'لم تُعالَج بعد' };

  // ===== الواجهة: دائرة عائمة قابلة للسحب + لوحة قابلة للتحريك والإغلاق =====
  const UI_KEY = 'moeAAui';
  let ui = {}; try { ui = JSON.parse(localStorage.getItem(UI_KEY)) || {}; } catch (e) { ui = {}; }
  const saveUI = () => { try { localStorage.setItem(UI_KEY, JSON.stringify(ui)); } catch (e) { /* ignore */ } };
  const clamp = (v, a2, b2) => Math.max(a2, Math.min(b2, v));
  const mk = (tag, css, txt) => { const e = document.createElement(tag); if (css) e.style.cssText = css; if (txt != null) e.textContent = txt; return e; };
  function makeDraggable(handle, target, onTap, onEnd) {
    let sx = 0, sy = 0, ox = 0, oy = 0, down = false, moved = false;
    handle.style.touchAction = 'none';
    handle.addEventListener('pointerdown', (e) => {
      if (e.target.closest && e.target.closest('[data-nodrag]')) return;
      down = true; moved = false; sx = e.clientX; sy = e.clientY;
      const r = target.getBoundingClientRect(); ox = r.left; oy = r.top;
      try { handle.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
    });
    handle.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 5) moved = true;
      if (!moved) return;
      target.style.left = clamp(ox + dx, 0, Math.max(0, innerWidth - target.offsetWidth)) + 'px';
      target.style.top = clamp(oy + dy, 0, Math.max(0, innerHeight - 40)) + 'px';
    });
    handle.addEventListener('pointerup', () => { if (!down) return; down = false; if (moved) onEnd(); else if (onTap) onTap(); });
  }
  const PW = 372;
  function placePanel() {
    const p = document.getElementById('moeAA'); if (!p) return;
    const bx = ui.bx == null ? innerWidth - 80 : ui.bx, by = ui.by == null ? 140 : ui.by;
    const left = ui.px != null ? ui.px : clamp(bx + 54 - PW, 8, Math.max(8, innerWidth - PW - 8));
    let top = ui.py != null ? ui.py : by + 64;
    top = clamp(top, 0, Math.max(0, innerHeight - 60));
    p.style.left = clamp(left, 0, Math.max(0, innerWidth - 60)) + 'px'; p.style.top = top + 'px';
  }
  function openPanel(on) {
    ensureUI();
    const p = document.getElementById('moeAA');
    ui.open = !!on; saveUI();
    p.style.display = on ? 'block' : 'none';
    if (on) {
      placePanel();
      const bd = document.getElementById('moeAAbody'); const t = load();
      if (bd && !bd.firstChild && !(t && t.running)) showHome();
    }
  }
  function ensureUI() {
    if (document.getElementById('moeAA') || !document.body) return;
    const st = mk('style');
    st.textContent = '#moeAA,#moeAA *{box-sizing:border-box;font-family:Tahoma,Arial,sans-serif}#moeAA select,#moeAA button{font-size:13px}#moeAA select{width:100%;padding:4px;border:1px solid #cbd5e1;border-radius:6px;background:#fff;color:#111}' +
      '#moeAA .fr{display:flex;align-items:center;gap:8px;margin-bottom:6px}#moeAA .fr label{width:56px;font-size:12px;color:#64748b;flex:none}' +
      '#moeAA .sec{font-size:12px;color:#64748b;margin:8px 0 5px;display:flex;justify-content:space-between}#moeAA .sec a{color:#1a56db;cursor:pointer;margin:0 3px}' +
      '#moeAA .lst{border:1px solid #e5e7eb;border-radius:8px;max-height:190px;overflow:auto}#moeAA .sr{display:flex;align-items:center;gap:8px;padding:5px 8px;border-bottom:1px solid #e5e7eb;font-size:13px;cursor:pointer}#moeAA .sr:last-child{border:0}' +
      '#moeAA .sr .n{flex:1}#moeAA .bd{font-size:11px;padding:1px 8px;border-radius:10px;white-space:nowrap}' +
      '#moeAA .c1{background:#d1fae5;color:#065f46}#moeAA .c2{background:#dbeafe;color:#1e40af}#moeAA .c3{background:#fef3c7;color:#92400e}' +
      '#moeAA .seg{display:flex;border:1px solid #94a3b8;border-radius:8px;overflow:hidden}#moeAA .seg div{flex:1;text-align:center;padding:6px 2px;font-size:12px;cursor:pointer}#moeAA .seg .on{background:#111827;color:#fff}' +
      '#moeAA .btn{padding:7px 12px;border:0;border-radius:6px;color:#fff;cursor:pointer;margin:2px}';
    document.head.appendChild(st);

    const bub = mk('div', 'position:fixed;z-index:2147483000;width:54px;height:54px;border-radius:50%;background:#1a56db;color:#fff;display:flex;align-items:center;justify-content:center;font-size:26px;cursor:grab;user-select:none;box-shadow:0 3px 12px #0005;font-family:Tahoma,Arial', '✔');
    bub.id = 'moeBub'; bub.title = 'اعتماد النتائج — اسحب لتحريك الدائرة، واضغط لفتح اللوحة\n' + AUTHOR;
    const bv = mk('span', 'position:absolute;bottom:-7px;font-size:10px;background:#fff;color:#111;border:1px solid #94a3b8;border-radius:8px;padding:0 5px', VERSION); bub.appendChild(bv);
    bub.style.left = clamp(ui.bx == null ? innerWidth - 80 : ui.bx, 0, Math.max(0, innerWidth - 54)) + 'px';
    bub.style.top = clamp(ui.by == null ? 140 : ui.by, 0, Math.max(0, innerHeight - 54)) + 'px';
    document.body.appendChild(bub);

    const pn = mk('div', 'position:fixed;z-index:2147483001;width:' + PW + 'px;max-width:96vw;background:#fff;color:#111;border:1px solid #94a3b8;border-radius:14px;box-shadow:0 8px 30px #0006;direction:rtl;display:none;font-size:13px;overflow:hidden');
    pn.id = 'moeAA';
    const hd = mk('div', 'display:flex;align-items:center;justify-content:space-between;padding:9px 12px;background:#f1f5f9;border-bottom:1px solid #e2e8f0;cursor:move;user-select:none');
    hd.id = 'moeHd';
    const ttl = mk('span', 'font-weight:bold;font-size:14px', 'اعتماد النتائج');
    const tag = mk('span', 'font-size:11px;color:#64748b;border:1px solid #cbd5e1;border-radius:8px;padding:0 6px;margin-right:6px;font-weight:normal', 'الإصدار ' + VERSION); ttl.appendChild(tag);
    const cls = mk('span', 'cursor:pointer;font-size:20px;line-height:1;padding:0 4px;color:#475569', '×'); cls.setAttribute('data-nodrag', '1'); cls.title = 'إغلاق اللوحة (تبقى الدائرة)';
    cls.onclick = () => openPanel(false);
    hd.appendChild(ttl); hd.appendChild(cls);
    const body = mk('div', 'padding:10px;max-height:calc(88vh - 76px);overflow:auto'); body.id = 'moeAAbody';
    const ft = mk('div', 'padding:6px 10px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;color:#475569;text-align:center;user-select:none', AUTHOR); ft.id = 'moeFt';
    pn.appendChild(hd); pn.appendChild(body); pn.appendChild(ft); document.body.appendChild(pn);

    makeDraggable(bub, bub, () => openPanel(!(ui.open)), () => { const r = bub.getBoundingClientRect(); ui.bx = Math.round(r.left); ui.by = Math.round(r.top); saveUI(); });
    makeDraggable(hd, pn, null, () => { const r = pn.getBoundingClientRect(); ui.px = Math.round(r.left); ui.py = Math.round(r.top); saveUI(); });
    pn.style.display = ui.open ? 'block' : 'none';
    if (ui.open) placePanel();
  }
  // يضع HTML في عنصر بعد تنظيفه: يحذف الوسوم الخطرة وخصائص on* وروابط javascript
  function setHtml(el, html) {
    const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
    doc.querySelectorAll('script,iframe,object,embed,link,meta,base,form').forEach((n) => n.remove());
    doc.querySelectorAll('*').forEach((n) => [...n.attributes].forEach((a) => { if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value)) n.removeAttribute(a.name); }));
    el.textContent = '';
    [...doc.body.childNodes].forEach((n) => el.appendChild(document.importNode(n, true)));
  }
  // يعرض نصاً وأزراراً في جسم اللوحة (التقدم والتقارير)
  function panel(text, btns) {
    ensureUI();
    const body = document.getElementById('moeAAbody'); if (!body) return;
    body.innerHTML = '';
    const m = mk('div', 'margin-bottom:6px'); m.id = 'moeMsg'; setHtml(m, text); body.appendChild(m);
    (btns || []).forEach(([label, fn, color]) => {
      const b = mk('button', 'background:' + (color || '#1a56db'), label); b.className = 'btn'; b.type = 'button'; b.onclick = fn; body.appendChild(b);
    });
  }
  const bodyEl = () => { ensureUI(); const b = document.getElementById('moeAAbody'); b.innerHTML = ''; return b; };

  // ---- جدول التقرير: صف | شعبة | مادة | عدد الطلاب ----
  const GRADES = ['التاسع', 'العاشر', 'الحادي عشر', 'الثاني عشر'];
  const gradeOf = (ctx) => { const t = String(ctx || ''); const g = GRADES.find((x) => t.indexOf(x) >= 0); return g || t; };
  function flatRows(all) {
    const out = [];
    all.filter((r) => r.status === 'لم تعتمد').forEach((r) => {
      const g = gradeOf(r.context); let m, found = false; const re = /(\d+)\s*\((\d+)\)/g;
      while ((m = re.exec(r.sections || ''))) { found = true; out.push({ grade: g, section: +m[1], subject: r.subject, count: +m[2] }); }
      if (!found) out.push({ grade: g, section: '', subject: r.subject, count: '', note: r.sections || '' });
    });
    const gi = (g) => { const i = GRADES.indexOf(g); return i < 0 ? 9 : i; };
    return out.sort((x, y) => gi(x.grade) - gi(y.grade) || (+x.section || 0) - (+y.section || 0) || String(x.subject).localeCompare(y.subject, 'ar'));
  }
  const crcT = (() => { const t = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u) => { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = crcT[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function zipStore(files) {
    const enc = new TextEncoder(), chunks = [], cen = []; let off = 0;
    const w16 = (v, n) => { v.push(n & 255, (n >> 8) & 255); }, w32 = (v, n) => { v.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >>> 24) & 255); };
    files.forEach(([name, text]) => {
      const nm = enc.encode(name), d = enc.encode(text), c = crc32(d), h = [];
      w32(h, 0x04034b50); w16(h, 20); w16(h, 0x0800); w16(h, 0); w16(h, 0); w16(h, 0x21); w32(h, c); w32(h, d.length); w32(h, d.length); w16(h, nm.length); w16(h, 0);
      chunks.push(new Uint8Array(h), nm, d);
      const e = []; w32(e, 0x02014b50); w16(e, 20); w16(e, 20); w16(e, 0x0800); w16(e, 0); w16(e, 0); w16(e, 0x21); w32(e, c); w32(e, d.length); w32(e, d.length); w16(e, nm.length); w16(e, 0); w16(e, 0); w16(e, 0); w16(e, 0); w32(e, 0); w32(e, off);
      cen.push(new Uint8Array(e), nm);
      off += h.length + nm.length + d.length;
    });
    let cs = 0; cen.forEach((x) => { cs += x.length; chunks.push(x); });
    const t = []; w32(t, 0x06054b50); w16(t, 0); w16(t, 0); w16(t, files.length); w16(t, files.length); w32(t, cs); w32(t, off); w16(t, 0);
    chunks.push(new Uint8Array(t));
    return new Blob(chunks, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const xesc = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const colL = (i) => { let n = i + 1, r = ''; while (n > 0) { const m = (n - 1) % 26; r = String.fromCharCode(65 + m) + r; n = Math.floor((n - 1) / 26); } return r; };
  // data: مصفوفة صفوف، styles: رقم النمط لكل صف (0 عادي،1 رأس،2 صف الصف،3 كثير،4 قليل،5 مجموع)، cellSt: نمط لكل خلية اختياري
  function buildXlsxData(data, rowSt, cellSt, widths, merges) {
    const cell = (v, ref, st) => (v === '' || v == null ? '<c r="' + ref + '" s="' + st + '"/>' : typeof v === 'number' ? '<c r="' + ref + '" s="' + st + '"><v>' + v + '</v></c>' : '<c r="' + ref + '" s="' + st + '" t="inlineStr"><is><t>' + xesc(v) + '</t></is></c>');
    const sd = data.map((row, i) => '<row r="' + (i + 1) + '">' + row.map((v, j) => cell(v, colL(j) + (i + 1), (cellSt && cellSt[i] && cellSt[i][j]) || (rowSt && rowSt[i]) || 0)).join('') + '</row>').join('');
    const cols = (widths || []).map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('');
    const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"/></sheetViews><cols>' + cols + '</cols><sheetData>' + sd + '</sheetData>' + (merges && merges.length ? '<mergeCells count="' + merges.length + '">' + merges.map((m) => '<mergeCell ref="' + m + '"/>').join('') + '</mergeCells>' : '') + '</worksheet>';
    const fill = (c) => '<fill><patternFill patternType="solid"><fgColor rgb="FF' + c + '"/></patternFill></fill>';
    const xf = (f, b) => '<xf numFmtId="0" fontId="' + b + '" fillId="' + f + '" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>';
    const styles = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><name val="Arial"/></font></fonts><fills count="7"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' + fill('D9D9D9') + fill('DBEAFE') + fill('F8B4B4') + fill('FDE68A') + fill('E5E7EB') + '</fills><borders count="2"><border/><border><left style="thin"><color rgb="FF999999"/></left><right style="thin"><color rgb="FF999999"/></right><top style="thin"><color rgb="FF999999"/></top><bottom style="thin"><color rgb="FF999999"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="8">' + xf(0, 0) + xf(2, 1) + xf(3, 1) + xf(4, 0) + xf(5, 0) + xf(6, 1) + '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>' + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    return zipStore([
      ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'],
      ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
      ['xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="غير المعتمد" sheetId="1" r:id="rId1"/></sheets></workbook>'],
      ['xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
      ['xl/styles.xml', styles],
      ['xl/worksheets/sheet1.xml', sheet],
    ]);
  }
  // التقرير التجميعي: مادة × شعب
  function matrixOf(rows) {
    const secs = [...new Set(rows.filter((r) => r.section !== '').map((r) => +r.section))].sort((x, y) => x - y);
    const grades = [...new Set(rows.map((r) => r.grade))].sort((x, y) => { const f = (g) => { const i = GRADES.indexOf(g); return i < 0 ? 9 : i; }; return f(x) - f(y); });
    const data = [['الصف', 'المادة', 'المجموع'].concat(secs)], rowSt = { 0: 1 }, cellSt = {};
    const grand = secs.map(() => 0); let gTotal = 0;
    grades.forEach((g) => {
      const subs = {};
      rows.filter((r) => r.grade === g && r.section !== '').forEach((r) => { (subs[r.subject] = subs[r.subject] || {})[r.section] = +r.count; });
      const names = Object.keys(subs).sort((x, y) => x.localeCompare(y, 'ar'));
      const tot = secs.map((sc) => names.reduce((t, n) => t + (subs[n][sc] || 0), 0)), tt = tot.reduce((x, y) => x + y, 0);
      data.push(['الصف ' + g + ' — ' + names.length + ' مواد — ' + tt + ' طالب', '', tt].concat(tot.map((x) => x || ''))); rowSt[data.length - 1] = 2;
      names.forEach((n) => {
        const cs = secs.map((sc) => subs[n][sc] || ''); const sum = cs.reduce((x, y) => x + (y || 0), 0);
        data.push([g, n, sum].concat(cs));
        cellSt[data.length - 1] = {}; cs.forEach((v, j) => { if (v) cellSt[data.length - 1][3 + j] = v >= 6 ? 3 : 4; });
      });
      tot.forEach((x, j) => { grand[j] += x; }); gTotal += tt;
    });
    data.push(['المجموع الكلي', '', gTotal].concat(grand.map((x) => x || ''))); rowSt[data.length - 1] = 5;
    return { data, rowSt, cellSt, secs };
  }
  window.__moeBuildXlsx = buildXlsxData; window.__moeMatrix = matrixOf; window.__moeFlat = flatRows;

  const repKeys = () => {
    const last = {}; loadAll().forEach((r, i) => { last[r.context] = i; });
    return Object.keys(last).sort((x, y) => last[y] - last[x]);
  };
  const safeName = (t) => String(t).replace(/[^\u0600-\u06FFa-zA-Z0-9 ._-]/g, '').trim().replace(/\s+/g, '_');
  // تسميات الحالات في التقرير (المفاتيح المخزّنة لا تتغير)
  const STAT_L = { 'لم تُفحص': 'لم تُفحص', 'اعتمدت': 'اكتملت الآن', 'معتمدة مسبقاً': 'مكتملة مسبقاً', 'مكتملة غير معتمدة': 'مكتملة لكن غير معتمدة' };
  const STAT_ORDER = ['لم تُفحص', 'اكتملت الآن', 'مكتملة مسبقاً', 'مكتملة لكن غير معتمدة'];
  const esc = (x) => String(x == null ? '' : x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  // ---- بيانات المدرسة: تُقرأ من صفحة البوابة (لا يوجد اسم ثابت داخل الأداة) ----
  const SCH_K = 'moeAAschool';
  function labelSel(label) {
    const els = [...document.querySelectorAll('td,th,label,span')];
    for (const e of els) {
      if (e.children.length > 2) continue;
      const t = norm(e.textContent).trim().replace(/[:：]\s*$/, '').trim();
      if (t !== label) continue;
      const row = e.closest('tr') || e.parentElement; if (!row) continue;
      const all = [...row.querySelectorAll('select')];
      const sel = all.find((x) => e.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) || all[0];
      if (sel && sel.selectedIndex >= 0) { const v = sel.options[sel.selectedIndex].text.trim(); if (v && !/^[-—\s]+$/.test(v) && !/^(اختر|--)/.test(v)) return v; }
    }
    return '';
  }
  function schoolInfo() {
    let sc = labelSel('المدرسة'), rg = labelSel('المنطقة التعليمية'), wl = labelSel('الولاية'), yr = labelSel('العام الدراسي');
    if (sc || rg || wl || yr) {
      const o = { sc, rg, wl, yr }; try { localStorage.setItem(SCH_K, JSON.stringify(o)); } catch (e) { /* ignore */ }
    } else { try { const o = JSON.parse(localStorage.getItem(SCH_K)); if (o) { sc = o.sc; rg = o.rg; wl = o.wl; yr = o.yr; } } catch (e) { /* ignore */ } }
    const school = sc ? (/^مدرسة/.test(sc) ? sc : 'مدرسة ' + sc) : '';
    const ys = (String(yr || '').match(/\d{4}/g) || []).map(Number).sort((a, b) => a - b);
    const year = ys.length >= 2 ? ys[0] + '/' + ys[1] : ys.length === 1 ? String(ys[0]) : '';
    const line = [rg, wl ? (/^ولاية/.test(wl) ? wl : 'ولاية ' + wl) : '', year ? 'العام الدراسي ' + year : ''].filter(Boolean).join(' — ');
    return { school, line };
  }
  const todayStr = () => { const d = new Date(), p = (n) => (n < 10 ? '0' : '') + n; return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' + d.getFullYear(); };

  // ---- بيانات التقرير لسياق واحد ----
  function reportData(key) {
    const all = loadAll().filter((r) => r.context === key);
    const rows2 = flatRows(all);
    const nOf = (st) => all.filter((r) => r.status === st).length;
    const okRows = all.filter((r) => STAT_L[r.status]).map((r) => [gradeOf(r.context), r.subject, STAT_L[r.status]]);
    okRows.sort((x, y) => STAT_ORDER.indexOf(x[2]) - STAT_ORDER.indexOf(y[2]) || x[1].localeCompare(y[1], 'ar'));
    return {
      key, all, rows2, okRows, M: matrixOf(rows2),
      total: rows2.reduce((t, r) => t + (+r.count || 0), 0),
      unscanned: all.filter((r) => r.status === 'لم تُفحص').map((r) => r.subject),
      revOk: all.filter((r) => r.rev === 'ok').map((r) => r.subject),
      revFail: all.filter((r) => r.rev === 'fail').map((r) => r.subject),
      counts: { inc: nOf('لم تعتمد'), now: nOf('اعتمدت'), pre: nOf('معتمدة مسبقاً'), nap: nOf('مكتملة غير معتمدة'), uns: nOf('لم تُفحص') },
    };
  }
  const countsText = (D) => 'ناقصة: ' + D.counts.inc + ' | اكتملت الآن: ' + D.counts.now + ' | مكتملة مسبقاً: ' + D.counts.pre + ' | مكتملة لكن غير معتمدة: ' + D.counts.nap + (D.counts.uns ? ' | لم تُفحص: ' + D.counts.uns : '') + ' | طلاب غير مدخلة درجاتهم: ' + D.total;
  function matrixHtml(M, fs, border) {
    const bg = { 1: '#d9d9d9', 2: '#dbeafe', 5: '#e5e7eb' };
    return '<table border=1 cellpadding=2 style="border-collapse:collapse;width:100%;text-align:center;font-size:' + fs + 'px">' +
      M.data.map((row, i) => '<tr>' + row.map((v, j) => {
        const st = (M.cellSt[i] && M.cellSt[i][j]) || M.rowSt[i] || 0;
        const col = st === 3 ? '#f8b4b4' : st === 4 ? '#fde68a' : (bg[st] || '');
        const bold = M.rowSt[i] ? 'font-weight:bold;' : '';
        if (M.rowSt[i] === 2 && j === 0) return '<td colspan=2 style="background:' + col + ';' + bold + '">' + esc(v) + '</td>';
        if (M.rowSt[i] === 2 && j === 1) return '';
        return '<td style="background:' + col + ';' + bold + '">' + esc(v) + '</td>';
      }).join('') + '</tr>').join('') + '</table>';
  }
  const LEGEND = '<span style="background:#f8b4b4;padding:0 6px">6 طلبة فأكثر</span> <span style="background:#fde68a;padding:0 6px">من 1 إلى 5</span> الخلية الفارغة: الشعبة مكتملة';
  const listHtml = (rows2, fs) => '<table border=1 cellpadding=3 style="border-collapse:collapse;width:100%;text-align:center;font-size:' + fs + 'px"><tr><th>الصف</th><th>الشعبة</th><th>المادة</th><th>عدد الطلاب</th></tr>' +
    rows2.map((r) => '<tr><td>' + esc(r.grade) + '</td><td>' + esc(r.section) + '</td><td>' + esc(r.subject) + '</td><td>' + (r.count === '' ? esc(r.note || '—') : r.count) + '</td></tr>').join('') + '</table>';
  const restHtml = (okRows, fs) => '<table border=1 cellpadding=2 style="border-collapse:collapse;width:100%;text-align:center;font-size:' + fs + 'px"><tr style="background:#d1fae5"><th>الصف</th><th>المادة</th><th>الحالة</th></tr>' +
    okRows.map((x) => '<tr><td>' + esc(x[0]) + '</td><td>' + esc(x[1]) + '</td><td>' + esc(x[2]) + '</td></tr>').join('') + '</table>';
  const revNote = (D) => (D.revOk.length ? '<div style="margin:6px 0;font-size:12px">أُلغي اعتماد ' + D.revOk.length + ' مادة اعتُمدت أثناء الفحص (' + esc(D.revOk.join('، ')) + ') وعادت إلى «مكتملة لكن غير معتمدة» في البوابة.</div>' : '') +
    (D.revFail.length ? '<div style="margin:6px 0;font-size:12px;color:#b91c1c"><b>تنبيه:</b> تعذّر إلغاء اعتماد: ' + esc(D.revFail.join('، ')) + ' — ما زالت معتمدة، ألغِ اعتمادها يدوياً إن لزم.</div>' : '');

  // ---- ملفات Excel: ترويسة المدرسة والاعتماد ثم الجدول ----
  function xlWithHeader(title, data, rowSt, cellSt, widths) {
    const si = schoolInfo();
    const head = [si.school, si.line, CREDIT[0], CREDIT[1], CREDIT[2], title, ''].filter((x, i) => x !== '' || i === 6);
    const hs = []; // أنماط: 6 عريض بلا حدود، 7 عادي بلا حدود
    const hdrRows = head.map((h, i) => { hs.push(i === 0 || h === title ? 6 : 7); return [h]; });
    const n = hdrRows.length, nc = Math.max.apply(null, data.map((r) => r.length).concat([4]));
    const R = {}, C = {};
    hdrRows.forEach((r, i) => { R[i] = hs[i]; });
    Object.keys(rowSt || {}).forEach((k) => { R[+k + n] = rowSt[k]; });
    Object.keys(cellSt || {}).forEach((k) => { C[+k + n] = cellSt[k]; });
    const merges = []; hdrRows.forEach((r, i) => { if (r[0] !== '') merges.push('A' + (i + 1) + ':' + colL(nc - 1) + (i + 1)); });
    return buildXlsxData(hdrRows.concat(data), R, C, widths, merges);
  }
  // الجدول المفصل (صف واحد لكل صف/شعبة/مادة)
  function buildXlsxList(rows, title) {
    const data = [['الصف', 'الشعبة', 'المادة', 'عدد الطلاب']].concat(rows.map((r) => [r.grade, r.section, r.subject, r.count]));
    return xlWithHeader(title, data, { 0: 1 }, null, [16, 10, 28, 14]);
  }

  // ---- تقارير PDF: صفحة طباعة A4 أفقية، والمستخدم يحفظها PDF من نافذة الطباعة ----
  const PCSS = '@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,"Segoe UI",sans-serif;color:#111;margin:0;font-size:12px;-webkit-print-color-adjust:exact;print-color-adjust:exact}' +
    '.pg{page-break-after:always}.pg:last-child{page-break-after:auto}.hd{text-align:center;border-bottom:2px solid #0f766e;padding-bottom:6px;margin-bottom:8px}' +
    '.sc{font-size:20px;font-weight:bold}.rg{font-size:12px;color:#333;margin-top:2px}.cr{font-size:10px;color:#555;margin-top:5px;line-height:1.55}' +
    'h2{font-size:15px;margin:8px 0 4px;color:#0f766e}.meta{font-size:12px;margin:3px 0 8px}table{border-collapse:collapse}th,td{border:1px solid #888}thead{display:table-header-group}tr{page-break-inside:avoid}' +
    '.warn{background:#fef3c7;border:1px solid #f59e0b;border-radius:6px;padding:6px;margin:6px 0;font-size:12px}.lg{font-size:11px;margin-top:4px}.bar{background:#0f766e;color:#fff;padding:8px;text-align:center;font-size:13px}@media print{.bar{display:none}}';
  function headerHtml() {
    const si = schoolInfo();
    return '<div class="hd">' + (si.school ? '<div class="sc">' + esc(si.school) + '</div>' : '') + (si.line ? '<div class="rg">' + esc(si.line) + '</div>' : '') +
      '<div class="cr">' + CREDIT.map(esc).join('<br>') + '</div></div>';
  }
  function pageHtml(D, kind) {
    let h = '<div class="pg">' + headerHtml();
    const ttl = { matrix: 'التقرير التجميعي للمواد غير المعتمدة', list: 'التقرير المفصل للمواد غير المعتمدة', rest: 'حالة بقية المواد', all: 'تقرير اعتماد النتائج' }[kind];
    h += '<h2>' + ttl + '</h2><div class="meta"><b>' + esc(D.key) + '</b> — تاريخ التقرير: ' + todayStr() + '<br>' + countsText(D) + '</div>' + revNote(D);
    if (D.unscanned.length) h += '<div class="warn"><b>مواد لم يتم فحصها (' + D.unscanned.length + '):</b> ' + esc(D.unscanned.join('، ')) + '</div>';
    const noRows = '<div class="meta">لا توجد مواد ناقصة في هذا التقرير.</div>';
    if (kind === 'matrix' || kind === 'all') h += D.rows2.length ? '<h2>المواد الناقصة حسب الشعب</h2>' + matrixHtml(D.M, 11) + '<div class="lg">' + LEGEND + '</div>' : noRows;
    if (kind === 'list') h += D.rows2.length ? listHtml(D.rows2, 11) : noRows;
    if (kind === 'rest' || kind === 'all' || kind === 'matrix') h += D.okRows.length ? '<h2>حالة بقية المواد (' + D.okRows.length + ')</h2>' + restHtml(D.okRows, 11) : (kind === 'rest' ? '<div class="meta">لا توجد مواد أخرى في هذا التقرير.</div>' : '');
    return h + '</div>';
  }
  function printHtmlDoc(title, body) {
    return '<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>' + PCSS + '</style></head><body><div class="bar">لحفظ الملف: في نافذة الطباعة اختر الوجهة «حفظ بتنسيق PDF» ثم احفظ.</div>' + body + '</body></html>';
  }
  function buildPrintHtml(kind, key) {
    const keys = kind === 'allctx' ? repKeys() : [key];
    const body = keys.map((k) => pageHtml(reportData(k), kind === 'allctx' ? 'all' : kind)).join('');
    const nm = { matrix: 'التقرير_التجميعي', list: 'التقرير_المفصل', rest: 'حالة_بقية_المواد', allctx: 'كل_التقارير' }[kind];
    return printHtmlDoc(nm + (kind === 'allctx' ? '' : '_' + safeName(key)), body);
  }
  function printPdf(kind, key) {
    const html = buildPrintHtml(kind, key);
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
    const w = origOpen.call(window, url, '_blank');
    if (!w) { alert('منع المتصفح فتح النافذة. اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد المحاولة.'); return; }
    let done = false; const go = () => { if (done) return; done = true; try { w.focus(); w.print(); } catch (e) { /* ignore */ } };
    try { w.addEventListener('load', () => setTimeout(go, 500)); } catch (e) { /* ignore */ }
    setTimeout(go, 2500); setTimeout(() => URL.revokeObjectURL(url), 300000);
  }
  window.__moePrintHtml = buildPrintHtml; window.__moeSchool = schoolInfo;

  function showReport(view, key) {
    ensureUI(); openPanel(true);
    view = view === 'list' ? 'list' : 'matrix';
    const keys = repKeys(), cur = ctxInfo().key;
    if (typeof key !== 'string') key = keys.indexOf(ui.repKey) >= 0 ? ui.repKey : keys.indexOf(cur) >= 0 ? cur : keys[0];
    if (!key) { panel('لا توجد تقارير محفوظة بعد. كل تشغيل يحفظ تقريراً مستقلاً للفصل والاختبار والصف.', [['رجوع', () => showHome(), '#555']]); return; }
    ui.repKey = key; saveUI();
    const D = reportData(key), all = D.all, rows2 = D.rows2, M = D.M, unscanned = D.unscanned, okRows = D.okRows;
    let h = '<b>' + esc(key) + '</b><br>' + countsText(D) + '<hr>' + revNote(D);
    if (unscanned.length) h += '<div style="background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;padding:8px;margin-bottom:8px"><b>مواد لم يتم فحصها (' + unscanned.length + '):</b> ' + esc(unscanned.join('، ')) + '<br><small>لم تصل أسماء الطلاب لها، فلا تظهر شعبها في الجدول. أعد فحصها لتُدمج نتيجتها في هذا التقرير.</small></div>';
    if (rows2.length && view === 'matrix') h += matrixHtml(M, 12) + '<div style="font-size:11px;margin-top:4px">' + LEGEND + '</div>';
    else if (rows2.length) h += listHtml(rows2, 13);
    else h += 'لا توجد مواد ناقصة في هذا التقرير.';
    if (okRows.length) {
      h += '<hr><b>حالة بقية المواد (' + okRows.length + ')</b>' + restHtml(okRows, 12);
      M.data.push(['']); M.data.push(['حالة بقية المواد', '', '']); M.rowSt[M.data.length - 1] = 2; M.data.push(['الصف', 'المادة', 'الحالة']); M.rowSt[M.data.length - 1] = 1;
      okRows.forEach((x) => M.data.push(x));
    }
    const other = all.filter((r) => ['لم تعتمد', 'لم تُفحص', 'اعتمدت', 'معتمدة مسبقاً', 'مكتملة غير معتمدة'].indexOf(r.status) < 0);
    if (other.length) h += '<hr>تحتاج مراجعة: ' + other.map((r) => esc(r.subject + ' (' + r.status + ')')).join('، ');
    const dl = (blob, name) => { const a2 = document.createElement('a'); a2.href = URL.createObjectURL(blob); a2.download = name; document.body.appendChild(a2); a2.click(); a2.remove(); };
    const fn = safeName(key);
    const PC = '#7c3aed';
    panel(h, [
      ...(unscanned.length ? [['إعادة فحص المواد غير المفحوصة (' + unscanned.length + ')', () => rescan(key), '#b45309']] : []),
      ['تصدير Excel (تجميعي)', () => dl(xlWithHeader(key, M.data, M.rowSt, M.cellSt, [34, 24, 10].concat(M.secs.map(() => 7))), 'التقرير_التجميعي_' + fn + '.xlsx'), '#047857'],
      ['تصدير Excel (مفصل)', () => dl(buildXlsxList(rows2, key), 'تقرير_مفصل_' + fn + '.xlsx'), '#047857'],
      ['PDF تجميعي', () => printPdf('matrix', key), PC],
      ['PDF مفصل', () => printPdf('list', key), PC],
      ['PDF حالة بقية المواد', () => printPdf('rest', key), PC],
      ['PDF لكل التقارير المحفوظة (' + keys.length + ')', () => printPdf('allctx', key), PC],
      [view === 'matrix' ? 'عرض الجدول المفصل' : 'عرض التجميعي', () => showReport(view === 'matrix' ? 'list' : 'matrix', key)],
      ['حذف هذا التقرير', () => { if (confirm('حذف تقرير: ' + key + ' ؟')) { saveAll(loadAll().filter((r) => r.context !== key)); ui.repKey = null; showReport(); } }, '#b91c1c'],
      ['حذف كل التقارير (' + keys.length + ')', () => { if (confirm('سيتم حذف جميع التقارير المحفوظة (' + keys.length + ' تقرير). هل تريد المتابعة؟')) { saveAll([]); ui.repKey = null; showReport(); } }, '#7f1d1d'],
      ['رجوع', () => showHome(), '#555'],
    ]);
    if (keys.length > 1) {
      const sel = mk('select', 'margin-bottom:8px'); keys.forEach((k) => { const o = mk('option', null, k); o.value = k; if (k === key) o.selected = true; sel.appendChild(o); });
      sel.onchange = () => showReport(view, sel.value);
      const body = document.getElementById('moeAAbody'); body.insertBefore(sel, body.firstChild);
    }
  }

  // إعادة فحص المواد التي لم يصل تقريرها، ودمج النتيجة في التقرير نفسه
  function rescan(key) {
    const names = loadAll().filter((r) => r.context === key && r.status === 'لم تُفحص').map((r) => r.subject);
    if (!names.length) return;
    const info = ctxInfo();
    const back = ['رجوع', () => showReport('matrix', key), '#555'];
    if (info.key !== key) { panel('لإعادة الفحص اعرض في الصفحة نفس الاختيار أولاً: <b>' + key + '</b>', [back]); return; }
    const present = rows().map((r) => r.subject);
    const chosen = names.filter((n) => present.indexOf(n) >= 0);
    if (!chosen.length) { panel('لم أجد هذه المواد في الجدول الحالي. اضغط «عرض» ثم أعد المحاولة.', [back]); return; }
    start('all', chosen, info, true);
  }

  // ===== الشاشة الرئيسية: القوائم والمواد والوضع =====
  let homeSel = null, homeKey = null, pend = {};
  const QK = 'moeAAq', VK = 'moeAAview';
  const NAMES = { stage: 'المرحلة', grade: 'الصف', term: 'الفصل', exam: 'الاختبار' };
  const AK = 'moeAAafter';
  // يضغط زر «عرض» الموجود في الصفحة (صورة btnShow) لتحميل جدول المواد، ثم تظهر المواد في اللوحة
  async function doShow() {
    openPanel(true);
    const b = document.querySelector('input[id$="btnShow"]');
    if (!b) { try { sessionStorage.setItem(VK, ctxInfo().key); } catch (e) { /* ignore */ } pend = {}; homeKey = null; showHome(); return; }
    panel('جارٍ الضغط على «عرض» في الصفحة وتحميل المواد…', []);
    try { sessionStorage.setItem(AK, '1'); } catch (e) { /* ignore */ }
    b.click();
    // غالباً تُعاد الصفحة فيُكمل السكربت بعد التحميل؛ وإن لم تُعد نكمل نحن
    await sleep(4000);
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) { if (grid() && rows().length) break; await sleep(500); }
    sessionStorage.removeItem(AK);
    try { sessionStorage.setItem(VK, ctxInfo().key); } catch (e) { /* ignore */ }
    pend = {}; homeKey = null; showHome();
  }
  // تطبيق الصف والاختبار المختارين في الصفحة (قد تُعاد الصفحة بعد كل تغيير، فالطابور محفوظ)
  async function applyQueue() {
    let q = null; try { q = JSON.parse(sessionStorage.getItem(QK)); } catch (e) { q = null; }
    if (!q) return;
    openPanel(true);
    for (let i = 0; i < 4; i++) {
      let changed = false;
      for (const k of ['grade', 'exam']) {
        const e = selEl(k);
        if (!e) continue;
        if (q[k] != null && e.value !== q[k]) {
          if (![...e.options].some((o) => o.value === q[k])) { sessionStorage.removeItem(QK); panel('تعذّر اختيار ' + NAMES[k] + ' المطلوب: غير موجود في قائمة الصفحة.', [['رجوع', () => showHome(), '#555']]); return; }
          panel('جارٍ تطبيق الاختيار: ' + NAMES[k] + '…', []);
          e.value = q[k]; e.dispatchEvent(new Event('change', { bubbles: true }));
          await sleep(2500);
          const t0 = Date.now();
          while (Date.now() - t0 < 20000) { const e2 = selEl(k); if (e2 && e2.value === q[k] && grid()) break; await sleep(400); }
          changed = true; break;
        }
      }
      if (!changed) break;
    }
    sessionStorage.removeItem(QK);
    await doShow();
  }
  const todoFor = (mode, r) => !!r.link && (mode === 'cancel' ? cat(r) === 1 : mode === 'scan' ? cat(r) === 3 : cat(r) !== 1);
  async function changeFilter(k, v) {
    const e = selEl(k); if (!e || e.value === v) return;
    panel('جارٍ تحميل الصفحة بعد تغيير ' + ({ stage: 'المرحلة', grade: 'الصف', term: 'الفصل', exam: 'الاختبار' })[k] + '…', []);
    e.value = v; e.dispatchEvent(new Event('change', { bubbles: true }));
    await sleep(2500);
    const t0 = Date.now();
    while (Date.now() - t0 < 20000) { const e2 = selEl(k); if (e2 && e2.value === v && grid()) break; await sleep(400); }
    pend = {}; showHome();
  }
  function showHome() {
    ensureUI();
    const body = bodyEl();
    const info = ctxInfo(), rs = rows();
    if (homeKey !== info.key || !homeSel) { homeKey = info.key; homeSel = new Set(rs.map((r) => r.subject)); }
    const mode = ui.mode || 'all';
    ['grade', 'exam'].forEach((k) => { const e0 = selEl(k); if (e0 && pend[k] === undefined) pend[k] = e0.value; });
    const differs = ['grade', 'exam'].some((k) => selEl(k) && pend[k] !== selEl(k).value);
    let viewKey = null; try { viewKey = sessionStorage.getItem(VK); } catch (e1) { viewKey = null; }
    const shown = viewKey === info.key && !differs;
    [['stage', 'المرحلة'], ['term', 'الفصل'], ['grade', 'الصف'], ['exam', 'الاختبار']].forEach(([k, lab]) => {
      const e = selEl(k); if (!e) return;
      const row = mk('div'); row.className = 'fr';
      const l = mk('label', null, lab);
      const sel = mk('select');
      const held = k === 'grade' || k === 'exam';
      [...e.options].forEach((o, i) => { const op = mk('option', null, o.text.trim()); op.value = o.value; if (held ? o.value === pend[k] : i === e.selectedIndex) op.selected = true; sel.appendChild(op); });
      sel.onchange = () => { if (held) { pend[k] = sel.value; showHome(); } else changeFilter(k, sel.value); };
      row.appendChild(l); row.appendChild(sel); body.appendChild(row);
    });
    const show = mk('button', 'width:100%;background:#1a56db;height:36px;margin:4px 0 2px', differs || !shown ? 'عرض المواد' : 'تحديث العرض'); show.className = 'btn'; show.type = 'button'; show.style.margin = '4px 0 2px';
    show.onclick = () => {
      if (differs) { try { sessionStorage.setItem(QK, JSON.stringify({ grade: pend.grade, exam: pend.exam })); } catch (e2) { /* ignore */ } applyQueue(); return; }
      doShow();
    };
    body.appendChild(show);
    if (!shown) body.appendChild(mk('div', 'font-size:12px;color:#64748b;margin:6px 0', differs ? 'غيّرت الصف أو الاختبار: اضغط «عرض المواد» لتطبيقه في الصفحة.' : 'اضغط «عرض المواد» لتظهر مواد الاختيار الحالي.'));
    if (shown) {
    const sec = mk('div'); sec.className = 'sec';
    sec.appendChild(mk('span', null, 'المواد (تُقرأ من الجدول)'));
    const links = mk('span');
    const aAll = mk('a', null, 'الكل'), aPend = mk('a', null, 'غير المعتمد فقط');
    aAll.onclick = () => { if (homeSel.size === rs.length) homeSel.clear(); else rs.forEach((r) => homeSel.add(r.subject)); showHome(); };
    aPend.onclick = () => { homeSel.clear(); rs.forEach((r) => { if (cat(r) !== 1) homeSel.add(r.subject); }); showHome(); };
    links.appendChild(aAll); links.appendChild(mk('span', null, '·')); links.appendChild(aPend); sec.appendChild(links); body.appendChild(sec);
    const lst = mk('div'); lst.className = 'lst';
    if (!rs.length) lst.appendChild(mk('div', 'padding:10px;color:#64748b', 'لم أجد جدول المواد. اختر المرحلة والصف والفصل والاختبار من القوائم أعلاه.'));
    rs.forEach((r) => {
      const lab = mk('label'); lab.className = 'sr';
      const cb = mk('input'); cb.type = 'checkbox'; cb.checked = homeSel.has(r.subject); cb.style.cssText = 'width:16px;height:16px;margin:0';
      cb.onchange = () => { if (cb.checked) homeSel.add(r.subject); else homeSel.delete(r.subject); showHome(); };
      const n = mk('span', null, r.subject); n.className = 'n';
      const bd = mk('span', null, CAT_L[cat(r)]); bd.className = 'bd c' + cat(r);
      lab.appendChild(cb); lab.appendChild(n); lab.appendChild(bd); lst.appendChild(lab);
    });
    body.appendChild(lst);
    body.appendChild(mk('div', 'font-size:11px;color:#64748b;margin-top:4px', 'مكتملة = لها تاريخ آخر عملية. لم تُعالَج بعد = بلا تاريخ.'));
    const sec2 = mk('div'); sec2.className = 'sec'; sec2.appendChild(mk('span', null, 'الوضع')); body.appendChild(sec2);
    const seg = mk('div'); seg.className = 'seg';
    [['all', 'اعتماد الكل'], ['scan', 'تقرير المعتمد وغير المعتمد'], ['cancel', 'إلغاء اعتماد']].forEach(([m, t]) => {
      const d = mk('div', null, t); if (m === mode) d.className = 'on';
      d.onclick = () => { ui.mode = m; saveUI(); showHome(); }; seg.appendChild(d);
    });
    body.appendChild(seg);
    const chosen = rs.filter((r) => homeSel.has(r.subject));
    const act = chosen.filter((r) => todoFor(mode, r)).length;
    const hint = mode === 'cancel' ? 'يُلغى اعتماد المكتملة والمعتمدة فقط.' : mode === 'scan' ? 'يُضغط على «لم تُعالَج بعد» فقط، وتُسجَّل بقية المواد بحالتها دون ضغط. وما اعتمده التقرير أثناء الفحص يُلغى اعتماده قبل نهاية التقرير.' : 'يُضغط على غير المعتمدة فقط، والمعتمدة لا يُضغط عليها.';
    body.appendChild(mk('div', 'font-size:12px;color:#475569;margin:8px 0', 'المختار: ' + chosen.length + ' | سيُضغط على: ' + act + ' — ' + hint));
    const go = mk('button', 'width:100%;background:#111827;height:38px', mode === 'cancel' ? 'ابدأ إلغاء الاعتماد' : mode === 'scan' ? 'ابدأ التقرير' : 'ابدأ الاعتماد'); go.className = 'btn'; go.style.margin = '0'; go.type = 'button';
    go.onclick = () => {
      if (!chosen.length) { alert('اختر مادة واحدة على الأقل.'); return; }
      if (mode === 'cancel' && !confirm('سيتم إلغاء اعتماد المواد المختارة المكتملة والمعتمدة في: ' + info.key + ' . متابعة؟')) return;
      start(mode, chosen.map((r) => r.subject), info);
    };
    body.appendChild(go);
    }
    const keys = repKeys();
    const rp = mk('div', 'border-top:1px solid #e5e7eb;margin-top:10px;padding-top:8px');
    rp.appendChild(mk('div', 'font-size:12px;color:#64748b;margin-bottom:5px', 'التقارير المحفوظة (كل تقرير مستقل)'));
    if (keys.length) {
      const r2 = mk('div'); r2.className = 'fr';
      const sel = mk('select'); keys.forEach((k) => { const o = mk('option', null, k); o.value = k; if (k === info.key) o.selected = true; sel.appendChild(o); });
      const bv = mk('button', 'background:#047857;white-space:nowrap', 'عرض'); bv.className = 'btn'; bv.style.margin = '0'; bv.onclick = () => showReport('matrix', sel.value);
      r2.appendChild(sel); r2.appendChild(bv); rp.appendChild(r2);
    } else rp.appendChild(mk('div', 'font-size:12px;color:#94a3b8', 'لا توجد تقارير بعد.'));
    body.appendChild(rp);
  }

  function sectionsFrom(s) {
    const rr = (s.reportRows || {})[(s.current || '').replace(/\s+/g, '')] || (s.reportRows || {})[s.current]; if (!rr) return '';
    const cnt = {};
    rr.forEach((cells) => {
      const sec = cells.find((x) => /^\d{1,2}$/.test(x));
      if (sec) cnt[sec] = (cnt[sec] || 0) + 1;
    });
    return Object.keys(cnt).sort((a, b) => a - b).map((k) => k + ' (' + cnt[k] + ')').join('، ');
  }

  // ---- كشف رسالة "لم يتم ادخال جميع الدرجات" (نافذة HTML) والضغط على نعم ----
  const visible = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const allDocs = () => { const o = [document]; document.querySelectorAll('iframe').forEach((f) => { try { if (f.contentDocument && f.contentDocument.body) o.push(f.contentDocument); } catch (e) { /* ignore */ } }); return o; };
  const norm = (t) => (t || '').replace(/[\u200e\u200f\u202a-\u202e\u0640\u064b-\u0652]/g, '').replace(/\s+/g, ' ');
  function findDialog() {
    for (const d of allDocs()) {
      const txt = norm(d.body.textContent);
      if (!/ادخال جميع الدرجات|استعراض تقرير/.test(txt)) continue;
      const win = d.defaultView;
      const ok = d.querySelector('img[onclick*="DoOk"],input[onclick*="DoOk"],a[onclick*="DoOk"],button[onclick*="DoOk"]');
      if (ok) return { text: txt.slice(0, 160), yes: ok };
      if (win && typeof win.DoOk === 'function') return { text: txt.slice(0, 160), yes: { click: () => win.DoOk() } };
      // احتياط: زر نصّه "نعم"
      const yes = [...d.querySelectorAll('input,button,a,img')].find((e) => /^نعم$/.test(norm(e.value || e.innerText || e.alt || e.title || '').trim()));
      if (yes) return { text: txt.slice(0, 160), yes };
    }
    return null;
  }
  // معلومات تشخيصية تظهر في اللوحة إن لم تُكتشف الرسالة
  const diag = () => allDocs().map((d, i) => i + ':' + (d.body.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40) + '|DoOk=' + !!(d.defaultView && d.defaultView.DoOk) + '|img=' + d.querySelectorAll('img[onclick]').length).join(' ; ');
  async function handleDialog(maxMs) {
    const t0 = Date.now();
    while (Date.now() - t0 < maxMs) {
      const d = findDialog();
      if (d) {
        const s = load(); if (s) { s.msg = d.text; save(s); }
        if (d.yes) { d.yes.click(); return 'yes'; }
        return 'noyes';
      }
      await sleep(150);
    }
    return null;
  }

  // ---- إلغاء اعتماد المواد التي لها تاريخ آخر عملية: نضغط ونتقدم بعد ثانيتين دون انتظار استجابة، ثم نمر عليها وننتج تقريراً ----
  async function cancelRun(s) {
    await sleep(1200);
    if (!rows().length) { panel('لم أجد جدول المواد. اختر الاختبار أولاً.', []); s.running = false; save(s); return; }
    if (!s.targets) {
      s.targets = rows().filter((r) => hasDate(r) && isApproved(r) && (s.sel || []).indexOf(r.subject) >= 0).map((r) => r.subject);
      s.clicked = {}; save(s);
    }
    const sweep = async (names) => {
      for (const n of names) {
        const t = load(); if (!t || !t.running) return false;
        const r = rows().find((x) => x.subject === n);
        if (r && r.link && isApproved(r)) {
          panel('جارٍ إلغاء الاعتماد: <b>' + n + '</b>', [['إيقاف', stop, '#b91c1c']]);
          r.link.click();
        }
        t.clicked[n] = (t.clicked[n] || 0) + 1; save(t);
        await sleep(2000); // لا ننتظر استجابة
      }
      return true;
    };
    // المرور الأول: كل المواد التي لم نضغطها بعد
    if (!(await sweep(s.targets.filter((n) => !s.clicked[n])))) return;
    // المرور الثاني والثالث: من بقيت معتمدة نعيد عليها
    for (let round = 0; round < 2; round++) {
      await sleep(3000);
      const t = load(); if (!t || !t.running) return;
      const still = t.targets.filter((n) => { const r = rows().find((x) => x.subject === n); return r && isApproved(r) && (t.clicked[n] || 0) < 3; });
      if (!still.length) break;
      if (!(await sweep(still))) return;
    }
    // نترك للصفحة وقتاً لتحديث الجدول ثم نقرأ النتيجة
    for (let i = 0; i < 24; i++) {
      if (s.targets.every((n) => { const r = rows().find((x) => x.subject === n); return r && !isApproved(r); })) break;
      await sleep(500);
    }
    const res = s.targets.map((n) => { const r = rows().find((x) => x.subject === n); return [n, r && !isApproved(r)]; });
    const t = load() || s; t.running = false; save(t);
    const okN = res.filter((x) => x[1]).length;
    let h = '<b>التقرير النهائي لإلغاء الاعتماد</b> (' + context() + ')<br>أُلغي: ' + okN + ' من ' + res.length + '<hr>';
    h += res.length ? '<table border=1 cellpadding=3 style="border-collapse:collapse;width:100%"><tr><th>المادة</th><th>النتيجة</th></tr>' +
      res.map((x) => '<tr><td>' + x[0] + '</td><td style="color:' + (x[1] ? '#047857' : '#b91c1c') + '">' + (x[1] ? 'أُلغي الاعتماد' : 'لم يتغير') + '</td></tr>').join('') + '</table>'
      : 'لا توجد مواد لها تاريخ آخر عملية ومعتمدة.';
    panel(h, [['رجوع', () => showHome(), '#555']]);
  }
  let busy = false;
  async function step() {
    if (busy) return; busy = true;
    try { await stepInner(); } finally { busy = false; }
  }
  // ---- مراقب: متى ظهرت رسالة "لم يتم ادخال جميع الدرجات" يضغط "نعم" فوراً ويسجل لأي مادة ----
  let lastYes = 0;
  setInterval(() => {
    const s = load(); if (!s || !s.running || s.mode === 'cancel') return;
    if (Date.now() - lastYes < 1500) return;
    const d = findDialog(); if (!d) return;
    lastYes = Date.now();
    const subj = s.current || (s.seen || [])[(s.seen || []).length - 1];
    d.yes.click();
    const t = load() || s; t.handled = t.handled || {}; if (subj) t.handled[subj] = true; t.msg = d.text; save(t);
  }, 120);

  const MAXPAR = 2; // أقصى عدد تقارير تُقرأ معاً
  async function stepInner() {
    let s = load();
    if (!s || !s.running) return;
    if (s.mode === 'cancel') return cancelRun(s);
    await sleep(800);
    const record = (subject, status, sections) => {
      const all = loadAll().filter((x) => !(x.context === s.context && x.subject === subject));
      all.push({ context: s.context, subject, status, sections: sections || '' });
      saveAll(all);
      if (status === 'اعتمدت') { s.approvedNow = s.approvedNow || []; if (s.approvedNow.indexOf(subject) < 0) s.approvedNow.push(subject); }
    };
    const markRev = (subject, v) => { const all = loadAll(); const r = all.find((x) => x.context === s.context && x.subject === subject); if (r) { r.rev = v; saveAll(all); } };
    // في وضع التقرير: نعيد المواد التي اعتمدها التشغيل إلى حالتها (إلغاء الاعتماد) ثم نعرض التقرير
    const revertAndFinish = async () => {
      let t = load() || s; t.phase = 'revert'; save(t);
      const names = (t.approvedNow || []).filter((n) => !(t.revDone || {})[n]);
      for (const n of names) {
        let ok = false;
        for (let a = 0; a < 3 && !ok; a++) {
          t = load(); if (!t || !t.running) return;
          const r = rows().find((x) => x.subject === n);
          if (!r) { await sleep(1000); continue; }
          if (!isApproved(r)) { ok = true; break; }
          if (!r.link) { await sleep(1000); continue; }
          panel('جارٍ إلغاء اعتماد: <b>' + esc(n) + '</b> (' + (a + 1) + ')', [['إيقاف', stop, '#b91c1c']]);
          r.link.click();
          for (let i = 0; i < 30; i++) { await sleep(400); const r2 = rows().find((x) => x.subject === n); if (r2 && !isApproved(r2)) { ok = true; break; } }
        }
        markRev(n, ok ? 'ok' : 'fail');
        t = load() || t; t.revDone = t.revDone || {}; t.revDone[n] = 1; save(t);
      }
      t = load() || s; t.running = false; t.phase = null; save(t); ui.repKey = t.context; saveUI(); showReport();
    };
    const reportOf = (subject) => {
      const k = subject.replace(/\s+/g, '');
      const ck = cookieReports(); if (ck[k]) return ck[k].c;
      const t = load() || {}; const m = t.reportRows || {}; const rr = m[k] || m[subject];
      if (rr) { const c = {}; rr.forEach((x) => { c[x[0]] = (c[x[0]] || 0) + 1; }); return c; }
      return null;
    };
    s.pending = s.pending || [];
    if (s.phase === 'revert') return revertAndFinish();
    if (s.mode !== 'cancel' && !s.preDone) {
      const inSel = (r) => (s.sel || []).indexOf(r.subject) >= 0;
      rows().filter((r) => inSel(r) && cat(r) === 1).forEach((r) => record(r.subject, 'معتمدة مسبقاً'));
      if (s.mode === 'scan') rows().filter((r) => inSel(r) && cat(r) === 2).forEach((r) => record(r.subject, 'مكتملة غير معتمدة'));
      s.preDone = true; save(s);
    }
    const isDone = (x) => { const t = load() || {}; const at = (t.pendingAt || {})[x]; return !!reportOf(x) || (!!at && Date.now() - at > (window.__moeReportWait || 150000)); };

    // صفحة أُعيد تحميلها أثناء مادة: نقيّمها
    if (s.current) {
      const r = rows().find((x) => x.subject === s.current);
      record(s.current, r && isApproved(r) ? 'اعتمدت' : 'لم تُفحص', r && isApproved(r) ? '' : 'لم تظهر نتيجة الضغط');
      s.seen.push(s.current); s.current = null; save(s);
    }

    for (;;) {
      s = load(); if (!s || !s.running) return;
      s.pending = s.pending || [];
      const rs = rows();
      if (!rs.length) { panel('لم أجد جدول المواد. اختر الاختبار أولاً ثم ابدأ.', []); s.running = false; save(s); return; }
      const next = rs.find((r) => !isApproved(r) && r.link && !s.seen.includes(r.subject) && (s.sel || []).indexOf(r.subject) >= 0 && (s.mode !== 'scan' || !hasDate(r)));
      if (!next || (s.count || 0) >= 60) break;
      // لا نزيد عدد التقارير المفتوحة معاً عن الحد (فقط إن بقيت مواد)
      let waiting = s.pending.filter((x) => !isDone(x)).length;
      while (waiting >= MAXPAR) { panel('بانتظار انتهاء قراءة تقارير: <b>' + s.pending.filter((x) => !isDone(x)).join('، ') + '</b>', [['إيقاف', stop, '#b91c1c']]); await sleep(500); waiting = (load().pending || []).filter((x) => !isDone(x)).length; if (!(load() || {}).running) return; }
      s.current = next.subject; s.count = (s.count || 0) + 1; save(s);
      panel('جارٍ اعتماد: <b>' + next.subject + '</b> (' + s.count + ') | تقارير قيد القراءة: ' + waiting, [['إيقاف', stop, '#b91c1c']]);
      next.link.click();
      // لا نعتمد على وقت: نكمل عندما يضغط المراقب "نعم" على الرسالة، أو عندما تظهر المادة معتمدة
      let h = null; let n = 0;
      const t0 = Date.now();
      for (;;) {
        const t = load(); if (!t || !t.running) return;
        if ((t.handled || {})[next.subject]) { h = 'yes'; break; }
        const rr = rows().find((x) => x.subject === next.subject);
        if (rr && isApproved(rr)) break;
        if (Date.now() - t0 > 900000) break; // أمان فقط: 15 دقيقة
        if (n++ % 20 === 0) { const p = document.getElementById('moeMsg'); if (p) setHtml(p, 'بانتظار رسالة البوابة على: <b>' + next.subject + '</b> | قيد القراءة: ' + (t.pending || []).filter((x) => !isDone(x)).length + '<br><small style="color:#777">' + diag() + '</small>'); }
        await sleep(100);
      }
      s = load(); s.pending = s.pending || [];
      if (h === 'yes') {
        s.pending.push(next.subject); // التقرير يُقرأ في نافذته، ونكمل دون انتظار
        s.pendingAt = s.pendingAt || {}; s.pendingAt[next.subject] = Date.now();
      } else {
        await sleep(2500);
        const r2 = rows().find((x) => x.subject === next.subject);
        record(next.subject, r2 && isApproved(r2) ? 'اعتمدت' : 'لم تُفحص', r2 && isApproved(r2) ? '' : 'لم تظهر رسالة ولا اعتماد');
      }
      s.seen.push(next.subject); s.current = null; s.msg = null; save(s);
    }

    // انتهت المواد: ننتظر بقية التقارير
    s = load(); s.pending = s.pending || [];
    for (let i = 0; i < 600; i++) {
      const left = s.pending.filter((x) => !isDone(x));
      if (!left.length) break;
      panel('بانتظار قراءة تقارير: <b>' + left.join('، ') + '</b>', [['إيقاف', stop, '#b91c1c']]);
      await sleep(500);
    }
    s = load(); s.pending = s.pending || [];
    s.pending.forEach((sub) => {
      const cnt = reportOf(sub) || {};
      const rr = Object.keys(cnt).length ? cnt : null;
      const secs = Object.keys(cnt).sort((p, q) => p - q).map((k) => k + ' (' + cnt[k] + ')').join('، ');
      if (rr) record(sub, 'لم تعتمد', secs); else record(sub, 'لم تُفحص', 'لم يصل تقرير أسماء الطلاب');
    });
    save(s);
    if (s.mode === 'scan' && (s.approvedNow || []).length) return revertAndFinish();
    s.running = false; save(s); ui.repKey = s.context; saveUI(); showReport();
  }

  function stop() { const s = load(); if (s) { s.running = false; save(s); } panel('تم الإيقاف.', [['عرض التقرير', () => showReport()], ['رجوع', () => showHome(), '#555']]); }
  function start(mode, names, info, keep) {
    clearReports();
    if (!keep && mode !== 'cancel') { const k = (info || ctxInfo()).key; saveAll(loadAll().filter((r) => r.context !== k)); }
    openPanel(true);
    save({ running: true, mode: mode || 'all', sel: names || [], seen: [], current: null, msg: null, count: 0, pending: [], pendingAt: {}, targets: null, clicked: {}, handled: {}, reportRows: {}, preDone: false, approvedNow: [], revDone: {}, phase: null, context: (info || ctxInfo()).key });
    step();
  }

  window.addEventListener('DOMContentLoaded', () => {
    ensureUI();
    const s = load();
    if (s && s.running) { openPanel(true); step(); return; }
    if (sessionStorage.getItem(QK)) { applyQueue(); return; }
    if (sessionStorage.getItem(AK)) { sessionStorage.removeItem(AK); try { sessionStorage.setItem(VK, ctxInfo().key); } catch (e) { /* ignore */ } openPanel(true); homeKey = null; showHome(); return; }
    if (ui.open) showHome();
  });
})();
