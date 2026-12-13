/* الربط: الهوية، الغرف، الرسم على اللوحة، والمؤقّت. */
(function () {
  const RD = window.RD;
  const U = RD.util;
  const net = RD.net;

  const app = (RD.app = {
    me: null,
    netReady: false,
    view: 'setup',
    room: null,
    engine: null,
    state: null,
    card: null,
    flipped: false,
    deadline: 0,
    friends: [],
    invite: null,
    revealedIds: new Set(),
    myVote: null,
    localInk: 0,
    open: null,
    duelWord: null,
    duelCategory: null,
    draftGuess: '',
    error: '',
    _sig: '',
    _prevPhase: '',
  });

  RD.shareLink = (code) => {
    const u = new URL(location.href);
    u.hash = '';
    u.search = '';
    u.searchParams.set('g', code);
    return u.toString();
  };

  /* ---------- الرسم ---------- */

  function paint() {
    const c = U.$('#board');
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fbf7ef';
    ctx.fillRect(0, 0, c.width, c.height);
    const strokes = (app.state && app.state.strokes) || [];
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokes) {
      if (!s.pts || s.pts.length < 2) continue;
      ctx.strokeStyle = s.c || '#333';
      ctx.fillStyle = s.c || '#333';
      ctx.lineWidth = 4;
      if (s.pts.length === 2) {
        ctx.beginPath();
        ctx.arc(s.pts[0], s.pts[1], 2.4, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(s.pts[0], s.pts[1]);
      for (let i = 2; i < s.pts.length; i += 2) ctx.lineTo(s.pts[i], s.pts[i + 1]);
      ctx.stroke();
    }
  }

  const isAuthority = () => app.room && app.room.role !== 'client';
  // في وضع الجوال الواحد اللي بيرسم هو صاحب الدور، مش "صاحب الآيدي".
  const drawerId = () => {
    const s = app.state;
    if (!s) return app.me.id;
    if (s.mode === 'duel') return s.drawerId;
    if (s.mode === 'single') return s.currentPlayerId;
    return app.me.id;
  };
  const myColor = () => {
    const p = app.state && app.state.players.find((x) => x.id === drawerId());
    return p ? p.color : '#f5b642';
  };

  function attachBoard() {
    const c = U.$('#board');
    if (!c) return;
    paint();
    const canDraw = () => {
      const s = app.state;
      if (!s) return false;
      if (s.mode === 'duel') return s.phase === 'play' && s.drawerId === app.me.id;
      return s.phase === 'draw' && (s.mode === 'single' || s.currentPlayerId === app.me.id);
    };
    const pos = (e) => {
      const r = c.getBoundingClientRect();
      return [(e.clientX - r.left) * (c.width / r.width), (e.clientY - r.top) * (c.height / r.height)];
    };
    let drawing = false;
    let pending = [];
    let lastFlush = 0;

    const begin = (x, y) => {
      if (isAuthority()) {
        const who = drawerId();
        if (!app.engine.beginStroke(who, x, y)) return false;
        if (app.room.role === 'host') net.broadcast({ t: 'begin', p: who, x, y, c: myColor() });
        return true;
      }
      const stroke = { p: app.me.id, c: myColor(), pts: [x, y] };
      app.state.strokes.push(stroke);
      app.open = stroke;
      net.toHost({ t: 'begin', x, y });
      return true;
    };

    const move = (x, y) => {
      const prev = isAuthority() ? null : app.open;
      const pts = prev ? prev.pts : null;
      const px = pts ? pts[pts.length - 2] : null;
      const py = pts ? pts[pts.length - 1] : null;
      if (isAuthority()) {
        const who = drawerId();
        const accepted = app.engine.addPoints(who, [x, y]);
        if (accepted && accepted.length && app.room.role === 'host') {
          net.broadcast({ t: 'draw', p: who, pts: accepted });
        }
        return;
      }
      if (!app.open) return;
      const d = Math.hypot(x - px, y - py);
      if (app.localInk + d > app.state.inkLimit) {
        end();
        return;
      }
      app.localInk += d;
      app.open.pts.push(x, y);
      app.state.inkUsed = Math.round(app.localInk);
      pending.push(x, y);
      const now = performance.now();
      if (now - lastFlush > 60) {
        lastFlush = now;
        flush();
      }
    };

    const flush = () => {
      if (!pending.length) return;
      net.toHost({ t: 'draw', pts: pending });
      pending = [];
    };

    const end = () => {
      if (isAuthority()) {
        const who = drawerId();
        if (app.engine.endStroke(who) && app.room.role === 'host') net.broadcast({ t: 'end', p: who });
        return;
      }
      flush();
      if (app.open) {
        app.open = null;
        net.toHost({ t: 'end' });
      }
    };

    c.addEventListener('pointerdown', (e) => {
      if (!canDraw()) return;
      e.preventDefault();
      const [x, y] = pos(e);
      try {
        c.setPointerCapture(e.pointerId);
      } catch (err) {}
      if (begin(x, y)) {
        drawing = true;
        app.localInk = 0;
        app.state.inkUsed = 0;
        paint();
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (!drawing || !canDraw()) return;
      const [x, y] = pos(e);
      move(x, y);
      paint();
    });
    const stop = () => {
      if (!drawing) return;
      drawing = false;
      end();
      paint();
    };
    c.addEventListener('pointerup', stop);
    c.addEventListener('pointercancel', stop);
    c.addEventListener('pointerleave', stop);
  }

  /* ---------- الرسم (رسم) ---------- */

  function sig() {
    const s = app.state;
    const base = [app.view, app.me ? app.me.id : '', app.netReady ? 1 : 0, app.room ? app.room.role : '', app.error].join(';');
    if (!s) return base + '|nostate';
    return (
      base +
      '|' +
      [
        s.phase,
        s.turnIndex,
        s.currentPlayerId,
        s.round,
        s.players.map((p) => p.id + (p.online ? '1' : '0') + p.name).join(','),
        (s.votedBy || []).length,
        s.voteRound || '',
        app.flipped ? 1 : 0,
        app.card ? (app.card.imposter ? 'i' : 'w') : '',
        app.myVote || '',
        Array.from(app.revealedIds).join(''),
        app.friends.map((f) => f.id + (f.online ? 1 : 0)).join('|'),
        s.mode,
        s.round,
        s.drawerId || '',
        s.mode === 'duel' ? JSON.stringify(s.scores) : '',
        s.lastJudge ? s.lastJudge.text + s.lastJudge.verdict : '',
        s.lastResult ? s.lastResult.word + (s.lastResult.correct ? 'y' : 'n') : '',
        app.duelWord || '',
      ].join(';')
    );
  }

  function render(force) {
    const next = sig();
    if (!force && next === app._sig) return;
    app._sig = next;
    const typing = document.activeElement && document.activeElement.matches('[data-guess-input]');
    RD.ui.render(app);
    RD.ui.banner(app);
    if (typing) {
      const input = U.$('[data-guess-input]');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    }
    if (app.state && (app.state.phase === 'draw' || (app.state.mode === 'duel' && app.state.phase === 'play'))) attachBoard();
  }

  /* ---------- محرك اللعبة ---------- */

  function onEngineChange(s) {
    app.state = s;
    app.deadline = s.msLeft ? Date.now() + s.msLeft : 0;
    if (app.engine && app.engine.revealed) app.revealedIds = new Set(Object.keys(app.engine.revealed));
    if (s.phase !== app._prevPhase) {
      app.flipped = false;
      app.myVote = null;
      app.draftGuess = '';
      if (s.phase === 'lobby') {
        app.card = null;
        app.flipped = false;
      }
      if (s.phase === 'reveal' && isAuthority()) app.card = app.engine.cardFor(app.me.id);
      app._prevPhase = s.phase;
    }
    if (app.room && app.room.role === 'host' && app.room.mode === 'duel') {
      net.broadcast({ t: 'd-state', state: s });
      s.players.forEach((p) => {
        if (p.id === app.me.id) return;
        const w = app.engine.wordFor(p.id);
        net.send(p.id, { t: 'd-word', word: w.word, category: w.category });
      });
      const mine = app.engine.wordFor(app.me.id);
      app.duelWord = mine.word;
      app.duelCategory = mine.category;
      render();
      return;
    }
    if (app.room && app.room.role === 'host') {
      net.broadcast({ t: 'state', state: s });
      s.players.forEach((p) => {
        if (p.id !== app.me.id) net.send(p.id, { t: 'card', card: app.engine.cardFor(p.id) });
      });
    }
    render();
  }

  function newEngine(mode, code) {
    return new RD.Engine({
      mode,
      code,
      hostId: app.me.id,
      onChange: onEngineChange,
    });
  }

  /* ---------- الهوية ---------- */

  async function connectPeer(me) {
    app.me = me;
    app.netReady = false;
    app.error = '';
    render(true);
    try {
      await net.init({ id: me.id, name: me.name });
      app.netReady = true;
      net.loadFriends();
      app.friends = net.listFriends();
      app.view = 'home';
      render(true);
      const g = new URLSearchParams(location.search).get('g');
      if (g) joinRoom(g);
    } catch (err) {
      app.netReady = false;
      app.error = err.message;
      if (err.fatal) U.store.del('me');
      render(true);
    }
  }

  function resetIdentity() {
    U.store.del('me');
    net.leave();
    app.me = null;
    app.netReady = false;
    app.view = 'setup';
    app.room = null;
    app.state = null;
    app.engine = null;
    app.error = '';
    history.replaceState(null, '', location.pathname);
    render(true);
  }

  /* ---------- الغرف ---------- */

  function leaveRoom() {
    net.leave();
    app.room = null;
    app.engine = null;
    app.state = null;
    app.card = null;
    app.flipped = false;
    app.myVote = null;
    app.revealedIds = new Set();
    app.view = 'home';
    app._prevPhase = '';
    render(true);
  }

  function createRoom() {
    if (!app.netReady) return U.toast('لسه بنجهز الاتصال');
    net.host(app.me.id);
    app.room = { role: 'host', code: app.me.id };
    app.view = 'room';
    app._prevPhase = '';
    app.engine = newEngine('multi', app.me.id);
    app.engine.addPlayer(app.me.id, app.me.name);
  }

  function createDuel() {
    if (!app.netReady) return U.toast('لسه بنجهز الاتصال');
    net.host(app.me.id, 'duel');
    app.room = { role: 'host', mode: 'duel', code: app.me.id };
    app.view = 'room';
    app._prevPhase = '';
    app.duelWord = null;
    app.engine = new RD.DuelEngine({ onChange: onEngineChange });
    app.engine.addPlayer(app.me.id, app.me.name);
  }

  function startLocal() {
    app.room = { role: 'local', code: 'محلي' };
    app.view = 'room';
    app._prevPhase = '';
    app.engine = newEngine('single', 'محلي');
    app.engine.addPlayer('p1', 'لاعب 1');
    app.engine.addPlayer('p2', 'لاعب 2');
    app.engine.addPlayer('p3', 'لاعب 3');
    app.engine.addPlayer('p4', 'لاعب 4');
  }

  async function joinRoom(rawCode) {
    const code = U.normId(rawCode);
    if (!U.validId(code)) return U.toast('الكود مش صح');
    if (!app.netReady) return U.toast('لسه بنجهز الاتصال');
    if (app.room) leaveRoom();
    app.room = { role: 'client', code };
    app.state = null;
    app.card = null;
    app.flipped = false;
    app.myVote = null;
    app.view = 'room';
    app._prevPhase = '';
    render(true);
    try {
      const res = await net.join(code);
      if (res && res.mode === 'duel') app.room = { role: 'client', mode: 'duel', code };
    } catch (err) {
      app.room = null;
      app.view = 'home';
      U.toast(err.message);
      render(true);
    }
  }

  /* ---------- استقبال من الشبكة ---------- */

  net.cb = {
    onHostData(d) {
      if (d.t === 'state') {
        const prev = app._prevPhase;
        app.state = d.state;
        app.deadline = Date.now() + d.state.msLeft;
        if (d.state.phase !== prev) {
          app.flipped = false;
          app.myVote = null;
          app._prevPhase = d.state.phase;
        }
        if (d.state.phase === 'draw' && !app.state.strokes) app.state.strokes = [];
        render();
        if (d.state.phase === 'draw') paint();
      } else if (d.t === 'card') {
        app.card = d.card;
        render();
      } else if (d.t === 'begin') {
        if (!app.state) return;
        const stroke = { p: d.p, c: d.c, pts: [d.x, d.y] };
        app.state.strokes.push(stroke);
        app.open = stroke;
        paint();
      } else if (d.t === 'draw') {
        if (app.open && app.open.p === d.p && d.pts) {
          app.open.pts.push.apply(app.open.pts, d.pts);
          paint();
        }
      } else if (d.t === 'end') {
        app.open = null;
      } else if (d.t === 'd-state') {
        const prev = app._prevPhase;
        app.state = d.state;
        app.deadline = Date.now() + d.state.msLeft;
        if (d.state.phase !== prev) {
          app._prevPhase = d.state.phase;
          app.duelWord = null;
          app.draftGuess = '';
        }
        render();
        if (d.state.phase === 'play') paint();
      } else if (d.t === 'd-word') {
        app.duelWord = d.word;
        app.duelCategory = d.category;
        render();
      } else if (d.t === 'closed') {
        U.toast('المضيف قفل الغرفة');
        leaveRoom();
      }
    },

    onJoinRequest(id, name) {
      if (!app.engine) return { ok: false, err: 'الغرفة مش جاهزة' };
      if (app.room.mode === 'duel') return app.engine.addPlayer(id, name);
      if (app.state && app.state.phase !== 'lobby') return { ok: false, err: 'اللعبة بدأت، استنى الجولة الجاية' };
      return app.engine.addPlayer(id, name);
    },

    onPlayerJoined(id) {
      if (!app.engine) return;
      if (app.room.mode === 'duel') {
        if (app.engine.players.length === 2 && app.engine.phase === 'wait') app.engine.start(Date.now());
        return;
      }
      net.send(id, { t: 'state', state: app.engine.state() });
      net.send(id, { t: 'card', card: app.engine.cardFor(id) });
    },

    onPlayerLeft(id) {
      if (app.engine) app.engine.removePlayer(id);
    },

    onClientData(id, d) {
      if (!app.engine || !d) return;
      const now = Date.now();
      if (d.t === 'begin') {
        if (app.engine.beginStroke(id, d.x, d.y)) {
          net.broadcast({ t: 'begin', p: id, x: d.x, y: d.y, c: app.engine.colorOf(id) }, id);
        }
      } else if (d.t === 'draw') {
        const accepted = app.engine.addPoints(id, d.pts || []);
        if (accepted && accepted.length) net.broadcast({ t: 'draw', p: id, pts: accepted }, id);
      } else if (d.t === 'end') {
        if (app.engine.endStroke(id)) net.broadcast({ t: 'end', p: id }, id);
      } else if (d.t === 'vote') {
        app.engine.vote(id, d.target, now);
      } else if (d.t === 'guess') {
        app.engine.pickGuess(id, d.word, now);
      } else if (d.t === 'reveal') {
        app.engine.ackReveal(id, now);
      } else if (d.t === 'done') {
        if (app.engine.currentPlayerId === id) app.engine.nextTurn(now);
      } else if (d.t === 'd-guess') {
        app.engine.guess(id, d.text, now);
      } else if (d.t === 'leave') {
        app.engine.removePlayer(id);
      }
    },

    onFriends(list) {
      app.friends = list;
      render();
    },

    onInvite(fromId, fromName, code) {
      app.invite = { fromId, fromName, code };
      RD.ui.banner(app);
    },

    onUnavailable(target) {
      const rec = net.friends.get(target);
      if (rec) {
        rec.online = false;
        rec.conn = null;
      }
      net.emitFriends();
      U.toast('مفيش حد بالآيدي ' + target);
    },

    onClosed() {
      U.toast('الاتصال بالغرفة اتقطع');
      leaveRoom();
    },

    onError(msg) {
      U.toast(msg);
    },
  };

  /* ---------- الأحداث ---------- */

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const act = el.dataset.act;
    const now = Date.now();
    const eng = app.engine;

    switch (act) {
      case 'create-room':
        return createRoom();
      case 'join-room': {
        const input = U.$('[data-input="joincode"]');
        return joinRoom(input ? input.value : '');
      }
      case 'single':
        return startLocal();
      case 'duel':
        return createDuel();
      case 'd-again':
        if (app.room.role === 'host') eng.start(now);
        return;
      case 'copy-link': {
        const link = RD.shareLink(app.room.code);
        U.toast(U.copy(link) ? 'اتنسخ' : 'مش قادر أنسخ، اختار اللينك بإيدك');
        return;
      }
      case 'start': {
        const res = eng.start(now);
        if (!res.ok) U.toast(res.err);
        return;
      }
      case 'flip': {
        if (app.room.role === 'local') {
          const pending = app.state.order.filter((id) => !app.revealedIds.has(id));
          if (pending.length) app.card = eng.cardFor(pending[0]);
        }
        app.flipped = true;
        render(true);
        return;
      }
      case 'card-ok': {
        app.flipped = false;
        if (app.room.role === 'local') {
          const pending = app.state.order.filter((id) => !app.revealedIds.has(id));
          if (pending.length) eng.ackReveal(pending[0], now);
          app.card = null; // شاشة مشتركة: البطاقة تقفل بعد ما صاحبها يشوفها
        } else if (app.room.role === 'host') {
          eng.ackReveal(app.me.id, now);
        } else {
          net.toHost({ t: 'reveal' });
        }
        render(true);
        return;
      }
      case 'done': {
        if (isAuthority()) eng.nextTurn(now);
        else net.toHost({ t: 'done' });
        return;
      }
      case 'skip':
        if (app.room.role === 'host') eng.skipTurn(now);
        return;
      case 'extend':
        if (isAuthority()) eng.extendDiscuss(now);
        return;
      case 'tovote':
        if (isAuthority()) eng.beginVote(now);
        return;
      case 'vote': {
        const target = el.dataset.id;
        if (app.myVote) return;
        if (app.room.role === 'local') eng.vote('__room__', target, now);
        else if (app.room.role === 'host') eng.vote(app.me.id, target, now);
        else {
          app.myVote = target;
          net.toHost({ t: 'vote', target });
        }
        render(true);
        return;
      }
      case 'guess': {
        const word = el.dataset.word;
        if (app.room.role === 'local') eng.pickGuess(eng.imposterId, word, now);
        else if (app.room.role === 'host') eng.pickGuess(app.me.id, word, now);
        else net.toHost({ t: 'guess', word });
        return;
      }
      case 'again':
        if (isAuthority()) eng.backToLobby();
        return;
      case 'leave':
        return leaveRoom();
      case 'invite': {
        const id = el.dataset.id;
        if (!app.room || app.room.role !== 'host') return U.toast('اعمل غرفة الأول وبعدين ابعت دعوة');
        if (net.invite(id, app.room.code)) U.toast('اتبعتت الدعوة لـ ' + id);
        return;
      }
      case 'unfriend':
        net.removeFriend(el.dataset.id);
        return;
      case 'edit-id':
      case 'reset-id':
        return resetIdentity();
      case 'del-local':
        if (eng) eng.removePlayer(el.dataset.id);
        return;
      case 'accept-invite': {
        const code = app.invite && app.invite.code;
        app.invite = null;
        RD.ui.banner(app);
        if (code) joinRoom(code);
        return;
      }
      case 'dismiss-invite':
        app.invite = null;
        RD.ui.banner(app);
        return;
    }
  });

  document.addEventListener('input', (e) => {
    if (e.target.matches && e.target.matches('[data-guess-input]')) app.draftGuess = e.target.value;
  });

  document.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-form]');
    if (!form) return;
    e.preventDefault();
    const kind = form.dataset.form;

    if (kind === 'identity') {
      const id = U.normId(form.id.value);
      const name = (form.name.value || '').trim() || id;
      if (!U.validId(id)) {
        app.error = 'الآيدي لازم من 3 لـ10 حروف إنجليزي أو أرقام';
        render(true);
        return;
      }
      U.store.set('me', { id, name });
      connectPeer({ id, name });
      return;
    }

    if (kind === 'add-friend') {
      const res = net.addFriend(form.fid.value);
      if (!res.ok) U.toast(res.err);
      else {
        form.fid.value = '';
        U.toast('اتضاف، بندور عليه');
      }
      return;
    }

    if (kind === 'd-guess') {
      const text = (form.g.value || '').trim();
      if (!text) return;
      form.g.value = '';
      app.draftGuess = '';
      if (app.room.role === 'host') app.engine.guess(app.me.id, text, Date.now());
      else net.toHost({ t: 'd-guess', text });
      return;
    }

    if (kind === 'add-local') {
      const name = (form.pname.value || '').trim();
      if (!name) return;
      if (!app.engine) return;
      const n = app.engine.players.length + 1;
      const res = app.engine.addPlayer('p' + n + '_' + U.uid(), name);
      if (!res.ok) U.toast(res.err);
      else form.pname.value = '';
      return;
    }
  });

  /* ---------- التشغيل ---------- */

  setInterval(() => {
    if (app.engine && app.room && app.room.role !== 'client') app.engine.tick(Date.now());
    RD.ui.updateClocks(app);
  }, 200);

  (function boot() {
    const saved = U.store.get('me', null);
    if (saved && saved.id && U.validId(saved.id)) connectPeer(saved);
    else render(true);
  })();
})();
