/* محرك اللعبة: كل القواعد في مكان واحد، من غير DOM ومن غير شبكة.
   بيشتغل على جهاز المضيف (أو محليًا في وضع الجوال الواحد) وبيبعث snapshot للحالة. */
(function () {
  const RD = window.RD;
  const U = RD.util;

  class Engine {
    constructor(opts = {}) {
      this.cfg = Object.assign({}, RD.config, opts.config || {});
      this.mode = opts.mode || 'multi'; // multi | single
      this.code = opts.code || '';
      this.hostId = opts.hostId || '';
      this.onChange = opts.onChange || function () {};
      this.players = [];
      this.lastWord = null;
      this.turnStartedAt = 0;
      this.resetGame();
    }

    resetGame() {
      this.phase = 'lobby';
      this.word = null;
      this.category = null;
      this.decoys = [];
      this.imposterId = null;
      this.order = [];
      this.turnIndex = 0;
      this.totalTurns = 0;
      this.currentPlayerId = null;
      this.round = 1;
      this.strokes = [];
      this.inkUsed = 0;
      this.openStroke = null;
      this.votes = {};
      this.finalVotes = {};
      this.voteRound = 1;
      this.candidates = [];
      this.accusedId = null;
      this.guessWords = [];
      this.guessResult = null;
      this.winner = null;
      this.reason = '';
      this.phaseEndsAt = 0;
      this.phaseMs = 0;
      this.revealed = {};
    }

    emit() {
      this.onChange(this.state());
    }

    setPhase(phase, ms, now) {
      this.phase = phase;
      this.phaseMs = ms || 0;
      this.phaseEndsAt = ms ? now + ms : 0;
    }

    /* ---------- اللاعبون ---------- */

    addPlayer(id, name) {
      if (this.phase !== 'lobby') return { ok: false, err: 'اللعبة بدأت خلاص' };
      if (this.players.length >= this.cfg.maxPlayers) return { ok: false, err: 'الغرفة مليانة (١٠ لاعبين)' };
      if (this.players.some((p) => p.id === id)) return { ok: false, err: 'اللاعب موجود' };
      this.players.push({
        id,
        name: name || id,
        color: RD.colors[this.players.length % RD.colors.length],
        online: true,
      });
      this.emit();
      return { ok: true };
    }

    removePlayer(id) {
      if (this.phase === 'lobby') this.players = this.players.filter((p) => p.id !== id);
      else {
        const p = this.players.find((x) => x.id === id);
        if (p) p.online = false;
      }
      this.emit();
    }

    setOnline(id, online) {
      const p = this.players.find((x) => x.id === id);
      if (p && p.online !== online) {
        p.online = online;
        this.emit();
      }
    }

    colorOf(id) {
      const p = this.players.find((x) => x.id === id);
      return p ? p.color : '#ffffff';
    }

    /* ---------- البداية والبطاقات ---------- */

    start(now) {
      if (this.phase !== 'lobby') return { ok: false, err: 'اللعبة بدأت خلاص' };
      if (this.players.length < this.cfg.minPlayers) {
        return { ok: false, err: 'لازم ' + this.cfg.minPlayers + ' لاعبين على الأقل' };
      }
      const round = RD.data.pickRound(this.lastWord);
      this.word = round.word;
      this.category = round.category;
      this.decoys = round.decoys;
      this.lastWord = round.word;
      this.imposterId = U.pick(this.players).id;
      this.order = U.shuffle(this.players.map((p) => p.id));
      this.totalTurns = this.order.length * 2;
      this.turnIndex = 0;
      this.strokes = [];
      this.inkUsed = 0;
      this.openStroke = null;
      this.revealed = {};
      this.votes = {};
      this.finalVotes = {};
      this.voteRound = 1;
      this.candidates = [];
      this.accusedId = null;
      this.guessWords = [];
      this.guessResult = null;
      this.winner = null;
      this.reason = '';
      this.setPhase('reveal', 0, now);
      this.emit();
      return { ok: true };
    }

    cardFor(id) {
      if (!this.word || this.phase === 'lobby') return null;
      if (id === this.imposterId) return { imposter: true, category: this.category };
      return { imposter: false, word: this.word, category: this.category };
    }

    ackReveal(id, now) {
      if (this.phase !== 'reveal') return;
      this.revealed[id] = true;
      const waiting = this.players.filter((p) => p.online).map((p) => p.id);
      if (waiting.every((x) => this.revealed[x])) this.beginTurn(now);
      else this.emit();
    }

    /* ---------- الرسم ---------- */

    beginTurn(now) {
      if (this.turnIndex >= this.totalTurns) return this.beginDiscuss(now);
      this.currentPlayerId = this.order[this.turnIndex % this.order.length];
      this.round = Math.floor(this.turnIndex / this.order.length) + 1;
      this.inkUsed = 0;
      this.openStroke = null;
      this.turnStartedAt = now;
      this.setPhase('draw', this.cfg.turnMs, now);
      this.emit();
    }

    nextTurn(now) {
      this.openStroke = null;
      this.turnIndex += 1;
      this.beginTurn(now);
    }

    skipTurn(now) {
      if (this.phase !== 'draw') return;
      this.nextTurn(now);
    }

    beginStroke(playerId, x, y) {
      if (this.phase !== 'draw' || playerId !== this.currentPlayerId) return false;
      this.openStroke = { p: playerId, c: this.colorOf(playerId), pts: [x, y] };
      this.strokes.push(this.openStroke);
      return true;
    }

    // بترجع النقط اللي اتقبلت (فاضية يعني الحبر خلص أو مش دوره).
    addPoints(playerId, pts) {
      if (this.phase !== 'draw' || !this.openStroke || this.openStroke.p !== playerId) return null;
      const s = this.openStroke;
      const accepted = [];
      for (let i = 0; i + 1 < pts.length; i += 2) {
        const px = s.pts[s.pts.length - 2];
        const py = s.pts[s.pts.length - 1];
        const d = Math.hypot(pts[i] - px, pts[i + 1] - py);
        if (this.inkUsed + d > this.cfg.inkLimit) {
          this.inkUsed = this.cfg.inkLimit;
          this.openStroke = null;
          return accepted;
        }
        this.inkUsed += d;
        s.pts.push(pts[i], pts[i + 1]);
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

    /* ---------- النقاش والتصويت ---------- */

    beginDiscuss(now) {
      this.openStroke = null;
      this.setPhase('discuss', this.cfg.discussMs, now);
      this.emit();
    }

    extendDiscuss(now) {
      if (this.phase !== 'discuss') return;
      this.phaseEndsAt = Math.max(this.phaseEndsAt, now) + this.cfg.extendMs;
      this.phaseMs += this.cfg.extendMs;
      this.emit();
    }

    beginVote(now) {
      this.votes = {};
      this.voteRound = 1;
      this.candidates = [];
      this.setPhase('vote', this.cfg.voteMs, now);
      this.emit();
    }

    vote(voterId, targetId, now) {
      if (this.phase !== 'vote' && this.phase !== 'tiebreak') return { ok: false, err: 'مش وقت التصويت' };
      if (voterId === targetId) return { ok: false, err: 'مش ينفع تصوّت لنفسك' };
      if (this.phase === 'tiebreak' && !this.candidates.includes(targetId)) {
        return { ok: false, err: 'التصويت بين الاتنين بس' };
      }
      if (this.mode === 'multi' && !this.players.some((p) => p.id === voterId && p.online)) {
        return { ok: false, err: 'اللاعب مش موجود' };
      }
      this.votes[voterId] = targetId;
      if (this.allVoted()) this.resolveVotes(now);
      else this.emit();
      return { ok: true };
    }

    allVoted() {
      if (this.mode === 'single') return Object.keys(this.votes).length > 0;
      return this.players.filter((p) => p.online).every((p) => this.votes[p.id]);
    }

    resolveVotes(now) {
      const tally = {};
      Object.values(this.votes).forEach((t) => {
        tally[t] = (tally[t] || 0) + 1;
      });
      const total = Object.keys(this.votes).length;
      this.finalVotes = Object.assign({}, this.votes);
      if (!total) return this.finish('imposter', 'محدش صوّت', now);

      const top = Math.max.apply(null, Object.values(tally));
      const leaders = Object.keys(tally).filter((id) => tally[id] === top);

      if (leaders.length === 1) {
        this.accusedId = leaders[0];
        if (this.accusedId === this.imposterId) return this.beginLastChance(now);
        return this.finish('imposter', 'صوّتوا على بريء', now);
      }
      if (leaders.length === 2 && this.voteRound === 1) {
        this.voteRound = 2;
        this.candidates = leaders;
        this.votes = {};
        this.setPhase('tiebreak', this.cfg.tiebreakMs, now);
        return this.emit();
      }
      return this.finish('imposter', 'تعادل في الأصوات', now);
    }

    beginLastChance(now) {
      this.guessWords = U.shuffle([this.word].concat(this.decoys));
      this.setPhase('lastchance', this.cfg.guessMs, now);
      this.emit();
    }

    pickGuess(playerId, word, now) {
      if (this.phase !== 'lastchance') return { ok: false, err: 'مش وقتها' };
      if (playerId !== this.imposterId) return { ok: false, err: 'الدخيل بس اللي يخمّن' };
      if (!this.guessWords.includes(word)) return { ok: false, err: 'كلمة مش من الاختيارات' };
      this.guessResult = { picked: word, correct: word === this.word };
      if (word === this.word) return this.finish('imposter', 'الدخيل عرف الكلمة', now);
      return this.finish('room', 'الدخيل غلط في الكلمة', now);
    }

    finish(winner, reason, now) {
      this.winner = winner;
      this.reason = reason;
      this.openStroke = null;
      this.setPhase('result', 0, now);
      this.emit();
    }

    backToLobby() {
      const players = this.players.filter((p) => p.online);
      this.resetGame();
      this.players = players;
      this.emit();
    }

    /* ---------- المؤقّت ---------- */

    tick(now) {
      if (!this.phaseEndsAt) return;
      if (this.phase === 'draw' && this.currentPlayerId) {
        const cur = this.players.find((p) => p.id === this.currentPlayerId);
        if (cur && !cur.online && now - this.turnStartedAt > 3000) return this.nextTurn(now);
      }
      if (now < this.phaseEndsAt) return;
      if (this.phase === 'draw') return this.nextTurn(now);
      if (this.phase === 'discuss') return this.beginVote(now);
      if (this.phase === 'vote' || this.phase === 'tiebreak') return this.resolveVotes(now);
      if (this.phase === 'lastchance') return this.finish('room', 'الدخيل سكت لحد ما الوقت خلص', now);
    }

    /* ---------- الحالة اللي بتتبعت ---------- */

    state(now) {
      const t = now || Date.now();
      return {
        code: this.code,
        mode: this.mode,
        hostId: this.hostId,
        phase: this.phase,
        players: this.players.map((p) => ({ id: p.id, name: p.name, color: p.color, online: p.online })),
        order: this.order.slice(),
        round: this.round,
        turnIndex: this.turnIndex,
        totalTurns: this.totalTurns,
        currentPlayerId: this.currentPlayerId,
        msLeft: this.phaseEndsAt ? Math.max(0, this.phaseEndsAt - t) : 0,
        phaseMs: this.phaseMs,
        strokes: this.strokes,
        inkUsed: Math.round(this.inkUsed),
        inkLimit: this.cfg.inkLimit,
        category: this.category,
        votedBy: this.players.filter((p) => this.votes[p.id]).map((p) => p.id),
        voteRound: this.voteRound,
        candidates: this.candidates.slice(),
        guessWords: this.phase === 'lastchance' ? this.guessWords : [],
        minPlayers: this.cfg.minPlayers,
        maxPlayers: this.cfg.maxPlayers,
        result:
          this.phase === 'result'
            ? {
                winner: this.winner,
                reason: this.reason,
                imposterId: this.imposterId,
                word: this.word,
                category: this.category,
                votes: this.finalVotes,
                accusedId: this.accusedId,
                guessResult: this.guessResult,
              }
            : null,
      };
    }
  }

  RD.Engine = Engine;
})();
