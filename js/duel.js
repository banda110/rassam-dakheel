/* وضع ١ ضد ١: واحد يرسم والتاني يخمّن بالكتابة. القواعد والحكم هنا. */
(function () {
  const RD = window.RD;

  const AR_DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;

  // تطبيع عربي متسامح: تشكيل، همزات، تاء مربوطة، ياء/ألف مقصورة، مسافات، أل التعريف.
  function normalize(input) {
    let s = String(input == null ? '' : input).trim().toLowerCase();
    s = s.replace(AR_DIACRITICS, '');
    s = s.replace(/[أإآٱ]/g, 'ا');
    s = s.replace(/ى/g, 'ي');
    s = s.replace(/ؤ/g, 'و');
    s = s.replace(/ئ/g, 'ي');
    s = s.replace(/ء/g, '');
    s = s.replace(/ة/g, 'ه');
    s = s.replace(/[^\u0621-\u064Aa-z0-9]/g, '');
    s = s.replace(/^ال/, '');
    return s;
  }

  function distance(a, b) {
    if (a === b) return 0;
    const m = a.length;
    const n = b.length;
    if (!m) return n;
    if (!n) return m;
    let prev = new Array(n + 1);
    let cur = new Array(n + 1);
    for (let j = 0; j <= n; j++) prev[j] = j;
    for (let i = 1; i <= m; i++) {
      cur[0] = i;
      for (let j = 1; j <= n; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      }
      const t = prev;
      prev = cur;
      cur = t;
    }
    return prev[n];
  }

  // correct: صح | close: قريّب | wrong: غلط | empty: فاضي
  function judge(guess, word) {
    const g = normalize(guess);
    const w = normalize(word);
    if (!g) return 'empty';
    if (!w) return 'wrong';
    if (g === w) return 'correct';
    const d = distance(g, w);
    if (d <= 1) return 'correct'; // غلطة حرف واحد بتتحسب صح
    const allowance = Math.max(2, Math.floor(w.length / 3));
    if (d <= allowance) return 'close';
    if (w.length >= 4 && g.length >= 3 && (g.includes(w) || w.includes(g))) return 'close';
    return 'wrong';
  }

  RD.duel = { normalize, distance, judge };

  class DuelEngine {
    constructor(opts = {}) {
      this.cfg = Object.assign({}, RD.config, { turnMs: 60000, target: 5, betweenMs: 3500, maxPlayers: 2 }, opts.config || {});
      this.onChange = opts.onChange || function () {};
      this.players = [];
      this.scores = {};
      this.strokes = [];
      this.openStroke = null;
      this.round = 0;
      this.phase = 'wait';
      this.winner = null;
      this.lastWord = null;
      this.phaseEndsAt = 0;
      this.phaseMs = 0;
    }

    emit() {
      this.onChange(this.state());
    }

    setPhase(phase, ms, now) {
      this.phase = phase;
      this.phaseMs = ms || 0;
      this.phaseEndsAt = ms ? now + ms : 0;
    }

    addPlayer(id, name, color) {
      if (this.players.length >= this.cfg.maxPlayers) return { ok: false, err: 'الوضع ده للاعبين اتنين بس' };
      if (this.players.some((p) => p.id === id)) return { ok: false, err: 'اللاعب موجود' };
      this.players.push({ id, name: name || id, color: color || RD.colors[this.players.length % RD.colors.length] });
      this.scores[id] = 0;
      this.emit();
      return { ok: true };
    }

    removePlayer(id) {
      this.players = this.players.filter((p) => p.id !== id);
      delete this.scores[id];
      if (this.phase !== 'wait' && this.players.length < 2) {
        this.setPhase('wait', 0, Date.now());
        this.strokes = [];
      }
      this.emit();
    }

    colorOf(id) {
      const p = this.players.find((x) => x.id === id);
      return p ? p.color : '#f5b642';
    }

    start(now) {
      if (this.players.length < 2) return { ok: false, err: 'محتاج لاعب تاني' };
      this.players.forEach((p) => (this.scores[p.id] = 0));
      this.winner = null;
      this.round = 0;
      this.nextRound(now);
      return { ok: true };
    }

    nextRound(now) {
      const [a, b] = this.players;
      if (!a || !b) {
        this.setPhase('wait', 0, now);
        return this.emit();
      }
      this.round += 1;
      this.drawerId = this.round % 2 === 1 ? a.id : b.id;
      this.guesserId = this.drawerId === a.id ? b.id : a.id;
      const round = RD.data.pickRound(this.lastWord);
      this.word = round.word;
      this.category = round.category;
      this.lastWord = round.word;
      this.strokes = [];
      this.openStroke = null;
      this.lastJudge = null;
      this.lastResult = null;
      this.setPhase('play', this.cfg.turnMs, now);
      this.emit();
    }

    /* ---------- الرسم ---------- */

    beginStroke(playerId, x, y) {
      if (this.phase !== 'play' || playerId !== this.drawerId) return false;
      this.openStroke = { p: playerId, c: this.colorOf(playerId), pts: [x, y] };
      this.strokes.push(this.openStroke);
      return true;
    }

    addPoints(playerId, pts) {
      if (this.phase !== 'play' || !this.openStroke || this.openStroke.p !== playerId) return null;
      const accepted = [];
      for (let i = 0; i + 1 < pts.length; i += 2) {
        this.openStroke.pts.push(pts[i], pts[i + 1]);
        accepted.push(pts[i], pts[i + 1]);
      }
      return accepted;
    }

    endStroke(playerId) {
      if (this.openStroke && this.openStroke.p === playerId) {
        this.openStroke = null;
        return true;
      }
      return false;
    }

    /* ---------- التخمين ---------- */

    guess(playerId, text, now) {
      if (this.phase !== 'play' || playerId !== this.guesserId) return { ok: false, err: 'مش دورك' };
      const verdict = RD.duel.judge(text, this.word);
      if (verdict === 'empty') return { ok: false, err: 'اكتب كلمة الأول' };
      if (verdict === 'correct') {
        this.scores[playerId] = (this.scores[playerId] || 0) + 1;
        this.lastJudge = null;
        this.lastResult = { correct: true, byId: playerId, word: this.word, text: text };
        if (this.scores[playerId] >= this.cfg.target) {
          this.winner = playerId;
          this.setPhase('over', 0, now);
        } else {
          this.setPhase('between', this.cfg.betweenMs, now);
        }
        this.emit();
        return { ok: true, verdict };
      }
      this.lastJudge = { byId: playerId, text: text, verdict: verdict, at: now };
      this.emit();
      return { ok: true, verdict };
    }

    tick(now) {
      if (!this.phaseEndsAt || now < this.phaseEndsAt) return;
      if (this.phase === 'play') {
        this.lastResult = { correct: false, byId: this.guesserId, word: this.word, text: '' };
        this.setPhase('between', this.cfg.betweenMs, now);
        return this.emit();
      }
      if (this.phase === 'between') {
        if (this.winner) {
          this.setPhase('over', 0, now);
          return this.emit();
        }
        return this.nextRound(now);
      }
    }

    state(now) {
      const t = now || Date.now();
      const reveal = this.phase === 'between' || this.phase === 'over';
      return {
        mode: 'duel',
        phase: this.phase,
        players: this.players.map((p) => ({ id: p.id, name: p.name, color: p.color })),
        scores: Object.assign({}, this.scores),
        round: this.round,
        drawerId: this.drawerId || null,
        guesserId: this.guesserId || null,
        msLeft: this.phaseEndsAt ? Math.max(0, this.phaseEndsAt - t) : 0,
        phaseMs: this.phaseMs,
        strokes: this.strokes,
        lastJudge: this.lastJudge,
        lastResult: this.lastResult,
        word: reveal ? this.word : null,
        category: reveal ? this.category : null,
        winner: this.winner,
        target: this.cfg.target,
      };
    }

    wordFor(playerId) {
      if (this.phase !== 'play' && this.phase !== 'between') return { word: null, category: null };
      if (playerId !== this.drawerId) return { word: null, category: null };
      return { word: this.word, category: this.category };
    }
  }

  RD.DuelEngine = DuelEngine;
})();
