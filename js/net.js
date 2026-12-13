/* الشبكة: هوية اللاعب على بروكر PeerJS العام، حضور الأصدقاء، ونقل اللعبة.
   المضيف هو المرجع: بيستقبل حركات اللاعبين ويبعت الحالة للكل. */
(function () {
  const RD = window.RD;
  const U = RD.util;
  const PREFIX = 'rd1-';

  // STUN من جوجل + TURN عام مجاني من Open Relay كخطة بديلة لو الشبكة قافلة الاتصال المباشر.
  const ICE = {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
      { urls: 'turn:openrelay.metered.ca:80', username: 'openrelayproject', credential: 'openrelayproject' },
      { urls: 'turn:openrelay.metered.ca:443', username: 'openrelayproject', credential: 'openrelayproject' },
    ],
  };

  const net = (RD.net = {
    peer: null,
    me: null,
    friends: new Map(), // id -> {id, name, online, conn}
    room: null, // {role:'host'|'client', code, conns:Map, hostConn}
    cb: {},
    _timer: null,

    /* ---------- الهوية ---------- */

    init(me) {
      this.me = me;
      return new Promise((resolve, reject) => {
        const peer = new Peer(PREFIX + me.id, { debug: 0, config: ICE });
        this.peer = peer;
        let settled = false;
        let timer = null;
        const fail = (err) => {
          if (timer) clearTimeout(timer);
          if (!settled) {
            settled = true;
            reject(err);
          } else if (this.cb.onError) this.cb.onError(err.message);
        };
        timer = setTimeout(() => fail(new Error('السيرفر مش بيرد، جرّب تاني')), 20000);

        peer.on('open', () => {
          clearTimeout(timer);
          settled = true;
          resolve(peer);
          this.startPresence();
        });
        peer.on('error', (e) => {
          if (e.type === 'unavailable-id') return fail(Object.assign(new Error('الآيدي ده محجوز، اختار غيره'), { fatal: true }));
          if (e.type === 'peer-unavailable') {
            const target = String(e.message || '').split(' ').pop().replace(PREFIX, '');
            // كود غرفة غلط: نرفض على طول بدل ما نستنى المهلة.
            if (this._joinReject && target === this._joinCode) {
              const rj = this._joinReject;
              this._joinReject = null;
              this._joinCode = null;
              rj(new Error('مفيش غرفة بالكود ده'));
            }
            if (this.cb.onUnavailable) this.cb.onUnavailable(target);
            return;
          }
          if (e.type === 'network' || e.type === 'server-error' || e.type === 'socket-error') {
            if (this.cb.onError) this.cb.onError('الاتصال بالسيرفر اتقطع، بنحاول نرجع');
            return;
          }
          if (this.cb.onError) this.cb.onError('خطأ في الشبكة: ' + e.type);
        });
        peer.on('disconnected', () => {
          try {
            peer.reconnect();
          } catch (e) {}
        });
        peer.on('connection', (conn) => this.accept(conn));
      });
    },

    startPresence() {
      if (this._timer) clearInterval(this._timer);
      this._timer = setInterval(() => {
        this.friends.forEach((rec, id) => {
          if (rec.conn && rec.conn.open) this.sendFriend(id, { t: 'ping' });
          else if (!rec.conn) this.probe(id);
        });
      }, 20000);
      this.friends.forEach((rec, id) => this.probe(id));
    },

    /* ---------- الأصدقاء ---------- */

    loadFriends() {
      const ids = U.store.get('friends', []);
      ids.forEach((id) => this.friends.set(id, { id, name: id, online: false, conn: null }));
      return this.listFriends();
    },

    listFriends() {
      return Array.from(this.friends.values()).map((r) => ({ id: r.id, name: r.name || r.id, online: !!r.online }));
    },

    saveFriends() {
      U.store.set('friends', Array.from(this.friends.keys()));
    },

    addFriend(rawId) {
      const id = U.normId(rawId);
      if (!U.validId(id)) return { ok: false, err: 'الآيدي من 3 لـ10 حروف وأرقام' };
      if (this.me && id === this.me.id) return { ok: false, err: 'ده آيديك انت' };
      if (this.friends.has(id)) return { ok: false, err: 'موجود في قائمة أصحابك' };
      if (this.friends.size >= 40) return { ok: false, err: 'قائمة الأصدقاء مليانة' };
      this.friends.set(id, { id, name: id, online: false, conn: null });
      this.saveFriends();
      this.probe(id);
      return { ok: true };
    },

    removeFriend(id) {
      const rec = this.friends.get(id);
      if (rec && rec.conn) {
        try {
          rec.conn.close();
        } catch (e) {}
      }
      this.friends.delete(id);
      this.saveFriends();
      this.emitFriends();
    },

    probe(id) {
      const rec = this.friends.get(id);
      if (!rec || rec.conn || !this.peer || !this.peer.open) return;
      let conn;
      try {
        conn = this.peer.connect(PREFIX + id, { reliable: true, metadata: { kind: 'friend', id: this.me.id, name: this.me.name } });
      } catch (e) {
        return;
      }
      rec.conn = conn;
      const timer = setTimeout(() => {
        if (!conn.open) {
          rec.conn = null;
          rec.online = false;
          try {
            conn.close();
          } catch (e) {}
          this.emitFriends();
        }
      }, 9000);
      conn.on('open', () => {
        clearTimeout(timer);
        rec.online = true;
        conn.send({ t: 'hello', id: this.me.id, name: this.me.name });
        this.emitFriends();
      });
      conn.on('data', (d) => this.onFriendData(id, d));
      const off = () => {
        clearTimeout(timer);
        rec.online = false;
        rec.conn = null;
        this.emitFriends();
      };
      conn.on('close', off);
      conn.on('error', off);
    },

    onFriendData(id, d) {
      if (!d) return;
      const rec = this.friends.get(id);
      if (d.t === 'hello') {
        if (rec) {
          rec.online = true;
          if (d.name) rec.name = d.name;
        }
        this.emitFriends();
      } else if (d.t === 'invite' && this.cb.onInvite) {
        this.cb.onInvite(id, (rec && rec.name) || id, d.code);
      }
    },

    sendFriend(id, msg) {
      const rec = this.friends.get(id);
      if (rec && rec.conn && rec.conn.open) {
        try {
          rec.conn.send(msg);
        } catch (e) {}
      }
    },

    invite(id, code) {
      const rec = this.friends.get(id);
      if (!rec || !rec.conn || !rec.conn.open) return false;
      this.sendFriend(id, { t: 'invite', code });
      return true;
    },

    emitFriends() {
      if (this.cb.onFriends) this.cb.onFriends(this.listFriends());
    },

    /* ---------- استقبال أي اتصال ---------- */

    accept(conn) {
      const meta = conn.metadata || {};
      const onOpen = (fn) => (conn.open ? fn() : conn.on('open', fn));

      if (meta.kind === 'friend') {
        const id = U.normId(meta.id || '');
        if (!id) return;
        let rec = this.friends.get(id);
        if (!rec) {
          rec = { id, name: meta.name || id, online: true, conn: null };
          this.friends.set(id, rec);
          this.saveFriends();
        }
        rec.conn = conn;
        rec.online = true;
        onOpen(() => {
          conn.send({ t: 'hello', id: this.me.id, name: this.me.name });
          this.emitFriends();
        });
        conn.on('data', (d) => this.onFriendData(id, d));
        const off = () => {
          rec.online = false;
          rec.conn = null;
          this.emitFriends();
        };
        conn.on('close', off);
        conn.on('error', off);
        return;
      }

      // لاعب داخل غرفة
      if (!this.room || this.room.role !== 'host') {
        onOpen(() => {
          conn.send({ t: 'reject', reason: 'الغرفة دي مش مفتوحة' });
          setTimeout(() => conn.close(), 400);
        });
        return;
      }
      onOpen(() => {
        const res = this.cb.onJoinRequest ? this.cb.onJoinRequest(meta.id, meta.name) : { ok: false, err: 'مش متاح' };
        if (!res.ok) {
          conn.send({ t: 'reject', reason: res.err || 'مش قادر تنضم' });
          setTimeout(() => conn.close(), 400);
          return;
        }
        this.room.conns.set(meta.id, conn);
        conn.send({ t: 'welcome', code: this.room.code, mode: this.room.mode || 'impostor' });
        if (this.cb.onPlayerJoined) this.cb.onPlayerJoined(meta.id);
      });
      conn.on('data', (d) => {
        if (this.cb.onClientData) this.cb.onClientData(meta.id, d);
      });
      const gone = () => {
        if (this.room && this.room.conns.get(meta.id) === conn) {
          this.room.conns.delete(meta.id);
          if (this.cb.onPlayerLeft) this.cb.onPlayerLeft(meta.id);
        }
      };
      conn.on('close', gone);
      conn.on('error', gone);
    },

    /* ---------- المضيف ---------- */

    host(code, mode) {
      this.room = { role: 'host', code, mode: mode || 'impostor', conns: new Map() };
    },

    send(id, msg) {
      const conn = this.room && this.room.conns.get(id);
      if (conn && conn.open) {
        try {
          conn.send(msg);
        } catch (e) {}
      }
    },

    broadcast(msg, exceptId) {
      if (!this.room || this.room.role !== 'host') return;
      this.room.conns.forEach((conn, id) => {
        if (id === exceptId) return;
        if (conn.open) {
          try {
            conn.send(msg);
          } catch (e) {}
        }
      });
    },

    /* ---------- العميل ---------- */

    join(code) {
      return new Promise((resolve, reject) => {
        const conn = this.peer.connect(PREFIX + code, {
          reliable: true,
          metadata: { kind: 'player', id: this.me.id, name: this.me.name },
        });
        this.room = { role: 'client', code, hostConn: conn };
        this._joinCode = code;
        this._joinReject = reject;
        let done = false;
        const clearJoin = () => {
          this._joinReject = null;
          this._joinCode = null;
        };
        const timer = setTimeout(() => {
          if (!done) {
            done = true;
            clearJoin();
            try {
              conn.close();
            } catch (e) {}
            reject(new Error('الغرفة مش بترد'));
          }
        }, 18000);
        conn.on('open', () => conn.send({ t: 'hello', id: this.me.id, name: this.me.name }));
        conn.on('data', (d) => {
          if (d.t === 'welcome') {
            done = true;
            clearTimeout(timer);
            clearJoin();
            resolve({ code: d.code, mode: d.mode || 'impostor' });
          } else if (d.t === 'reject') {
            done = true;
            clearTimeout(timer);
            clearJoin();
            reject(new Error(d.reason || 'الغرفة رفضت'));
          } else if (this.cb.onHostData) this.cb.onHostData(d);
        });
        conn.on('close', () => {
          clearTimeout(timer);
          if (!done) {
            done = true;
            reject(new Error('الاتصال بالغرفة اتقفل'));
          } else if (this.cb.onClosed) this.cb.onClosed();
        });
        conn.on('error', () => {
          if (!done) {
            done = true;
            clearTimeout(timer);
            reject(new Error('مش قادر أوصل للغرفة'));
          }
        });
      });
    },

    toHost(msg) {
      const conn = this.room && this.room.hostConn;
      if (conn && conn.open) {
        try {
          conn.send(msg);
        } catch (e) {}
      }
    },

    /* ---------- خروج ---------- */

    leave() {
      if (!this.room) return;
      if (this.room.role === 'host') {
        this.broadcast({ t: 'closed' });
        this.room.conns.forEach((c) => {
          try {
            c.close();
          } catch (e) {}
        });
      } else if (this.room.hostConn) {
        try {
          this.room.hostConn.send({ t: 'leave' });
          this.room.hostConn.close();
        } catch (e) {}
      }
      this.room = null;
    },
  });
})();
