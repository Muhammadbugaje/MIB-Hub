/* Freshers School Life — wanted level, heat and police response.
   Heat builds from crimes, decays when the player breaks line of sight, and
   stars bring escalating police response until the search timer runs out or
   the player is busted. Modelled on the neon-coast wanted system (MIT,
   rewritten here), written in FSLG's plain var/closure style.

   Crimes add heat: gunshot 8, carjack 12, witness-call 8, kill civilian 15,
   kill rival 2, kill police 20, explode 20. Heat caps at 200.
   Stars: thresholds [0, 8, 24, 52, 88, 132] → 1..5 stars.
   Search timer once out of sight: 9 + stars * 3 seconds; hits 0 → cleared.
   Police response: 1 cruisers chase, 2 armed officers, 3 roadblocks,
   4 SWAT vans, 5 Air-One helicopter. Arrest → "Busted" respawn with cash fine. */

(function () {
  "use strict";
  var Z = window.SamaruGame, S = window.SamaruSim;
  var W = window.SamaruWanted = {};

  /* ---------- AIScheduler: time-sliced AI for performance ---------- */
  // Don't update all 200 pooled pedestrians every frame. Spend a budget of N
  // pedestrians per tick interval (6 per 60 ms by default), round-robin.
  Z.AIScheduler = function (interval, budget) {
    this.interval = interval || 0.06; this.budget = budget || 6;
    this.elapsed = 0; this.cursor = 0;
  };
  Z.AIScheduler.prototype.update = function (dt, items, callback) {
    this.elapsed += dt;
    if (this.elapsed < this.interval || !items || !items.length) return;
    this.elapsed %= this.interval;
    var n = Math.min(this.budget, items.length);
    for (var i = 0; i < n; i++) {
      var item = items[this.cursor++ % items.length];
      try { callback(item); } catch (e) { if (window.console) console.warn("AI tick skipped a ped", e); }
    }
  };

  W.THRESHOLDS = [0, 8, 24, 52, 88, 132];
  W.MAX_HEAT = 200;
  W.HEAT = {
    gunshot: 8, carjack: 12, "witness-call": 8,
    "kill-civilian": 15, "kill-rival": 2, "kill-police": 20, explode: 20
  };
  W.searchSeconds = function (stars) { return 9 + stars * 3; };
  W.RESPONSE = { 1: "cruisers chase", 2: "armed officers", 3: "roadblocks", 4: "SWAT vans", 5: "Air-One helicopter" };

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }
  function me() { return Z.me; }

  var st = {
    heat: 0, stars: 0, searching: false, searchLeft: 0,
    lastCrime: null, arrest: 0, wanted: 0, lastReport: 0
  };
  W.state = st;

  /* Seeded RNG for deterministic randomness in wanted/police behaviour (never Math.random in gameplay). */
  var wrnd = S.rng(20261112);
  function wrand() { return wrnd(); }

  W.reset = function () {
    st.heat = 0; st.stars = 0; st.searching = false; st.searchLeft = 0;
    st.lastCrime = null; st.arrest = 0; st.wanted = 0; st.lastReport = 0;
    var P = Z.P; if (!P) return;
    P.wanted = 0;
    var s = S.sec(P); s.state = ""; s.heat = 0; s.warns = 0; s.lx = 0; s.ly = 0;
    Z.guards.length = 0;
    W.clearUnits();
  };

  W.report = function (kind, severity, point) {
    var P = Z.P; if (!P || P.god || Z.mode !== "play") return null;
    var heat = arguments.length >= 2 && Number.isFinite(severity) ? severity : (W.HEAT[kind] || 0);
    if (!heat) return null;
    st.heat = clamp(st.heat + heat, 0, W.MAX_HEAT);
    var stars = 0;
    for (var l = 1; l <= 5; l++) if (st.heat >= W.THRESHOLDS[l]) stars = l;
    var rose = stars > st.stars;
    st.stars = stars;
    if (rose) { st.searchLeft = W.searchSeconds(stars); st.searching = false; }
    st.lastCrime = point || null;
    st.lastReport = Z.api && Z.api.t != null ? Z.api.t : 0;
    st.wanted = stars;
    P.wanted = stars;
    var s = S.sec(P);
    if (stars >= 1) {
      s.state = "chase"; s.heat = 100;
      var m = me(); s.lx = m.x; s.ly = m.y; s.lost = 0; s.srch = 0; s.t = 0;
      W.spawnResponse(stars);
    } else {
      s.state = "";
    }
    Z.emit && Z.emit({ t: "wanted", stars: stars, heat: st.heat, kind: kind });
    W.banner(stars, rose);
    return { stars: stars, heat: st.heat };
  };

  W.banner = function (stars, rose) {
    if (!rose || stars < 1 || !Z.api || !Z.api.banner) return;
    var col = stars >= 4 ? "#ef4444" : stars >= 3 ? "#f59e0b" : "#3b82f6";
    Z.api.banner("WANTED " + stars, { size: 74, col: col, edge: "#1a1a1a", sub: W.RESPONSE[stars], dur: 2.2 });
  };

  W.update = function (dt, seen) {
    if (!st.stars) return;
    dt = Number.isFinite(dt) ? clamp(dt, 0, 0.25) : 0;
    if (seen) { st.searching = false; st.searchLeft = W.searchSeconds(st.stars); }
    else {
      st.searching = true;
      st.searchLeft = Math.max(0, st.searchLeft - dt);
      if (st.searchLeft === 0) { W.reset(); Z.emit && Z.emit({ t: "wanted-cleared" }); }
    }
  };

  W.stars = function () { return st.stars; };
  W.heat = function () { return st.heat };

  /* ---------- pooled police units ---------- */
  W.pool = [];   // inactive units waiting to be reused
  W.units = [];  // active units

  function unit(x, y, kind) {
    return { x: x, y: y, a: 0, kind: kind, spd: 0, active: true, t: 0, hold: 0, rp: null, rpT: 0 };
  }
  W.clearUnits = function () {
    for (var i = 0; i < W.units.length; i++) W.units[i].active = false;
    W.pool = W.pool.concat(W.units.filter(function (u) { return !u.active; }));
    W.units.length = 0;
  };
  W.spawnResponse = function (stars) {
    var m = me(), need = Math.min(Math.max(stars, 1), 5), have = W.units.filter(function (u) { return u.active; }).length;
    if (have >= need) return;
    var added = 0;
    for (var i = 0; i < W.pool.length && added < need - have; i++) {
      var u = W.pool[i];
      if (!u.active) {
        u.active = true; u.kind = stars >= 4 ? "swat" : stars >= 3 ? "roadblock" : stars >= 2 ? "armed" : "cruiser";
        u.spd = stars >= 2 ? 3.6 : 3.0;
        u.x = m.x + (wrand() - 0.5) * 60; u.y = m.y + (wrand() - 0.5) * 60;
        u.a = Math.atan2(m.y - u.y, m.x - u.x); u.hold = 0; u.rp = null; u.rpT = 0; u.t = 0;
        W.units.push(u); added++;
      }
    }
    for (var n = 0; n < need - have - added; n++) {
      var u2 = unit(m.x + (wrand() - 0.5) * 60, m.y + (wrand() - 0.5) * 60,
        stars >= 4 ? "swat" : stars >= 3 ? "roadblock" : stars >= 2 ? "armed" : "cruiser");
      u2.spd = stars >= 2 ? 3.6 : 3.0;
      u2.a = Math.atan2(m.y - u2.y, m.x - u2.x);
      W.units.push(u2);
    }
  };

  W.updateUnits = function (dt) {
    var m = me(), stars = st.stars, active = 0, anySight = false;
    for (var i = 0; i < W.units.length; i++) {
      var u = W.units[i];
      if (!u.active) continue;
      active++;
      var d = dist(u, m), tx = m.x, ty = m.y, clear = d < 45 && S.los(Z.W, u.x, u.y, tx, ty);
      if (clear) { anySight = true; u.rp = null; }
      else {
        u.rpT = (u.rpT || 0) - dt;
        if (!u.rp || u.rpT <= 0 || Math.hypot(u.rp.tx - tx, u.rp.ty - ty) > 10) {
          var rp = S.route(Z.W, u.x, u.y, tx, ty, false);
          u.rp = { p: rp && rp.length >= 4 ? rp : [u.x, u.y, tx, ty], i: 2, tx: tx, ty: ty }; u.rpT = 1.5;
        }
        if (u.rp) {
          var pp = u.rp.p;
          while (u.rp.i < pp.length - 2 && Math.hypot(pp[u.rp.i] - u.x, pp[u.rp.i + 1] - u.y) < 2.2) u.rp.i += 2;
          if (u.rp.i < pp.length - 2) { tx = pp[u.rp.i]; ty = pp[u.rp.i + 1]; }
        }
      }
      S.walkTo(Z.W, u, tx, ty, u.spd, dt, null, 0.45);
      u.a = Math.atan2(ty - u.y, tx - u.x);
      u.t += dt;
      // Ramming: police in vehicles close the distance and ram the player.
      var uv = Z.veh && Z.veh.vehicleAt && Z.veh.vehicleAt(u.x, u.y);
      if (uv) {
        var ua = Math.atan2(me.y - u.y, me.x - u.x), um = Math.hypot(uv.vx, uv.vy);
        if (d < 14 && um > 1.5 && Math.abs(((ua - uv.a + Math.PI * 3) % TAU) - Math.PI) < 1.0) {
          u.ramT = (u.ramT || 0) + dt;
          if (u.ramT > 0.5) { u.ramT = 0; var rm = S.push(Z.W, uv.x + Math.cos(uv.a) * 2.5, uv.y + Math.sin(uv.a) * 2.5, 0.6); uv.x = rm.x; uv.y = rm.y; uv.vx = Math.cos(uv.a) * (um + 6); uv.vy = Math.sin(uv.a) * (um + 6); api.kick(6); if (Z.hurt) Z.hurt(8, u, true); }
        } else u.ramT = 0;
      }
      if (d < 2.0 && (m.speed || 0) < S.FOOT.walk + 0.3 && m.alt < 0.05) {
        u.hold = (u.hold || 0) + dt;
        if (u.hold > 1.0) { W.bust(); return; }
      } else u.hold = Math.max(0, u.hold - dt);
      if (d > 400) u.active = false;
    }
    W.update(dt, anySight);
    if (active === 0 && st.stars) W.spawnResponse(stars);
    var x = Z.api && Z.api.x;
    if (x) {
      for (var j = 0; j < W.units.length; j++) {
        var u2 = W.units[j];
        if (!u2.active) continue;
        var q = Z.px ? Z.px(u2.x, u2.y) : null;
        if (!q) continue;
        x.fillStyle = u2.kind === "swat" ? "#ef4444" : u2.kind === "roadblock" ? "#f59e0b" : "#3b82f6";
        x.beginPath(); x.arc(q.x, q.y, 5, 0, TAU); x.fill();
        x.fillStyle = "#fff"; x.font = "700 8px system-ui, sans-serif"; x.textAlign = "center";
        x.fillText(u2.kind[0].toUpperCase(), q.x, q.y + 3);
      }
    }
  };

  W.bust = function () {
    var P = Z.P; if (!P) return;
    var fine = Math.min(Math.max(0, P.money), 500);
    if (fine) P.money -= fine;
    Z.toast && Z.toast("<b>BUSTED</b>" + (fine ? " Fine: ₦" + fine + "." : ""));
    if (Z.api && Z.api.banner) Z.api.banner("BUSTED", { size: 80, col: "#ef4444", edge: "#450a0a", sub: "Respawned with a fine", dur: 3 });
    Z.emit && Z.emit({ t: "busted", fine: fine });
    Z.moment && Z.moment("caught", { fine: fine });
    W.reset();
    var m = me(); var f = S.push(Z.W, m.x + 20, m.y + 20, 0.6);
    m.x = f.x; m.y = f.y; m.inv = 2.5;
  };

  Z.wanted = W;
  Z.gunshot = function (point) {
    var r = W.report("gunshot", 8, point);
    W.frightenPeds(point, 100);
    return r;
  };
  Z.carjack = function (vehicle) {
    W.report("carjack", 12, vehicle);
    W.frightenPeds(vehicle, 35);
  };
  Z.explode = function (point) {
    W.report("explode", 20, point);
    W.frightenPeds(point, 150);
  };
  Z.witnessCall = function (npc, point) {
    W.report("witness-call", 8, point);
  };

  W.frightenPeds = function (point, radius) {
    for (var i = 0; i < Z.peds.length; i++) {
      var np = Z.peds[i];
      if (!np || np.fall > 0 || np.flee > 0 || dist(np, point) >= radius) continue;
      np.fear = 8; np.flee = 5 + wrand() * 3;
      np.state = "flee";
      if (wrand() < 0.10) { W.report("witness-call", 8, point); Z.emit && Z.emit({ t: "witness-call", npc: np, point: point }); }
    }
  };

})();
