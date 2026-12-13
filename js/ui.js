/* الواجهة: بترسم الشاشة حسب الحالة، من غير أي منطق لعبة. */
(function () {
  const RD = window.RD;
  const U = RD.util;
  const esc = U.esc;
  const ui = (RD.ui = {});

  const dot = (color) => '<span class="dot" style="background:' + color + '"></span>';
  const nameOf = (app, id) => {
    const p = app.state && app.state.players.find((x) => x.id === id);
    return p ? p.name : id;
  };
  const colorOf = (app, id) => {
    const p = app.state && app.state.players.find((x) => x.id === id);
    return p ? p.color : '#888';
  };

  ui.render = function (app) {
    const el = U.$('#screen');
    if (!el) return;
    let html;
    if (!app.me) html = setup(app);
    else if (!app.netReady) html = connecting(app);
    else if (app.view === 'home') html = home(app);
    else if (app.state && app.room && app.room.mode === 'duel') html = duel(app);
    else if (app.state) html = room(app);
    else html = loadingRoom(app);
    el.innerHTML = html;
  };

  /* ---------- الإعداد ---------- */

  function setup(app) {
    const saved = app.draft || {};
    return (
      '<div class="hero">' +
      '<h1>الرسّام الدخيل</h1>' +
      '<p>لعبة سهرة بالرسم. الكلمة السرية مع الكل إلا واحد — وهو الدخيل.</p>' +
      '</div>' +
      '<form class="card" data-form="identity">' +
      '<label class="lbl" for="f-id">آيديك</label>' +
      '<input id="f-id" name="id" value="' + esc(saved.id || '') + '" placeholder="مثال: ALI724" maxlength="10" autocapitalize="characters" autocomplete="off" spellcheck="false">' +
      '<p class="hint">من 3 لـ10 حروف إنجليزي وأرقام. بيكتبه انت بنفسك، وأصحابك بيضيفوك بيه.</p>' +
      '<label class="lbl" for="f-name">اسمك</label>' +
      '<input id="f-name" name="name" value="' + esc(saved.name || '') + '" placeholder="الاسم اللي يشوفوه" maxlength="18" autocomplete="off">' +
      '<button class="btn primary" type="submit">يلا</button>' +
      (app.error ? '<p class="err">' + esc(app.error) + '</p>' : '') +
      '</form>'
    );
  }

  function connecting(app) {
    return (
      '<div class="card center">' +
      '<div class="spinner"></div>' +
      '<p>بنجهّز آيديك <b>' + esc(app.me.id) + '</b>…</p>' +
      (app.error ? '<p class="err">' + esc(app.error) + '</p><button class="btn" data-act="reset-id">غيّر الآيدي</button>' : '') +
      '</div>'
    );
  }

  /* ---------- الرئيسية ---------- */

  function home(app) {
    const friends = app.friends.length
      ? app.friends
          .map(
            (f) =>
              '<li class="friend">' +
              '<span class="dot ' + (f.online ? 'on' : 'off') + '"></span>' +
              '<span class="fid">' + esc(f.id) + '</span>' +
              '<span class="fstate">' + (f.online ? 'موجود' : 'مش موجود') + '</span>' +
              '<button class="mini" data-act="invite" data-id="' + esc(f.id) + '"' + (f.online ? '' : ' disabled') + '>دعوة</button>' +
              '<button class="mini ghost" data-act="unfriend" data-id="' + esc(f.id) + '">حذف</button>' +
              '</li>'
          )
          .join('')
      : '<li class="muted">لسه مفيش أصحاب. ضيف آيدي صاحبك تحت.</li>';

    return (
      '<div class="me-bar">' +
      '<span class="muted">آيديك</span><b class="myid">' + esc(app.me.id) + '</b>' +
      '<span class="muted">اسمك</span><b>' + esc(app.me.name) + '</b>' +
      '<button class="mini ghost" data-act="edit-id">تغيير</button>' +
      '</div>' +
      '<div class="card">' +
      '<button class="btn primary" data-act="create-room">اعمل غرفة</button>' +
      '<div class="row">' +
      '<input data-input="joincode" placeholder="كود الغرفة" maxlength="10" autocapitalize="characters" autocomplete="off">' +
      '<button class="btn" data-act="join-room">انضم</button>' +
      '</div>' +
      '<button class="btn" data-act="duel">واحد ضد واحد — ارسم وخمّن</button>' +
      '<p class="hint">واحد يرسم والتاني يخمّن بالكتابة: 60 ثانية لكل دور، وأول واحد يوصل 5 نقاط يكسب.</p>' +
      '<button class="btn ghost" data-act="single">لعبة على جوال واحد</button>' +
      '<p class="hint">على جوال واحد: كل اللاعبين معاك على نفس الجهاز، من غير إنترنت.</p>' +
      '</div>' +
      '<div class="card">' +
      '<div class="lbl">أصدقائي</div>' +
      '<form class="row" data-form="add-friend">' +
      '<input name="fid" placeholder="آيدي صاحبك" maxlength="10" autocapitalize="characters" autocomplete="off">' +
      '<button class="btn" type="submit">ضيف</button>' +
      '</form>' +
      '<ul class="friends">' + friends + '</ul>' +
      '</div>'
    );
  }

  function loadingRoom(app) {
    return (
      '<div class="card center"><div class="spinner"></div><p>بندخل غرفة <b>' + esc(app.room ? app.room.code : '') + '</b>…</p>' +
      '<button class="btn ghost" data-act="leave">إلغاء</button></div>'
    );
  }

  /* ---------- الغرفة ---------- */

  function room(app) {
    const s = app.state;
    const head =
      '<div class="me-bar small">' +
      '<span class="muted">الغرفة</span><b class="myid">' + esc(s.code || '') + '</b>' +
      '<span class="muted">آيديك</span><b>' + esc(app.me.id) + '</b>' +
      '</div>';
    return head + phaseScreen(app, s);
  }

  function phaseScreen(app, s) {
    switch (s.phase) {
      case 'lobby':
        return lobby(app, s);
      case 'reveal':
        return reveal(app, s);
      case 'draw':
        return draw(app, s);
      case 'discuss':
        return discuss(app, s);
      case 'vote':
      case 'tiebreak':
        return vote(app, s);
      case 'lastchance':
        return lastChance(app, s);
      case 'result':
        return result(app, s);
      default:
        return '<div class="card center"><p>…</p></div>';
    }
  }

  function playerList(app, s, extra) {
    return (
      '<ul class="players">' +
      s.players
        .map((p) => {
          const me = p.id === app.me.id ? ' (انت)' : '';
          const host = p.id === s.hostId ? ' <span class="tag">المضيف</span>' : '';
          return (
            '<li' + (p.online ? '' : ' class="off"') + '>' + dot(p.color) + '<span>' + esc(p.name) + me + host + '</span>' +
            (extra ? extra(p) : '') + '</li>'
          );
        })
        .join('') +
      '</ul>'
    );
  }

  function lobby(app, s) {
    const isHost = app.room.role === 'host';
    const isLocal = app.room.role === 'local';
    const canStart = s.players.length >= s.minPlayers;
    const link = RD.shareLink ? RD.shareLink(s.code) : s.code;

    if (isLocal) {
      return (
        '<div class="card">' +
        '<div class="lbl">لاعبين الجوال الواحد <span class="muted">' + s.players.length + '/' + s.maxPlayers + '</span></div>' +
        playerList(app, s, (p) => (s.players.length > 2 ? '<button class="mini ghost" data-act="del-local" data-id="' + esc(p.id) + '">حذف</button>' : '')) +
        '<form class="row" data-form="add-local"><input name="pname" placeholder="اسم اللاعب" maxlength="18"><button class="btn" type="submit">ضيف</button></form>' +
        '<p class="hint">محتاجين ' + s.minPlayers + ' لاعبين على الأقل. الجوال بيلف بينكم عشان كل واحد يشوف بطاقته.</p>' +
        '<button class="btn primary" data-act="start"' + (canStart ? '' : ' disabled') + '>ابدأ اللعبة</button>' +
        '<button class="btn ghost" data-act="leave">رجوع</button>' +
        '</div>'
      );
    }

    return (
      '<div class="card">' +
      '<div class="lbl">كود الغرفة</div>' +
      '<div class="code">' + esc(s.code) + '</div>' +
      '<div class="row"><div class="linkbox" data-selectable dir="ltr">' + esc(link) + '</div><button class="btn" data-act="copy-link">انسخ</button></div>' +
      '<p class="hint">ابعت اللينك ده لأصحابك، أو خليهم يدخلوا الكود من عندهم.</p>' +
      '</div>' +
      '<div class="card">' +
      '<div class="lbl">اللاعبين <span class="muted">' + s.players.length + '/' + s.maxPlayers + '</span></div>' +
      playerList(app, s) +
      (isHost
        ? '<button class="btn primary" data-act="start"' + (canStart ? '' : ' disabled') + '>ابدأ اللعبة</button>' +
          '<p class="hint">' + (canStart ? 'يلا بينا.' : 'لازم ' + s.minPlayers + ' لاعبين على الأقل.') + '</p>' +
          '<button class="btn ghost" data-act="leave">اقفل الغرفة</button>'
        : '<p class="hint">مستنيين المضيف يبدأ.</p><button class="btn ghost" data-act="leave">خروج</button>') +
      '</div>' +
      (isHost && app.friends.length
        ? '<div class="card"><div class="lbl">دعوة أصحابك</div><ul class="friends">' +
          app.friends.map((f) => '<li class="friend"><span class="dot ' + (f.online ? 'on' : 'off') + '"></span><span class="fid">' + esc(f.id) + '</span><span class="fstate">' + (f.online ? 'موجود' : 'مش موجود') + '</span><button class="mini" data-act="invite" data-id="' + esc(f.id) + '"' + (f.online ? '' : ' disabled') + '>دعوة</button></li>').join('') +
          '</ul></div>'
        : '')
    );
  }

  function reveal(app, s) {
    const single = app.room.role === 'local';
    let who = null;
    if (single) {
      const pending = s.order.filter((id) => !app.revealedIds.has(id));
      who = pending.length ? pending[0] : null;
    }
    const card = app.flipped ? app.card : null;

    if (single && !card) {
      return (
        '<div class="card center">' +
        '<div class="lbl">بطاقة سرية</div>' +
        '<h2>' + (who ? esc(nameOf(app, who)) : '') + '</h2>' +
        '<p>خد الجوال في إيدك، واتأكد إن محدش شايف الشاشة.</p>' +
        '<button class="btn primary" data-act="flip">اعرض بطاقتي</button>' +
        '</div>'
      );
    }
    if (!card) {
      return (
        '<div class="card center">' +
        '<div class="lbl">بطاقتك</div>' +
        '<p>شوف كلمتك من غير ما حد يشوف الشاشة.</p>' +
        '<button class="btn primary" data-act="flip">اعرض بطاقتي</button>' +
        '</div>'
      );
    }
    const body = card.imposter
      ? '<div class="card-face imposter"><div class="tag-big">انت الدخيل</div><p>الفئة: <b>' + esc(card.category) + '</b></p><p class="hint">مش عارف الكلمة. ارسم حاجة تناسب الفئة وخلّي شكلك طبيعي.</p></div>'
      : '<div class="card-face"><div class="tag-big">الكلمة</div><div class="word-big">' + esc(card.word) + '</div><p>الفئة: <b>' + esc(card.category) + '</b></p><p class="hint">ارسموها من غير ما تكتبوها.</p></div>';

    return (
      '<div class="card center">' + body +
      '<button class="btn primary" data-act="card-ok">' + (single ? 'تمام، اقفلها' : 'تمام') + '</button>' +
      '</div>'
    );
  }

  function draw(app, s) {
    const isDrawer = s.mode === 'single' || s.currentPlayerId === app.me.id;
    const isHost = app.room.role === 'host';
    const multi = app.room.role !== 'local';
    let word = '';
    if (isDrawer) {
      if (multi && app.card && app.card.imposter) {
        word = '<div class="word-hint">انت الدخيل — الفئة: <b>' + esc(app.card.category) + '</b></div>';
      } else if (multi && app.card && app.card.word) {
        word = '<div class="word-hint">الكلمة: <b>' + esc(app.card.word) + '</b></div>';
      } else if (!multi) {
        word = '<div class="word-hint">الفئة: <b>' + esc(s.category) + '</b></div>';
      }
    }
    return (
      '<div class="bar">' +
      '<span>الجولة <b>' + s.round + '</b>/2</span>' +
      '<span class="timer" data-timer>' + U.fmt(s.msLeft) + '</span>' +
      '</div>' +
      '<div class="turn">' + dot(colorOf(app, s.currentPlayerId)) +
      '<span>دور <b>' + esc(nameOf(app, s.currentPlayerId)) + '</b>' + (isDrawer ? ' — ارسم انت' : '') + '</span></div>' +
      word +
      '<canvas id="board" width="1000" height="700"></canvas>' +
      '<div class="ink"><div class="ink-fill" data-ink style="width:100%"></div></div>' +
      '<div class="row actions">' +
      (isDrawer ? '<button class="btn primary" data-act="done">خلّصت</button>' : '') +
      (isHost && !isDrawer ? '<button class="btn ghost" data-act="skip">تخطي الدور</button>' : '') +
      '</div>'
    );
  }

  function discuss(app, s) {
    const isHost = app.room.role !== 'client';
    return (
      '<div class="card center">' +
      '<div class="lbl">وقت الكلام</div>' +
      '<div class="timer big" data-timer>' + U.fmt(s.msLeft) + '</div>' +
      '<p>اتكلموا: مين رسمه مش منطقي؟ ومين كان بيدور حول الكلمة؟</p>' +
      playerList(app, s) +
      '<div class="row">' +
      (isHost ? '<button class="btn" data-act="extend">+30 ثانية</button><button class="btn primary" data-act="tovote">يلا نصوّت</button>' : '<p class="hint">المضيف هو اللي بيحوّل للتصويت.</p>') +
      '</div>' +
      '</div>'
    );
  }

  function vote(app, s) {
    const tiebreak = s.phase === 'tiebreak';
    const pool = (tiebreak ? s.candidates : s.players.map((p) => p.id)).filter((id) => id !== app.me.id);
    const voted = app.myVote;
    const total = s.mode === 'single' ? 1 : s.players.filter((p) => p.online).length;
    const buttons = pool
      .map((id) => '<button class="vote" data-act="vote" data-id="' + esc(id) + '"' + (voted ? ' disabled' : '') + '>' + dot(colorOf(app, id)) + '<span>' + esc(nameOf(app, id)) + '</span></button>')
      .join('');
    return (
      '<div class="card">' +
      '<div class="lbl">' + (tiebreak ? 'تعادل — تصويت تاني بين الاتنين' : 'مين الدخيل؟') + '</div>' +
      '<div class="timer" data-timer>' + U.fmt(s.msLeft) + '</div>' +
      '<div class="vote-grid">' + buttons + '</div>' +
      '<p class="hint">' + (voted ? 'صوّتت على ' + esc(nameOf(app, voted)) + ' — مستنيين الباقي (' + s.votedBy.length + '/' + total + ')' : 'كل واحد يصوّت لوحده. ' + s.votedBy.length + '/' + total + ' صوّتوا') + '</p>' +
      '</div>'
    );
  }

  function lastChance(app, s) {
    // على جوال واحد الجهاز هو اللي بيخمّن، لأن اللي ماسكه هو الدخيل.
    const imposter = s.mode === 'single' || !!(app.card && app.card.imposter);
    if (!imposter) {
      return (
        '<div class="card center">' +
        '<div class="lbl">فرصة الدخيل الأخيرة</div>' +
        '<p>انكشف! بيدوّر على الكلمة الصح من 6 كلمات.</p>' +
        '<div class="timer big" data-timer>' + U.fmt(s.msLeft) + '</div>' +
        '<p class="hint">استنوا لحد ما يختار.</p>' +
        '</div>'
      );
    }
    return (
      '<div class="card">' +
      '<div class="lbl">فرصتك الأخيرة</div>' +
      '<p>اختار الكلمة الصح من 6. لو عرفتها كسبت، لو غلطت الغرفة كسبت.</p>' +
      '<div class="timer" data-timer>' + U.fmt(s.msLeft) + '</div>' +
      '<div class="guess-grid">' +
      s.guessWords.map((w) => '<button class="btn guess" data-act="guess" data-word="' + esc(w) + '">' + esc(w) + '</button>').join('') +
      '</div></div>'
    );
  }

  function result(app, s) {
    const r = s.result;
    const isHost = app.room.role !== 'client';
    const roomWon = r.winner === 'room';
    const votes = Object.keys(r.votes || {});
    return (
      '<div class="card center result ' + (roomWon ? 'win-room' : 'win-imposter') + '">' +
      '<div class="verdict">' + (roomWon ? 'الغرفة كسبت' : 'الدخيل كسب') + '</div>' +
      '<p class="reason">' + esc(r.reason) + '</p>' +
      '<div class="reveal-rows">' +
      '<div>الدخيل: <b>' + esc(nameOf(app, r.imposterId)) + '</b></div>' +
      '<div>الكلمة: <b>' + esc(r.word) + '</b> <span class="muted">(' + esc(r.category) + ')</span></div>' +
      (r.guessResult ? '<div>تخمين الدخيل: <b>' + esc(r.guessResult.picked) + '</b> — ' + (r.guessResult.correct ? 'صح' : 'غلط') + '</div>' : '') +
      '</div>' +
      (votes.length
        ? '<ul class="votes">' + votes.map((v) => '<li>' + (v === '__room__' ? 'الغرفة كلها' : esc(nameOf(app, v))) + ' صوّت على <b>' + esc(nameOf(app, r.votes[v])) + '</b></li>').join('') + '</ul>'
        : '<p class="hint">محدش صوّت.</p>') +
      '<div class="row">' +
      (isHost ? '<button class="btn primary" data-act="again">لعبة جديدة</button>' : '') +
      '<button class="btn ghost" data-act="leave">خروج</button>' +
      '</div>' +
      '</div>'
    );
  }

  /* ---------- ١ ضد ١ ---------- */

  function duel(app) {
    const s = app.state;
    const me = app.me.id;
    const nameOfId = (id) => {
      const p = s.players.find((x) => x.id === id);
      return p ? p.name : id;
    };
    const colorOfId = (id) => {
      const p = s.players.find((x) => x.id === id);
      return p ? p.color : '#888';
    };
    const other = s.players.find((p) => p.id !== me) || { id: '', name: '…', color: '#555' };
    const myScore = s.scores[me] || 0;
    const theirScore = s.scores[other.id] || 0;

    if (s.phase === 'wait') {
      const link = RD.shareLink ? RD.shareLink(app.room.code) : app.room.code;
      return (
        '<div class="card center">' +
        '<div class="lbl">واحد ضد واحد — ارسم وخمّن</div>' +
        '<div class="code">' + esc(app.room.code) + '</div>' +
        '<div class="row"><div class="linkbox" data-selectable dir="ltr">' + esc(link) + '</div><button class="btn" data-act="copy-link">انسخ</button></div>' +
        '<p class="hint">ابعت اللينك لصاحبك، وأول ما يدخل بنبدأ على طول.</p>' +
        playerList(app, s) +
        '<button class="btn ghost" data-act="leave">إلغاء</button>' +
        '</div>'
      );
    }

    const score =
      '<div class="duel-score">' +
      '<div class="side"><span class="dot" style="background:' + colorOfId(me) + '"></span><span>انت</span><b>' + myScore + '</b></div>' +
      '<div class="target">لحد ' + s.target + '</div>' +
      '<div class="side"><span class="dot" style="background:' + other.color + '"></span><span>' + esc(other.name) + '</span><b>' + theirScore + '</b></div>' +
      '</div>';

    if (s.phase === 'play') {
      const isDrawer = s.drawerId === me;
      const bar =
        '<div class="bar"><span>الجولة <b>' + s.round + '</b></span><span class="timer" data-timer>' + U.fmt(s.msLeft) + '</span>' +
        '<button class="mini ghost" data-act="leave">خروج</button></div>';
      const wordBox = isDrawer
        ? '<div class="word-hint">الكلمة: <b>' + esc(app.duelWord || '') + '</b> · الفئة: ' + esc(app.duelCategory || '') + '</div>'
        : '';
      const controls = isDrawer
        ? '<p class="hint center">' + esc(other.name) + ' بيخمّن… ارسم من غير ما تكتب الكلمة.</p>'
        : '<form class="row" data-form="d-guess"><input name="g" data-guess-input value="' + esc(app.draftGuess || '') + '" placeholder="اكتب الكلمة" maxlength="30" autocomplete="off" autocapitalize="off"><button class="btn" type="submit">خمّن</button></form>' +
          (s.lastJudge
            ? '<p class="judge ' + (s.lastJudge.verdict === 'close' ? 'close' : 'wrong') + '">' +
              (s.lastJudge.verdict === 'close' ? 'قريّب!' : 'غلط') + ' — «' + esc(s.lastJudge.text) + '»</p>'
            : '<p class="hint center">اكتب اللي شايفه في الرسمة.</p>');
      return score + bar + wordBox + '<canvas id="board" width="1000" height="700"></canvas>' + controls;
    }

    if (s.phase === 'between') {
      const r = s.lastResult || {};
      return (
        '<div class="card center">' +
        score +
        '<div class="verdict">' + (r.correct ? 'صح!' : 'الوقت خلص') + '</div>' +
        '<p>الكلمة كانت <b>' + esc(r.word || '') + '</b></p>' +
        '<p class="hint">' + (r.correct ? esc(nameOfId(r.byId)) + ' خد نقطة' : 'محدش عرفها') + ' — الجولة الجاية بتبدأ لوحدها</p>' +
        '</div>'
      );
    }

    const won = s.winner === me;
    return (
      '<div class="card center result ' + (won ? 'win-room' : 'win-imposter') + '">' +
      '<div class="verdict">' + (won ? 'انت كسبت' : esc(nameOfId(s.winner)) + ' كسب') + '</div>' +
      '<div class="reveal-rows"><div>النتيجة: <b>' + myScore + ' — ' + theirScore + '</b></div></div>' +
      '<div class="row">' +
      (app.room.role === 'host' ? '<button class="btn primary" data-act="d-again">لعبة جديدة</button>' : '') +
      '<button class="btn ghost" data-act="leave">خروج</button>' +
      '</div></div>'
    );
  }

  /* ---------- تحديث الأرقام بدون إعادة رسم ---------- */

  ui.updateClocks = function (app) {
    const left = app.deadline ? app.deadline - Date.now() : 0;
    U.$$('[data-timer]').forEach((el) => {
      el.textContent = U.fmt(left);
    });
    const s = app.state;
    const ink = U.$('[data-ink]');
    if (ink && s) {
      const pct = Math.max(0, Math.min(100, 100 - (s.inkUsed / s.inkLimit) * 100));
      ink.style.width = pct + '%';
      ink.dataset.low = pct < 25 ? '1' : '0';
    }
  };

  ui.banner = function (app) {
    const el = U.$('#banner');
    if (!el) return;
    if (app.invite) {
      el.hidden = false;
      el.innerHTML =
        '<div class="banner-body"><b>' + esc(app.invite.fromName || app.invite.fromId) + '</b> بيدعوك لغرفة <b>' + esc(app.invite.code) + '</b></div>' +
        '<div class="banner-actions"><button class="mini" data-act="accept-invite">انضم</button><button class="mini ghost" data-act="dismiss-invite">بعدين</button></div>';
    } else {
      el.hidden = true;
      el.innerHTML = '';
    }
  };
})();
