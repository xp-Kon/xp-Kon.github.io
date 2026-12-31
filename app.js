/* ============================================================
   佳佳 · 2027 跨年小屋 · 交互脚本
   - 北京时间倒计时：不依赖本机时区，支持网络时间校准
   - 跨年烟花：Canvas 2D 图形烟花（爱心/星星/花/环形/牡丹）
   - 互动小惊喜：小兔子、新年上上签、九宫格好运卡、零点红包与零点信
   - 本地音效：Web Audio 合成八音盒与互动提示音，无外链音频
   - 跨年锁定：上线版严格在 2027-01-01 00:00（北京时间）后解锁；
     本机可看版通过 window.__NY_LOCAL_PREVIEW__ 提前预览
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- 常量与工具 ---------------- */
  var TARGET_MS = Date.UTC(2026, 11, 31, 16, 0, 0, 0); // 2027-01-01 00:00:00 北京时间 (UTC+8)
  var YEAR_START_MS = Date.UTC(2025, 11, 31, 16, 0, 0, 0); // 2026-01-01 00:00:00 北京时间
  var BJT_OFFSET_MS = 8 * 60 * 60 * 1000;
  var WEEKDAYS = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'];

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function parseQuery() {
    var out = {};
    var q = (window.location.search || '').replace(/^\?/, '');
    if (!q) return out;
    q.split('&').forEach(function (pair) {
      var kv = pair.split('=');
      if (!kv[0]) return;
      try { out[decodeURIComponent(kv[0])] = decodeURIComponent((kv[1] || '').replace(/\+/g, ' ')); }
      catch (e) { out[kv[0]] = kv[1] || ''; }
    });
    return out;
  }
  var PREVIEW_BUILD = window.__NY_LOCAL_PREVIEW__ === true;
  var DEMO_BUILD = window.__NY_DEMO__ === true; // 进度演示：从倒计时最后 10 秒开始，零点自动进入庆祝画面
  var query = PREVIEW_BUILD ? parseQuery() : {}; // 上线不可看版：忽略 ?preview / ?at 等预览参数
  if (DEMO_BUILD && !query.at && query.preview !== '1') {
    query.at = '2026-12-31T23:59:50+08:00';
  }
  var FORCE_LOCKED = PREVIEW_BUILD && query.locked === '1'; // 本机可看版也可加 ?locked=1 检查锁定态

  var els = {
    countdownView: document.getElementById('countdownView'),
    celebrateView: document.getElementById('celebrateView'),
    heroCard: document.getElementById('heroCard'),
    bjDate: document.getElementById('bjDate'),
    bjTime: document.getElementById('bjTime'),
    syncState: document.getElementById('syncState'),
    cdDays: document.getElementById('cdDays'),
    cdHours: document.getElementById('cdHours'),
    cdMins: document.getElementById('cdMins'),
    cdSecs: document.getElementById('cdSecs'),
    yearBar: document.getElementById('yearBar'),
    yearPct: document.getElementById('yearPct'),
    previewBtn: document.getElementById('previewBtn'),
    surpriseCta: document.getElementById('surpriseCta'),
    backBtn: document.getElementById('backCountdownBtn'),
    againBtn: document.getElementById('againBtn'),
    celebrateClock: document.getElementById('celebrateClock'),
    themeMeta: document.querySelector('meta[name="theme-color"]')
  };

  /* ---------------- 时间校准 ---------------- */
  var serverOffsetMs = 0;
  var testOffsetMs = 0;
  var timeSynced = false;

  if (query.at) {
    var parsedAt = Date.parse(query.at);
    if (!isNaN(parsedAt)) {
      testOffsetMs = parsedAt - Date.now(); // 仅用于开发预览：把“现在”平移到一个指定时刻，之后正常流逝
    }
  }

  function nowMs() {
    return Date.now() + serverOffsetMs + testOffsetMs;
  }

  function setSyncState(text, ok) {
    if (!els.syncState) return;
    els.syncState.textContent = text;
    if (ok) els.syncState.classList.add('is-ok');
    else els.syncState.classList.remove('is-ok');
  }

  function syncNetworkTime() {
    if (query.at) { setSyncState('北京时间', false); return; }
    if (location.protocol === 'file:') { setSyncState('本机时间', false); return; }
    if (!window.fetch) { setSyncState('本机时间', false); return; }
    setSyncState('正在校准时间…', false);
    var controller = null;
    var opts = { method: 'HEAD', cache: 'no-store' };
    if (window.AbortController) {
      controller = new AbortController();
      opts.signal = controller.signal;
    }
    var timer = setTimeout(function () {
      if (controller) { try { controller.abort(); } catch (e) {} }
    }, 3500);

    fetch(location.href, opts).then(function (res) {
      var dateHeader = res.headers && (res.headers.get('Date') || res.headers.get('date'));
      if (!dateHeader) return;
      var serverNow = Date.parse(dateHeader);
      if (isNaN(serverNow)) return;
      var delta = serverNow - Date.now();
      // 允许校正常见的本机时钟偏差，但拒绝离谱值
      if (Math.abs(delta) < 366 * 24 * 3600 * 1000) {
        serverOffsetMs = delta;
        timeSynced = true;
        setSyncState('已同步网络时间', true);
      }
    })['catch'](function () {
      setSyncState('本机时间', false);
    }).then(function () {
      clearTimeout(timer);
      if (!timeSynced && els.syncState && !query.at && location.protocol !== 'file:') {
        setSyncState('本机时间', false);
      }
    });
  }

  /* ---------------- 北京时间显示与倒计时 ---------------- */
  var state = {
    celebrating: false,
    preview: false,
    unlocked: false
  };
  var toastTimer = 0;
  var nudgeTimer = 0;
  var prevValues = { days: null, hours: null, minutes: null, seconds: null };

  function renderBeijingClock(now) {
    var d = new Date(now + BJT_OFFSET_MS);
    var y = d.getUTCFullYear();
    var mo = d.getUTCMonth() + 1;
    var day = d.getUTCDate();
    var h = d.getUTCHours();
    var mi = d.getUTCMinutes();
    var sec = d.getUTCSeconds();
    if (els.bjDate) {
      els.bjDate.textContent = y + '年' + pad2(mo) + '月' + pad2(day) + '日 ' + WEEKDAYS[d.getUTCDay()];
    }
    if (els.bjTime) {
      els.bjTime.textContent = pad2(h) + ':' + pad2(mi) + ':' + pad2(sec);
    }
    if (els.celebrateClock) {
      els.celebrateClock.textContent = '北京时间 · ' + y + '.' + pad2(mo) + '.' + pad2(day) + ' ' + pad2(h) + ':' + pad2(mi) + ':' + pad2(sec);
    }
  }

  function setUnit(el, key, value) {
    if (!el) return;
    var text = (key === 'days' && value > 99) ? String(value) : pad2(value);
    if (prevValues[key] === text) return;
    el.textContent = text;
    if (prevValues[key] !== null) {
      var card = el.parentNode;
      if (card && card.classList) {
        card.classList.remove('bump');
        void card.offsetWidth;
        card.classList.add('bump');
      }
    }
    prevValues[key] = text;
  }

  function updateCountdown(now) {
    var diff = TARGET_MS - now;
    if (diff <= 0) {
      setUnit(els.cdDays, 'days', 0);
      setUnit(els.cdHours, 'hours', 0);
      setUnit(els.cdMins, 'minutes', 0);
      setUnit(els.cdSecs, 'seconds', 0);
      return true;
    }
    var totalSec = Math.ceil(diff / 1000);
    var days = Math.floor(totalSec / 86400);
    var hours = Math.floor((totalSec % 86400) / 3600);
    var minutes = Math.floor((totalSec % 3600) / 60);
    var seconds = totalSec % 60;
    setUnit(els.cdDays, 'days', days);
    setUnit(els.cdHours, 'hours', hours);
    setUnit(els.cdMins, 'minutes', minutes);
    setUnit(els.cdSecs, 'seconds', seconds);
    return false;
  }

  function updateYearProgress(now) {
    if (!els.yearBar || !els.yearPct) return;
    var pct = (now - YEAR_START_MS) / (TARGET_MS - YEAR_START_MS) * 100;
    if (pct < 0) pct = 0;
    if (pct > 100) pct = 100;
    els.yearBar.style.width = pct.toFixed(1) + '%';
    els.yearPct.textContent = '2026 已加载 ' + pct.toFixed(1) + '%';
  }

  function formatLockTime(diff) {
    var total = Math.max(0, Math.ceil(diff / 1000));
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var sec = total % 60;
    return pad2(h) + ':' + pad2(m) + ':' + pad2(sec);
  }

  function showToast(text) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = text;
    el.classList.remove('is-show');
    void el.offsetWidth;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('is-show');
    }, 2600);
  }

  function nudgeLockNote() {
    var note = document.getElementById('lockedNote');
    if (!note) return;
    note.classList.remove('is-nudge');
    void note.offsetWidth;
    note.classList.add('is-nudge');
    clearTimeout(nudgeTimer);
    nudgeTimer = setTimeout(function () {
      note.classList.remove('is-nudge');
    }, 600);
  }

  function setUnlocked(value) {
    state.unlocked = !!value;
    var teaser = document.getElementById('lockedTeaser');
    var section = document.getElementById('surprises');
    var note = document.getElementById('lockedNote');
    var cta = els.surpriseCta;
    var pv = els.previewBtn;
    var posterCta = document.getElementById('posterCta');
    if (teaser) teaser.hidden = state.unlocked;
    if (section) section.hidden = !state.unlocked;
    if (note) note.hidden = state.unlocked;
    if (posterCta) posterCta.hidden = !state.unlocked;
    if (cta) {
      cta.classList.toggle('is-locked', !state.unlocked);
      cta.setAttribute('aria-disabled', state.unlocked ? 'false' : 'true');
      cta.innerHTML = state.unlocked
        ? '去拆佳佳的惊喜 <b aria-hidden="true">↓</b>'
        : '零点后去拆佳佳的惊喜 <span class="lock-ico" aria-hidden="true">🔒</span>';
    }
    if (pv) {
      pv.classList.toggle('is-locked', !state.unlocked);
      pv.setAttribute('aria-disabled', state.unlocked ? 'false' : 'true');
      pv.textContent = state.unlocked ? '偷看祝福 ✨' : '零点后偷看祝福 🔒';
    }
  }

  function tick() {
    var now = nowMs();
    renderBeijingClock(now);
    var finished = updateCountdown(now);
    updateYearProgress(now);

    if (!state.unlocked) {
      if (finished) {
        setUnlocked(true);
      } else {
        var lockTime = document.getElementById('lockTime');
        if (lockTime) lockTime.textContent = formatLockTime(TARGET_MS - now);
      }
    }

    if (finished) {
      if (!state.celebrating) {
        enterCelebration(false);
      } else if (state.preview) {
        state.preview = false;
        if (els.backBtn) els.backBtn.hidden = true;
        document.title = '2027 新年快乐！｜ 跨年小屋';
      }
    }
  }

  function setThemeMeta(color) {
    if (els.themeMeta) els.themeMeta.setAttribute('content', color);
  }

  function enterCelebration(isPreview) {
    if (!state.unlocked) return;
    if (state.celebrating) {
      if (isPreview && !state.preview) {
        state.preview = true;
        if (els.backBtn) els.backBtn.hidden = false;
      }
      return;
    }
    state.celebrating = true;
    state.preview = !!isPreview;
    document.body.classList.add('celebrating');
    if (els.countdownView) els.countdownView.hidden = true;
    if (els.celebrateView) els.celebrateView.hidden = false;
    if (els.backBtn) els.backBtn.hidden = !state.preview;
    if (!state.preview) document.title = '2027 新年快乐！｜ 跨年小屋';
    setThemeMeta('#17102f');
    fireworks.start();
  }

  function exitCelebration() {
    if (!state.celebrating) return;
    state.celebrating = false;
    state.preview = false;
    document.body.classList.remove('celebrating');
    if (els.celebrateView) els.celebrateView.hidden = true;
    if (els.countdownView) els.countdownView.hidden = false;
    document.title = '佳佳 · 2027 跨年小屋';
    setThemeMeta('#1a1038');
    fireworks.stop();
    tick();
  }

  /* ---------------- Canvas 图形烟花 ---------------- */
  var fireworks = (function () {
    var canvas = document.getElementById('fwCanvas');
    var ctx = null;
    try { ctx = canvas && canvas.getContext ? canvas.getContext('2d') : null; } catch (e) { ctx = null; }

    var W = 0, H = 0, DPR = 1;
    var running = false;
    var rafId = 0;
    var lastTs = 0;
    var nextLaunchAt = 0;
    var startTs = 0;
    var introQueue = [];
    var particles = [];
    var rockets = [];
    var reduceMotion = false;
    try {
      reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { reduceMotion = false; }

    var PALETTE = [
      '255,143,163', '255,215,106', '183,164,255', '143,227,200',
      '155,215,255', '255,180,140', '255,201,211', '255,255,255'
    ];
    var SETS = [
      ['255,143,163', '255,215,106'],
      ['183,164,255', '155,215,255'],
      ['143,227,200', '255,215,106'],
      ['255,180,140', '255,143,163'],
      ['255,143,163', '183,164,255'],
      ['255,215,106', '255,255,255']
    ];
    var TYPES = ['heart', 'star', 'flower', 'ring', 'peony'];

    function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
    function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
    function maxParticles() { return W < 560 ? 430 : 680; }

    function resize() {
      if (!canvas) return;
      W = window.innerWidth || document.documentElement.clientWidth || 375;
      H = window.innerHeight || document.documentElement.clientHeight || 667;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(W * DPR));
      canvas.height = Math.max(1, Math.floor(H * DPR));
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
      lastResizeW = window.innerWidth || W;
      lastResizeH = window.innerHeight || H;
      if (ctx) ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    function addParticle(x, y, vx, vy, life, size, color, shape) {
      if (particles.length >= maxParticles()) return;
      particles.push({
        x: x, y: y, px: x, py: y,
        vx: vx, vy: vy,
        life: life, maxLife: life,
        size: size,
        color: color,
        shape: shape || 'dot',
        gravity: shape === 'heart' ? 55 : 72,
        drag: 0.988,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 3.5
      });
    }

    function starVertices(outer, inner) {
      var pts = [];
      for (var i = 0; i < 10; i++) {
        var ang = -Math.PI / 2 + i * Math.PI / 5;
        var r = i % 2 === 0 ? outer : inner;
        pts.push([Math.cos(ang) * r, Math.sin(ang) * r]);
      }
      return pts;
    }
    var STAR_PTS = starVertices(1, 0.44);

    function pointOnPolyline(pts, t) {
      var total = pts.length; // 闭合
      var scaled = ((t % 1) + 1) % 1 * total;
      var i = Math.floor(scaled);
      var f = scaled - i;
      var a = pts[i % total], b = pts[(i + 1) % total];
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }

    function burstAt(x, y, type, scale, colors) {
      if (!ctx || particles.length >= maxParticles()) return;
      var density = W < 560 ? 0.78 : 1;
      var base = Math.min(W, H);
      var amp = base * 0.19 * scale;
      var cols = colors && colors.length ? colors : pick(SETS);
      var c1 = cols[0], c2 = cols[1] || cols[0];
      var highlight = Math.random() < 0.5 ? '255,255,255' : c1;
      var n, i, ang, sp, jitter, vx, vy, life, size, color, shape, px, py, tt, rr;

      if (type === 'heart') {
        n = Math.round(58 * density);
        for (i = 0; i < n; i++) {
          tt = i / n * Math.PI * 2;
          px = 16 * Math.pow(Math.sin(tt), 3);
          py = -(13 * Math.cos(tt) - 5 * Math.cos(2 * tt) - 2 * Math.cos(3 * tt) - Math.cos(4 * tt));
          jitter = 0.86 + Math.random() * 0.28;
          vx = (px / 16) * amp * jitter + (Math.random() - 0.5) * 14;
          vy = (py / 16) * amp * jitter + (Math.random() - 0.5) * 14 - 8;
          color = i % 7 === 0 ? highlight : (i % 2 === 0 ? c1 : c2);
          shape = i % 9 === 0 ? 'heart' : 'dot';
          life = 1.25 + Math.random() * 0.75;
          size = shape === 'heart' ? 3.2 + Math.random() * 1.4 : 1.7 + Math.random() * 1.5;
          addParticle(x, y, vx, vy, life, size, color, shape);
        }
        // 中心小亮芯
        for (i = 0; i < 8; i++) {
          ang = Math.random() * Math.PI * 2;
          sp = amp * 0.18 * Math.random();
          addParticle(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.9 + Math.random() * 0.4, 2.2, highlight, 'dot');
        }
      } else if (type === 'star') {
        n = Math.round(62 * density);
        for (i = 0; i < n; i++) {
          tt = i / n;
          var pt = pointOnPolyline(STAR_PTS, tt);
          jitter = 0.88 + Math.random() * 0.24;
          vx = pt[0] * amp * 1.02 * jitter + (Math.random() - 0.5) * 12;
          vy = pt[1] * amp * 1.02 * jitter + (Math.random() - 0.5) * 12 - 6;
          color = i % 6 === 0 ? highlight : (i % 2 === 0 ? c1 : c2);
          shape = i % 8 === 0 ? 'star' : 'dot';
          life = 1.25 + Math.random() * 0.8;
          size = shape === 'star' ? 3.4 + Math.random() * 1.8 : 1.7 + Math.random() * 1.5;
          addParticle(x, y, vx, vy, life, size, color, shape);
        }
      } else if (type === 'flower') {
        n = Math.round(60 * density);
        for (i = 0; i < n; i++) {
          tt = i / n * Math.PI * 2;
          rr = 0.56 + 0.44 * Math.abs(Math.cos(3 * tt));
          jitter = 0.9 + Math.random() * 0.2;
          vx = Math.cos(tt) * rr * amp * jitter;
          vy = Math.sin(tt) * rr * amp * jitter - 5;
          color = i % 5 === 0 ? highlight : (i % 2 === 0 ? c1 : c2);
          shape = 'dot';
          life = 1.2 + Math.random() * 0.8;
          size = 1.8 + Math.random() * 1.6;
          addParticle(x, y, vx, vy, life, size, color, shape);
        }
        // 花心
        for (i = 0; i < 10; i++) {
          ang = Math.random() * Math.PI * 2;
          sp = amp * 0.12 * Math.random();
          addParticle(x, y, Math.cos(ang) * sp, Math.sin(ang) * sp, 0.9, 2.4, '255,215,106', 'dot');
        }
      } else if (type === 'ring') {
        n = Math.round(50 * density);
        for (i = 0; i < n; i++) {
          ang = i / n * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
          sp = amp * (0.86 + Math.random() * 0.16);
          vx = Math.cos(ang) * sp;
          vy = Math.sin(ang) * sp - 4;
          color = i % 5 === 0 ? highlight : (i % 2 === 0 ? c1 : c2);
          shape = i % 7 === 0 ? 'star' : 'dot';
          life = 1.2 + Math.random() * 0.7;
          size = shape === 'star' ? 3.2 : 1.7 + Math.random() * 1.4;
          addParticle(x, y, vx, vy, life, size, color, shape);
        }
      } else { // peony / 普通散射
        n = Math.round(74 * density);
        for (i = 0; i < n; i++) {
          ang = Math.random() * Math.PI * 2;
          sp = amp * (0.3 + Math.pow(Math.random(), 0.7) * 0.85);
          vx = Math.cos(ang) * sp;
          vy = Math.sin(ang) * sp - 8;
          color = i % 9 === 0 ? highlight : pick([c1, c2, pick(PALETTE)]);
          shape = i % 8 === 0 ? 'star' : 'dot';
          life = 1.1 + Math.random() * 0.95;
          size = shape === 'star' ? 3.1 + Math.random() * 1.5 : 1.6 + Math.random() * 1.7;
          addParticle(x, y, vx, vy, life, size, color, shape);
        }
      }
    }

    function launchRocket(opts) {
      if (!running || rockets.length >= 4) return;
      opts = opts || {};
      var tx = opts.tx != null ? opts.tx : W * (0.16 + Math.random() * 0.68);
      var ty = opts.ty != null ? opts.ty : H * (0.15 + Math.random() * 0.32);
      tx = clamp(tx, W * 0.14, W * 0.86);
      ty = clamp(ty, H * 0.12, H * 0.48);
      var dur = 0.72 + Math.random() * 0.28;
      var x0 = clamp(tx + (Math.random() - 0.5) * W * 0.18, W * 0.08, W * 0.92);
      var y0 = H + 12;
      var g = 190;
      var vx = (tx - x0) / dur;
      var vy = ((ty - y0) - 0.5 * g * dur * dur) / dur;
      rockets.push({
        x: x0, y: y0, px: x0, py: y0,
        vx: vx, vy: vy, g: g,
        age: 0, dur: dur,
        type: opts.type || pick(TYPES),
        scale: opts.scale || (0.82 + Math.random() * 0.45),
        colors: opts.colors || pick(SETS)
      });
    }

    function drawHeart(x, y, r, rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      ctx.moveTo(0, r * 0.9);
      ctx.bezierCurveTo(-r * 1.55, -r * 0.2, -r * 0.85, -r * 1.15, 0, -r * 0.38);
      ctx.bezierCurveTo(r * 0.85, -r * 1.15, r * 1.55, -r * 0.2, 0, r * 0.9);
      ctx.fill();
      ctx.restore();
    }

    function drawStar(x, y, r, rot) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.beginPath();
      var pts = STAR_PTS;
      for (var i = 0; i < pts.length; i++) {
        var px = pts[i][0] * r, py = pts[i][1] * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function launchIntro() {
      startTs = (window.performance && performance.now) ? performance.now() : Date.now();
      nextLaunchAt = startTs + 720;
      introQueue = [
        { at: 0, x: 0.5, y: 0.33, type: 'heart', scale: 1.04, colors: ['255,143,163', '255,215,106'] },
        { at: 180, x: 0.29, y: 0.27, type: 'star', scale: 0.82, colors: ['255,215,106', '255,255,255'] },
        { at: 340, x: 0.72, y: 0.29, type: 'flower', scale: 0.86, colors: ['183,164,255', '255,201,211'] },
        { at: 500, x: 0.5, y: 0.23, type: 'ring', scale: 0.76, colors: ['143,227,200', '155,215,255'] }
      ];
    }

    function frame(ts) {
      if (!running || !ctx) return;
      if (!lastTs) lastTs = ts;
      var dt = (ts - lastTs) / 1000;
      if (dt > 0.05) dt = 0.05;
      if (dt < 0) dt = 0;
      lastTs = ts;

      // 开场分批绽放
      while (introQueue.length && ts - startTs >= introQueue[0].at) {
        var it = introQueue.shift();
        burstAt(W * it.x, H * it.y, it.type, it.scale, it.colors);
      }

      // 自动升空绽放
      if (!reduceMotion && ts >= nextLaunchAt) {
        launchRocket();
        if (Math.random() < 0.34) launchRocket();
        nextLaunchAt = ts + 560 + Math.random() * 560;
      }

      ctx.clearRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';

      // 更新火箭
      for (var r = rockets.length - 1; r >= 0; r--) {
        var rk = rockets[r];
        rk.px = rk.x; rk.py = rk.y;
        rk.age += dt;
        rk.x += rk.vx * dt;
        rk.y += rk.vy * dt;
        rk.vy += rk.g * dt;
        var ra = clamp(1 - rk.age / rk.dur * 0.35, 0.3, 1);
        ctx.globalAlpha = ra;
        ctx.strokeStyle = 'rgb(255,236,190)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(rk.px, rk.py);
        ctx.lineTo(rk.x, rk.y);
        ctx.stroke();
        ctx.fillStyle = 'rgb(255,250,232)';
        ctx.beginPath();
        ctx.arc(rk.x, rk.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
        if (rk.age >= rk.dur) {
          burstAt(rk.x, rk.y, rk.type, rk.scale, rk.colors);
          rockets.splice(r, 1);
        }
      }

      // 更新粒子
      for (var i = particles.length - 1; i >= 0; i--) {
        var p = particles[i];
        p.px = p.x; p.py = p.y;
        p.life -= dt;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        var drag = Math.pow(p.drag, dt * 60);
        p.vx *= drag; p.vy *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        var a = clamp(p.life / p.maxLife, 0, 1);
        a = a * a * (3 - 2 * a);
        var color = p.color;
        if (p.shape === 'dot') {
          // 拖尾
          ctx.globalAlpha = a * 0.5;
          ctx.strokeStyle = 'rgb(' + color + ')';
          ctx.lineWidth = Math.max(0.8, p.size * 0.7);
          ctx.beginPath();
          ctx.moveTo(p.px, p.py);
          ctx.lineTo(p.x, p.y);
          ctx.stroke();
          ctx.globalAlpha = a;
          ctx.fillStyle = 'rgb(' + color + ')';
          ctx.beginPath();
          ctx.arc(p.x, p.y, Math.max(0.7, p.size * (0.65 + a * 0.45)), 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'heart') {
          ctx.globalAlpha = a;
          ctx.fillStyle = 'rgb(' + color + ')';
          drawHeart(p.x, p.y, p.size * 1.55, p.rot * 0.35);
        } else if (p.shape === 'star') {
          ctx.globalAlpha = a;
          ctx.fillStyle = 'rgb(' + color + ')';
          drawStar(p.x, p.y, p.size * 1.9, p.rot);
        }
      }

      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      if (!running) return;
      if (reduceMotion && particles.length === 0 && rockets.length === 0 && introQueue.length === 0) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(frame);
    }

    function start() {
      if (!ctx || !canvas) return;
      resize();
      running = true;
      particles = [];
      rockets = [];
      lastTs = 0;
      nextLaunchAt = 0;
      launchIntro();
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      particles = [];
      rockets = [];
      introQueue = [];
      lastTs = 0;
      if (ctx && canvas) {
        try { ctx.clearRect(0, 0, W, H); } catch (e) {}
      }
    }

    function restart() {
      if (!state.celebrating) return;
      start();
    }

    function tapBurst(x, y) {
      if (!running || !ctx) return;
      resizeIfNeeded();
      var type = pick(['heart', 'star', 'flower', 'ring', 'peony']);
      burstAt(x, y, type, W < 560 ? 0.78 : 0.92, pick(SETS));
    }

    var lastResizeW = 0, lastResizeH = 0;
    function resizeIfNeeded() {
      var w = window.innerWidth || 0, h = window.innerHeight || 0;
      if (w !== lastResizeW || h !== lastResizeH) {
        lastResizeW = w; lastResizeH = h;
        resize();
      }
    }

    window.addEventListener('resize', function () {
      if (!running) return;
      resizeIfNeeded();
    }, false);
    window.addEventListener('orientationchange', function () {
      if (!running) return;
      setTimeout(resizeIfNeeded, 220);
    }, false);
    document.addEventListener('visibilitychange', function () {
      if (running && !document.hidden) {
        lastTs = 0;
        nextLaunchAt = 0;
      }
    }, false);

    return {
      start: start,
      stop: stop,
      restart: restart,
      tapBurst: tapBurst
    };
  })();

  // 点击/触摸庆祝画面任意空白处放小烟花
  function handleCelebrationTap(clientX, clientY, target) {
    if (!state.celebrating) return;
    if (target && target.closest) {
      var interactive = target.closest('a, button, input, label');
      if (interactive) return;
    }
    fireworks.tapBurst(clientX, clientY);
    sound.pop();
  }
  if (window.PointerEvent) {
    document.addEventListener('pointerdown', function (e) {
      handleCelebrationTap(e.clientX, e.clientY, e.target);
    }, { passive: true });
  } else {
    document.addEventListener('touchstart', function (e) {
      if (!e.changedTouches || !e.changedTouches.length) return;
      var t = e.changedTouches[0];
      handleCelebrationTap(t.clientX, t.clientY, e.target);
    }, { passive: true });
    document.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('a, button')) return;
      handleCelebrationTap(e.clientX, e.clientY, e.target);
    }, false);
  }

  /* ---------------- 本地音效与八音盒 ---------------- */
  var sound = (function () {
    var ctx = null;
    var enabled = true;
    var musicOn = false;
    var musicTimer = 0;
    var musicStep = 0;
    var clickBuf = null;

    function getCtx() {
      if (!enabled) return null;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ctx) {
        try { ctx = new AC(); } catch (e) { ctx = null; return null; }
      }
      if (ctx.state === 'suspended') {
        try { ctx.resume(); } catch (e) {}
      }
      return ctx;
    }

    function tone(freq, when, dur, type, vol) {
      if (!ctx) return;
      try {
        var o = ctx.createOscillator();
        var g = ctx.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, when);
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(vol, when + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
        o.connect(g);
        g.connect(ctx.destination);
        o.start(when);
        o.stop(when + dur + 0.03);
      } catch (e) {}
    }

    var PENTA = [523.25, 587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.51, 1567.98];

    function chime() {
      var c = getCtx();
      if (!c) return;
      var t = c.currentTime + 0.01;
      tone(880, t, .55, 'sine', .055);
      tone(1318.51, t + .07, .65, 'triangle', .03);
      tone(1760, t + .14, .55, 'sine', .022);
    }

    function pop() {
      var c = getCtx();
      if (!c) return;
      var t = c.currentTime + 0.01;
      tone(660, t, .12, 'triangle', .04);
      tone(990, t + .04, .14, 'sine', .03);
    }

    function note(i) {
      var c = getCtx();
      if (!c) return;
      var f = PENTA[((i % PENTA.length) + PENTA.length) % PENTA.length];
      var t = c.currentTime + 0.01;
      tone(f, t, .7, 'triangle', .055);
      tone(f * 2, t, .45, 'sine', .018);
    }

    function rattle() {
      var c = getCtx();
      if (!c) return;
      var t = c.currentTime + 0.02;
      for (var i = 0; i < 8; i++) {
        var f = 230 + Math.random() * 190;
        tone(f, t + i * 0.105, .1, 'triangle', .028);
        tone(f * 1.85, t + i * 0.105 + .025, .06, 'sine', .012);
      }
    }

    function typeTick() {
      if (!enabled) return;
      var c = getCtx();
      if (!c) return;
      try {
        if (!clickBuf) {
          var sr = c.sampleRate;
          var len = Math.floor(sr * 0.032);
          clickBuf = c.createBuffer(1, len, sr);
          var d = clickBuf.getChannelData(0);
          for (var i = 0; i < len; i++) {
            d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
          }
        }
        var src = c.createBufferSource();
        src.buffer = clickBuf;
        var filt = c.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.value = 1500 + Math.random() * 800;
        filt.Q.value = 1.2;
        var g = c.createGain();
        g.gain.value = 0.032;
        src.connect(filt);
        filt.connect(g);
        g.connect(c.destination);
        var t = c.currentTime + 0.004;
        src.start(t);
        tone(480 + Math.random() * 90, t, 0.04, 'triangle', 0.008);
      } catch (e) {}
    }

    function typeBell() {
      if (!enabled) return;
      var c = getCtx();
      if (!c) return;
      var t = c.currentTime + 0.02;
      tone(1318.51, t, 0.7, 'sine', 0.028);
      tone(1975.53, t + 0.06, 0.55, 'sine', 0.014);
    }

    function fanfare() {
      var c = getCtx();
      if (!c) return;
      var t = c.currentTime + 0.02;
      [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach(function (f, k) {
        tone(f, t + k * .09, .65, 'triangle', .05);
        tone(f * 2, t + k * .09, .4, 'sine', .016);
      });
    }

    /* ---- 原创八音盒曲：C 大调 3/4 拍，16 小节 / 96 步 ----
       主旋律 + 分解和弦琶音 + 低音，配轻混响；两段式变化，避免单调 ---- */
    var STEP_MS = 300;
    var musicRig = null;

    function midiOf(name) {
      var m = /^([A-G])(#?)(\d)$/.exec(name);
      if (!m) return null;
      var base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]];
      return 12 * (parseInt(m[3], 10) + 1) + base + (m[2] ? 1 : 0);
    }
    function freqOf(m) { return 440 * Math.pow(2, (m - 69) / 12); }

    var CHORDS = [
      { bass: 48, arp: [60, 64, 67, 72] }, // C
      { bass: 45, arp: [57, 60, 64, 69] }, // Am
      { bass: 53, arp: [57, 60, 65, 69] }, // F
      { bass: 55, arp: [59, 62, 67, 71] }, // G
      { bass: 52, arp: [59, 64, 67, 71] }, // Em
      { bass: 50, arp: [57, 60, 65, 69] }, // Dm7
      { bass: 55, arp: [59, 62, 65, 67] }  // G7
    ];
    // A 段：C Am F G Em Am Dm7 G7；B 段：C Em F G Am Dm7 G7 C
    var PROGRESSION = [0, 1, 2, 3, 4, 1, 5, 6, 0, 4, 2, 3, 1, 5, 6, 0];
    var MELODY = [
      ['E5', null, 'G5', null, 'C6', null],
      ['B5', null, 'A5', 'G5', 'E5', null],
      ['A5', null, 'C6', null, 'A5', 'G5'],
      ['G5', null, 'B5', null, 'D6', 'B5'],
      ['E6', null, 'D6', 'B5', 'G5', null],
      ['C6', null, 'B5', 'A5', 'E5', null],
      ['D5', null, 'F5', 'A5', 'C6', 'A5'],
      ['B5', null, 'A5', 'G5', 'F5', null],
      ['E5', 'G5', 'C6', 'D6', 'E6', 'D6'],
      ['B5', null, 'E6', 'D6', 'B5', null],
      ['C6', null, 'A5', 'C6', 'A5', 'G5'],
      ['G5', 'A5', 'B5', 'D6', null, 'B5'],
      ['C6', null, 'B5', 'A5', 'E5', 'G5'],
      ['A5', null, 'D6', 'C6', 'A5', 'F5'],
      ['B5', 'D6', 'D6', 'C6', 'B5', 'A5'],
      ['G5', null, 'C6', null, 'E6', null]
    ];

    function makeMusicRig() {
      var c = getCtx();
      if (!c) return null;
      if (musicRig) return musicRig;
      var master = c.createGain();
      master.gain.value = 0.72;
      master.connect(c.destination);
      var bus = c.createGain();
      bus.gain.value = 0.9;
      try {
        var lowpass = c.createBiquadFilter();
        lowpass.type = 'lowpass';
        lowpass.frequency.value = 5600;
        lowpass.Q.value = 0.35;
        var dry = c.createGain();
        dry.gain.value = 0.82;
        var wet = c.createGain();
        wet.gain.value = 0.28;
        var conv = c.createConvolver();
        var sr = c.sampleRate;
        var len = Math.floor(sr * 2.1);
        var buf = c.createBuffer(2, len, sr);
        for (var ch = 0; ch < 2; ch++) {
          var d = buf.getChannelData(ch);
          var last = 0;
          for (var i = 0; i < len; i++) {
            var white = Math.random() * 2 - 1;
            last = last * 0.72 + white * 0.28;
            var env = Math.pow(1 - i / len, 3.4);
            var fade = i < 300 ? i / 300 : 1;
            d[i] = last * env * fade * (ch ? 0.95 : 1);
          }
        }
        conv.buffer = buf;
        bus.connect(lowpass);
        lowpass.connect(dry);
        dry.connect(master);
        lowpass.connect(conv);
        conv.connect(wet);
        wet.connect(master);
      } catch (e) {
        try { bus.connect(master); } catch (e2) {}
      }
      musicRig = { master: master, bus: bus };
      return musicRig;
    }

    function boxNote(midi, when, dur, vol, pan, bright) {
      var c = ctx;
      if (!c) return;
      var rig = makeMusicRig();
      if (!rig) return;
      try {
        var f = freqOf(midi);
        var out = c.createGain();
        out.gain.value = 1;
        if (c.createStereoPanner) {
          var p = c.createStereoPanner();
          p.pan.value = Math.max(-1, Math.min(1, pan || 0));
          out.connect(p);
          p.connect(rig.bus);
        } else {
          out.connect(rig.bus);
        }
        function voice(freq, g, d, type) {
          var o = c.createOscillator();
          var v = c.createGain();
          o.type = type || 'sine';
          o.frequency.setValueAtTime(freq, when);
          v.gain.setValueAtTime(0.0001, when);
          v.gain.linearRampToValueAtTime(g, when + 0.007);
          v.gain.exponentialRampToValueAtTime(0.0001, when + d);
          o.connect(v);
          v.connect(out);
          o.start(when);
          o.stop(when + d + 0.06);
        }
        voice(f, vol, dur, 'sine');
        voice(f * 2, vol * 0.22, dur * 0.5, 'sine');
        voice(f * 2.76, vol * 0.065, dur * 0.26, 'sine');
        voice(f * 0.5, vol * 0.10, dur * 1.02, 'triangle');
        if (bright) voice(f * 4, vol * 0.035, dur * 0.2, 'sine');
      } catch (e) {}
    }

    function musicTick() {
      if (!musicOn || !enabled) return;
      var c = getCtx();
      if (!c) return;
      var t = c.currentTime + 0.045;
      var totalSteps = MELODY.length * 6;
      var step = musicStep % totalSteps;
      var bar = Math.floor(step / 6);
      var slot = step % 6;
      var chord = CHORDS[PROGRESSION[bar % PROGRESSION.length]];
      var sectionB = bar >= 8;

      // 低音
      if (slot === 0) {
        boxNote(chord.bass, t, 2.6, 0.055, 0, false);
        boxNote(chord.bass + 12, t, 1.8, 0.022, -0.05, false);
      }

      // 分解和弦琶音
      var patA = [0, 1, 2, 3, 2, 1];
      var patB = [0, 1, 2, 3, 2, 3];
      var arpIndex = (sectionB ? patB : patA)[slot];
      var arpMidi = chord.arp[arpIndex];
      var arpVol = sectionB ? 0.030 : 0.026;
      boxNote(arpMidi, t, 1.25, arpVol, slot % 2 === 0 ? -0.22 : 0.22, false);
      if (sectionB && (slot === 2 || slot === 5)) {
        boxNote(arpMidi + 12, t + 0.015, 0.9, 0.012, slot % 2 === 0 ? 0.3 : -0.3, true);
      }

      // 主旋律与轻柔高八度回声
      var name = MELODY[bar % MELODY.length][slot];
      if (name) {
        var m = midiOf(name);
        if (m != null) {
          var melVol = sectionB ? 0.075 : 0.07;
          boxNote(m, t, 2.2, melVol, -0.08, true);
          if (slot === 0 || slot === 2) {
            boxNote(m + 12, t + 0.30, 1.4, 0.016, 0.26, false);
          }
        }
      }
      musicStep++;
    }

    function startMusicTimer() {
      if (musicTimer) clearInterval(musicTimer);
      musicStep = 0;
      musicTick();
      musicTimer = setInterval(musicTick, STEP_MS);
    }

    function stopMusicTimer() {
      if (musicTimer) {
        clearInterval(musicTimer);
        musicTimer = 0;
      }
    }

    function updateSoundUI() {
      var btn = document.getElementById('soundBtn');
      var ico = document.getElementById('soundIco');
      var lab = document.getElementById('soundLabel');
      if (!btn) return;
      btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      if (ico) ico.textContent = enabled ? '♪' : '×';
      if (lab) lab.textContent = enabled ? '音效' : '静音';
    }

    function updateMusicUI() {
      var btn = document.getElementById('musicBtn');
      var hint = document.getElementById('musicHint');
      if (!btn) return;
      btn.setAttribute('aria-pressed', musicOn ? 'true' : 'false');
      btn.textContent = musicOn ? '❚❚ 暂停音乐盒' : '♫ 打开新年音乐盒';
      if (hint) hint.textContent = musicOn ? '正在播放' : '轻柔的八音盒旋律';
    }

    function setEnabled(v) {
      enabled = !!v;
      if (!enabled) {
        musicOn = false;
        stopMusicTimer();
        updateSoundUI();
        updateMusicUI();
        return;
      }
      updateSoundUI();
      chime();
    }

    function startMusic() {
      if (!enabled) {
        enabled = true;
        updateSoundUI();
      }
      if (!musicOn) {
        musicOn = true;
        getCtx();
        startMusicTimer();
      } else {
        getCtx();
        if (!musicTimer) startMusicTimer();
      }
      updateMusicUI();
      return true;
    }

    function toggleMusic() {
      if (!enabled) {
        enabled = true;
        updateSoundUI();
      }
      musicOn = !musicOn;
      if (musicOn) {
        getCtx();
        startMusicTimer();
      } else {
        stopMusicTimer();
      }
      updateMusicUI();
      return musicOn;
    }

    // 九宫格翻牌和弦：每张卡对应一个音乐盒和弦，不再是单音
    var CARD_CHORDS = [
      [72, 76, 79, 84], // C
      [69, 72, 76, 81], // Am
      [65, 69, 72, 77], // F
      [67, 71, 74, 79], // G
      [64, 67, 71, 76], // Em
      [69, 72, 76, 81], // Am
      [65, 69, 72, 77], // F
      [67, 71, 74, 79], // G
      [72, 76, 79, 84]  // C
    ];

    function cardChord(i) {
      if (!enabled) return;
      var c = getCtx();
      if (!c) return;
      var chord = CARD_CHORDS[((i % CARD_CHORDS.length) + CARD_CHORDS.length) % CARD_CHORDS.length];
      var t = c.currentTime + 0.03;
      for (var k = 0; k < chord.length; k++) {
        boxNote(chord[k], t + k * 0.055, 1.8 - k * 0.1, k === 0 ? 0.048 : 0.038, k % 2 === 0 ? -0.18 : 0.18, k === chord.length - 1);
      }
      boxNote(chord[chord.length - 1] + 12, t + 0.28, 1.2, 0.016, 0.26, false);
    }

    return {
      chime: chime,
      pop: pop,
      note: note,
      rattle: rattle,
      typeTick: typeTick,
      typeBell: typeBell,
      fanfare: fanfare,
      cardChord: cardChord,
      setEnabled: setEnabled,
      startMusic: startMusic,
      toggleMusic: toggleMusic,
      isEnabled: function () { return enabled; },
      isMusicOn: function () { return musicOn; },
      pauseMusic: stopMusicTimer,
      resumeMusic: function () { if (musicOn && enabled) startMusicTimer(); },
      syncUI: function () { updateSoundUI(); updateMusicUI(); }
    };
  })();

  /* ---------------- 惊喜粒子 & 互动模块 ---------------- */
  var reduceMotion = false;
  try {
    reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch (e) { reduceMotion = false; }

  function spawnSparks(x, y, count, chars) {
    var layer = document.getElementById('sparkLayer');
    if (!layer || reduceMotion) return;
    var colors = ['#ff8fa3', '#ffd76a', '#b7a4ff', '#8fe3c8', '#ffb48c', '#f26b87'];
    for (var i = 0; i < count; i++) {
      var el = document.createElement('span');
      el.className = 'spark';
      el.textContent = chars[Math.floor(Math.random() * chars.length)];
      var ang = Math.random() * Math.PI * 2;
      var dist = 38 + Math.random() * 78;
      var dur = 0.8 + Math.random() * 0.55;
      el.style.left = (x + (Math.random() - 0.5) * 16) + 'px';
      el.style.top = (y + (Math.random() - 0.5) * 10) + 'px';
      el.style.setProperty('--dx', (Math.cos(ang) * dist).toFixed(0) + 'px');
      el.style.setProperty('--dy', (-38 - Math.random() * 60 + Math.sin(ang) * dist * 0.5).toFixed(0) + 'px');
      el.style.setProperty('--rot', ((Math.random() - 0.5) * 160).toFixed(0) + 'deg');
      el.style.setProperty('--dur', dur.toFixed(2) + 's');
      el.style.setProperty('--size', (12 + Math.random() * 12).toFixed(0) + 'px');
      el.style.setProperty('--color', colors[Math.floor(Math.random() * colors.length)]);
      layer.appendChild(el);
      (function (node, ms) {
        setTimeout(function () {
          if (node.parentNode) node.parentNode.removeChild(node);
        }, ms);
      })(el, dur * 1000 + 80);
    }
  }

  var FORTUNES = [
    { tag: '上上签 · 回响', title: '万事有回音', text: '愿佳佳认真许下的愿望都有着落，认真走过的每一步都算数！', yi: '许愿', ji: '熬夜' },
    { tag: '上上签 · 偏爱', title: '被生活偏爱', text: '想吃的都不排队，想见的人都刚好有空，想做的事都顺顺利利！', yi: '开心', ji: '将就' },
    { tag: '上上签 · 光芒', title: '温柔又有光', text: '愿你既有奔赴热爱的勇气，也有随时停下来的底气！', yi: '出发', ji: '自我怀疑' },
    { tag: '上上签 · 甜度', title: '甜度刚刚好', text: '日子像刚出炉的草莓奶油卷，甜得刚刚好，一点也不腻！', yi: '吃甜', ji: 'emo' },
    { tag: '上上签 · 松弛', title: '自由又自在', text: '想出发就出发，想躺平就躺平，不被时间催促，也不被烦恼打扰！', yi: '松弛', ji: '赶时间' },
    { tag: '上上签 · 惊喜', title: '好事会成双', text: '好运来的时候记得开门，惊喜来的时候记得笑一笑！', yi: '笑一笑', ji: '想太多' },
    { tag: '上上签 · 星光', title: '眼里有小星星', text: '愿你的生活里永远有光，哪怕阴天，也能自己发亮！', yi: '照镜子', ji: '否定自己' },
    { tag: '上上签 · 安稳', title: '平安是福', text: '出门顺顺利利，回家暖暖和和，身边的人都好好儿的！', yi: '报平安', ji: '硬撑' },
    { tag: '上上签 · 晴朗', title: '前程很明朗', text: '想去的地方都晴朗，想做的事都值得，想见的人都在身边！', yi: '看远方', ji: '回头看' },
    { tag: '上上签 · 彩蛋', title: '岁岁有小惊喜', text: '如果 2027 有惊喜，希望它第一个认出佳佳！', yi: '期待', ji: '焦虑' },
    { tag: '上上签 · 温柔', title: '被温柔包围', text: '愿总有人认真听你讲话，把你的小情绪放在心上！', yi: '被爱', ji: '委屈自己' },
    { tag: '上上签 · 自在', title: '自在如风', text: '愿你忙的时候有方向，闲的时候有热爱，做自己就很好！', yi: '做自己', ji: '比较' },
    { tag: '上上签 · 顺意', title: '事事都顺意', text: '愿佳佳想吃的店不用排太久，想去的远方都有好天气！', yi: '出门', ji: '纠结' },
    { tag: '上上签 · 小确幸', title: '日常有小甜', text: '愿你在普通的一天里，也能遇到奶茶半价、刚好赶上电梯这样的小开心！', yi: '发现美好', ji: '忽略自己' },
    { tag: '上上签 · 元气', title: '每天有元气', text: '愿你睡醒精神满满，晒到太阳心情亮亮，吃嘛嘛香，干嘛嘛顺！', yi: '早睡', ji: '内耗' },
    { tag: '上上签 · 有靠山', title: '身后有靠山', text: '愿你往前走时有人同行，偶尔回头时也有人一直在！', yi: '靠近温暖', ji: '独自硬扛' },
    { tag: '上上签 · 财气', title: '钱包鼓鼓的', text: '愿佳佳钱包鼓鼓，想买的不用犹豫，存下的都变成底气！', yi: '存钱', ji: '冲动消费' },
    { tag: '上上签 · 花期', title: '自己的花期', text: '不必赶在别人的时间表里开放，佳佳有自己的节奏和花期！', yi: '慢慢来', ji: '焦虑' },
    { tag: '上上签 · 闪光', title: '天生就闪亮', text: '不用等谁认可，佳佳认真生活的样子本来就很漂亮！', yi: '打扮自己', ji: '看轻自己' },
    { tag: '上上签 · 福气', title: '福气排排坐', text: '愿好运像小兔子一样蹦进你怀里，一整个 2027 都赶不走！', yi: '接好运', ji: '错过惊喜' },
    { tag: '上上签 · 陪伴', title: '身边有陪伴', text: '愿你想吐槽的时候有人接话，想安静的时候也有人懂你！', yi: '聊聊天', ji: '憋心里' },
    { tag: '上上签 · 健康', title: '身体很争气', text: '愿佳佳吃好睡好，换季不感冒，每天都有好精神！', yi: '喝热水', ji: '透支自己' },
    { tag: '上上签 · 锦鲤', title: '锦鲤附体啦', text: '抽奖随心、抢券顺利，好运气总是第一个想到佳佳！', yi: '碰碰运气', ji: '犹豫' },
    { tag: '上上签 · 安心', title: '心里很踏实', text: '愿日子稳稳当当，心里踏踏实实，所有小烦恼都自动绕路！', yi: '休息', ji: '胡思乱想' }
  ];

  function protectWords(text, words) {
    var sorted = words.slice().sort(function (a, b) { return b.length - a.length; });
    var re = new RegExp(sorted.map(function (w) {
      return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }).join('|'), 'g');
    var joiner = '\u2060';
    var out = '', last = 0, m;
    while ((m = re.exec(text))) {
      out += text.slice(last, m.index) + m[0].split('').join(joiner);
      last = re.lastIndex;
    }
    return out + text.slice(last);
  }

  var LETTER_BLOCKS = [
    { cls: 'letter-salute', text: '佳佳：' },
    { cls: 'letter-para', text: '展信佳。' },
    { cls: 'letter-para', text: '新年快乐，平安顺遂！' },
    { cls: 'letter-para', text: protectWords('新的一年，愿你所念皆暖、所行皆坦途！', ['所念', '所行', '皆暖', '坦途']) },
    { cls: 'letter-para', text: protectWords('愿你在奔赴未来的路上永远好运，一年比一年更自由，眼泪都为幸福而掉。', ['好运']) },
    { cls: 'letter-para', text: protectWords('世界辽阔，祝你闪闪发光；人生海海，祝你有岸有帆！', ['闪闪发光', '人生海海', '有岸有帆']) },
    { cls: 'letter-para', text: protectWords('祝我们都有幸福：有好好吃饭的时间，有想见就能见的人，有说走就走的勇气。', ['好好吃饭', '想见', '说走就走', '勇气']) },
    { cls: 'letter-para', text: protectWords('愿四季如常，安稳无忧，美好的事物都会在新年里如约而至！', ['四季如常', '安稳无忧', '美好的事物', '都会', '如约而至']) },
    { cls: 'letter-para', text: protectWords('此刻、来年，都幸福；', ['此刻', '来年', '幸福']) },
    { cls: 'letter-para', text: protectWords('新年、你我、共胜意！', ['共胜意']) },
    { cls: 'letter-sign', text: '一个希望你永远开心的人' },
    { cls: 'letter-date', text: '2026 年 12 月 31 日 · 夜' }
  ];

  function initSurprises() {
    /* 好运卡背面水印字 */
    Array.prototype.slice.call(document.querySelectorAll('.luck-back')).forEach(function (back) {
      var strong = back.querySelector('strong');
      if (strong && !back.getAttribute('data-mark')) {
        back.setAttribute('data-mark', strong.textContent.trim().charAt(0));
      }
    });

    /* 声音与音乐盒 */
    var musicUserPaused = false;
    var soundBtn = document.getElementById('soundBtn');
    if (soundBtn) {
      soundBtn.addEventListener('click', function () {
        sound.setEnabled(!sound.isEnabled());
        if (sound.isEnabled()) {
          musicUserPaused = false;
          sound.startMusic();
        }
      }, false);
    }
    var musicBtn = document.getElementById('musicBtn');
    if (musicBtn) {
      musicBtn.addEventListener('click', function () {
        musicUserPaused = !sound.toggleMusic();
      }, false);
    }
    function autoStartBgm(ev) {
      var target = ev && ev.target;
      if (target && target.closest && (target.closest('#musicBtn') || target.closest('#soundBtn'))) return;
      if (musicUserPaused || !sound.isEnabled() || sound.isMusicOn()) return;
      sound.startMusic();
    }
    document.addEventListener('pointerdown', autoStartBgm, true);
    document.addEventListener('click', autoStartBgm, true);
    sound.syncUI();

    /* 小兔子彩蛋 */
    var mascotBtn = document.getElementById('mascotBtn');
    var mascotBubble = document.getElementById('mascotBubble');
    var MASCOT_LINES = [
      '佳佳今天也要开心呀！',
      '兔兔把好运分你一半！✨',
      '点一下，烦恼就少一点点！',
      '2027 会偏爱佳佳的！',
      '慢慢来，兔兔陪着你！',
      '偷偷告诉你：好运会先敲佳佳的门！'
    ];
    var mascotSeq = 0, hopTimer = 0;
    var mascotHintTimer = 0;
    if (mascotBubble) {
      mascotHintTimer = setTimeout(function () {
        if (mascotSeq || !mascotBubble) return;
        mascotBubble.textContent = '可以点她哦~';
        mascotBubble.classList.add('is-hint', 'is-show');
      }, 450);
    }
    if (mascotBtn) {
      mascotBtn.addEventListener('click', function () {
        var line = MASCOT_LINES[mascotSeq % MASCOT_LINES.length];
        mascotSeq++;
        clearTimeout(mascotHintTimer);
        if (mascotBubble) {
          mascotBubble.classList.remove('is-hint');
          mascotBubble.textContent = line;
          mascotBubble.classList.remove('is-show');
          void mascotBubble.offsetWidth;
          mascotBubble.classList.add('is-show');
        }
        mascotBtn.classList.remove('is-boing');
        void mascotBtn.offsetWidth;
        mascotBtn.classList.add('is-boing');
        clearTimeout(hopTimer);
        hopTimer = setTimeout(function () { mascotBtn.classList.remove('is-boing'); }, 500);
        var r = mascotBtn.getBoundingClientRect();
        spawnSparks(r.left + r.width / 2, r.top + r.height * 0.48, 9, ['♥', '✦', '✧']);
        sound.chime();
      }, false);
    }

    /* 新年上上签：点击后居中放大签筒，摇动签筒与签条，再在签筒上方显出签文 */
    var fortuneTube = document.getElementById('fortuneTube');
    var fortuneTicket = document.getElementById('fortuneTicket');
    var fortuneTag = document.getElementById('fortuneTag');
    var fortuneTitle = document.getElementById('fortuneTitle');
    var fortuneText = document.getElementById('fortuneText');
    var fortuneAus = document.getElementById('fortuneAus');
    var fortuneYi = document.getElementById('fortuneYi');
    var fortuneJi = document.getElementById('fortuneJi');
    var fortuneCount = document.getElementById('fortuneCount');

    var fortuneModal = document.getElementById('fortuneModal');
    var modalBackdrop = document.getElementById('fortuneModalBackdrop');
    var modalClose = document.getElementById('fortuneModalClose');
    var modalTube = document.getElementById('fortuneModalTube');
    var modalResult = document.getElementById('fortuneModalResult');
    var modalTag = document.getElementById('modalFortuneTag');
    var modalTitle = document.getElementById('fortuneModalTitle');
    var modalText = document.getElementById('modalFortuneText');
    var modalYi = document.getElementById('modalFortuneYi');
    var modalJi = document.getElementById('modalFortuneJi');
    var modalActions = document.getElementById('fortuneModalActions');
    var modalHint = document.getElementById('fortuneModalHint');
    var modalAccept = document.getElementById('modalAccept');

    var drawCount = 0, lastFortune = -1, drawing = false, drawTimer = 0, drawBag = [];

    function nextFortuneIndex() {
      if (!drawBag.length) {
        drawBag = FORTUNES.map(function (_, i) { return i; });
        for (var i = drawBag.length - 1; i > 0; i--) {
          var j = Math.floor(Math.random() * (i + 1));
          var tmp = drawBag[i];
          drawBag[i] = drawBag[j];
          drawBag[j] = tmp;
        }
        if (drawBag.length > 1 && drawBag[drawBag.length - 1] === lastFortune) {
          var t = drawBag[0];
          drawBag[0] = drawBag[drawBag.length - 1];
          drawBag[drawBag.length - 1] = t;
        }
      }
      return drawBag.pop();
    }

    function applyFortune(f) {
      drawCount++;
      if (fortuneTag) fortuneTag.textContent = f.tag;
      if (fortuneTitle) fortuneTitle.textContent = f.title;
      if (fortuneText) fortuneText.textContent = f.text;
      if (fortuneYi) fortuneYi.textContent = '宜：' + f.yi;
      if (fortuneJi) fortuneJi.textContent = '忌：' + f.ji;
      if (fortuneAus) fortuneAus.hidden = false;
      if (fortuneTicket) {
        fortuneTicket.classList.remove('is-revealed');
        void fortuneTicket.offsetWidth;
        fortuneTicket.classList.add('is-revealed');
      }
      if (fortuneCount) fortuneCount.textContent = '已抽 ' + drawCount + ' 支 · 佳佳好运 +1';
      if (modalTag) modalTag.textContent = f.tag;
      if (modalTitle) modalTitle.textContent = f.title;
      if (modalText) modalText.textContent = f.text;
      if (modalYi) modalYi.textContent = '宜：' + f.yi;
      if (modalJi) modalJi.textContent = '忌：' + f.ji;
    }

    function finishFortuneDraw() {
      if (!drawing) return;
      var idx = nextFortuneIndex();
      lastFortune = idx;
      applyFortune(FORTUNES[idx]);
      if (modalResult) {
        modalResult.hidden = false;
        modalResult.classList.remove('is-revealed');
        void modalResult.offsetWidth;
        modalResult.classList.add('is-revealed');
      }
      if (modalActions) modalActions.hidden = false;
      if (modalHint) modalHint.textContent = '轻点签筒，还能再摇一支 ✨';
      if (modalTube) modalTube.classList.remove('is-shaking');
      sound.chime();
      if (modalResult) {
        var r = modalResult.getBoundingClientRect();
        spawnSparks(r.left + r.width / 2, r.top + r.height / 2, 13, ['✦', '♥', '✧']);
      }
      drawing = false;
      drawTimer = 0;
    }

    function startFortuneDraw() {
      if (drawing) return;
      drawing = true;
      if (drawTimer) { clearTimeout(drawTimer); drawTimer = 0; }
      if (modalResult) modalResult.hidden = true;
      if (modalActions) modalActions.hidden = true;
      if (modalHint) modalHint.textContent = '签筒晃一晃，好运正在赶来的路上…';
      if (modalTube) {
        modalTube.classList.remove('is-shaking');
        void modalTube.offsetWidth;
        modalTube.classList.add('is-shaking');
      }
      sound.rattle();
      drawTimer = setTimeout(finishFortuneDraw, reduceMotion ? 240 : 1250);
    }

    function openFortuneModal() {
      if (!fortuneModal) return;
      fortuneModal.hidden = false;
      document.body.classList.add('modal-open');
      startFortuneDraw();
      if (modalClose) {
        try { modalClose.focus({ preventScroll: true }); } catch (e) { modalClose.focus(); }
      }
    }

    function closeFortuneModal() {
      if (!fortuneModal || fortuneModal.hidden) return;
      if (drawTimer) { clearTimeout(drawTimer); drawTimer = 0; }
      drawing = false;
      if (modalTube) modalTube.classList.remove('is-shaking');
      fortuneModal.hidden = true;
      document.body.classList.remove('modal-open');
      if (fortuneTube) {
        try { fortuneTube.focus({ preventScroll: true }); } catch (e) {}
      }
    }

    if (fortuneTube) fortuneTube.addEventListener('click', openFortuneModal, false);
    if (modalTube) {
      modalTube.addEventListener('click', function () {
        if (fortuneModal && !fortuneModal.hidden) startFortuneDraw();
      }, false);
    }
    if (modalClose) modalClose.addEventListener('click', closeFortuneModal, false);
    if (modalBackdrop) modalBackdrop.addEventListener('click', closeFortuneModal, false);
    if (modalAccept) modalAccept.addEventListener('click', closeFortuneModal, false);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && fortuneModal && !fortuneModal.hidden) closeFortuneModal();
    }, false);

    /* 九宫格好运卡 */
    var luckCells = Array.prototype.slice.call(document.querySelectorAll('.luck-cell'));
    var luckProgress = document.getElementById('luckProgress');
    var luckComplete = document.getElementById('luckComplete');
    var resetLuckBtn = document.getElementById('resetLuckBtn');
    var flippedCount = 0;

    function updateLuckProgress() {
      if (luckProgress) luckProgress.textContent = '已点亮 ' + flippedCount + ' / ' + luckCells.length;
    }

    luckCells.forEach(function (cell, idx) {
      cell.addEventListener('click', function () {
        if (cell.classList.contains('is-flipped')) return;
        cell.classList.add('is-flipped');
        cell.setAttribute('aria-expanded', 'true');
        flippedCount++;
        updateLuckProgress();
        sound.cardChord(idx);
        var r = cell.getBoundingClientRect();
        spawnSparks(r.left + r.width / 2, r.top + r.height / 2, 5, ['✦', '✧']);
        if (flippedCount === luckCells.length) {
          if (luckComplete) luckComplete.hidden = false;
          sound.fanfare();
          var grid = document.getElementById('luckGrid');
          if (grid) {
            var gr = grid.getBoundingClientRect();
            spawnSparks(gr.left + gr.width / 2, gr.top + gr.height * 0.4, 18, ['✦', '♥', '✧', '❀']);
          }
        }
      }, false);
    });

    if (resetLuckBtn) {
      resetLuckBtn.addEventListener('click', function () {
        luckCells.forEach(function (cell) {
          cell.classList.remove('is-flipped');
          cell.setAttribute('aria-expanded', 'false');
        });
        flippedCount = 0;
        updateLuckProgress();
        if (luckComplete) luckComplete.hidden = true;
        sound.pop();
      }, false);
    }

    /* 写给佳佳的零点信 */
    var envelope = document.getElementById('envelopeBtn');
    var letterPaper = document.getElementById('letterPaper');
    var letterInner = document.getElementById('letterInner');
    var letterFoot = document.getElementById('letterFoot');
    var replayLetterBtn = document.getElementById('replayLetterBtn');
    var envHint = document.getElementById('envHint');
    var letterOpened = false;
    var typing = false;
    var typeTimer = 0;

    function clearTyping() {
      if (typeTimer) {
        clearTimeout(typeTimer);
        typeTimer = 0;
      }
      typing = false;
    }

    function fixLetterOrphans() {
      if (!letterInner) return;
      var supported = !!(window.CSS && CSS.supports && CSS.supports('text-wrap', 'pretty'));
      var ps = letterInner.querySelectorAll('p');
      for (var k = 0; k < ps.length; k++) {
        var p = ps[k];
        if (supported) {
          p.style.letterSpacing = '';
          continue;
        }
        p.style.letterSpacing = '';
        var node = p.firstChild;
        if (!node || node.nodeType !== 3 || !node.nodeValue) continue;
        var text = node.nodeValue;
        var range = document.createRange();
        function rectAt(i) {
          range.setStart(node, i);
          range.setEnd(node, i + 1);
          return range.getBoundingClientRect();
        }
        function lastLineCount() {
          var last = rectAt(text.length - 1);
          var count = 0;
          for (var i = text.length - 1; i >= 0; i--) {
            if (Math.abs(rectAt(i).top - last.top) < 2) count++;
            else break;
          }
          return count;
        }
        if (lastLineCount() <= 2) {
          for (var ls = -0.01; ls >= -0.045; ls -= 0.005) {
            p.style.letterSpacing = ls.toFixed(3) + 'em';
            if (lastLineCount() > 2) break;
          }
        }
      }
    }

    function renderFullLetter() {
      if (!letterInner) return;
      letterInner.innerHTML = '';
      LETTER_BLOCKS.forEach(function (block) {
        var p = document.createElement('p');
        p.className = block.cls;
        p.textContent = block.text;
        letterInner.appendChild(p);
      });
      if (letterFoot) letterFoot.hidden = false;
      fixLetterOrphans();
    }

    function finishLetter() {
      clearTyping();
      renderFullLetter();
    }

    function typeLetter() {
      clearTyping();
      if (!letterInner) return;
      letterInner.innerHTML = '';
      if (letterFoot) letterFoot.hidden = true;
      if (reduceMotion) {
        renderFullLetter();
        return;
      }
      typing = true;
      var paragraphs = LETTER_BLOCKS.map(function (block) {
        var p = document.createElement('p');
        p.className = block.cls;
        letterInner.appendChild(p);
        return p;
      });
      var cursor = document.createElement('span');
      cursor.className = 'type-cursor';
      cursor.textContent = '▍';
      var textNode = document.createTextNode('');
      paragraphs[0].appendChild(textNode);
      paragraphs[0].appendChild(cursor);
      var pIdx = 0, cIdx = 0, visibleTyped = 0;

      function step() {
        if (!typing) return;
        var text = LETTER_BLOCKS[pIdx].text;
        if (cIdx < text.length) {
          var ch = text.charAt(cIdx);
          textNode.nodeValue += ch;
          cIdx++;
          while (cIdx < text.length && text.charAt(cIdx) === '\u2060') {
            textNode.nodeValue += '\u2060';
            cIdx++;
          }
          visibleTyped++;
          if (visibleTyped % 2 === 0 && ch !== ' ') sound.typeTick();
          var delay = 44;
          if ('，、；：'.indexOf(ch) !== -1) delay += 90;
          else if ('。！？'.indexOf(ch) !== -1) delay += 180;
          typeTimer = setTimeout(step, delay);
        } else if (pIdx + 1 >= LETTER_BLOCKS.length) {
          if (cursor.parentNode) cursor.parentNode.removeChild(cursor);
          typing = false;
          typeTimer = 0;
          if (letterFoot) letterFoot.hidden = false;
          fixLetterOrphans();
          sound.typeBell();
        } else {
          pIdx++;
          cIdx = 0;
          textNode = document.createTextNode('');
          paragraphs[pIdx].appendChild(textNode);
          paragraphs[pIdx].appendChild(cursor);
          typeTimer = setTimeout(step, 260);
        }
      }
      step();
    }

    function openLetter(isReplay) {
      clearTyping();
      letterOpened = true;
      if (envelope) {
        envelope.classList.add('is-open');
        envelope.setAttribute('aria-expanded', 'true');
      }
      if (envHint) envHint.textContent = '已拆开 · 愿你年年开心';
      if (letterPaper) {
        letterPaper.hidden = false;
      }
      if (replayLetterBtn) replayLetterBtn.hidden = false;
      typeLetter();
      if (!isReplay) {
        sound.chime();
        if (envelope) {
          var r = envelope.getBoundingClientRect();
          spawnSparks(r.left + r.width / 2, r.top + r.height * 0.45, 12, ['♥', '✦', '✧']);
        }
        setTimeout(function () {
          if (!letterPaper) return;
          try { letterPaper.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'nearest' }); } catch (e) {}
        }, 420);
      }
    }

    if (envelope) {
      envelope.addEventListener('click', function () {
        if (!letterOpened) openLetter(false);
        else if (typing) finishLetter();
      }, false);
    }
    if (replayLetterBtn) {
      replayLetterBtn.addEventListener('click', function () {
        typeLetter();
        sound.chime();
      }, false);
    }
    if (letterPaper) {
      letterPaper.addEventListener('click', function () {
        if (typing) finishLetter();
      }, false);
    }
    window.addEventListener('resize', function () {
      if (letterOpened && !typing) fixLetterOrphans();
    }, false);
  }

  /* ---------------- 底部新年效果图生成 ---------------- */
  function initPoster() {
    var genBtn = document.getElementById('generatePosterBtn');
    var modal = document.getElementById('posterModal');
    var backdrop = document.getElementById('posterModalBackdrop');
    var closeBtn = document.getElementById('posterModalClose');
    var closeBtn2 = document.getElementById('posterCloseBtn');
    var saveBtn = document.getElementById('downloadPosterBtn');
    var previewImg = document.getElementById('posterPreview');
    if (!genBtn || !modal || !previewImg) return;
    var posterCanvas = document.createElement('canvas');
    var posterUrl = '';

    function buildPoster() {
      var W = 1080, H = 1620;
      posterCanvas.width = W;
      posterCanvas.height = H;
      var ctx = posterCanvas.getContext('2d');
      if (!ctx) return '';
      var serif = '"Noto Serif CJK SC", "Noto Serif SC", "Songti SC", "STSong", "SimSun", serif';
      var sans = '"Noto Sans CJK SC", "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif';
      function font(weight, size, useSerif) {
        return weight + ' ' + size + 'px ' + (useSerif === false ? sans : serif);
      }
      var seed = 20270101;
      function rnd() {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      }
      function roundRect(c, x, y, w, h, r) {
        c.beginPath();
        c.moveTo(x + r, y);
        c.lineTo(x + w - r, y);
        c.quadraticCurveTo(x + w, y, x + w, y + r);
        c.lineTo(x + w, y + h - r);
        c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        c.lineTo(x + r, y + h);
        c.quadraticCurveTo(x, y + h, x, y + h - r);
        c.lineTo(x, y + r);
        c.quadraticCurveTo(x, y, x + r, y);
        c.closePath();
      }
      function goldGrad(y1, y2) {
        var g = ctx.createLinearGradient(0, y1, 0, y2);
        g.addColorStop(0, '#fffbe9');
        g.addColorStop(.28, '#ffe39a');
        g.addColorStop(.62, '#f0b84e');
        g.addColorStop(1, '#b97a25');
        return g;
      }
      function spacedText(text, x, y, spacing, f, fill) {
        ctx.save();
        ctx.font = f;
        ctx.textBaseline = 'alphabetic';
        ctx.textAlign = 'left';
        ctx.fillStyle = fill;
        var chars = String(text).split('');
        var ws = [], total = 0, i;
        for (i = 0; i < chars.length; i++) {
          var w = ctx.measureText(chars[i]).width;
          ws.push(w); total += w;
        }
        total += spacing * Math.max(0, chars.length - 1);
        var cur = x - total / 2;
        for (i = 0; i < chars.length; i++) {
          ctx.fillText(chars[i], cur, y);
          cur += ws[i] + spacing;
        }
        ctx.restore();
      }
      function textCenter(text, y, f, fill, opts) {
        opts = opts || {};
        ctx.save();
        ctx.font = f;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = fill;
        if (opts.shadow !== false) {
          ctx.shadowColor = opts.shadowColor || 'rgba(26, 0, 4, .45)';
          ctx.shadowBlur = opts.shadowBlur == null ? 7 : opts.shadowBlur;
          ctx.shadowOffsetY = opts.shadowOffsetY == null ? 3 : opts.shadowOffsetY;
        }
        ctx.fillText(text, 540, y);
        ctx.restore();
      }
      function star4(x, y, r, rot, color, alpha) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot || 0);
        ctx.globalAlpha = alpha == null ? 1 : alpha;
        ctx.fillStyle = color || '#ffe4a3';
        ctx.beginPath();
        for (var i = 0; i < 8; i++) {
          var a = i * Math.PI / 4;
          var rad = i % 2 === 0 ? r : r * .28;
          var px = Math.cos(a) * rad, py = Math.sin(a) * rad;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      function drawDivider(y, width, alpha) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 224, 162, ' + alpha + ')';
        ctx.fillStyle = 'rgba(255, 224, 162, ' + alpha + ')';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(540 - width / 2, y);
        ctx.lineTo(540 - 20, y);
        ctx.moveTo(540 + 20, y);
        ctx.lineTo(540 + width / 2, y);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(540, y - 5); ctx.lineTo(546, y); ctx.lineTo(540, y + 5); ctx.lineTo(534, y);
        ctx.closePath(); ctx.fill();
        ctx.beginPath();
        ctx.arc(540 - width / 2, y, 2, 0, Math.PI * 2);
        ctx.arc(540 + width / 2, y, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      function drawBurst(cx, cy, radius, count, alpha) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.strokeStyle = 'rgba(255, 225, 170, ' + alpha + ')';
        ctx.fillStyle = 'rgba(255, 225, 170, ' + alpha + ')';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, radius * .36, 0, Math.PI * 2);
        ctx.stroke();
        for (var i = 0; i < count; i++) {
          var a = (i / count) * Math.PI * 2 + (i % 3) * .05;
          var inner = radius * (.28 + (i % 2) * .05);
          var outer = radius * (.74 + (i % 4) * .06);
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
          ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(Math.cos(a) * (outer + 10), Math.sin(a) * (outer + 10), 2.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      function blossom(x, y, r, rot, alpha) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(rot || 0);
        for (var k = 0; k < 5; k++) {
          var a = k * Math.PI * 2 / 5;
          ctx.save();
          ctx.rotate(a);
          ctx.beginPath();
          ctx.ellipse(r * .52, 0, r * .42, r * .55, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(255, 207, 188, ' + (alpha * .36) + ')';
          ctx.fill();
          ctx.strokeStyle = 'rgba(255, 229, 188, ' + (alpha * .6) + ')';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * .22, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255, 214, 137, ' + (alpha * .8) + ')';
        ctx.fill();
        ctx.restore();
      }
      function branch(x1, y1, cx1, cy1, cx2, cy2, x2, y2, alpha) {
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 224, 166, ' + alpha + ')';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.bezierCurveTo(cx1, cy1, cx2, cy2, x2, y2);
        ctx.stroke();
        ctx.restore();
      }

      // ===== 背景 =====
      var bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#4f0711');
      bg.addColorStop(.42, '#891324');
      bg.addColorStop(.76, '#6b0c19');
      bg.addColorStop(1, '#3b040c');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      var glow = ctx.createRadialGradient(540, 280, 10, 540, 280, 570);
      glow.addColorStop(0, 'rgba(255, 159, 112, .42)');
      glow.addColorStop(.42, 'rgba(255, 120, 90, .17)');
      glow.addColorStop(1, 'rgba(255, 120, 90, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);

      var glow2 = ctx.createRadialGradient(540, 1460, 20, 540, 1460, 620);
      glow2.addColorStop(0, 'rgba(255, 193, 104, .16)');
      glow2.addColorStop(1, 'rgba(255, 193, 104, 0)');
      ctx.fillStyle = glow2;
      ctx.fillRect(0, 0, W, H);

      // 丝绸褶皱暗纹
      ctx.save();
      for (var f = 0; f < 5; f++) {
        var fx = -90 + f * 250;
        var fg = ctx.createLinearGradient(fx, 0, fx + 170, H);
        fg.addColorStop(0, 'rgba(255,220,170,0)');
        fg.addColorStop(.5, 'rgba(255,220,170,.035)');
        fg.addColorStop(1, 'rgba(255,220,170,0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(fx, 0);
        ctx.bezierCurveTo(fx + 120, 420, fx - 90, 900, fx + 170, H);
        ctx.lineTo(fx + 40, H);
        ctx.bezierCurveTo(fx - 150, 900, fx + 40, 420, fx - 60, 0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // 细点纹
      ctx.save();
      ctx.fillStyle = 'rgba(255, 226, 175, .06)';
      for (var gy = 70; gy < H; gy += 52) {
        for (var gx = 70; gx < W; gx += 52) {
          ctx.beginPath();
          ctx.arc(gx, gy, 1.4, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();

      // 金色浮尘
      for (var p = 0; p < 130; p++) {
        var px = rnd() * W, py = rnd() * H, pr = .5 + rnd() * 1.8;
        ctx.save();
        ctx.globalAlpha = .07 + rnd() * .22;
        ctx.fillStyle = rnd() < .28 ? '#ffd7cf' : '#ffe4af';
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 暗角
      var vg = ctx.createRadialGradient(540, 780, 300, 540, 780, 1050);
      vg.addColorStop(0, 'rgba(20, 0, 4, 0)');
      vg.addColorStop(.72, 'rgba(20, 0, 4, .10)');
      vg.addColorStop(1, 'rgba(12, 0, 3, .56)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, W, H);

      // 2027 背后的光环
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 226, 168, .11)';
      ctx.lineWidth = 1.2;
      [252, 288, 326].forEach(function (rad) {
        ctx.beginPath();
        ctx.arc(540, 292, rad, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.strokeStyle = 'rgba(255, 226, 168, .07)';
      for (var ray = 0; ray < 32; ray++) {
        var ra = ray * Math.PI * 2 / 32;
        ctx.beginPath();
        ctx.moveTo(540 + Math.cos(ra) * 336, 292 + Math.sin(ra) * 336);
        ctx.lineTo(540 + Math.cos(ra) * 392, 292 + Math.sin(ra) * 392);
        ctx.stroke();
      }
      ctx.restore();

      // 角落烟花与花枝
      drawBurst(132, 240, 132, 18, .22);
      drawBurst(948, 226, 118, 16, .20);
      drawBurst(928, 710, 68, 11, .10);
      drawBurst(142, 1030, 66, 11, .10);
      branch(88, 88, 128, 132, 192, 126, 250, 176, .42);
      branch(156, 138, 184, 116, 206, 104, 228, 96, .34);
      blossom(126, 102, 14, .3, .85);
      blossom(188, 146, 17, -.4, .9);
      blossom(238, 170, 11, .6, .75);
      blossom(162, 124, 8, -.1, .65);
      branch(992, 88, 952, 132, 888, 126, 830, 176, .42);
      branch(924, 138, 896, 116, 874, 104, 852, 96, .34);
      blossom(954, 102, 14, -.3, .85);
      blossom(892, 146, 17, .4, .9);
      blossom(842, 170, 11, -.6, .75);
      blossom(918, 124, 8, .1, .65);

      // 金色画框
      var frameGrad = ctx.createLinearGradient(40, 40, 1040, 1580);
      frameGrad.addColorStop(0, '#fff4d2');
      frameGrad.addColorStop(.25, '#f5cd75');
      frameGrad.addColorStop(.55, '#c78e38');
      frameGrad.addColorStop(.8, '#f7d890');
      frameGrad.addColorStop(1, '#c08a38');
      ctx.save();
      roundRect(ctx, 36, 36, 1008, 1548, 42);
      ctx.strokeStyle = frameGrad;
      ctx.lineWidth = 5;
      ctx.stroke();
      roundRect(ctx, 58, 58, 964, 1504, 28);
      ctx.strokeStyle = 'rgba(255, 224, 168, .55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      roundRect(ctx, 70, 70, 940, 1480, 22);
      ctx.strokeStyle = 'rgba(255, 240, 210, .13)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();

      // 画框四角回纹
      function corner(x, y, sx, sy) {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(sx, sy);
        ctx.strokeStyle = 'rgba(255, 226, 172, .72)';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'square';
        ctx.beginPath();
        ctx.moveTo(0, 62); ctx.lineTo(0, 0); ctx.lineTo(62, 0);
        ctx.stroke();
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(14, 46); ctx.lineTo(14, 14); ctx.lineTo(46, 14);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(28, 4); ctx.lineTo(34, 10); ctx.lineTo(28, 16); ctx.lineTo(22, 10);
        ctx.closePath();
        ctx.fillStyle = 'rgba(255, 226, 172, .78)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(48, 48, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      corner(88, 88, 1, 1);
      corner(992, 88, -1, 1);
      corner(88, 1532, 1, -1);
      corner(992, 1532, -1, -1);

      // 顶部小标
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 224, 165, .50)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(178, 118); ctx.lineTo(320, 118);
      ctx.moveTo(760, 118); ctx.lineTo(902, 118);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255, 224, 165, .72)';
      ctx.beginPath();
      ctx.moveTo(336, 118); ctx.lineTo(341, 113); ctx.lineTo(346, 118); ctx.lineTo(341, 123);
      ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(734, 118); ctx.lineTo(739, 113); ctx.lineTo(744, 118); ctx.lineTo(739, 123);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      spacedText('TO JIAJIA · 2027', 540, 127, 7, font(700, 22, false), 'rgba(255, 231, 179, .95)');

      // 2027
      ctx.save();
      ctx.font = font(900, 228, true);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = goldGrad(170, 360);
      ctx.shadowColor = 'rgba(24, 0, 4, .58)';
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 10;
      ctx.fillText('2027', 540, 350);
      ctx.shadowColor = 'transparent';
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(255, 247, 222, .42)';
      ctx.strokeText('2027', 540, 350);
      ctx.restore();
      star4(298, 208, 15, -.25, '#ffecb8', .92);
      star4(796, 212, 11, .3, '#ffd0c8', .8);
      star4(828, 302, 6, 0, '#ffe4a8', .72);
      star4(254, 310, 6, .4, '#ffe4a8', .68);

      // 主标题
      textCenter('新年快乐，平安顺遂！', 458, font(700, 58, true), '#fff7e9', {
        shadowColor: 'rgba(24, 0, 4, .5)', shadowBlur: 13, shadowOffsetY: 5
      });
      drawDivider(500, 430, .62);

      // 祝福正文
      var bodyFont = font(500, 33, true);
      var goldHeadingFont = font(700, 37, true);
      textCenter('新的一年，愿你所念皆暖、所行皆坦途！', 590, bodyFont, '#fff1df', { shadowBlur: 5, shadowOffsetY: 2 });
      textCenter('愿你在奔赴未来的路上永远好运，', 644, bodyFont, '#fff1df', { shadowBlur: 5, shadowOffsetY: 2 });
      textCenter('一年比一年更自由，眼泪都为幸福而掉。', 697, bodyFont, '#fff1df', { shadowBlur: 5, shadowOffsetY: 2 });
      drawDivider(735, 330, .40);
      textCenter('世界辽阔，祝你闪闪发光；', 790, bodyFont, '#fff1df', { shadowBlur: 5, shadowOffsetY: 2 });
      textCenter('人生海海，祝你有岸有帆！', 844, bodyFont, '#fff1df', { shadowBlur: 5, shadowOffsetY: 2 });
      drawDivider(881, 330, .40);
      textCenter('祝我们都有幸福：', 934, goldHeadingFont, goldGrad(902, 944), { shadowBlur: 8, shadowOffsetY: 3 });
      textCenter('有好好吃饭的时间，有想见就能见的人，', 988, bodyFont, '#fff1df', { shadowBlur: 5, shadowOffsetY: 2 });
      textCenter('有说走就走的勇气。', 1042, bodyFont, '#fff1df', { shadowBlur: 5, shadowOffsetY: 2 });
      drawDivider(1080, 330, .40);
      textCenter('愿四季如常，安稳无忧，', 1134, bodyFont, '#fff1df', { shadowBlur: 5, shadowOffsetY: 2 });
      textCenter('美好的事物都会在新年里如约而至！', 1188, bodyFont, '#fff1df', { shadowBlur: 5, shadowOffsetY: 2 });

      // 结尾金框
      ctx.save();
      roundRect(ctx, 200, 1248, 680, 152, 26);
      ctx.fillStyle = 'rgba(45, 4, 11, .32)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 224, 160, .55)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      roundRect(ctx, 211, 1259, 658, 130, 19);
      ctx.strokeStyle = 'rgba(255, 224, 160, .22)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
      star4(200, 1324, 10, 0, '#ffe0a0', .85);
      star4(880, 1324, 10, 0, '#ffe0a0', .85);
      textCenter('此刻、来年，都幸福；', 1309, font(700, 43, true), goldGrad(1270, 1320), {
        shadowColor: 'rgba(26, 0, 4, .5)', shadowBlur: 12, shadowOffsetY: 4
      });
      textCenter('新年、你我、共胜意！', 1370, font(700, 43, true), goldGrad(1330, 1380), {
        shadowColor: 'rgba(26, 0, 4, .5)', shadowBlur: 12, shadowOffsetY: 4
      });

      // 页脚
      drawDivider(1438, 290, .45);
      textCenter('一个希望你永远开心的人', 1496, font(500, 27, true), 'rgba(255, 240, 218, .92)', { shadowBlur: 6, shadowOffsetY: 2 });
      textCenter('2026 年 12 月 31 日 · 夜', 1534, font(500, 19, false), 'rgba(255, 226, 173, .72)', { shadowBlur: 4, shadowOffsetY: 1 });

      // 左下角小兔子
      ctx.save();
      ctx.shadowColor = 'rgba(20, 0, 3, .32)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      function bunnyEar(cx, cy, rot) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, 16, 46, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#fff7e9';
        ctx.fill();
        ctx.restore();
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rot);
        ctx.beginPath();
        ctx.ellipse(0, 4, 7.5, 29, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#ffc7d1';
        ctx.fill();
        ctx.restore();
      }
      bunnyEar(131, 1424, -.16);
      bunnyEar(169, 1424, .16);
      var bunnyGrad = ctx.createLinearGradient(105, 1450, 195, 1545);
      bunnyGrad.addColorStop(0, '#fffaf0');
      bunnyGrad.addColorStop(1, '#ffe8d9');
      ctx.fillStyle = bunnyGrad;
      ctx.beginPath();
      ctx.ellipse(150, 1492, 54, 43, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowColor = 'transparent';
      // 腮红
      ctx.fillStyle = 'rgba(255, 143, 163, .48)';
      ctx.beginPath();
      ctx.ellipse(118, 1501, 10, 6, 0, 0, Math.PI * 2);
      ctx.ellipse(182, 1501, 10, 6, 0, 0, Math.PI * 2);
      ctx.fill();
      // 眼睛
      ctx.fillStyle = '#58131c';
      ctx.beginPath();
      ctx.arc(131, 1487, 4.2, 0, Math.PI * 2);
      ctx.arc(169, 1487, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, .9)';
      ctx.beginPath();
      ctx.arc(129.5, 1485.5, 1.4, 0, Math.PI * 2);
      ctx.arc(167.5, 1485.5, 1.4, 0, Math.PI * 2);
      ctx.fill();
      // 鼻子与嘴
      ctx.fillStyle = '#f26b87';
      ctx.beginPath();
      ctx.ellipse(150, 1497, 5, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#8a3b48';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(150, 1501);
      ctx.quadraticCurveTo(146, 1507, 141, 1503);
      ctx.moveTo(150, 1501);
      ctx.quadraticCurveTo(154, 1507, 159, 1503);
      ctx.stroke();
      // 小爪子
      ctx.fillStyle = '#fff7e9';
      ctx.beginPath();
      ctx.ellipse(130, 1532, 14, 9, -.08, 0, Math.PI * 2);
      ctx.ellipse(170, 1532, 14, 9, .08, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 160, 176, .55)';
      ctx.beginPath();
      ctx.ellipse(130, 1533, 6.5, 4, -.08, 0, Math.PI * 2);
      ctx.ellipse(170, 1533, 6.5, 4, .08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      star4(207, 1425, 8, .2, '#ffe3a4', .9);

      // 右下角「佳」印章
      ctx.save();
      ctx.translate(954, 1480);
      ctx.rotate(-.035);
      ctx.shadowColor = 'rgba(20, 0, 3, .38)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 5;
      roundRect(ctx, -39, -39, 78, 78, 12);
      ctx.fillStyle = '#b7242c';
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(255, 228, 172, .85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      roundRect(ctx, -31, -31, 62, 62, 8);
      ctx.strokeStyle = 'rgba(255, 228, 172, .45)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.font = font(800, 44, true);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#fff2da';
      ctx.fillText('佳', 0, 3);
      ctx.restore();

      // 前景星点
      [[182, 548, 8, .2, .6], [884, 570, 7, -.3, .55], [154, 872, 6, .4, .45],
       [936, 1122, 8, .2, .55], [128, 1212, 7, -.2, .45], [918, 1370, 6, .5, .5]].forEach(function (s) {
        star4(s[0], s[1], s[2], s[3], '#ffe7b4', s[4]);
      });

      try {
        return posterCanvas.toDataURL('image/png');
      } catch (e) {
        return '';
      }
    }

    function openModal() {
      modal.hidden = false;
      document.body.classList.add('modal-open');
      if (closeBtn) {
        try { closeBtn.focus({ preventScroll: true }); } catch (e) {}
      }
    }
    function closeModal() {
      if (modal.hidden) return;
      modal.hidden = true;
      document.body.classList.remove('modal-open');
      try { genBtn.focus({ preventScroll: true }); } catch (e) {}
    }
    function generate() {
      if (!posterUrl) {
        try { posterUrl = buildPoster(); } catch (e) { posterUrl = ''; }
      }
      if (!posterUrl) {
        showToast('效果图生成失败，请稍后再试');
        return;
      }
      previewImg.src = posterUrl;
      openModal();
      var r = genBtn.getBoundingClientRect();
      spawnSparks(r.left + r.width / 2, r.top + r.height / 2, 12, ['✦', '✧', '♥']);
      sound.chime();
    }

    genBtn.addEventListener('click', generate, false);
    if (closeBtn) closeBtn.addEventListener('click', closeModal, false);
    if (closeBtn2) closeBtn2.addEventListener('click', closeModal, false);
    if (backdrop) backdrop.addEventListener('click', closeModal, false);
    if (saveBtn) {
      saveBtn.addEventListener('click', function () {
        if (!posterUrl) return;
        try {
          var a = document.createElement('a');
          a.href = posterUrl;
          a.download = '佳佳-2027-新年快乐.png';
          a.rel = 'noopener';
          document.body.appendChild(a);
          a.click();
          a.remove();
          showToast('效果图已保存 ✨');
        } catch (e) {
          showToast('长按图片即可保存到相册');
        }
      }, false);
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal && !modal.hidden) closeModal();
    }, false);
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    if (els.surpriseCta) {
      els.surpriseCta.addEventListener('click', function () {
        if (!state.unlocked) {
          showToast('惊喜已经藏好啦，跨年钟声响起后自动解锁 🎁');
          nudgeLockNote();
          sound.pop();
          return;
        }
        sound.startMusic();
        sound.chime();
        var section = document.getElementById('surprises');
        if (section) {
          try { section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' }); }
          catch (e) { section.scrollIntoView(); }
        }
      }, false);
    }

    if (els.previewBtn) {
      els.previewBtn.addEventListener('click', function () {
        if (!state.unlocked) {
          showToast('先等等，跨年钟声响起后才能偷看祝福哦 ✨');
          nudgeLockNote();
          sound.pop();
          return;
        }
        sound.chime();
        enterCelebration(true);
      }, false);
    }
    if (els.backBtn) {
      els.backBtn.addEventListener('click', function () {
        exitCelebration();
      }, false);
    }
    if (els.againBtn) {
      els.againBtn.addEventListener('click', function () {
        fireworks.restart();
        sound.fanfare();
      }, false);
    }
    var celebrateSurpriseLink = document.getElementById('celebrateSurpriseLink');
    if (celebrateSurpriseLink) {
      celebrateSurpriseLink.addEventListener('click', function () {
        sound.startMusic();
      }, false);
    }

    initSurprises();
    initPoster();

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) sound.pauseMusic();
      else if (sound.isMusicOn()) sound.resumeMusic();
    }, false);

    syncNetworkTime();
    var initiallyUnlocked = DEMO_BUILD ? (nowMs() >= TARGET_MS) : ((PREVIEW_BUILD && !FORCE_LOCKED) ? true : (nowMs() >= TARGET_MS));
    setUnlocked(initiallyUnlocked);
    tick();
    setInterval(tick, 250);

    // 仅本机可看版支持预览参数：?preview=1 直接看祝福；?at=... 模拟时间；?locked=1 强制锁定
    if (PREVIEW_BUILD && query.preview === '1' && state.unlocked) {
      if (state.celebrating) {
        state.preview = true;
        if (els.backBtn) els.backBtn.hidden = false;
      } else {
        enterCelebration(true);
      }
    }

    // 注册离线缓存（仅 https / localhost 生效；file:// 跳过）
    if ('serviceWorker' in navigator &&
        (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      window.addEventListener('load', function () {
        try {
          navigator.serviceWorker.register('./sw.js')['catch'](function () {});
        } catch (e) {}
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, false);
  } else {
    init();
  }
})();
