/* أدوات صغيرة مشتركة: DOM، تخزين، ألوان، تنسيق وقت. */
(function () {
  const RD = (window.RD = window.RD || {});
  const U = (RD.util = {});
  const mem = {};

  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  U.esc = (s) =>
    String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  U.shuffle = (arr) => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  U.pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  // المتصفح قد يمنع التخزين (وضع خاص، إطار مقيد). كل شيء يكمل في الذاكرة بدونه.
  U.store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem('rd.' + key);
        if (raw != null) return JSON.parse(raw);
      } catch (e) {}
      return key in mem ? mem[key] : fallback;
    },
    set(key, value) {
      mem[key] = value;
      try {
        localStorage.setItem('rd.' + key, JSON.stringify(value));
      } catch (e) {}
    },
    del(key) {
      delete mem[key];
      try {
        localStorage.removeItem('rd.' + key);
      } catch (e) {}
    },
  };

  U.fmt = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };

  U.normId = (raw) => String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  U.validId = (id) => /^[A-Z0-9]{3,10}$/.test(id);

  U.uid = () => Math.random().toString(36).slice(2, 8);

  U.toast = (msg, kind) => {
    const el = U.$('#toast');
    if (!el) return;
    el.textContent = msg;
    el.dataset.kind = kind || 'info';
    el.hidden = false;
    clearTimeout(U.toast._t);
    U.toast._t = setTimeout(() => {
      el.hidden = true;
    }, 3200);
  };

  U.copy = (text) => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  };
})();
