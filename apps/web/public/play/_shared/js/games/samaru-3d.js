/* Freshers School Life — the 3D engine. A third-person, cartoon-styled world built from the same map and rules as the
   rest of the game. The campus is cut into 160 m chunks; only the chunks around you exist as meshes, the rest
   are built as you approach and thrown away behind you, with distance haze hiding the edge.
   Game plane (x east, y south) maps to three.js (X, Z); height is Y. Models face +X. */
(function () {
  "use strict";
  var S = window.SamaruSim, D = window.SamaruData, G = window.SamaruDraw, Z = window.SamaruGame;
  var R = Z.r3 = { ready: false, yaw: 1.57, pitch: .3, dist: 7, manual: 0, chunks: {}, queue: [], stats: { chunks: 0, built: 0 }, shadows: false, locked: false, tx: 0, ty: 0, last: 0, fov: 58 };
  var fadeU = { value: 9 }, wallU = { value: 3.5 }, parts = null, trail = null, trailKey = null, coil = null, skyDome = null, stars = null, sunDisc = null;
  var T, scene, camera, renderer, gl, W, stage, CH = 160, hemi, sun, lampLight, spot, matWorld, matRoad, matFlat, ground, pools = {}, stamp = 0, geo = {}, mats = {}, byChunk = {}, beam, tmpV, sky = { c: null, f: null }, water = [];
  var WALLS = [0xf1e3c4, 0xeedcb5, 0xf4e7cc, 0xe9d6ae, 0xf6ecd6, 0xecd3a8, 0xf0dfbf, 0xe4cfa6], TOWN = [0xd9b98c, 0xcfa97a, 0xe3c9a0, 0xbf9a73, 0xd8c3a5, 0xc4a27e], ROOFS = [0x9a4a32, 0xa8552f, 0x8b8f96, 0x7d848c, 0x94583a, 0xa39a8c, 0x6f7f8f, 0xb06a3c], FLAT = [0xd8cdb8, 0xcfc3ad, 0xbfb6a3, 0xd4c8b0];
  var AREA = { wood: 0x3f7a35, pitch: 0xb5653a, garden: 0x4f9a3a, park: 0x55a03e, farmland: 0x8f9c52, water: 0x3f86c4, reservoir: 0x3f86c4, scrub: 0x7d9a4c, grassland: 0x76a84c, lawn: 0x5fae40, plaza: 0xd9d0c1, court: 0x2f7d9a, field: 0x3f9438 }, BARE = { pitch: 1, court: 1, field: 1, plaza: 1, lawn: 1, water: 1, farmland: 1 };
  function ck(cx, cy) { return cx + ":" + cy; }
  function mat(col, o) { var k = col + (o || ""); if (!mats[k]) { mats[k] = o === "b" ? new T.MeshBasicMaterial({ color: col }) : o === "t" ? new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .45, depthWrite: false }) : new T.MeshLambertMaterial({ color: col, flatShading: true }); } return mats[k]; }
  function box(w, h, d) { var k = "b" + w + "," + h + "," + d; return geo[k] || (geo[k] = new T.BoxGeometry(w, h, d)); }
  function part(parent, w, h, d, col, x, y, z, o) { var m = new T.Mesh(box(w, h, d), mat(col, o)); m.position.set(x || 0, y || 0, z || 0); parent.add(m); return m; }
  function hex(s) { return typeof s === "number" ? s : parseInt(String(s).replace("#", ""), 16); }

  R.init = function (url, world) {
    W = world; stage = document.querySelector("[data-gm-stage]");
    return import(new URL(url, document.baseURI).href).then(function (mod) {
      T = mod; var top = stage.querySelector("[data-gm-canvas]"), cv = document.createElement("canvas");
      cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block"; stage.insertBefore(cv, top); top.style.position = "relative"; top.style.zIndex = "1";
      renderer = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: "high-performance" }); gl = cv; renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08; renderer.shadowMap.type = T.PCFSoftShadowMap;
      var saved = Z.api.store("samaru-gfx"); R.quality = saved || (window.matchMedia && matchMedia("(pointer: coarse)").matches ? "mid" : "high"); R.autoOff = !!Z.api.store("samaru-gfx-manual"); R.res = 1;
      scene = new T.Scene(); scene.background = new T.Color(0x9fd3ff); scene.fog = new T.Fog(0xcfe3ee, 110, 420);
      camera = new T.PerspectiveCamera(58, 16 / 9, .3, 1400); tmpV = new T.Vector3();
      hemi = new T.HemisphereLight(0xdfeeff, 0x5d7a3c, 1.3); scene.add(hemi); sun = new T.DirectionalLight(0xfff2d6, 2.4); sun.position.set(-.5, 1, .35); scene.add(sun); scene.add(sun.target); sun.shadow.mapSize.set(2048, 2048); var sc0 = sun.shadow.camera; sc0.left = sc0.bottom = -75; sc0.right = sc0.top = 75; sc0.near = 10; sc0.far = 420; sun.shadow.bias = -.0006; sun.shadow.normalBias = .06;
      lampLight = new T.PointLight(0xffd9a0, 0, 26, 1.6); scene.add(lampLight); spot = new T.SpotLight(0xfff4d0, 0, 60, .5, .5, 1.2); scene.add(spot); scene.add(spot.target);
      textures(); index(); flats(); skyInit(); partsInit(); landmarks(); R.setQuality(R.quality, true);
      beam = new T.Mesh(new T.CylinderGeometry(1.2, 1.2, 60, 10, 1, true), new T.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: .35, depthWrite: false, side: T.DoubleSide })); beam.visible = false; scene.add(beam);
      R.clouds = new T.Group(); var cr = S.rng(99); for (var ci = 0; ci < 14; ci++) { var cl = new T.Group(); for (var cj = 0; cj < 4; cj++) { var puff = new T.Mesh(geo.puffc || (geo.puffc = new T.IcosahedronGeometry(1, 1)), mat(0xffffff, "b")); puff.position.set(cj * 9 - 14, cr() * 3, cr() * 6 - 3); puff.scale.set(10 + cr() * 6, 4 + cr() * 2, 8 + cr() * 4); cl.add(puff); } cl.position.set(cr() * 1200 - 600, 150 + cr() * 60, cr() * 1200 - 600); R.clouds.add(cl); } Z.lod.boot(T, scene); Z.lod.fuse(R.clouds, mat(0xffffff, "b")); scene.add(R.clouds);
      controls(top); R.kit = { T: T, scene: scene, mat: mat, box: box, part: part, cyl: cyl, plate: plate, info: function () { return renderer.info.render; } }; Z.lod.boot(T, scene); R.ready = true; return true;
    });
  };
  function seeThrough(m, u) { // screen-door fade for anything that gets between the camera and you
    m.onBeforeCompile = function (sh) { sh.uniforms.uFade = u; sh.fragmentShader = "uniform float uFade;\n" + sh.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n float sdD = length(vViewPosition); if (sdD < uFade) { float th = fract(dot(floor(gl_FragCoord.xy), vec2(.5, .25)) + .25 * mod(floor(gl_FragCoord.y), 2.)); if (th > sdD / uFade * 1.25 - .3) discard; }"); };
    return m;
  }
  // Tighter dither radius for building corners: the wall only fades very close to the camera
  // so you never peek through a corner into the room beyond.
  function seeThroughTight(m, u) { m.onBeforeCompile = function (sh) { sh.uniforms.uFade = u; sh.fragmentShader = "uniform float uFade;\n" + sh.fragmentShader.replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\n float sdD = length(vViewPosition); if (sdD < uFade * 0.45) { float th = fract(dot(floor(gl_FragCoord.xy), vec2(.5, .25)) + .25 * mod(floor(gl_FragCoord.y), 2.)); if (th > sdD / (uFade * 0.45) * 1.25 - .3) discard; }"); }; return m; }
  function textures() {
    var an = renderer.capabilities.getMaxAnisotropy();
    function canvasTex(n, draw) { var c = document.createElement("canvas"); c.width = c.height = n; draw(c.getContext("2d"), n / 64); var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = an; t.colorSpace = T.SRGBColorSpace; return t; }
    var wall = canvasTex(256, function (c, k) { c.scale(k, k); c.fillStyle = "#fff"; c.fillRect(0, 0, 64, 64); var r = S.rng(3); for (var i = 0; i < 260; i++) { c.fillStyle = i % 2 ? "rgba(0,0,0,.035)" : "rgba(255,255,255,.5)"; c.fillRect(r() * 64, r() * 64, 1.5, .6); }
      c.fillStyle = "#6b2f22"; c.fillRect(0, 0, 6, 64); c.fillStyle = "#4a1f17"; c.fillRect(6, 0, .8, 64); c.fillStyle = "#3d4c5a"; c.fillRect(16, 15, 38, 32); c.fillStyle = "#7f9db5"; c.fillRect(17.5, 16.5, 16.5, 29); c.fillRect(36, 16.5, 16.5, 29); c.fillStyle = "rgba(255,255,255,.28)"; c.beginPath(); c.moveTo(17.5, 30); c.lineTo(30, 16.5); c.lineTo(34, 16.5); c.lineTo(17.5, 36); c.fill(); c.beginPath(); c.moveTo(36, 30); c.lineTo(48.5, 16.5); c.lineTo(52.5, 16.5); c.lineTo(36, 36); c.fill();
      c.fillStyle = "#3d4c5a"; c.fillRect(17.5, 30, 35, 1); c.fillStyle = "#efe9dc"; c.fillRect(14, 47, 42, 3.5); c.fillStyle = "rgba(0,0,0,.14)"; c.fillRect(14, 50.5, 42, 1.2); c.fillStyle = "rgba(0,0,0,.09)"; c.fillRect(0, 59, 64, 5); c.fillStyle = "rgba(255,255,255,.35)"; c.fillRect(0, 58, 64, 1); });
    var glow = canvasTex(64, function (c) { c.fillStyle = "#000"; c.fillRect(0, 0, 64, 64); c.fillStyle = "#ffd98a"; c.fillRect(17.5, 16.5, 35, 29); });
    matWorld = seeThroughTight(new T.MeshLambertMaterial({ vertexColors: true, map: wall, emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 0, side: T.DoubleSide }), wallU);
    matRoad = new T.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    matFlat = new T.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: T.DoubleSide });
    geo.canopyMat = seeThrough(new T.MeshLambertMaterial({ flatShading: true }), fadeU); geo.frondMat = seeThrough(new T.MeshLambertMaterial({ flatShading: true, side: T.DoubleSide }), fadeU); geo.hedgeMat = seeThrough(new T.MeshLambertMaterial({ color: 0x2f6b2a, flatShading: true }), wallU); geo.trunkMat = seeThrough(new T.MeshLambertMaterial({ color: 0x5b4030 }), wallU);
    var grass = canvasTex(256, function (c, k) { c.fillStyle = "#587f38"; c.fillRect(0, 0, 256, 256); var r = S.rng(7), i; for (i = 0; i < 60; i++) { c.fillStyle = ["rgba(60,110,35,.22)", "rgba(150,190,90,.2)", "rgba(125,100,55,.12)"][i % 3]; c.beginPath(); c.arc(r() * 256, r() * 256, 10 + r() * 26, 0, 6.3); c.fill(); }
      for (i = 0; i < 5200; i++) { c.strokeStyle = ["rgba(40,85,25,.5)", "rgba(165,205,105,.45)", "rgba(95,150,55,.5)", "rgba(200,215,130,.25)"][i % 4]; c.lineWidth = 1; var gx = r() * 256, gy = r() * 256; c.beginPath(); c.moveTo(gx, gy); c.lineTo(gx + (r() - .5) * 3, gy - 2 - r() * 4); c.stroke(); } void k; });
    grass.repeat.set(460, 460);
    ground = new T.Mesh(new T.PlaneGeometry(6000, 6000), new T.MeshLambertMaterial({ map: grass })); ground.rotation.x = -Math.PI / 2; ground.position.set(175, -.02, 100); ground.receiveShadow = true; scene.add(ground);
  }
  // Three tiers (High / Balanced / Fast). R.quality stays "high" or "low" for the modules that only ask "is it the cheap one?".
  R.setQuality = function (q, auto) {
    var TS = Z.lod.TIERS; if (!TS[q]) q = "high"; var TR = TS[q], phone = window.matchMedia && matchMedia("(pointer: coarse)").matches, was = R.lod, k;
    R.tier = q; R.T = TR; R.lod = TR.lod; R.quality = q === "low" ? "low" : "high"; R.shadows = TR.shadow > 0 && !R.noShadows; renderer.shadowMap.enabled = R.shadows; sun.castShadow = R.shadows;
    if (R.shadows && sun.shadow.mapSize.x !== TR.shadow) { sun.shadow.mapSize.set(TR.shadow, TR.shadow); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    renderer.shadowMap.autoUpdate = q !== "mid"; renderer.shadowMap.needsUpdate = true; R.dpr = phone ? TR.dprPhone : TR.dpr; R.res = auto ? Math.max(.8, R.res || 1) : 1; gl.width = 0;
    R.slowT = R.fastT = R.floorT = 0; R.warm = R.cool = 0; R.winT = R.winN = 0;
    Z.api.store("samaru-gfx", q); if (!auto) { Z.api.store("samaru-gfx-manual", 1); R.autoOff = true; }
    if (was != null && was !== R.lod) { for (k in R.chunks) dropChunk(k); for (k in pools) { pools[k].forEach(drop); pools[k].clear(); } } // different detail: rebuild what is on screen
    scene.traverse(function (o) { if (o.material && o.material.needsUpdate !== undefined) o.material.needsUpdate = true; });
  };
  // Debug check: every person on screen must be a real jointed figure. Returns the list of things that are not
  // (an empty list is the pass), and counts stand-ins drawn nearer than they are ever allowed to be.
  R.audit = function () { var bad = []; ["me", "peds", "npcs", "guards", "inside", "cameo"].forEach(function (nm) { var pl = pools[nm]; if (pl) pl.forEach(function (m, o) { var meshes = 0; m.traverse(function (c) { if (c.isMesh) meshes++; }); if (!m.userData.rig || meshes < 8 || !m.parent) bad.push(nm + ":" + (o.id || o.k || "") + (m.userData.rig ? " thin(" + meshes + ")" : " no rig")); }); });
    if (pools.foes) pools.foes.forEach(function (m, f) { if (f.def && f.def.human && !m.userData.rig) bad.push("foe:" + f.k + " no rig"); }); if (Z.lod.n.nearFar) bad.push(Z.lod.n.nearFar + " stand-in(s) drawn at close range"); return bad; };
  R.cycle = function () { var o = ["high", "mid", "low"]; R.setQuality(o[(o.indexOf(R.tier) + 1) % 3]); };
  R.tierName = function () { return (R.T || {}).name || "High"; };

  function skyInit() {
    var g = new T.SphereGeometry(1200, 24, 12), n = g.attributes.position.count, col = new Float32Array(n * 3); g.setAttribute("color", new T.BufferAttribute(col, 3));
    skyDome = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })); skyDome.renderOrder = -10; scene.add(skyDome);
    var sp = [], r = S.rng(11); for (var i = 0; i < 500; i++) { var a = r() * 6.283, e = r() * 1.4 + .1; sp.push(Math.cos(a) * Math.cos(e) * 1100, Math.sin(e) * 1100, Math.sin(a) * Math.cos(e) * 1100); }
    var sg = new T.BufferGeometry(); sg.setAttribute("position", new T.Float32BufferAttribute(sp, 3)); stars = new T.Points(sg, new T.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false })); scene.add(stars);
    sunDisc = new T.Mesh(new T.SphereGeometry(38, 16, 12), new T.MeshBasicMaterial({ color: 0xfff3c4, fog: false })); scene.add(sunDisc);
  }
  function skyPaint(top, hor) { var p = skyDome.geometry.attributes.position, c = skyDome.geometry.attributes.color, k = new T.Color(); for (var i = 0; i < p.count; i++) { var h = Math.max(0, p.getY(i) / 1200); k.copy(hor).lerp(top, Math.min(1, Math.pow(h, .55))); c.setXYZ(i, k.r, k.g, k.b); } c.needsUpdate = true; }
  function partsInit() { // one pooled cloud of soft round sprites: dust, smoke, sparks, leaves, fireflies
    var N = 520, g = new T.BufferGeometry(), f3 = function () { return new T.Float32BufferAttribute(new Float32Array(N * 3), 3); };
    g.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(N * 3).fill(-999), 3)); g.setAttribute("color", f3()); g.setAttribute("aData", f3()); // aData: size, alpha, glow
    var m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uScale: { value: 600 }, uFog: { value: new T.Color() }, uNear: { value: 120 }, uFar: { value: 430 } },
      vertexShader: "attribute vec3 aData; attribute vec3 color; varying vec3 vC; varying vec2 vA; varying float vD; uniform float uScale; void main(){ vC = color; vA = aData.yz; vec4 mv = modelViewMatrix * vec4(position, 1.); vD = -mv.z; gl_PointSize = min(220., aData.x * uScale / max(.3, -mv.z)); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "varying vec3 vC; varying vec2 vA; varying float vD; uniform vec3 uFog; uniform float uNear; uniform float uFar; void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = mix(smoothstep(1., .15, d), smoothstep(1., 0., d) * 1.6, vA.y) * vA.x; if (a < .01) discard; vec3 c = mix(mix(vC, uFog, smoothstep(uNear, uFar, vD) * (1. - vA.y)), vC * 1.5, vA.y); gl_FragColor = vec4(c, min(1., a)); }" });
    parts = { n: N, i: 0, v: new Float32Array(N * 3), life: new Float32Array(N), max: new Float32Array(N), o: new Array(N), pts: new T.Points(g, m), col: new T.Color() }; parts.pts.frustumCulled = false; parts.pts.renderOrder = 5; scene.add(parts.pts);
    // foliage breathes: a slow sway added to the canopy and palm-frond shaders, phased by where each tree stands
    R.windU = { value: 0 }; [geo.canopyMat, geo.frondMat].forEach(function (fm, fi) { if (!fm) return; var prev = fm.onBeforeCompile; fm.onBeforeCompile = function (sh, rr) { if (prev) prev(sh, rr); sh.uniforms.uWind = R.windU; sh.vertexShader = "uniform float uWind;\n" + sh.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\n#ifdef USE_INSTANCING\n float wPh = instanceMatrix[3].x * .37 + instanceMatrix[3].z * .23; float wK = " + (fi ? ".10" : ".045") + " * (.6 + position.y); transformed.x += sin(uWind * 1.3 + wPh) * wK; transformed.z += cos(uWind * 1.05 + wPh * 1.3) * wK; transformed.y += sin(uWind * 2.1 + wPh) * wK * .35;\n#endif"); }; fm.customProgramCacheKey = function () { return "sway" + fi; }; fm.needsUpdate = true; });
    // soft blob shadows for people when real shadows are off
    var bc = document.createElement("canvas"); bc.width = bc.height = 64; var bx = bc.getContext("2d"), bg = bx.createRadialGradient(32, 32, 2, 32, 32, 32); bg.addColorStop(0, "rgba(0,0,0,.55)"); bg.addColorStop(1, "rgba(0,0,0,0)"); bx.fillStyle = bg; bx.fillRect(0, 0, 64, 64);
    var bgeo = new T.PlaneGeometry(1.5, 1.5); bgeo.rotateX(-Math.PI / 2); R.blobs = new T.InstancedMesh(bgeo, new T.MeshBasicMaterial({ map: new T.CanvasTexture(bc), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 48); R.blobs.frustumCulled = false; R.blobs.count = 0; R.blobM = new T.Matrix4(); scene.add(R.blobs);
  }
  // o: { size, life, grav, drag, grow, shrink, glow, vx, vz, pulse, sway }
  R.puff = function (x, h, y, col, n, spread, up, o) { if (!parts) return; o = o || PUFF0; var p = parts.pts.geometry.attributes.position, c = parts.pts.geometry.attributes.color, k = parts.col.set(col); for (var j = 0; j < n; j++) { var i = parts.i = (parts.i + 1) % parts.n, sh = .85 + Math.random() * .3; p.setXYZ(i, x + (Math.random() - .5) * .25, h, y + (Math.random() - .5) * .25); c.setXYZ(i, k.r * sh, k.g * sh, k.b * sh); parts.v[i * 3] = (Math.random() - .5) * spread + (o.vx || 0); parts.v[i * 3 + 1] = up * (.5 + Math.random()); parts.v[i * 3 + 2] = (Math.random() - .5) * spread + (o.vz || 0); parts.max[i] = parts.life[i] = (o.life || 1.1) * (.75 + Math.random() * .5); parts.o[i] = o; } };
  var PUFF0 = { size: .7, life: 1.1, grow: 1.4, drag: 1.5 };
  R.kick = function (ang, mag, down) { R.kvx = (R.kvx || 0) + Math.cos(ang) * (mag || 0) * 14; R.kvy = (R.kvy || 0) + Math.sin(ang) * (mag || 0) * 14; R.kvz = (R.kvz || 0) - (down || 0) * 14; };
  function partsStep(dt, t) { var g = parts.pts.geometry, p = g.attributes.position, d = g.attributes.aData, v = parts.v; for (var i = 0; i < parts.n; i++) { if (parts.life[i] <= 0) continue; var o = parts.o[i], L = (parts.life[i] -= dt); if (L <= 0) { p.setY(i, -999); d.setXYZ(i, 0, 0, 0); continue; } var u = 1 - L / parts.max[i], k = Math.exp(-(o.drag || 0) * dt), j = i * 3; v[j] *= k; v[j + 2] *= k; v[j + 1] = v[j + 1] * k - (o.grav || 0) * dt; if (o.sway) { v[j] += Math.sin(t * 2 + i) * dt * 1.2; v[j + 2] += Math.cos(t * 1.7 + i * 2) * dt * 1.2; } var ny = p.getY(i) + v[j + 1] * dt; if (ny < .04) { ny = .04; v[j + 1] *= -.3; v[j] *= .6; v[j + 2] *= .6; } p.setXYZ(i, p.getX(i) + v[j] * dt, ny, p.getZ(i) + v[j + 2] * dt);
      var sz = (o.size || .7) * (o.shrink ? 1 - u * .8 : 1 + u * (o.grow || 0)), al = o.glow ? (o.pulse ? Math.sin(u * Math.PI) * (.6 + .4 * Math.sin(t * 5 + i)) : 1 - u * u) : Math.min(1, u * 8) * (1 - u) * (o.alpha || .55); d.setXYZ(i, sz, al, o.glow ? 1 : 0); }
    p.needsUpdate = true; d.needsUpdate = true; g.attributes.color.needsUpdate = true; }
  function board(lines, bg, fg) { // a roadside billboard with painted text
    var c = document.createElement("canvas"); c.width = 1024; c.height = 512; var x = c.getContext("2d"), gr = x.createLinearGradient(0, 0, 1024, 512); gr.addColorStop(0, bg[0]); gr.addColorStop(1, bg[1]); x.fillStyle = gr; x.fillRect(0, 0, 1024, 512); x.strokeStyle = "rgba(255,255,255,.85)"; x.lineWidth = 10; x.strokeRect(14, 14, 996, 484); x.textAlign = "center"; x.textBaseline = "middle";
    var plainBg = x.getImageData(0, 0, 1024, 512), tx; // text from the game config ({{GAME_NAME}}…), shrunk to fit, repainted when the config changes
    function paint() { x.putImageData(plainBg, 0, 0); lines.forEach(function (l) { var s = Z.resolveText ? Z.resolveText(l[0]) : l[0], fs = l[1] + 4; do { fs -= 4; x.font = "900 " + fs + "px system-ui, 'Arial Black', sans-serif"; } while (x.measureText(s).width > 950 && fs > 20); x.lineWidth = fs * .09; x.strokeStyle = "rgba(0,0,0,.55)"; x.strokeText(s, 512, l[2]); x.fillStyle = l[3] || fg; x.fillText(s, 512, l[2]); }); if (tx) tx.needsUpdate = true; }
    paint(); if (Z.onConfig) Z.onConfig(function () { paint(); });
    tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = renderer.capabilities.getMaxAnisotropy(); var g = new T.Group(), m = new T.MeshBasicMaterial({ map: tx });
    var f = new T.Mesh(new T.PlaneGeometry(11, 5.5), m); f.position.y = 7; g.add(f); var bk = new T.Mesh(new T.PlaneGeometry(11, 5.5), m); bk.position.y = 7; bk.rotation.y = Math.PI; bk.position.z = -.12; g.add(bk); part(g, 11.3, 5.8, .1, 0x1f2937, 0, 7, -.06); part(g, .3, 4.4, .3, 0x374151, -3.6, 2.2, -.06); part(g, .3, 4.4, .3, 0x374151, 3.6, 2.2, -.06); shade(g); return g;
  }
  function landmarks() {
    var C = D.CREATOR, spots = [["market", [[C.short, 150, 140], ["PRESENTS", 50, 245, "#fde047"], ["{{GAME_NAME|upper}}", 78, 370]], ["#0f766e", "#134e4a"]], ["senate", [["EE HUB", 150, 150], ["built by " + C.short, 72, 290, "#fde047"], ["Welcome to {{GAME_INITIALS}}", 54, 400]], ["#1d4ed8", "#1e1b4b"]], ["club", [["BUGAJE GRAND PRIX", 92, 150], ["8 routes · 8 machines · 3 cups", 50, 270, "#fde047"], ["Nobody has won them all", 50, 380]], ["#b91c1c", "#450a0a"]], ["social", [[C.short + " ARENA", 104, 170], ["Social Centre", 76, 330, "#fde047"]], ["#7c3aed", "#2e1065"]]];
    spots.forEach(function (sp, i) { var pl = Z.places[sp[0]]; if (!pl) return; var a = i * 1.9 + .6, f = S.push(W, pl.mx + Math.cos(a) * 11, pl.my + Math.sin(a) * 11, 4), nb = S.nearRoad(W, f.x, f.y, 12); if (nb && nb.d < nb.r.w / 2 + 3) { f.x += (f.x - nb.x) / (nb.d || 1) * 5; f.y += (f.y - nb.y) / (nb.d || 1) * 5; }
      var a0 = 0, b = board(sp[1], sp[2], "#ffffff"); b.position.set(f.x, 0, f.y); b.rotation.y = Math.atan2(pl.mx - f.x, pl.my - f.y); scene.add(b); });
    // the Tesla coil in the Engineering Garden
    var eg = Z.places.enggarden; if (!eg) return; var f2 = S.push(W, eg.def.x, eg.def.y, 4), g = new T.Group(); g.position.set(f2.x, 0, f2.y); Z.coil = { x: f2.x, y: f2.y };
    put(g, new T.CylinderGeometry(2.6, 3, .5, 20), 0x9ca3af, 0, .25); put(g, new T.CylinderGeometry(1.7, 1.9, .5, 20), 0x4b5563, 0, .75); put(g, new T.CylinderGeometry(.5, .6, 5.6, 16), 0xe5e7eb, 0, 3.8);
    for (var i = 0; i < 26; i++) { var rg = new T.Mesh(geo.coilRing || (geo.coilRing = new T.TorusGeometry(.6, .05, 6, 20)), mat(0xc2732e)); rg.rotation.x = Math.PI / 2; rg.position.y = 1.2 + i * .2; g.add(rg); }
    var topr = new T.Mesh(new T.TorusGeometry(1.3, .5, 12, 28), new T.MeshLambertMaterial({ color: 0xdfe4ea, emissive: 0x7c3aed, emissiveIntensity: .25 })); topr.rotation.x = Math.PI / 2; topr.position.y = 7; g.add(topr); put(g, ball(.75), 0xdfe4ea, 0, 7.1);
    [[3.4, 0], [-3.4, 0], [0, 3.4], [0, -3.4]].forEach(function (q) { part(g, .9, 1.1, .12, 0x1f2937, q[0], .9, q[1]).rotation.y = q[0] ? Math.PI / 2 : 0; part(g, .7, .8, .14, 0xd4a017, q[0] * 1.005, .95, q[1] * 1.005).rotation.y = q[0] ? Math.PI / 2 : 0; });
    var arcs = []; for (var k = 0; k < 4; k++) { var lg = new T.BufferGeometry(); lg.setAttribute("position", new T.Float32BufferAttribute(new Float32Array(10 * 3), 3)); var ln = new T.Line(lg, new T.LineBasicMaterial({ color: k % 2 ? 0xe9d5ff : 0xa78bfa })); ln.frustumCulled = false; g.add(ln); arcs.push(ln); }
    var lt = new T.PointLight(0xa78bfa, 0, 40, 1.4); lt.position.y = 7; g.add(lt); shade(g); scene.add(g); coil = { g: g, arcs: arcs, light: lt, top: topr };
  }
  function coilStep(t, dk) {
    if (!coil) return; var near = Math.hypot(Z.me.x - Z.coil.x, Z.me.y - Z.coil.y) < 140; coil.g.visible = near; if (!near) return;
    if (Math.floor(t * 18) !== coil.f) { coil.f = Math.floor(t * 18); coil.arcs.forEach(function (ln, k) { var p = ln.geometry.attributes.position, a = Math.random() * 6.283, len = 2.5 + Math.random() * 4.5, live = Math.random() < .75; ln.visible = live; for (var i = 0; i < 10; i++) { var u = i / 9, r = 1.6 + u * len; p.setXYZ(i, Math.cos(a) * r + (Math.random() - .5) * u * 1.4, 7 + Math.sin(u * 3.1) * 1.2 - u * u * (k % 2 ? 5.5 : 1.5) + (Math.random() - .5) * u * 1.2, Math.sin(a) * r + (Math.random() - .5) * u * 1.4); } p.needsUpdate = true; }); }
    coil.light.intensity = (10 + Math.random() * 18) * (.35 + dk); coil.top.material.emissiveIntensity = .25 + Math.random() * .5;
    if (Math.random() < .08) R.puff(Z.coil.x + (Math.random() - .5) * 3, 7, Z.coil.y + (Math.random() - .5) * 3, 0xc4b5fd, 1, 3, -2);
  }
  function index() { // which buildings, road pieces and lamps belong to which chunk
    function at(x, y) { var k = ck(Math.floor(x / CH), Math.floor(y / CH)); return byChunk[k] || (byChunk[k] = { b: [], r: [], l: [], p: [] }); }
    W.b.forEach(function (b) { var town = b.cy < W.townY, area = (b.x1 - b.x0) * (b.y1 - b.y0); b.h3 = W.designed ? b.h : b.n === "Senate Building" ? 38 : town ? b.h : area > 900 ? Math.max(b.h, 8 + S.hash(b.i, 3) * 6) : area > 300 ? Math.max(b.h, 6.5) : b.h; at(b.cx, b.cy).b.push(b); });
    W.props.forEach(function (q) { at(q.x, q.y).p.push(q); });
    W.roads.forEach(function (r) { var p = r.p; for (var s = 0; s + 2 < p.length; s += 2) at((p[s] + p[s + 2]) / 2, (p[s + 1] + p[s + 3]) / 2).r.push(r, s); });
    G.lamps().forEach(function (l) { at(l.x, l.y).l.push(l); });
  }
  function flats() { // grass, courts, farmland and water: few and large, so they are built once
    var pos = [], col = [], c = new T.Color();
    W.areas.forEach(function (a) {
      if (AREA[a.k] == null) return; var pts = []; for (var k = 0; k < a.p.length; k += 2) pts.push(new T.Vector2(a.p[k], a.p[k + 1]));
      if (T.ShapeUtils.isClockWise(pts)) pts.reverse(); var tris = T.ShapeUtils.triangulateShape(pts, []), wtr = a.k === "water" || a.k === "reservoir", arr = wtr ? [] : pos, y = wtr ? .16 : .03; c.setHex(AREA[a.k]);
      tris.forEach(function (t) { for (var i = 0; i < 3; i++) { arr.push(pts[t[i]].x, y, pts[t[i]].y); if (!wtr) col.push(c.r, c.g, c.b); } });
      if (a.k === "court" || a.k === "pitch" || a.k === "field") { var lw = a.k === "field" ? .5 : .14, x0 = a.x0, x1 = a.x1, y0 = a.y0, y1 = a.y1, mx = (x0 + x1) / 2, my = (y0 + y1) / 2, lines = [[x0, y0, x1, y0], [x0, y1, x1, y1], [x0, y0, x0, y1], [x1, y0, x1, y1], (x1 - x0) > (y1 - y0) ? [mx, y0, mx, y1] : [x0, my, x1, my]];
        lines.forEach(function (L) { var dx = L[2] - L[0], dy = L[3] - L[1], l = Math.hypot(dx, dy), nx = -dy / l * lw, ny = dx / l * lw; [[L[0] + nx, L[1] + ny], [L[2] + nx, L[3] + ny], [L[2] - nx, L[3] - ny], [L[0] + nx, L[1] + ny], [L[2] - nx, L[3] - ny], [L[0] - nx, L[1] - ny]].forEach(function (q) { pos.push(q[0], .045, q[1]); col.push(1, 1, 1); }); });
        if (a.k === "field") for (var sx3 = x0; sx3 < x1; sx3 += 14) { [[sx3, y0], [Math.min(x1, sx3 + 7), y0], [Math.min(x1, sx3 + 7), y1], [sx3, y0], [Math.min(x1, sx3 + 7), y1], [sx3, y1]].forEach(function (q) { pos.push(q[0], .038, q[1]); col.push(.3, .64, .26); }); } }
      if (a.k === "lawn") for (var sy3 = a.y0; sy3 < a.y1; sy3 += 12) { [[a.x0, sy3], [a.x1, sy3], [a.x1, Math.min(a.y1, sy3 + 6)], [a.x0, sy3], [a.x1, Math.min(a.y1, sy3 + 6)], [a.x0, Math.min(a.y1, sy3 + 6)]].forEach(function (q) { pos.push(q[0], .038, q[1]); col.push(.33, .64, .23); }); }
      if (wtr) { var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(arr, 3)); g.computeVertexNormals(); var m = new T.Mesh(g, new T.MeshLambertMaterial({ color: 0x3a8fd0, emissive: 0x0b3a66, emissiveIntensity: .35, transparent: true, opacity: .92, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); scene.add(m); water.push(m); }
    });
    if (!W.designed) D.PLACES.forEach(function (pl) { if (!/garden|Garden|selfie|Senate/.test(pl.id + pl.name) || pl.id === "pepsi") return; var rr = pl.id === "selfie" ? 45 : 22; c.setHex(0x4c9136); for (var a = 0; a < 24; a++) { var a0 = a / 24 * 6.2832, a1 = (a + 1) / 24 * 6.2832; pos.push(pl.x, .032, pl.y, pl.x + Math.cos(a0) * rr, .032, pl.y + Math.sin(a0) * rr, pl.x + Math.cos(a1) * rr, .032, pl.y + Math.sin(a1) * rr); col.push(c.r, c.g, c.b, c.r, c.g, c.b, c.r, c.g, c.b); } });
    var g2 = new T.BufferGeometry(); g2.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g2.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g2.computeVertexNormals(); var fm = new T.Mesh(g2, matFlat); fm.receiveShadow = true; scene.add(fm);
  }

  /* ---------- chunks ---------- */
  function buildChunk(cx, cy) {
    var data = byChunk[ck(cx, cy)] || { b: [], r: [], l: [], p: [] }, grp = new T.Group(), pos = [], col = [], uv = [], c = new T.Color(), i, k, j;
    function v(x, y, z, u, w) { pos.push(x, y, z); col.push(c.r, c.g, c.b); uv.push(u, w); }
    data.b.forEach(function (b) {
      var p = b.p, n = p.length / 2, town = b.cy < W.townY, area = (b.x1 - b.x0) * (b.y1 - b.y0), h = b.h3;
      var wc = (town ? TOWN : WALLS)[Math.floor(S.hash(b.i, 11) * (town ? TOWN : WALLS).length)], rc = town || area < 260 ? ROOFS[Math.floor(S.hash(b.i, 29) * ROOFS.length)] : FLAT[Math.floor(S.hash(b.i, 29) * FLAT.length)], tall = h > 6;
      if (b.n === "Senate Building") { wc = 0xec8a3a; rc = 0xd9762c; } else if (/Mosque|Masjid/.test(b.n)) { wc = 0xf3f0e6; rc = 0x3f8f6a; } else if (b.n === "BlueRoof") rc = 0x2f6fb8; else if (/Chapel/.test(b.n)) { wc = 0xf2ead8; rc = 0x7a3f2a; }
      var gable = n === 4 && h < 7.5 && (town || area < 260); if (b.st) { wc = b.st[0]; rc = b.st[1]; gable = n === 4 && b.st[2] === 1; }
      c.setHex(wc); var run = 0, off = 0.025, over = 0.55;
      var bx0 = 0, by0 = 0; for (var wk = 0; wk < p.length; wk += 2) { bx0 += p[wk]; by0 += p[wk + 1]; } bx0 /= n; by0 /= n;
      var doorE = -1, doorLen = 0; for (var wk = 0, wj = p.length - 2; wk < p.length; wj = wk, wk += 2) { var dl = Math.hypot(p[wk] - p[wj], p[wk + 1] - p[wj + 1]); if (dl > doorLen && dl >= 2.6) { doorLen = dl; doorE = wk / 2; } }
      var winCol = ((wc >> 1) & 0x7f7f7f), doorCol = ((wc >> 2) & 0x3f3f3f) | 0x18140c;
      var rows = tall ? Math.max(1, Math.floor(h / 4.5)) : 1, wh = 1.6, rowGap = 1.0, hasDoor = doorE >= 0 && h > 2.4;
      function face(xa, za, xb, zb, yb, yt, nx, nz, col) { c.setHex(col);
        v(xa + nx * off, yb, za + nz * off, 0, 0); v(xb + nx * off, yb, zb + nz * off, 0, 0); v(xb + nx * off, yt, zb + nz * off, 0, 0);
        v(xa + nx * off, yb, za + nz * off, 0, 0); v(xb + nx * off, yt, zb + nz * off, 0, 0); v(xa + nx * off, yt, za + nz * off, 0, 0);
      }
      function overPt(pt) { var dn = Math.hypot(pt[0] - bx0, pt[1] - by0); return dn ? [pt[0] + (pt[0] - bx0) / dn * over, pt[1] + (pt[1] - by0) / dn * over] : pt; }
      for (k = 0, j = p.length - 2; k < p.length; j = k, k += 2) { var ax = p[j], ay = p[j + 1], bx = p[k], by = p[k + 1], len = Math.hypot(bx - ax, by - ay), u0 = run / 4, u1 = (run + len) / 4, v1 = tall || len > 7 ? Math.max(1, Math.round(h / 3.4)) : 0; run += len; if (!v1) { u0 = u1 = 0; }
        v(ax, 0, ay, u0, 0); v(bx, 0, by, u1, 0); v(bx, h, by, u1, v1); v(ax, 0, ay, u0, 0); v(bx, h, by, u1, v1); v(ax, h, ay, u0, v1);
        var ei = j / 2, dn = Math.hypot((ax + bx) / 2 - bx0, (ay + by) / 2 - by0), nx = dn ? ((ax + bx) / 2 - bx0) / dn : 0, nz = dn ? ((ay + by) / 2 - by0) / dn : 0;
        var dx = (bx - ax) / len, dz = (by - ay) / len;
        // windows: one or more rows of darker recessed frames on this facade (tall buildings get several rows)
        for (var ri = 0; ri < rows; ri++) { if (ei === doorE && ri === 0 && hasDoor) continue; var yb = ri * (wh + rowGap), yt = Math.min(yb + wh, h - 0.25); if (yt <= yb) break;
          var nw = Math.max(1, Math.floor(len / 3.0)); for (var wi = 0; wi < nw; wi++) { var t0 = wi / nw + 0.35 / len, t1 = Math.min(t0 + 1.5 / len, 1); if (t1 <= t0) continue;
            face(ax + dx * t0 * len, ay + dz * t0 * len, ax + dx * t1 * len, ay + dz * t1 * len, yb, yt, nx, nz, winCol);
          } }
        // door on the front (longest) edge: taller than wide, different colour
        if (ei === doorE && hasDoor) { var dw = 1.0, dh = Math.min(2.2, h - 0.3), t0 = 0.5 - dw / (2 * len), t1 = 0.5 + dw / (2 * len);
          face(ax + dx * t0 * len, ay + dz * t0 * len, ax + dx * t1 * len, ay + dz * t1 * len, 0, dh, nx, nz, doorCol);
        }
        // balcony on town buildings, upper floor above the front door
        if (town && tall && ei === doorE && rows > 1) { var byb = wh + rowGap, bw = 1.6, bd = 0.55, t0 = 0.5 - bw / (2 * len), t1 = t0 + bw / len;
          face(ax + dx * t0 * len + nx * bd, ay + dz * t0 * len + nz * bd, ax + dx * t1 * len + nx * bd, ay + dz * t1 * len + nz * bd, byb, byb + 0.9, nx, nz, winCol);
          face(ax + dx * t0 * len + nx * bd, ay + dz * t0 * len + nz * bd, ax + dx * t1 * len + nx * bd, ay + dz * t1 * len + nz * bd, byb, byb + 0.14, nx, nz, winCol);
        }
        c.setHex(wc);
      }
      c.setHex(rc);
      if (gable) { // pitched zinc roof; other blocks get a flat roof behind a parapet
        var l0 = Math.hypot(p[2] - p[0], p[3] - p[1]), l1 = Math.hypot(p[4] - p[2], p[5] - p[3]), o = l0 > l1 ? 2 : 0, q = function (m) { var a = ((m * 2 + o) % 8); return [p[a], p[a + 1]]; }, A = q(0), B = q(1), C = q(2), E = q(3), rh = h + Math.min(3.4, Math.min(l0, l1) * .34), m1 = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2], m2 = [(C[0] + E[0]) / 2, (C[1] + E[1]) / 2];
        A = overPt(A); B = overPt(B); C = overPt(C); E = overPt(E); m1 = overPt(m1); m2 = overPt(m2); // roof overhangs the walls
        [[B, C, m2], [B, m2, m1], [E, A, m1], [E, m1, m2]].forEach(function (t) { t.forEach(function (pt) { v(pt[0], pt === m1 || pt === m2 ? rh : h, pt[1], 0, 0); }); });
        c.setHex(wc); v(A[0], h, A[1], 0, 0); v(B[0], h, B[1], 0, 0); v(m1[0], rh, m1[1], 0, 0); v(C[0], h, C[1], 0, 0); v(E[0], h, E[1], 0, 0); v(m2[0], rh, m2[1], 0, 0);
        // chimney on a small share of buildings
        if (S.hash(b.i, 77) < 0.22) { var chx = bx0, chz = by0, chh = (gable ? rh : h) + 0.8, cw = 0.9, cd = 0.9, ccol = ((rc >> 1) & 0x7f7f7f);
          var cx0 = chx - cw / 2, cx1 = chx + cw / 2, cz0 = chz - cd / 2, cz1 = chz + cd / 2, cy0 = gable ? rh : h, cy1 = chh;
          c.setHex(ccol);
          [ [cx0, cz0, cx1, cz0], [cx1, cz0, cx1, cz1], [cx1, cz1, cx0, cz1], [cx0, cz1, cx0, cz0] ].forEach(function (sq) {
            v(sq[0], cy0, sq[1], 0, 0); v(sq[2], cy0, sq[3], 0, 0); v(sq[2], cy1, sq[3], 0, 0); v(sq[0], cy0, sq[1], 0, 0); v(sq[2], cy1, sq[3], 0, 0); v(sq[0], cy1, sq[1], 0, 0);
          });
          v(cx0, cy1, cz0, 0, 0); v(cx1, cy1, cz0, 0, 0); v(cx1, cy1, cz1, 0, 0); v(cx0, cy1, cz0, 0, 0); v(cx1, cy1, cz1, 0, 0); v(cx0, cy1, cz1, 0, 0);
        }
      } else { var pts = []; for (k = 0; k < p.length; k += 2) pts.push(new T.Vector2(p[k], p[k + 1])); if (T.ShapeUtils.isClockWise(pts)) pts.reverse(); T.ShapeUtils.triangulateShape(pts, []).forEach(function (t) { for (var e = 0; e < 3; e++) v(pts[t[e]].x, h, pts[t[e]].y, 0, 0); });
        if (!town && h > 4.4) { c.setHex(wc); for (k = 0, j = p.length - 2; k < p.length; j = k, k += 2) { var px0 = p[j], py0 = p[j + 1], px1 = p[k], py1 = p[k + 1]; v(px0, h, py0, 0, 0); v(px1, h, py1, 0, 0); v(px1, h + .7, py1, 0, 0); v(px0, h, py0, 0, 0); v(px1, h + .7, py1, 0, 0); v(px0, h + .7, py0, 0, 0); } } }
    });
    if (pos.length) { var bm = mesh(pos, col, uv, matWorld); bm.castShadow = bm.receiveShadow = true; grp.add(bm); }
    pos = []; col = []; uv = [];
    for (i = 0; i < data.r.length; i += 2) { var r = data.r[i], s = data.r[i + 1], p2 = r.p, x0 = p2[s], y0 = p2[s + 1], x1 = p2[s + 2], y1 = p2[s + 3], l = Math.hypot(x1 - x0, y1 - y0) || 1, dx = (x1 - x0) / l, dy = (y1 - y0) / l, hw = r.w / 2, ex = hw * .5, yy = r.k === "p" ? .06 : .05;
      c.setHex(r.k === "p" ? 0x4b4b54 : r.k === "t" || r.k === "r" ? 0x57565c : r.k === "s" ? 0x6a655e : r.k === "k" ? 0xb98f5e : 0xe2d3b0);
      var ax2 = x0 - dx * ex, ay2 = y0 - dy * ex, bx2 = x1 + dx * ex, by2 = y1 + dy * ex, nx = -dy * hw, ny = dx * hw;
      var cRoad = c.getHex(), sk = (hw + (r.k === "x" ? .35 : 1.1)) / hw; c.setHex(r.k === "x" ? 0xb9a37a : y0 > W.townY ? 0xc9c2b4 : 0xa8643a); v(ax2 + nx * sk, .035, ay2 + ny * sk, 0, 0); v(bx2 + nx * sk, .035, by2 + ny * sk, 0, 0); v(bx2 - nx * sk, .035, by2 - ny * sk, 0, 0); v(ax2 + nx * sk, .035, ay2 + ny * sk, 0, 0); v(bx2 - nx * sk, .035, by2 - ny * sk, 0, 0); v(ax2 - nx * sk, .035, ay2 - ny * sk, 0, 0); c.setHex(cRoad);
      v(ax2 + nx, yy, ay2 + ny, 0, 0); v(bx2 + nx, yy, by2 + ny, 0, 0); v(bx2 - nx, yy, by2 - ny, 0, 0); v(ax2 + nx, yy, ay2 + ny, 0, 0); v(bx2 - nx, yy, by2 - ny, 0, 0); v(ax2 - nx, yy, ay2 - ny, 0, 0);
      if ((r.k === "p" || r.k === "t") && r.n !== "Runway" && y0 > W.townY) for (var kd = 0, kn = 0; kd + 1.2 <= l; kd += 1.2, kn++) { c.setHex(kn % 2 ? 0xf5f5f0 : 0x1f8a4c); for (var side = -1; side <= 1; side += 2) { var kx = x0 + dx * kd + side * nx * 1.02, ky = y0 + dy * kd + side * ny * 1.02, ex2 = dx * 1.2, ey2 = dy * 1.2, wx2 = side * nx / hw * .22, wy2 = side * ny / hw * .22; v(kx, .2, ky, 0, 0); v(kx + ex2, .2, ky + ey2, 0, 0); v(kx + ex2 + wx2, .2, ky + ey2 + wy2, 0, 0); v(kx, .2, ky, 0, 0); v(kx + ex2 + wx2, .2, ky + ey2 + wy2, 0, 0); v(kx + wx2, .2, ky + wy2, 0, 0); } } c.setHex(cRoad);
      if ((r.k === "p" || r.k === "t") && l > 6) { c.setHex(0xf2e2a8); for (var dd = 2; dd + 3 < l; dd += 8) { var mx = x0 + dx * dd, my = y0 + dy * dd, ox = -dy * .14, oy = dx * .14; v(mx + ox, yy + .02, my + oy, 0, 0); v(mx + dx * 3 + ox, yy + .02, my + dy * 3 + oy, 0, 0); v(mx + dx * 3 - ox, yy + .02, my + dy * 3 - oy, 0, 0); v(mx + ox, yy + .02, my + oy, 0, 0); v(mx + dx * 3 - ox, yy + .02, my + dy * 3 - oy, 0, 0); v(mx - ox, yy + .02, my - oy, 0, 0); } } }
    if (pos.length) { var rm = mesh(pos, col, uv, matRoad); rm.receiveShadow = true; grp.add(rm); }
    // trees: dense and varied, one instanced mesh per part. Kinds follow the reference photos: broad rain trees,
    // round neem, tall narrow masquerade trees, fan palms and red-flowering flamboyants; hedges line the main roads.
    var TK = [{ t: .35, h: 6, r: 4.6, col: [0x3f7a2e, 0x4a8a34, 0x356b28], flat: .55 }, { t: .28, h: 5, r: 3, col: [0x3f7d3a, 0x4f8f3f, 0x5c9a3c], flat: .85 }, { t: .14, h: 9, r: 1.1, col: [0x2f6b2a, 0x387a30], cone: 1 }, { t: .2, h: 7, r: 2.2, col: [0x4c8b2e, 0x5a9a34], palm: 1 }, { t: .3, h: 5, r: 3.6, col: [0xd9442b, 0xe2552f, 0x6a9a3a], flat: .5 }, { t: .45, h: 4.5, r: 5.5, col: [0x2f5d2e, 0x3c7a30], flat: .6, weep: 1 }, { t: .55, h: 3.5, r: 2.4, col: [0x4a6a2a, 0x5c8a36], flat: .5, baob: 1 }, { t: .18, h: 5, r: 2.6, col: [0x5a9a34, 0x6baa44], flat: .5, frangi: 1 }];
    var trees = [], rnd2 = S.rng((cx * 73856093) ^ (cy * 19349663)), x0c = cx * CH, y0c = cy * CH, dense = y0c < W.townY ? 1 : W.designed ? 2 : 3;
    for (var sx = 0; sx < CH; sx += 16) for (var sy2 = 0; sy2 < CH; sy2 += 16) for (var tt = 0; tt < dense; tt++) {
      if (rnd2() < .45) continue; var tx2 = x0c + sx + rnd2() * 16, ty2 = y0c + sy2 + rnd2() * 16, nr = S.nearRoad(W, tx2, ty2, 12);
      if ((nr && nr.d < nr.r.w / 2 + 2.2) || S.insideBuilding(W, tx2, ty2) || S.inWater(W, tx2, ty2)) continue;
      if (S.push(W, tx2, ty2, 2).hit) continue; var ar = W.designed ? S.areaAt(W, tx2, ty2) : null; if (ar && BARE[ar.k]) continue; if (W.designed && (ty2 < -1100 || Math.abs(tx2) > 790 || ty2 > 790)) continue;
      var kr = rnd2(), kind = kr < .14 ? 0 : kr < .32 ? 1 : kr < .46 ? 2 : kr < .6 ? 3 : kr < .74 ? 4 : kr < .84 ? 5 : kr < .94 ? 6 : 7; trees.push({ x: tx2, y: ty2, k: kind, s: .75 + rnd2() * .6, c: rnd2(), a: rnd2() * 6.28 });
    }
    data.p.forEach(function (q) { if (q.k === "tree") trees.push({ x: q.x, y: q.y, k: q.kind == null ? 0 : q.kind, s: (q.s || 1) * 1.05, c: S.hash(q.x | 0, q.y | 0), a: q.x }); else if (q.k === "palm") trees.push({ x: q.x, y: q.y, k: 3, s: 1.25, c: .3, a: q.y }); else { var pm = propMesh(q); if (pm) { pm.position.x += q.x; pm.position.z += q.y; pm.rotation.y = -q.a; grp.add(pm); } } });
    if (trees.length) {
      var q4 = new T.Quaternion(), e4 = new T.Euler(), m4 = new T.Matrix4(), sc = new T.Vector3(), ps = new T.Vector3(), cc = new T.Color();
      var trunk = new T.InstancedMesh(geo.trunk || (geo.trunk = new T.CylinderGeometry(.2, .32, 1, 8)), geo.trunkMat, trees.length);
      var blobs = trees.filter(function (t2) { return !TK[t2.k].cone && !TK[t2.k].palm; }), cones = trees.filter(function (t2) { return TK[t2.k].cone; }), palms = trees.filter(function (t2) { return TK[t2.k].palm; });
      var canopy = new T.InstancedMesh(geo.canopy1 || (geo.canopy1 = new T.IcosahedronGeometry(1, 1)), geo.canopyMat, Math.max(1, blobs.length * 3));
      var cone = new T.InstancedMesh(geo.cone || (geo.cone = new T.ConeGeometry(1, 1, 7)), geo.canopyMat, Math.max(1, cones.length));
      var frond = new T.InstancedMesh(geo.frond || (geo.frond = new T.ConeGeometry(1, .5, 9, 1, true)), geo.frondMat, Math.max(1, palms.length));
      trees.forEach(function (t2, n2) { var K = TK[t2.k], hh = K.h * t2.s, baob = K.baob ? t2.s * 1.7 : 1; ps.set(t2.x, hh * (K.palm ? .5 : .35), t2.y); sc.set((K.palm ? .7 : baob), hh * (K.palm ? 1 : .7), (K.palm ? .7 : baob)); q4.identity(); m4.compose(ps, q4, sc); trunk.setMatrixAt(n2, m4); });
      var bi = 0; blobs.forEach(function (t2) { var K = TK[t2.k], hh = K.h * t2.s, rr = K.r * t2.s, weep = K.weep ? .35 : 0, frangi = K.frangi ? 1 : 3; for (var part2 = 0; part2 < frangi; part2++) { var ang = t2.a + part2 * 2.1, off = part2 ? rr * .45 : 0; ps.set(t2.x + Math.cos(ang) * off, hh * (.78 - weep) + (part2 ? -rr * .12 : rr * .1), t2.y + Math.sin(ang) * off); sc.set(rr * (part2 ? .75 : 1), rr * K.flat * (part2 ? .8 : 1) * (weep ? .7 : 1), rr * (part2 ? .75 : 1)); e4.set(0, ang, 0); q4.setFromEuler(e4); m4.compose(ps, q4, sc); var ci2 = part2 * blobs.length + bi; canopy.setMatrixAt(ci2, m4); cc.setHex(K.col[Math.floor((t2.c + part2 * .31) % 1 * K.col.length)]); canopy.setColorAt(ci2, cc); } bi++; }); // main crowns first, then the side lobes: far chunks draw fewer of them
      canopy.count = bi * 3; grp.userData.can = { lo: canopy, hi: null, n: bi };
      if (R.lod > 1 && bi) { var chi = new T.InstancedMesh(geo.canopy2 || (geo.canopy2 = new T.IcosahedronGeometry(1, 2)), geo.canopyMat, 1); chi.instanceMatrix = canopy.instanceMatrix; chi.instanceColor = canopy.instanceColor; chi.count = bi * 3; chi.castShadow = chi.receiveShadow = true; chi.visible = false; chi.userData.shared = 1; grp.add(chi); grp.userData.can.hi = chi; }
      cones.forEach(function (t2, n2) { var K = TK[t2.k], hh = K.h * t2.s; ps.set(t2.x, hh * .62, t2.y); sc.set(K.r * t2.s, hh * .95, K.r * t2.s); q4.identity(); m4.compose(ps, q4, sc); cone.setMatrixAt(n2, m4); cone.setColorAt(n2, cc.setHex(K.col[t2.c < .5 ? 0 : 1])); });
      palms.forEach(function (t2, n2) { var K = TK[t2.k], hh = K.h * t2.s; ps.set(t2.x, hh * 1.0, t2.y); sc.set(K.r * t2.s * 1.6, K.r * t2.s * .9, K.r * t2.s * 1.6); e4.set(Math.PI, t2.a, 0); q4.setFromEuler(e4); m4.compose(ps, q4, sc); frond.setMatrixAt(n2, m4); frond.setColorAt(n2, cc.setHex(K.col[t2.c < .5 ? 0 : 1])); });
      trunk.castShadow = canopy.castShadow = cone.castShadow = frond.castShadow = true; canopy.receiveShadow = true;
      grp.add(trunk); grp.add(canopy); if (cones.length) grp.add(cone); if (palms.length) grp.add(frond);
      if (Z.veh && Z.veh.plants) { var plz = []; trees.forEach(function (t2, n2) { var K = TK[t2.k], hh = K.h * t2.s, small = !!K.cone || hh < 5; t2.pl = { k: small ? "small" : "trunk", x: t2.x, y: t2.y, r: small ? .45 : .36, h: hh, parts: [{ m: trunk, i: n2 }] }; plz.push(t2.pl); }); var bj = 0; blobs.forEach(function (t2) { for (var pp = 0; pp < 3; pp++) t2.pl.parts.push({ m: canopy, i: pp * blobs.length + bj }); bj++; }); cones.forEach(function (t2, n2) { t2.pl.parts.push({ m: cone, i: n2 }); }); palms.forEach(function (t2, n2) { t2.pl.parts.push({ m: frond, i: n2 }); }); Z.veh.plants(T, grp, plz); } // samaru-veh.js: small trees bend, trunks are solid
    }
    // grass tufts: thin vertical blades in lawn/garden areas, instanced per chunk
    var grassTufts = []; for (i = 0; i < data.r.length; i += 2) { var gr2 = data.r[i], gs = data.r[i + 1]; if (gr2.k !== "p" && gr2.k !== "t") continue; var gp = gr2.p, gx0 = gp[gs], gy0 = gp[gs + 1], gx1 = gp[gs + 2], gy1 = gp[gs + 3], gl = Math.hypot(gx1 - gx0, gy1 - gy0); if (gy0 < W.townY || gl < 6 || gr2.n === "Runway" || gr2.n === "Fountain Circle") continue; var ar2 = W.designed ? S.areaAt(W, (gx0 + gx1) / 2, (gy0 + gy1) / 2) : null; if (!ar2 || (ar2.k !== "lawn" && ar2.k !== "garden" && ar2.k !== "park")) continue; var gdx = (gx1 - gx0) / gl, gdy = (gy1 - gy0) / gl; for (var gd = 2.5; gd + 2 < gl; gd += 2.5) for (var gside = -1; gside <= 1; gside += 2) { var gx = gx0 + gdx * gd - gdy * gside * (gr2.w / 2 + 1.6), gy = gy0 + gdy * gd + gdx * gside * (gr2.w / 2 + 1.6); if (S.insideBuilding(W, gx, gy)) continue; grassTufts.push(gx, gy); } }
    if (grassTufts.length) { var gblade = new T.InstancedMesh(box(.02, .18, .02), mat(0x3f7a3e, "t"), grassTufts.length / 2), gm = new T.Matrix4(), gq = new T.Quaternion(), gs = new T.Vector3(), gv = new T.Vector3(); var grnd = S.rng(cx * 131 + cy); for (i = 0; i < grassTufts.length; i += 2) { var j2 = i / 2, ux = grnd() * .04 - .02, uz = grnd() * .04 - .02; gv.set(grassTufts[i] + ux, .11, grassTufts[i + 1] + uz); gq.setFromEuler(new T.Euler(0, grnd() * 6.28, 0)); gs.setScalar(.65 + grnd() * .35); gm.compose(gv, gq, gs); gblade.setMatrixAt(j2, gm); } gblade.castShadow = false; gblade.receiveShadow = true; grp.add(gblade); if (Z.veh && Z.veh.plants) { var gpl = []; for (i = 0; i < grassTufts.length; i += 2) gpl.push({ k: "grass", x: grassTufts[i], y: grassTufts[i + 1], r: .08, h: .18, parts: [{ m: gblade, i: i / 2 }] }); Z.veh.plants(T, grp, gpl); } }
    // hedges along the campus main roads
    var hedge = []; for (i = 0; i < data.r.length; i += 2) { var hr2 = data.r[i], hs = data.r[i + 1]; if (hr2.k !== "p" && hr2.k !== "t") continue; var hp = hr2.p, hx0 = hp[hs], hy0 = hp[hs + 1], hx1 = hp[hs + 2], hy1 = hp[hs + 3], hl = Math.hypot(hx1 - hx0, hy1 - hy0); if (hy0 < W.townY || hl < 8 || hr2.n === "Runway" || hr2.n === "Fountain Circle") continue; var hdx = (hx1 - hx0) / hl, hdy = (hy1 - hy0) / hl;
      for (var hd = 4; hd + 3 < hl; hd += 3.2) for (var hside = -1; hside <= 1; hside += 2) { var hx = hx0 + hdx * hd - hdy * hside * (hr2.w / 2 + 2.6), hy = hy0 + hdy * hd + hdx * hside * (hr2.w / 2 + 2.6); if (S.insideBuilding(W, hx, hy) || S.hash(Math.round(hx), Math.round(hy)) < .25) continue; var hn = S.nearRoad(W, hx, hy, 6); if (hn && hn.d < hn.r.w / 2 + 1) continue; if (Z.placeList.some(function (pl) { return Math.abs(pl.mx - hx) < 7 && Math.abs(pl.my - hy) < 7; })) continue; hedge.push(hx, hy, Math.atan2(hdy, hdx)); } }
    if (hedge.length) { var hm = new T.InstancedMesh(box(3, 1, 1), geo.hedgeMat, hedge.length / 3), m6 = new T.Matrix4(), q6 = new T.Quaternion(), p6 = new T.Vector3(), s6 = new T.Vector3(1, 1, 1); for (i = 0; i < hedge.length; i += 3) { p6.set(hedge[i], .5, hedge[i + 1]); q6.setFromAxisAngle(new T.Vector3(0, 1, 0), -hedge[i + 2]); m6.compose(p6, q6, s6); hm.setMatrixAt(i / 3, m6); } hm.castShadow = hm.receiveShadow = true; grp.add(hm); if (Z.veh && Z.veh.plants) { var hpl = []; for (i = 0; i < hedge.length; i += 3) hpl.push({ k: "hedge", x: hedge[i], y: hedge[i + 1], a: hedge[i + 2], half: 1.5, r: .5, h: 1, parts: [{ m: hm, i: i / 3 }] }); Z.veh.plants(T, grp, hpl); } }
    if (data.l.length) { var poles = new T.InstancedMesh(geo.pole || (geo.pole = new T.CylinderGeometry(.07, .09, 6, 5)), mat(0x4b5563), data.l.length), bulbs = new T.InstancedMesh(geo.bulb || (geo.bulb = new T.SphereGeometry(.32, 6, 5)), mat(0xffe9a8, "b"), data.l.length), m5 = new T.Matrix4();
      data.l.forEach(function (lp, n3) { m5.makeTranslation(lp.x, 3, lp.y); poles.setMatrixAt(n3, m5); m5.makeTranslation(lp.x, 6.1, lp.y); bulbs.setMatrixAt(n3, m5); }); grp.add(poles); grp.add(bulbs); grp.userData.bulbs = bulbs; }
    if (W.flat && Z.wild && Z.wild.chunk) { var wg = Z.wild.chunk(T, cx, cy, CH, { geo: geo, TK: TK, R: R }); if (wg) { grp.add(wg); grp.userData.wild = wg; } } // hills, trees and boulders beyond the fence
    Z.lod.bake(grp, R.lod, [typeof trunk !== "undefined" ? trunk : null, typeof hm !== "undefined" ? hm : null, typeof poles !== "undefined" ? poles : null]); scene.add(grp); R.stats.built++; return grp;
  }
  /* ---------- scenery: every landmark detail is a few primitives, built with its chunk ---------- */
  var FL = [0xe11d48, 0xf59e0b, 0xfde047, 0xa855f7, 0xffffff, 0xfb7185, 0x38bdf8], UMB = [0xef4444, 0x2563eb, 0xf59e0b, 0x16a34a, 0xdb2777, 0x0891b2, 0x7c3aed], FONT = { F: ["111", "100", "110", "100", "100"], S: ["111", "100", "111", "001", "111"], L: ["100", "100", "100", "100", "111"], G: ["111", "100", "101", "101", "111"],
    // the rest of the alphabet and digits, so renamed initials (game config) are built too
    A: ["010", "101", "111", "101", "101"], B: ["110", "101", "110", "101", "110"], C: ["111", "100", "100", "100", "111"], D: ["110", "101", "101", "101", "110"], E: ["111", "100", "110", "100", "111"],
    H: ["101", "101", "111", "101", "101"], I: ["111", "010", "010", "010", "111"], J: ["001", "001", "001", "101", "111"], K: ["101", "101", "110", "101", "101"], M: ["101", "111", "111", "101", "101"],
    N: ["111", "101", "101", "101", "101"], O: ["111", "101", "101", "101", "111"], P: ["111", "101", "111", "100", "100"], Q: ["111", "101", "101", "111", "001"], R: ["111", "101", "110", "101", "101"],
    T: ["111", "010", "010", "010", "010"], U: ["101", "101", "101", "101", "111"], V: ["101", "101", "101", "101", "010"], W: ["101", "101", "111", "111", "101"], X: ["101", "101", "010", "101", "101"],
    Y: ["101", "101", "010", "010", "010"], Z: ["111", "001", "010", "100", "111"], 0: ["111", "101", "101", "101", "111"], 1: ["010", "110", "010", "010", "111"], 2: ["111", "001", "111", "100", "111"],
    3: ["111", "001", "111", "001", "111"], 4: ["101", "101", "111", "001", "001"], 5: ["111", "100", "111", "001", "111"], 6: ["111", "100", "111", "101", "111"], 7: ["111", "001", "001", "001", "001"],
    8: ["111", "101", "111", "101", "111"], 9: ["111", "101", "111", "001", "111"] };
  function wheel(g, x, z, r, w) { var m = new T.Mesh(cyl(r, r, w, 14), mat(0x16181d)); m.rotation.x = Math.PI / 2; m.position.set(x, r, z); g.add(m); var hub = new T.Mesh(cyl(r * .45, r * .45, w * 1.04, 10), mat(0xb8bcc4)); hub.rotation.x = Math.PI / 2; hub.position.set(x, r, z); g.add(hub); return m; } // scenery wheels (the parked firetruck); driveable vehicles are built in samaru-veh.js
  function cyl(rt, rb, h, n) { var k = "y" + rt + "," + rb + "," + h + "," + (n || 12); return geo[k] || (geo[k] = new T.CylinderGeometry(rt, rb, h, n || 12)); }
  function textTex(text, bg, fg) { var k = "tx" + text + bg; if (geo[k]) return geo[k]; var c = document.createElement("canvas"); c.width = 512; c.height = 128; var x = c.getContext("2d"), t; function paint() { var s = Z.resolveText ? Z.resolveText(text) : text; x.fillStyle = bg; x.fillRect(0, 0, 512, 128); x.strokeStyle = "rgba(255,255,255,.8)"; x.lineWidth = 6; x.strokeRect(5, 5, 502, 118); x.fillStyle = fg; x.textAlign = "center"; x.textBaseline = "middle"; var fs = 84; do { x.font = "900 " + fs + "px system-ui, 'Arial Black', sans-serif"; fs -= 4; } while (x.measureText(s).width > 470 && fs > 20); x.fillText(s, 256, 68); if (t) t.needsUpdate = true; }
    paint(); if (text.indexOf("{{") >= 0 && Z.onConfig) Z.onConfig(function () { paint(); }); t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return (geo[k] = new T.MeshBasicMaterial({ map: t })); }
  function plate(g, text, w, h, x, y, z, bg, fg) { var m = textTex(text, bg || "#0f766e", fg || "#ffffff"), a = new T.Mesh(geo["pl" + w + h] || (geo["pl" + w + h] = new T.PlaneGeometry(w, h)), m); a.position.set(x, y, z + .06); g.add(a); var b = new T.Mesh(geo["pl" + w + h], m); b.position.set(x, y, z - .06); b.rotation.y = Math.PI; g.add(b); part(g, w + .2, h + .2, .1, 0x1f2937, x, y, z); }
  function propMesh(q) {
    var g = new T.Group(), k = q.k, i, c = q.c || 0;
    if (k === "gate") { [-13, 13].forEach(function (z) { part(g, 3, 9, 3, 0xf7f3ea, 0, 4.5, z); part(g, 3.4, .6, 3.4, 0x1f8a4c, 0, 9.3, z); part(g, 3.4, .5, 3.4, 0x1f8a4c, 0, .25, z); }); part(g, 2.6, 2.2, 29, 0xf7f3ea, 0, 10.4, 0); part(g, 3, .5, 30, 0x1f8a4c, 0, 11.7, 0); plate(g, "{{GAME_NAME|upper}}", 24, 2, 0, 10.4, 0, "#f7f3ea", "#14532d"); g.children.slice(-3).forEach(function (m) { m.rotation.y += Math.PI / 2; var t = m.position.z; m.position.z = 0; m.position.x = t * 22; }); [-4.5, 4.5].forEach(function (z) { part(g, 2.2, 2.6, 2.2, 0xf7f3ea, 3, 1.3, z * 4.2); part(g, 2.5, .2, 2.5, 0xb5482f, 3, 2.7, z * 4.2); }); }
    else if (k === "fountain") { var sc = q.s || 1; put(g, cyl(7 * sc, 7.4 * sc, .9, 28), 0xe7e2d6, 0, .45); put(g, cyl(6.4 * sc, 6.4 * sc, .25, 28), 0x4aa3d8, 0, .82, 0, "b"); put(g, cyl(.9, 1.3, 2.4, 14), 0xe7e2d6, 0, 1.6); put(g, cyl(3 * sc, .6, .5, 20), 0xe7e2d6, 0, 2.9); put(g, cyl(2.7 * sc, 2.7 * sc, .12, 20), 0x4aa3d8, 0, 3.12, 0, "b"); put(g, cyl(.4, .6, 1.6, 10), 0xe7e2d6, 0, 3.9); put(g, cyl(1.3 * sc, .3, .35, 16), 0xe7e2d6, 0, 4.7); for (i = 0; i < 8; i++) { var jet = put(g, cyl(.05, .16, 2.6, 6), 0xd6eefc, Math.cos(i * .785) * 2.2, 2.3, Math.sin(i * .785) * 2.2, "t"); jet.rotation.z = Math.cos(i * .785) * .5; jet.rotation.x = -Math.sin(i * .785) * .5; } put(g, cyl(.1, .3, 2.2, 6), 0xd6eefc, 0, 5.8, 0, "t"); for (i = 0; i < 12; i++) put(g, ball(.5), FL[i % FL.length], Math.cos(i * .5236) * 9.2 * sc, .35, Math.sin(i * .5236) * 9.2 * sc); }
    else if (k === "letters") { // the giant initials: from the game config, rebuilt when it changes (kept out of the bake through userData)
      var lg = new T.Group(), lseen = false; g.add(lg); g.userData.live = lg;
      var mkL = function () { var on = false; for (var a = lg; a; a = a.parent) if (a === scene) on = true; if (on) lseen = true; else if (lseen) return false; while (lg.children.length) lg.remove(lg.children[0]);
        var txt = String(Z.resolveText ? Z.resolveText(q.text || "{{GAME_INITIALS}}") : q.text || "").replace(/\{\{[^}]*\}\}/g, "").toUpperCase().slice(0, 6), cols = [0xe11d48, 0xf59e0b, 0x16a34a, 0x2563eb], u = 1.25, w = txt.length * 4 * u; part(lg, w + 3, .5, 4, 0xe7e2d6, 0, .25, 0); txt.split("").forEach(function (ch, n) { var f = FONT[ch]; if (!f) return; f.forEach(function (rw, ry) { rw.split("").forEach(function (b, rx) { if (b === "1") part(lg, u, u, 1.4, cols[n % 4], -w / 2 + n * 4 * u + rx * u + u * 1.0, .5 + (4 - ry) * u + u / 2, 0); }); }); }); };
      mkL(); if (Z.onConfig) Z.onConfig(mkL); }
    else if (k === "flag") { put(g, cyl(.07, .09, 8, 6), 0xd1d5db, 0, 4); part(g, .04, 1.2, 2, [0x16a34a, 0xe11d48, 0x2563eb, 0xf59e0b][c % 4], 0, 7.2, 1.05); part(g, .05, 1.2, .66, 0xffffff, 0, 7.2, 1.05); put(g, ball(.14), 0xfde047, 0, 8.05); }
    else if (k === "flowers") { part(g, 4.2, .28, 1.5, 0x6b4a2a, 0, .14, 0); for (i = 0; i < 9; i++) put(g, ball(.3), FL[(i + (q.x | 0)) % FL.length], -1.7 + i * .43, .45 + (i % 2) * .1, (i % 3 - 1) * .4); for (i = 0; i < 5; i++) put(g, ball(.34), 0x2f8f3a, -1.6 + i * .8, .32, (i % 2 - .5) * .9); }
    else if (k === "bench") { part(g, 1.8, .08, .5, 0x8b5a2b, 0, .5, 0); part(g, 1.8, .5, .08, 0x8b5a2b, 0, .85, -.24); part(g, .08, .5, .5, 0x374151, -.8, .25, 0); part(g, .08, .5, .5, 0x374151, .8, .25, 0); }
    else if (k === "clock") { part(g, 3, 16, 3, 0xf1e3c4, 0, 8, 0); part(g, 3.5, .6, 3.5, 0x6b2f22, 0, 16.3, 0); put(g, new T.ConeGeometry(2.6, 3.2, 4), 0x9a4a32, 0, 18.2).rotation.y = .785; [0, 1, 2, 3].forEach(function (n) { var f = put(g, cyl(1.1, 1.1, .12, 20), 0xffffff, Math.sin(n * 1.5708) * 1.52, 13.6, Math.cos(n * 1.5708) * 1.52, "b"); f.rotation.x = Math.PI / 2; f.rotation.z = n * 1.5708; var hnd = part(g, .1, .9, .1, 0x111827, Math.sin(n * 1.5708) * 1.6, 13.9, Math.cos(n * 1.5708) * 1.6); hnd.rotation.y = n * 1.5708; }); }
    else if (k === "senate") { part(g, 62, .8, 48, 0xd9762c, 0, 38.6, 0); part(g, 20, 3, 14, 0xf1ead8, 0, 40.4, 0); put(g, cyl(.15, .2, 9, 6), 0xd1d5db, 0, 46.4); put(g, ball(.4), 0xef4444, 0, 51, 0, "b"); plate(g, "SENATE", 16, 3, 0, 34.5, -23.3, "#7c2d12", "#ffffff"); part(g, 26, .5, 8, 0xe7e2d6, 0, .25, -27); [-10, -5, 0, 5, 10].forEach(function (x) { put(g, cyl(.45, .45, 7, 10), 0xf7f3ea, x, 3.5, -29); }); part(g, 24, .7, 3, 0xf7f3ea, 0, 7.3, -29); }
    else if (k === "heart") { for (i = 0; i < 26; i++) { var t = i / 26 * 6.2832, hx = 16 * Math.pow(Math.sin(t), 3) * .42, hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * .42; put(g, ball(.75), i % 3 ? 0xe11d48 : 0xfb7185, hx, .6, hy); } }
    else if (k === "goal") { put(g, cyl(.08, .08, 2.4, 6), 0xffffff, 0, 1.2, -3.6); put(g, cyl(.08, .08, 2.4, 6), 0xffffff, 0, 1.2, 3.6); part(g, .12, .12, 7.3, 0xffffff, 0, 2.4, 0); part(g, .04, 2.3, 7.2, 0xffffff, -1.2, 1.15, 0, "t"); }
    else if (k === "bleachers") { for (i = 0; i < 4; i++) part(g, 1.1, .5 + i * .5, 40, i % 2 ? 0x1d4ed8 : 0x2563eb, -i * 1.1, (.5 + i * .5) / 2, 0); }
    else if (k === "hoop") { put(g, cyl(.09, .11, 3.4, 6), 0x374151, 0, 1.7); part(g, .08, 1, 1.6, 0xffffff, .5, 3.5, 0); var rim = new T.Mesh(geo.rim || (geo.rim = new T.TorusGeometry(.26, .03, 6, 14)), mat(0xf97316)); rim.rotation.x = Math.PI / 2; rim.position.set(.85, 3.15, 0); g.add(rim); }
    else if (k === "net") { part(g, 13, 1, .05, 0xffffff, 0, .55, 0, "t"); part(g, .1, 1.2, .1, 0x374151, -6.5, .6, 0); part(g, .1, 1.2, .1, 0x374151, 6.5, .6, 0); }
    else if (k === "table" || k === "pingpong" || k === "pool") { var tc = k === "pool" ? 0x15803d : k === "pingpong" ? 0x1d4ed8 : 0x8b5a2b, tw = k === "table" ? 1.6 : 2.7; part(g, tw, .1, 1.5, tc, 0, .8, 0); part(g, tw - .2, .7, 1.3, k === "pool" ? 0x5b3a1e : 0x374151, 0, .4, 0); if (k === "pingpong") part(g, .03, .16, 1.5, 0xffffff, 0, .93, 0); if (k === "pool") [[.5, .2], [.6, 0], [.4, -.2], [-.7, .1]].forEach(function (b, n) { put(g, ball(.06), [0xfde047, 0xef4444, 0x2563eb, 0xffffff][n], b[0], .9, b[1]); }); if (k === "table") { part(g, tw, .08, .35, 0x8b5a2b, 0, .45, 1.1); part(g, tw, .08, .35, 0x8b5a2b, 0, .45, -1.1); } }
    else if (k === "umbrella") { put(g, cyl(.05, .05, 2.6, 6), 0xe5e7eb, 0, 1.3); put(g, new T.ConeGeometry(1.9, .8, 8), UMB[c % UMB.length], 0, 2.8); put(g, cyl(.7, .7, .06, 12), 0xf5f5f0, 0, .78); put(g, cyl(.06, .2, .78, 6), 0x6b7280, 0, .39); [[1, 0], [-1, 0], [0, 1]].forEach(function (d) { part(g, .34, .45, .34, 0xffffff, d[0] * 1.05, .22, d[1] * 1.05); }); }
    else if (k === "stall") { part(g, 3.4, .9, 1.6, 0x8b5a2b, 0, .45, 0); part(g, 3.8, .08, 2.6, UMB[c % UMB.length], 0, 2.5, .2).rotation.x = .12; [[-1.7, -.9], [1.7, -.9], [-1.7, 1.3], [1.7, 1.3]].forEach(function (d) { put(g, cyl(.05, .05, 2.5, 5), 0x6b4a2a, d[0], 1.25, d[1]); }); for (i = 0; i < 6; i++) put(g, ball(.2), FL[(i + c) % FL.length], -1.3 + i * .52, 1.05, (i % 2) * .4 - .2); }
    else if (k === "sign") { put(g, cyl(.1, .1, 3.2, 6), 0x374151, 0, 1.6, -2.6); put(g, cyl(.1, .1, 3.2, 6), 0x374151, 0, 1.6, 2.6); var hold = new T.Group(); plate(hold, q.text || "", 6.4, 1.6, 0, 0, 0, "#14532d", "#ffffff"); hold.rotation.y = Math.PI / 2; hold.position.y = 3.6; g.add(hold); }
    else if (k === "mast") { put(g, cyl(.08, .3, 26, 6), 0xdc2626, 0, 13); for (i = 0; i < 4; i++) part(g, 1.6 - i * .3, .08, .08, 0xffffff, 0, 8 + i * 5, 0); put(g, ball(.3), 0xef4444, 0, 26.2, 0, "b"); var dish = put(g, new T.SphereGeometry(1, 12, 6, 0, 6.2832, 0, 1.2), 0xe5e7eb, .6, 9, 0); dish.rotation.z = -1.2; }
    else if (k === "steeple") { part(g, 6, 14, 6, 0xf2ead8, 0, 7, 0); put(g, new T.ConeGeometry(4.6, 9, 4), 0x7a3f2a, 0, 18.5).rotation.y = .785; part(g, .2, 2.6, .2, 0xfde047, 0, 24.2, 0); part(g, 1.4, .2, .2, 0xfde047, 0, 24.6, 0); }
    else if (k === "dome") { put(g, new T.SphereGeometry(13, 20, 10, 0, 6.2832, 0, 1.5708), 0x2f9e78, 0, 8, 0); put(g, cyl(.15, .15, 3, 6), 0xfde047, 0, 22.3); put(g, ball(.6), 0xfde047, 0, 21.4); }
    else if (k === "minaret") { put(g, cyl(1.6, 2, 24, 10), 0xf8f6f0, 0, 12); put(g, cyl(2.6, 2.6, .5, 12), 0x2f9e78, 0, 18); put(g, new T.ConeGeometry(2, 5, 10), 0x2f9e78, 0, 26.5); put(g, ball(.4), 0xfde047, 0, 29.3); }
    else if (k === "clothes") { put(g, cyl(.05, .05, 2, 5), 0x6b7280, -3, 1, 0); put(g, cyl(.05, .05, 2, 5), 0x6b7280, 3, 1, 0); part(g, 6, .02, .02, 0xffffff, 0, 1.9, 0); for (i = 0; i < 5; i++) part(g, .7, .9, .04, UMB[(i + (q.x | 0)) % UMB.length], -2.3 + i * 1.15, 1.42, 0); }
    else if (k === "tyres") { for (i = 0; i < 3; i++) { var ty = new T.Mesh(geo.tyre || (geo.tyre = new T.TorusGeometry(.42, .2, 6, 12)), mat(i % 2 ? 0xef4444 : 0xffffff)); ty.rotation.x = Math.PI / 2; ty.position.set(0, .2 + i * .4, 0); g.add(ty); } }
    else if (k === "globe") { put(g, cyl(1.2, 1.5, 1, 12), 0x9ca3af, 0, .5); put(g, ball(1.6), 0x2f86c4, 0, 2.7); put(g, ball(1.62), 0x4f9a3a, .12, 2.9, .1).scale.set(.9, .6, .8); var rg = new T.Mesh(new T.TorusGeometry(2, .06, 6, 28), mat(0xfde047)); rg.rotation.x = 1.1; rg.position.y = 2.7; g.add(rg); }
    else if (k === "statue") { put(g, cyl(.9, 1.1, 1.2, 8), 0x9ca3af, 0, .6); var sm = [new T.OctahedronGeometry(1.2), new T.TorusKnotGeometry(.8, .22, 48, 8), new T.IcosahedronGeometry(1.1, 0), new T.TorusGeometry(.9, .3, 8, 16), new T.ConeGeometry(.9, 2.6, 5), new T.DodecahedronGeometry(1.1), new T.CylinderGeometry(.3, .9, 2.6, 6), new T.SphereGeometry(1, 8, 6)][c % 8]; put(g, sm, [0xb08d57, 0x8d99a6, 0x6b7280, 0xcd7f32, 0xe5e7eb, 0x4b5563, 0xd4a017, 0x7c8a99][c % 8], 0, 2.7); }
    else if (k === "windsock") { put(g, cyl(.06, .08, 7, 6), 0xe5e7eb, 0, 3.5); var ws = put(g, new T.ConeGeometry(.5, 2.6, 8, 1, true), 0xf97316, 1.3, 6.8, 0); ws.rotation.z = Math.PI / 2; }
    else if (k === "cone") { put(g, new T.ConeGeometry(.28, .8, 8), 0xf97316, 0, .4); part(g, .6, .06, .6, 0xf97316, 0, .03, 0); }
    else if (k === "pier") { part(g, 46, .3, 5, 0x8b5a2b, 22, .5, 0); for (i = 0; i < 6; i++) { put(g, cyl(.22, .22, 2.4, 6), 0x5b3a1e, 4 + i * 8, -.3, 2.3); put(g, cyl(.22, .22, 2.4, 6), 0x5b3a1e, 4 + i * 8, -.3, -2.3); } part(g, 8, .3, 8, 0x8b5a2b, 46, .5, 0); [-1, 1].forEach(function (z) { part(g, 46, .08, .08, 0x5b3a1e, 22, 1.5, z * 2.4); }); }
    else if (k === "boat") { var hull = put(g, cap(.9, 3.2), [0xe11d48, 0x2563eb][c % 2], 0, .25); hull.rotation.z = Math.PI / 2; hull.scale.set(.5, 1, 1); part(g, 1, .08, 1.5, 0x8b5a2b, 0, .55, 0); }
    else if (k === "watertower") { [[1.6, 1.6], [-1.6, 1.6], [1.6, -1.6], [-1.6, -1.6]].forEach(function (d) { put(g, cyl(.2, .26, 14, 6), 0x6b7280, d[0], 7, d[1]); }); put(g, cyl(3.4, 3.4, 9, 20), 0xe8962e, 0, 18.5); put(g, new T.ConeGeometry(3.7, 1.6, 20), 0xc9762c, 0, 23.8); for (i = 0; i < 4; i++) { var bd = new T.Mesh(geo.wtb || (geo.wtb = new T.TorusGeometry(3.42, .08, 5, 24)), mat(0xfbe3b0)); bd.rotation.x = Math.PI / 2; bd.position.y = 15.5 + i * 2; g.add(bd); } }
    else if (k === "firetruck") { part(g, 7, 2, 2.4, 0xdc2626, 0, 1.6, 0); part(g, 2, 1.4, 2.3, 0xdc2626, 3.6, 1.3, 0); part(g, .1, .8, 2, 0x9ad0ee, 4.62, 1.6, 0); part(g, 6, .2, .5, 0xe5e7eb, -.4, 2.9, 0); [[2.6, 1.2], [2.6, -1.2], [-2.2, 1.2], [-2.2, -1.2]].forEach(function (d) { wheel(g, d[0], d[1], .5, .4); }); }
    else if (k === "keke_stand") { part(g, 8, .12, 3.4, 0x16a34a, 0, 2.9, 0); [[-3.8, -1.5], [3.8, -1.5], [-3.8, 1.5], [3.8, 1.5]].forEach(function (d) { put(g, cyl(.08, .08, 2.9, 6), 0x374151, d[0], 1.45, d[1]); }); part(g, 6, .08, .5, 0x8b5a2b, 0, .5, -1.2); }
    else if (k === "busstop") { // a shuttle shelter: local +x faces the road
      part(g, 2.4, .14, 5.4, 0x15803d, -.4, 2.7, 0); part(g, .1, 2.2, 5, 0x9ad0ee, -1.5, 1.3, 0, "t"); [[-1.5, -2.6], [-1.5, 2.6], [.7, -2.6], [.7, 2.6]].forEach(function (d) { put(g, cyl(.07, .07, 2.7, 6), 0x374151, d[0], 1.35, d[1]); });
      part(g, .5, .08, 3.6, 0x8b5a2b, -1, .5, 0); part(g, .08, .5, .5, 0x374151, -1, .25, -1.6); part(g, .08, .5, .5, 0x374151, -1, .25, 1.6);
      put(g, cyl(.06, .06, 3.4, 6), 0xe5e7eb, 1.1, 1.7, 3.4); var bs = put(g, cyl(.55, .55, .08, 16), 0xf59e0b, 1.1, 3.3, 3.4); bs.rotation.z = Math.PI / 2; var hb = new T.Group(); plate(hb, q.text || "{{GAME_INITIALS}} SHUTTLE", 4.6, .8, 0, 0, 0, "#14532d", "#ffffff"); hb.rotation.y = Math.PI / 2; hb.position.set(-.4, 3.25, 0); g.add(hb); }
    else if (k === "checkpoint") { // a boom gate that is always up, a guard booth and two drums: local x runs along the road
      part(g, 2.4, 2.6, 2.4, 0xf7f3ea, 0, 1.3, -8.4); part(g, 2.8, .2, 2.8, 0x1e3a8a, 0, 2.7, -8.4); part(g, .08, 1, 1.4, 0x9ad0ee, 1.22, 1.7, -8.4); put(g, cyl(.14, .14, 1.2, 8), 0x374151, 0, .6, -6.2);
      var bm = new T.Group(); bm.position.set(0, 1.2, -6.2); for (i = 0; i < 6; i++) part(bm, .14, .14, 1.4, i % 2 ? 0xffffff : 0xdc2626, 0, 0, .7 + i * 1.4); bm.rotation.x = -1.15; g.add(bm);
      [[-1.6, 6.4], [1.6, 6.4]].forEach(function (d, n) { put(g, cyl(.32, .32, .9, 10), n ? 0xf59e0b : 0x1e3a8a, d[0], .45, d[1]); }); var hc = new T.Group(); plate(hc, "CHECKPOINT", 3.4, .7, 0, 0, 0, "#1e3a8a", "#ffffff"); hc.position.set(0, 3.3, -8.4); hc.rotation.y = Math.PI / 2; g.add(hc); }
    else if (k === "rail") { part(g, 6, .1, .1, 0xf7f3ea, 0, 1.05, 0); part(g, 6, .1, .1, 0xf7f3ea, 0, .6, 0); part(g, .16, 1.2, .16, 0x1f8a4c, -3, .6, 0); part(g, .16, 1.2, .16, 0x1f8a4c, 0, .6, 0); }
    else if (k === "tank") { [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(function (d) { put(g, cyl(.09, .09, 5, 6), 0x6b7280, d[0], 2.5, d[1]); }); part(g, 2.6, .12, 2.6, 0x6b7280, 0, 5, 0); put(g, cyl(1.25, 1.25, 2.2, 16), 0x111827, 0, 6.2); put(g, cyl(.5, 1.25, .4, 16), 0x111827, 0, 7.5); put(g, cyl(.28, .28, .12, 10), 0x374151, 0, 7.76); }
    else if (k === "bigsign") { var bc = [["#7c2d12", "#fff7ed"], ["#0c4a6e", "#f0f9ff"], ["#14532d", "#fefce8"], ["#fffdf5", "#b8860b"]][c % 4]; put(g, cyl(.14, .16, 5.6, 8), 0x4b5563, 0, 2.8, -5.2); put(g, cyl(.14, .16, 5.6, 8), 0x4b5563, 0, 2.8, 5.2); var hg = new T.Group(); plate(hg, q.text || "", 11.6, 2.5, 0, 0, 0, bc[0], bc[1]); hg.rotation.y = Math.PI / 2; hg.position.y = 5.2; g.add(hg); }
    else if (k === "kiosk") { part(g, 2.2, 2.3, 1.8, [0xf59e0b, 0x2563eb, 0x16a34a][c % 3], 0, 1.15, 0); part(g, 2.6, .12, 2.6, 0xf7f3ea, 0, 2.4, .3).rotation.x = .1; part(g, 1.6, .9, .06, 0x111827, 0, 1.5, .91); part(g, 2, .1, .5, 0x8b5a2b, 0, 1, 1.1); }
    else if (k === "strip") { // one long painted band of shop names over a row of doors: a single plane, facing local +x
      var names = q.texts || [], sk = "strip" + names.join("|"), sm2 = geo[sk]; if (!sm2) { var scv = document.createElement("canvas"); scv.width = 2048; scv.height = 96; var sx2 = scv.getContext("2d"), sw = 2048 / Math.max(1, names.length); names.forEach(function (nm, n) { if (!nm) return; sx2.fillStyle = ["#0f766e", "#9a3412", "#1e3a8a", "#7c2d12", "#14532d", "#6b21a8", "#b45309"][n % 7]; sx2.fillRect(n * sw + 8, 6, sw - 16, 84); sx2.fillStyle = "#fff"; sx2.textAlign = "center"; sx2.textBaseline = "middle"; var fz = 54; do { sx2.font = "800 " + fz + "px system-ui, 'Arial Black', sans-serif"; fz -= 3; } while (sx2.measureText(nm).width > sw - 40 && fz > 14); sx2.fillText(nm, n * sw + sw / 2, 50); }); var stx = new T.CanvasTexture(scv); stx.colorSpace = T.SRGBColorSpace; stx.anisotropy = renderer.capabilities.getMaxAnisotropy(); sm2 = geo[sk] = new T.MeshBasicMaterial({ map: stx, transparent: true }); }
      var spl = new T.Mesh(new T.PlaneGeometry(q.w || 60, 2.2), sm2); spl.rotation.y = Math.PI / 2; spl.position.set(.12, 4.3, 0); g.add(spl); }
    else if (k === "mallgate") { [-12.6, 12.6].forEach(function (z) { part(g, 2.4, 14, 2.4, 0xc2410c, 0, 7, z); part(g, 2.8, .5, 2.8, 0xf3efe6, 0, 14.2, z); }); part(g, 1.6, 3.6, 25.2, 0xf3efe6, 0, 12, 0); var mg = new T.Group(); plate(mg, q.text || "", 22, 3, 0, 0, 0, "#c2410c", "#ffffff"); mg.rotation.y = Math.PI / 2; mg.position.set(.9, 12, 0); g.add(mg); }
    else if (k === "stage") { part(g, 6, .7, 10, 0x4b5563, 0, .35, 0); part(g, 6, .1, 10, 0x7c3aed, 0, .75, 0); [-4.6, 4.6].forEach(function (z2) { put(g, cyl(.1, .1, 4.6, 6), 0x1f2937, -2.6, 2.9, z2); }); part(g, .25, .25, 9.6, 0x1f2937, -2.6, 5.2, 0); [-3, -1, 1, 3].forEach(function (z3, n) { put(g, ball(.28), [0xfde047, 0xf472b6, 0x38bdf8, 0x4ade80][n], -2.6, 5, z3, "b"); }); [-3.8, 3.8].forEach(function (z4) { part(g, .9, 1.6, 1, 0x111827, -1.6, 1.55, z4); }); }
    else return null;
    if (q.sc) g.scale.setScalar(q.sc);
    shade(g); g.traverse(function (o) { if (o.isMesh) o.receiveShadow = false; }); return g;
  }
  function mesh(pos, col, uv, material) { var g = new T.BufferGeometry(); g.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); g.setAttribute("color", new T.Float32BufferAttribute(col, 3)); g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return new T.Mesh(g, material); }
  function dropChunk(k) { var g = R.chunks[k]; if (Z.veh && Z.veh.unplant) Z.veh.unplant(g); scene.remove(g); g.traverse(function (o) { if (o.isInstancedMesh) o.dispose(); else if (o.geometry && o.geometry.type === "BufferGeometry") o.geometry.dispose(); }); delete R.chunks[k]; }
  function stream(px, py, rad, budget) {
    var cx = Math.floor(px / CH), cy = Math.floor(py / CH), need = [], k, x, y;
    for (x = cx - rad; x <= cx + rad; x++) for (y = cy - rad; y <= cy + rad; y++) { k = ck(x, y); if (!R.chunks[k]) need.push([Math.hypot(x - cx, y - cy), x, y]); }
    need.sort(function (a, b) { return a[0] - b[0]; });
    for (var i = 0; i < need.length && i < budget; i++) { var ng = R.chunks[ck(need[i][1], need[i][2])] = buildChunk(need[i][1], need[i][2]); ng.userData.cx = need[i][1]; ng.userData.cy = need[i][2]; }
    for (k in R.chunks) { var cu = R.chunks[k].userData, ring = Math.max(Math.abs(cu.cx - cx), Math.abs(cu.cy - cy)); if (ring > rad + 1) { dropChunk(k); continue; }
      var cn = cu.can; if (cn) { var nearC = ring <= 1, hi = nearC && cn.hi; if (cn.hi) cn.hi.visible = !!hi; cn.lo.visible = !hi; cn.lo.count = cn.n * (R.lod === 0 ? (nearC ? 2 : 1) : nearC ? 3 : 2); } }
    R.stats.chunks = Object.keys(R.chunks).length;
  }

  /* ---------- people: jointed, rounded figures whose pose eases toward a target every frame ---------- */
  var AN = null; function an() { return AN || (AN = Z.anim.init(T, { geo: geo, mat: mat, box: box, hex: hex, R: R })); } // the figure and its animation live in samaru-anim.js
  function cap(r, len) { return an().cap(r, len); }
  function ball(r) { return an().ball(r); }
  function put(parent, g, col, x, y, z, o) { return an().put(parent, g, col, x, y, z, o); }
  function rig(look, mode, opt) { return Z.lod.collapse(an().rig(look, mode, opt), R.hero ? Math.min(2, R.lod + 1) : R.lod); } // parts that never move against each other are fused per joint
  function shade(g) { g.traverse(function (o) { if (o.isMesh && !o.material.transparent) o.castShadow = true; }); }
  function pose(g, x, y, a, st, t) { an().pose(g, x, y, a, st, t); }

  /* ---------- vehicles: a chassis that rolls and pitches over wheels that spin ---------- */
  // the models and their motion live in samaru-veh.js
  function vehicle(type, col, kind) { var g = Z.veh.build(T, R, type, col, kind, shade); return R.lod === 0 ? Z.lod.collapse(g, 0) : g; }
  function vmove(m, c, t, up, on) { Z.veh.move(R, m, c, t, up, on); }
  function foeMesh(f) {
    if (f.def.human) return rig(f.k === "sly" ? { skin: "#4f301c", hair: "fade", top: "#111827" } : f.look, "jersey", { scale: f.k === "sly" ? 1.45 : 1.12 });
    if (f.k === "entropy") return rig({ skin: "#d8d0e8", hair: "low", hairCol: "#2a1f3d", top: "#3d1f5c" }, "kaftan", { scale: 1.6, hat: true });
    var g = new T.Group();
    if (f.k === "shade") { var m = new T.Mesh(geo.shade || (geo.shade = new T.ConeGeometry(.6, 1.9, 7)), new T.MeshBasicMaterial({ color: 0x140a2e, transparent: true, opacity: .85 })); m.position.y = .95; g.add(m); g.userData.core = m; part(g, .08, .1, .12, 0xf0abfc, .3, 1.2, -.14, "b"); part(g, .08, .1, .12, 0xf0abfc, .3, 1.2, .14, "b"); }
    else { g.userData.segs = []; for (var i = 0; i < 9; i++) { var s = new T.Mesh(geo.eel || (geo.eel = new T.SphereGeometry(1, 8, 6)), mat(i ? 0x0e7490 : 0x155e75)); s.scale.setScalar(1.3 - i * .11); g.add(s); g.userData.segs.push(s); } part(g.userData.segs[0], .2, .2, .2, 0xfde047, .8, .4, -.45, "b"); part(g.userData.segs[0], .2, .2, .2, 0xfde047, .8, .4, .45, "b"); }
    return g;
  }

  /* ---------- entity pools: meshes exist only for what is near ---------- */
  var LODK = { peds: 1, npcs: 1, traffic: 2, cars: 2 }, srt = new Float32Array(256);
  function drop(m) { scene.remove(m); Z.lod.free(m); }
  function sync(name, list, make, update, range) {
    var pool = pools[name] || (pools[name] = new Map()), me = Z.me, rr = range || 170, kind = LODK[name], lim = 0, i, o, m, dx, dy, d2, LD = Z.lod;
    if (kind) { // only the nearest few are built in full; everyone else is a cheap instanced stand-in
      var TR = R.T, near = kind === 1 ? TR.rigR : TR.vehR, cap = kind === 1 ? (name === "peds" ? TR.rigs : Math.ceil(TR.rigs / 2)) : TR.vehs, n = 0; lim = near * near;
      for (i = 0; i < list.length && n < 256; i++) { o = list[i]; if (!o) continue; dx = o.x - me.x; dy = o.y - me.y; d2 = dx * dx + dy * dy; if (d2 < lim) srt[n++] = d2; }
      if (n > cap) { var sub = srt.subarray(0, n); sub.sort(); lim = sub[cap - 1]; }
    }
    for (i = 0; i < list.length; i++) { o = list[i]; if (!o) continue; dx = o.x - me.x; dy = o.y - me.y; if (Math.abs(dx) > rr || Math.abs(dy) > rr) continue; m = pool.get(o);
      if (kind) { d2 = dx * dx + dy * dy; if (!(d2 <= lim || (m && d2 <= lim * 1.3) || (kind === 1 && d2 < (name === "npcs" ? 2025 : TR.fullR * TR.fullR)) || o === me.veh || o === me.rideV || (kind === 1 && d2 < 3600 && (o.fall > 0 || o.rideV || o.sit || o.atkT > 0)))) { if (kind === 1) { if (d2 < TR.fullR * TR.fullR) LD.n.nearFar++; LD.farWalker(o, R.now * .001); } else LD.farVeh(o, S.VEH[o.type] || S.VEH.car, 0); continue; } if (kind === 1) LD.n.rigs++; else LD.n.vehs++; }
      if (!m) { R.hero = name === "me"; m = make(o); R.hero = false; if (!m) continue; pool.set(o, m); scene.add(m); } m.userData.s = stamp; update(m, o); }
    pool.forEach(function (m2, o2) { if (m2.userData.s !== stamp) {
      /* a passer-by taken out of the world in view: the figure fades over 0.4 s instead of vanishing (samaru-anim st.fade) */
      if (name === "peds" && R.now && !(o2.fall > 0) && Math.abs(o2.x - me.x) + Math.abs(o2.y - me.y) < 70 && !(m2.userData.g0 < R.now - 400) && list.indexOf(o2) < 0) { if (m2.userData.g0 == null) m2.userData.g0 = R.now; o2.out = Math.max(0, 1 - (R.now - m2.userData.g0) / 400); update(m2, o2); return; }
      drop(m2); pool.delete(o2); } });
  }
  function ring(col, r) { var m = new T.Mesh(geo["ring" + r] || (geo["ring" + r] = new T.TorusGeometry(r, r * .07, 6, 28)), mat(col, "b")); return m; }

  function blocked(x, y, hgt) { var b = S.insideBuilding(W, x, y); return b && b.h3 + .4 > hgt; }
  R.render = function (t) {
    if (!R.ready) return false;
    var me = Z.me, P = Z.P, play = Z.mode === "play" && P, v = me.veh, w = stage.clientWidth, h = stage.clientHeight, dpr = Math.min(window.devicePixelRatio || 1, R.dpr || 1.5) * (R.res || 1), dt = Math.min(.05, Math.max(0, t - (R.last == null ? t : R.last))), now = window.performance ? performance.now() : t * 1000, rdt = Math.min(.05, Math.max(.001, (now - (R.now || now)) / 1000)); R.last = t; R.now = now; perf(rdt, play);
    if (gl.width !== Math.round(w * dpr) || gl.height !== Math.round(h * dpr)) { renderer.setPixelRatio(dpr); renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); }
    if (R.locked && (Z.api.overlayOpen() || !play)) { try { document.exitPointerLock(); } catch (e) {} }
    // camera: ease toward the player, swing behind vehicles, never sit inside a wall
    var air = play && me.alt > .05, spd = v ? Math.abs(v.speed) : 0, wantD = air ? 26 : v ? 8.5 + spd * .2 : 6.2, kf = 1 - Math.exp(-dt * (v ? 9 : 13)), vv = v && Z.veh && Z.veh.vis ? Z.veh.vis(v) : null, fx = play ? (vv ? vv._dx : me.x) + (v ? v.vx * .18 : 0) : Z.cam.x, fy = play ? (vv ? vv._dy : me.y) + (v ? v.vy * .18 : 0) : Z.cam.y;
    if (!R.tx && !R.ty || Math.hypot(fx - R.tx, fy - R.ty) > 60) { R.tx = fx; R.ty = fy; } R.tx += (fx - R.tx) * kf; R.ty += (fy - R.ty) * kf; fx = R.tx; fy = R.ty;
    R.dist += (wantD * (R.zoom || 1) * (R.camMul || 1) - R.dist) * (1 - Math.exp(-rdt * 4)); R.manual = Math.max(0, R.manual - rdt);
    if (!play) { R.yaw += dt * .12; R.pitch = .42; R.dist = 70; }
    else if (v && R.manual <= 0) { var da = ((v.a + (v.speed < -1 ? Math.PI : 0) - R.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; R.yaw += da * (1 - Math.exp(-dt * (2.8 + Math.min(2, spd * .08) - (v.slide > 2.5 ? 1.2 : 0)))); /* swings in quicker at speed, lazier in a slide so a drift reads from the side */ R.pitch += ((air ? .5 : .26) - R.pitch) * (1 - Math.exp(-dt * 2)); }
    else if (!v && !R.locked && R.manual <= 0 && me.speed > 1.2 && !R.noFollow && !R.followOff) { var db = ((me.a - R.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI, ab = Math.abs(db); if (ab > .12 && ab < 1.05) R.yaw += db * (1 - ab / 1.05) * (1 - Math.exp(-dt * .9)); } // only steers gently when you run mostly forward: strafing or backing away never spins the camera
    var alt = air ? me.alt * 38 : 0, cp = Math.cos(R.pitch), sp2 = Math.sin(R.pitch), cd = R.dist, eye = 1.75 + alt + (Z.inside && Z.inside.lift || 0) + (R.camLift || 0), hit = cd;
    // Wall-occlusion raycast: centre plus the two near corners so the camera never ends up
    // inside a building corner or clipped through a wall. We walk from the camera toward the
    // player and stop at the first solid wall point.
    var rayStartX = fx, rayStartY = fy, rayStartZ = eye,
        rayDirX = -Math.cos(R.yaw) * cp, rayDirY = -Math.sin(R.yaw) * cp, rayDirZ = sp2;
    function rayHits(q) { var px = rayStartX + rayDirX * q, py = rayStartY + rayDirY * q, pz = rayStartZ + rayDirZ * q; return blocked(px, py, pz); }
    hit = cd;
    for (var q = 1.2; q <= cd; q += .7) {
      if (rayHits(q)) { hit = Math.max(1.4, q - 1.0); break; }
      // corner rays: nudge sideways so a narrow wall or corner can't hide between samples
      var nx = -Math.sin(R.yaw) * 0.9, ny = Math.cos(R.yaw) * 0.9;
      if (blocked(rayStartX + rayDirX * q + nx, rayStartY + rayDirY * q + ny, rayStartZ + rayDirZ * q) ||
          blocked(rayStartX + rayDirX * q - nx, rayStartY + rayDirY * q - ny, rayStartZ + rayDirZ * q)) { hit = Math.max(1.4, q - 1.0); break; }
    }
    R.cd = R.cd == null ? hit : R.cd + (hit - R.cd) * (1 - Math.exp(-rdt * (hit < R.cd ? 16 : 3.2))); cd = R.cd;
    var shake = Z.api.shake ? Z.api.shake * .009 : 0, kn = Math.ceil(rdt / .012), kh = rdt / kn; R.kx = R.kx || 0; R.ky = R.ky || 0; R.kz = R.kz || 0;
    /* trauma shake: trauma² curve capped at 1.0 (pickup 0.15, hit 0.4, explosion 0.7). Render keeps drawing during hitstop. */
    var sh = Math.min(1, Z.trauma || 0); var tr = sh * sh;
    if (tr > 0) {
      var tn = R.time == null ? 0 : R.time; tn += rdt; R.time = tn;
      function pn(t, seed) { var x = Math.sin(t * 12.9898 + seed * 78.233) * 43758.5453; return (x - Math.floor(x)) * 2 - 1; }
      shake += 0.55 * tr * pn(tn * 32, 1);
      R.kx += shake; R.ky += shake;
      camera.rotation.z += 0.1 * tr * pn(tn * 32, 3);
    }
    for (var ki = 0; ki < kn; ki++) { R.kvx = ((R.kvx || 0) - R.kx * 160 * kh) * Math.exp(-14 * kh); R.kvy = ((R.kvy || 0) - R.ky * 160 * kh) * Math.exp(-14 * kh); R.kvz = ((R.kvz || 0) - R.kz * 160 * kh) * Math.exp(-14 * kh); R.kx += R.kvx * kh; R.ky += R.kvy * kh; R.kz += R.kvz * kh; }
    var cxp = fx - Math.cos(R.yaw) * cd * cp, cyp = fy - Math.sin(R.yaw) * cd * cp, cy3 = eye + cd * sp2;
    var jz = play && !v ? (R.jz = (R.jz || 0) + (me.z * .55 - (R.jz || 0)) * (1 - Math.exp(-rdt * 8))) : (R.jz = 0), shx = shake * (Math.sin(now * .061) + Math.sin(now * .037)) * .5, shy = shake * (Math.sin(now * .053 + 1.3) + Math.sin(now * .029)) * .5;
    var gy3 = W.flat ? S.wildH(W, fx, fy) : 0, gc3 = W.flat ? S.wildH(W, cxp, cyp) : 0; R.gy = R.gy == null || Math.abs(gy3 - R.gy) > 30 ? gy3 : R.gy + (gy3 - R.gy) * (1 - Math.exp(-rdt * 10)); gy3 = R.gy; R.camY = Math.max(cy3 + gy3, gc3 + 1.3 + alt * .1); // out in the wild the ground has height: ride it, and never let a hill swallow the camera
    camera.position.set(cxp + R.kx + shx, R.camY + R.kz + jz + shy, cyp + R.ky); camera.lookAt(fx + Math.cos(R.yaw) * 2.5 + R.kx * .5, 1.45 + alt + jz + (v ? .2 : 0) + gy3, fy + Math.sin(R.yaw) * 2.5 + R.ky * .5); if (R.shot) { camera.position.set(R.shot.x, R.shot.h, R.shot.y); camera.lookAt(R.shot.tx, R.shot.th, R.shot.ty); } /* the opening film steers the camera */
    var fov = 58 + Z.fovPunch + (R.fovAdd || 0) + Math.min(16, spd * .42) + (play && !v ? Math.min(4.5, Math.max(0, me.speed - 3.6) * 1.6) : 0); R.fov += (fov - R.fov) * (1 - Math.exp(-rdt * 2.4)); if (Math.abs(camera.fov - R.fov) > .05) { camera.fov = R.fov; camera.updateProjectionMatrix(); }
    fadeU.value = cd + 1.5; wallU.value = 2.6;
    // light, sky, haze
    var dk = P ? S.darkness(P.time) : 0, out = play && Z.blackout, haze = P && P.flags.harmattan, day = new T.Color(haze ? 0xd9c49a : 0xbfe1f6), night = new T.Color(out ? 0x05040f : 0x0b1330), dusk = new T.Color(0xf7a35c), c = sky.c || (sky.c = new T.Color()), top = sky.t || (sky.t = new T.Color());
    var glow = dk > 0 && dk < 1 ? Math.sin(dk * Math.PI) : 0; c.copy(day).lerp(night, dk).lerp(dusk, glow * .7); top.set(haze ? 0xcdb78c : 0x3f8fe0).lerp(new T.Color(out ? 0x020208 : 0x050a24), dk).lerp(new T.Color(0x6b5fa8), glow * .4);
    var key = Math.round(dk * 40) + (out ? 100 : 0) + (haze ? 200 : 0); if (sky.key !== key) { sky.key = key; skyPaint(top, c); }
    scene.background = c; scene.fog.color.copy(c); scene.fog.near = haze ? 30 : air ? 300 : 120; scene.fog.far = haze ? 170 : air ? 1100 : 430;
    skyDome.position.set(cxp, 0, cyp); stars.position.set(cxp, 0, cyp); stars.visible = dk > .5; stars.material.opacity = (dk - .5) * 2;
    var hr = P ? P.time / 60 : 10, sa = (hr - 6) / 12 * Math.PI, sx = Math.cos(sa) * .75, sy = Math.max(.12, Math.sin(sa)), sz = .42, sl = Math.hypot(sx, sy, sz); sx /= sl; sy /= sl; sz /= sl;
    var gx = Math.round(fx), gz = Math.round(fy); sun.target.position.set(gx, 0, gz); sun.position.set(gx + sx * 200, sy * 200, gz + sz * 200); sunDisc.position.set(cxp + sx * 1050, sy * 1050, cyp + sz * 1050); sunDisc.visible = dk < .9; sunDisc.material.color.setHex(glow > .2 ? 0xffb066 : 0xfff3c4);
    hemi.intensity = 1.3 - dk * (out ? 1.16 : .98); sun.intensity = 2.4 * (1 - dk) * (haze ? .6 : 1); sun.color.setHex(glow > .2 ? 0xffc38a : 0xfff2d6); matWorld.emissiveIntensity = out ? 0 : dk * 1.1;
    lampLight.position.set(fx, 3.2, fy); lampLight.intensity = dk * (out ? 5 : 8);
    var beamOn = play && dk > .1 && ((me.torch && !v) || (v && v.type !== "skate" && v.type !== "bike")); spot.intensity = beamOn ? 170 * dk : 0; if (beamOn) { spot.position.set(me.x, 1.6 + alt, me.y); spot.target.position.set(me.x + Math.cos(me.a) * 12, alt, me.y + Math.sin(me.a) * 12); }
    if (R.shot) stream(R.shot.tx, R.shot.ty, 3 + (R.drawAdd || 0), 8); /* the opening film loads the world around what it is looking at */
    else stream(fx, fy, (air ? 4 : 2) + (R.drawAdd || 0), Object.keys(R.chunks).length ? 1 : 30);
    for (var kk in R.chunks) { var bb = R.chunks[kk].userData.bulbs; if (bb) bb.visible = dk > .15 && !out; }
    water.forEach(function (m) { m.position.y = Math.sin(t * .8) * .03; });
    if (R.clouds) { R.clouds.position.set(fx + (t * 2) % 400 - 200, 0, fy); R.clouds.visible = dk < .8; }
    stamp++; partsStep(dt, t); coilStep(t, dk); R.windU.value = t; var pu = parts.pts.material.uniforms; pu.uScale.value = gl.height / (2 * Math.tan(camera.fov * Math.PI / 360)); pu.uFog.value.copy(c); pu.uNear.value = scene.fog.near; pu.uFar.value = scene.fog.far;
    if (play) { entities(t, dk); gps(); effects(dt); }
    else { for (var n in pools) { pools[n].forEach(drop); pools[n].clear(); } Z.lod.farHide(); if (trail) trail.visible = false; }
    beam.visible = false; var tg = play ? (Z.race ? null : Z.target()) : null; if (tg) { beam.visible = true; beam.position.set(tg.x, 30, tg.y); beam.material.opacity = .26 + Math.sin(t * 4) * .1; beam.material.color.setHex(P.job ? 0x4ade80 : 0xfde047); }
    if (R.tier === "mid") renderer.shadowMap.needsUpdate = (stamp & 1) === 0; // Balanced: shadows redrawn every other frame
    renderer.render(scene, camera); return true;
  };
  function gps() { // chevrons painted along the next stretch of your route
    var rt = Z.route, me = Z.me; if (!rt || rt.length < 4 || Z.race) { if (trail) trail.visible = false; trailKey = null; return; }
    if (trailKey === rt) { trail.visible = true; return; } trailKey = rt;
    var pos = [], d = 6, len = Math.min(S.lineLen(rt), 260), w = .9;
    for (; d < len; d += 5) { var q = S.along(rt, d), fx2 = Math.cos(q.a), fy2 = Math.sin(q.a), nx = -fy2, ny = fx2; pos.push(q.x + fx2 * 1.3, .14, q.y + fy2 * 1.3, q.x - fx2 * .4 + nx * w, .14, q.y - fy2 * .4 + ny * w, q.x + nx * w * .1, .14, q.y + ny * w * .1, q.x + fx2 * 1.3, .14, q.y + fy2 * 1.3, q.x - nx * w * .1, .14, q.y - ny * w * .1, q.x - fx2 * .4 - nx * w, .14, q.y - fy2 * .4 - ny * w); }
    if (!trail) { trail = new T.Mesh(new T.BufferGeometry(), new T.MeshBasicMaterial({ color: 0xfde047, transparent: true, opacity: .85, side: T.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); trail.frustumCulled = false; scene.add(trail); }
    trail.geometry.dispose(); trail.geometry = new T.BufferGeometry(); trail.geometry.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); trail.visible = true; trail.material.color.setHex(Z.P.job ? 0x4ade80 : 0xfde047); void me;
  }
  function perf(rdt, play) { // the governor: patient by design. It watches 3-second windows of play, ignores the first
    // 12 s (chunks, textures and shaders are still settling), and only gives up resolution when the game is really
    // under ~28 fps. Steps are 0.05 with a 12 s cooldown and floor at 0.75, so a 30 fps phone keeps its picture
    // instead of sliding to mush; a tier drop needs another 12 s under ~24 fps even at the floor.
    if (!play || document.hidden || R.noGov) { R.slowT = R.fastT = R.floorT = 0; R.winT = R.winN = 0; return; }
    R.warm = (R.warm || 0) + rdt;
    if (R.warm < 12) return;
    R.winT = (R.winT || 0) + rdt; R.winN = (R.winN || 0) + 1;
    if (R.winT < 3) return;
    var avg = R.winT / R.winN; R.winT = R.winN = 0;
    if (R.cool > 0) { R.cool = Math.max(0, R.cool - 3); return; }
    if (avg > .036) { R.slowT = (R.slowT || 0) + 3; R.fastT = 0; } // under ~28 fps
    else if (avg < .019) { R.fastT = (R.fastT || 0) + 3; R.slowT = 0; R.floorT = 0; } // over ~53 fps
    else { R.slowT = R.fastT = R.floorT = 0; }
    if (R.slowT >= 6) {
      R.slowT = 0; R.cool = 12;
      if (R.res > .76) { R.res = Math.max(.75, R.res - .05); R.floorT = 0; }
      else if (avg > .042) R.floorT = (R.floorT || 0) + 3; // under ~24 fps at the floor: consider a tier
      if (R.floorT >= 12) {
        R.floorT = 0;
        if (!R.autoOff && R.tier !== "low") { R.setQuality(R.tier === "high" ? "mid" : "low", true); Z.toast("Graphics set to <b>" + R.tierName() + "</b> to keep things smooth. Change it in Phone → Me."); }
      }
    } else if (R.fastT >= 15 && R.res < 1) { R.fastT = 0; R.res = Math.min(1, R.res + .05); }
  }
  function blob(n, o, r, lift) { if (n >= 48) return n; var m = R.blobM.elements; m[0] = m[10] = r; m[5] = 1; m[12] = o.x; m[13] = .07; m[14] = o.y; m[15] = 1; m[1] = m[2] = m[3] = m[4] = m[6] = m[7] = m[8] = m[9] = m[11] = 0; if (lift) { m[0] = m[10] = r * Math.max(.45, 1 - lift * .35); } R.blobs.setMatrixAt(n, R.blobM); return n + 1; }
  function effects(dt) { // vehicle dust, tyre smoke and exhaust; contact shadows. Foot dust and impacts come from samaru-fx.js
    var me = Z.me, v = me.veh, i, n = 0, o;
    if (v && me.alt < .05) { var sp = Math.abs(v.speed), L = S.VEH[v.type].len, bx = v.x - Math.cos(v.a) * L * .45, by = v.y - Math.sin(v.a) * L * .45, road = S.onRoad(W, v.x, v.y);
      if (sp > 7 && !road && Math.random() < dt * 34) R.puff(bx, .3, by, 0xb9a070, 1, 1.4, 1.1, DUSTV);
      if (v.slide > 3.2 && Math.random() < dt * 70) R.puff(bx + (Math.random() - .5) * 1.2, .2, by + (Math.random() - .5) * 1.2, road ? 0xe5e7eb : 0xb9a070, 1, .8, .7, SMOKE);
      if (/^(okada|keke|car|sport|scooter)$/.test(v.type) && sp < 9 && Math.random() < dt * (6 + sp)) R.puff(bx, .35, by, 0x9ca3af, 1, .25, .5, EXH); }
    if (R.blobs) { if (!R.shadows) { if (!v) n = blob(n, me, 1, me.z); for (i = 0; i < Z.peds.length; i++) { o = Z.peds[i]; if (Math.abs(o.x - me.x) < 45 && Math.abs(o.y - me.y) < 45) n = blob(n, o, 1, o.air); } for (i = 0; i < Z.npcs.length; i++) { o = Z.npcs[i]; if (!o.hidden && Math.abs(o.x - me.x) < 45 && Math.abs(o.y - me.y) < 45) n = blob(n, o, 1.1); } for (i = 0; i < Z.foes.length; i++) { o = Z.foes[i]; if (Math.abs(o.x - me.x) < 45) n = blob(n, o, o.def.r * 2.2); } }
      R.blobs.count = n; R.blobs.instanceMatrix.needsUpdate = true; }
  }
  var DUSTV = { size: .9, life: 1.3, grow: 2.2, drag: 1.2, alpha: .5 }, SMOKE = { size: .8, life: 1.1, grow: 2.6, drag: 1.6, alpha: .6 }, EXH = { size: .28, life: .7, grow: 3, drag: 1, alpha: .35 };
  function entities(t, dk) {
    var me = Z.me, P = Z.P, ch = Z.charOf(P.char), i; Z.lod.farBegin(); Z.lod.n.rigs = Z.lod.n.vehs = Z.lod.n.nearFar = 0;
    var lk = P.char + ":" + (P.outfit || 0) + ":" + (P.skin || "") + ":" + (Z.wardrobe ? Z.wardrobe.key(P) : "") + ":" + (P.mib && P.mib.shirt && P.mib.shirt.on ? P.mib.shirt.col : ""), closed = !!(Z.intro && Z.intro.on && Z.intro.hideMe); if (R.meKey !== lk && pools.me) { pools.me.forEach(drop); pools.me.clear(); } R.meKey = lk;
    sync("me", closed ? [] : [me], function () { return rig(Z.wardrobe ? Z.wardrobe.lookOf(P, ch) : ch, D.OUTFITS[P.outfit || 0].mode); }, function (m) { var seat = me.veh && pools.cars ? pools.cars.get(me.veh) : null, st = { o: me, vel: me.veh ? 0 : me.cs || 0, z: me.z, vz: me.vz, sit: me.sit, ride: me.veh && seat ? seat.userData.seat || 0 : null, anc: seat ? seat.userData.anc : null, ry: seat ? seat.position.y : 0, sprint: !!(me.veh && me.veh.sprint), tuck: !!(me.veh && me.veh.tuck), quick: !!me.quickIn, veh: me.veh ? me.veh.type : "", vsp: me.veh ? me.veh.speed : 0, stand: me.veh && me.veh.type === "skate", fall: me.fall, vo: me.veh || null, dance: me.emote === "dance", wave: me.emote === "wave", cheer: me.emote === "cheer", sad: me.emote === "sad", hug: me.emote === "hug", carry: !!me.carry, atk: me.punch > 0 ? Math.max(.001, 1 - me.punch / .18) : 0, combo: me.combo, throwT: me.throwT, dodgeT: me.dodgeT, tired: P.energy < 10 || P.hunger < 8, torch: me.torch, big: P.flags.bighead, /* combat pose states */ wind: Z.cState === "telegraph", atkHeavy: Z.cHeavy, block: !!me.block, hit: Z.cState === "hit" || Z.cState === "stunned", dodge: Z.cState === "dodging", ko: Z.cState === "ko", parry: Z.cParry > 0 }; var mv = me.veh && Z.veh && Z.veh.vis ? Z.veh.vis(me.veh) : null; pose(m, mv ? mv._dx : me.x, mv ? mv._dy : me.y, me.a + (st.stand ? 1.1 : 0), st, t);
      /* volume-preserving squash-stretch on the player mesh: stretch on jump takeoff/dash, squash on landing/heavy hit */
      var sy = Z.squashY || 1, sx = 1 / Math.sqrt(Math.max(0.3, sy)); if (Math.abs(m.scale.x - sx) > 1e-4 || Math.abs(m.scale.y - sy) > 1e-4) m.scale.set(sx, sy, sx); if (Z.inside && Z.inside.lift) m.position.y += Z.inside.lift; if (seat) { var sb = seat.userData.body; m.rotation.order = "YXZ"; /* lean about the rider's own length, as the machine does */ var tw = m.userData.rig.tiltW == null ? 1 : m.userData.rig.tiltW; /* 0 while getting on or off: the body is not tipped with a machine lying on its side */ m.rotation.x = (seat.rotation.x + (sb ? sb.rotation.x : 0)) * tw; m.rotation.z = (sb ? sb.rotation.z : 0) * tw; } m.visible = !(me.inv > 0 && Math.floor(t * 20) % 2); });
    sync("cars", Z.cars, function (c) { return vehicle(c.type, c.col, c.vk); }, function (m, c) { vmove(m, c, t, c === me.veh ? me.alt * 38 : 0, c === me.veh); if (c.job && Z.jobs) Z.jobs.dress(m, c, part); }, 260);
    sync("traffic", Z.traffic, function (c) { var g = vehicle(c.type, c.col, c.type === "car" ? (c.vk || (c.vk = ["car", "car", "taxi", "taxi", "pickup", "bus"][Math.floor(Math.random() * 6)])) : null); if (g.userData.anc && (g.userData.seat != null || R.quality !== "low")) { var rd = rig(c.look, c.look.mode); (g.userData.seat != null ? g : g.userData.body).add(rd); pose(rd, 0, 0, 0, { ride: g.userData.seat || 0, anc: g.userData.anc, veh: c.type, local: true }, 0); g.userData.rider = rd; var sl = Z.veh && Z.veh.seats ? Z.veh.seats(c) : []; for (var pi = 0; pi < Math.min(c.pax || 0, sl.length); pi++) { var pr = rig(Object.assign({}, c.look, { top: ["#f97316", "#0ea5e9", "#a855f7"][pi], hair: ["low", "bun", "afro"][pi] }), c.look.mode); (g.userData.seat != null ? g : g.userData.body).add(pr); pose(pr, 0, 0, 0, { ride: 0, anc: sl[pi], veh: c.type, local: true }, 0); } } return g; } /* a full keke or okada: passengers in samaru-veh.js seats */, function (m, c) { vmove(m, c, t, 0); }, 260);
    sync("guards", Z.guards, function () { return rig({ skin: "#5e3a22", hair: "cap", hairCol: "#1e3a8a", top: "#1e3a8a", pants: "#0f172a" }, "tee", { scale: 1.1 }); }, function (m, c) { pose(m, c.x, c.y, c.a, { o: c }, t); }); // security is on foot: a little slower than your sprint
    sync("race", Z.race ? Z.race.ai : [], function (c) { return vehicle(Z.race.veh, c.col); }, function (m, c) { vmove(m, c, t, 0); }, 400);
    sync("peds", Z.peds, function (p) { return rig(p.look, p.look.mode); }, function (m, p) { pose(m, p.x, p.y, p.a, { o: p, fade: p.fade != null ? p.fade : p.out, fall: p.fall, air: p.air, wave: p.wave > 0, sit: !!p.sit, torch: !!p.torch, wind: p.wind > 0, atk: p.atkT > 0 ? Math.max(.001, 1 - p.atkT / .26) : 0, combo: p.combo }, t); /* leaving through a hall door: samaru-anim fades them out (st.fade) */ }, 130);
    sync("npcs", Z.npcs.filter(function (n) { return !n.hidden; }), function (n) { return rig(n.look, n.mode, { scale: (n.id === "sly" ? 1.4 : 1.12) * ((n.def && n.def.scale) || 1) }); }, function (m, n) { var mv = Math.hypot(n.x - (m.userData.px || n.x), n.y - (m.userData.py || n.y)) > .004; m.userData.px = n.x; m.userData.py = n.y; var rv = n.rideV, sm = rv && pools.cars ? pools.cars.get(rv) : null; var rvv = rv && rv === Z.me.veh && Z.veh && Z.veh.vis ? Z.veh.vis(rv) : null; pose(m, rvv ? rvv._dx : n.x, rvv ? rvv._dy : n.y, n.a, rv ? { o: n, ride: sm && sm.userData.seat != null ? sm.userData.seat : .5, anc: n.seatAnc || (sm ? sm.userData.anc : null), pil: n.seatAnc ? 0 : 1, ry: sm ? sm.position.y : 0, veh: rv.type, vsp: rv.speed || 0, vo: rv, wave: n.wave > 0 } : { o: n, wave: n.wave > 0, sit: n.sit ? (n.sitIn ? "chair" : true) : false, dance: !!n.dance, hug: !!n.hug, carry: !!n.carry }, t); if (sm) { m.rotation.order = "YXZ"; m.rotation.x = sm.rotation.x * (m.userData.rig.tiltW == null ? 1 : m.userData.rig.tiltW); } }, 130);
    sync("inside", Z.inside ? Z.inside.people : [], function (p) { return rig(p.look, p.look.mode, p.opt); }, function (m, p) { pose(m, p.x, p.y, p.a, { o: p, sit: p.sit ? (p.h > .05 ? "chair" : true) : false, wave: p.wave > 0, dance: !!p.dance, cheer: !!p.cheer }, t); if (p.h) m.position.y += p.h; if (p.bag && !m.userData.bag) { m.userData.bag = 1; part(m, .24, .28, .1, p.bag, .04, .5, .36); } }, 80);
    sync("cameo", Z.cameo ? [Z.cameo] : [], function (n) { return rig(n.look, "coat"); }, function (m, n) { pose(m, n.x, n.y, n.a, { sit: "chair", sp: 0 }, t); });
    sync("foes", Z.foes, foeMesh, function (m, f) { if (m.userData.rig) pose(m, f.x, f.y, f.a, { o: f, wind: f.st === "wind", tired: f.st === "tired" && f.k === "sly", fall: f.st === "tired" && f.k !== "sly" }, t); else if (f.k === "shade") { m.position.set(f.x, Math.sin(t * 3 + f.x) * .15, f.y); m.rotation.y = -f.a; m.userData.core.material.color.setHex(f.flash > 0 ? 0xffffff : f.frozen > 0 ? 0x6d5bd0 : 0x140a2e); m.userData.core.scale.set(1 + Math.sin(t * 6) * .08, 1, 1 + Math.cos(t * 5) * .08); } else { m.position.set(0, 0, 0); m.userData.segs.forEach(function (s, q) { s.position.set(f.x - Math.cos(f.a) * q * 1.3 + Math.sin(t * 4 + q * .8) * .7 * Math.sin(f.a), 1 + Math.sin(t * 3 + q) * .4, f.y - Math.sin(f.a) * q * 1.3 - Math.sin(t * 4 + q * .8) * .7 * Math.cos(f.a)); }); m.userData.segs[0].rotation.y = -f.a; } });
    var peers = Object.keys(Z.net.peers).map(function (id) { return Z.net.peers[id]; }).filter(function (r) { return r.x != null; });
    sync("peers", peers, function (r) { var g = new T.Group(); g.userData.key = ""; return g; }, function (m, r) { var key = r.char + ":" + (r.outfit || 0) + ":" + (r.veh || "") + ":" + (r.fitS || ""); if (m.userData.key !== key) { while (m.children.length) m.remove(m.children[0]); m.userData.key = key; m.userData.p = rig(Z.wardrobe ? Z.wardrobe.peerLook(Z.charOf(r.char), r.fitS) : Z.charOf(r.char), D.OUTFITS[r.outfit || 0].mode); m.add(m.userData.p); m.userData.v = r.veh ? vehicle(r.veh, "#22d3ee") : null; if (m.userData.v) m.add(m.userData.v); }
      var seat = m.userData.v ? m.userData.v.userData.seat : null; if (m.userData.v) vmove(m.userData.v, { x: r.x, y: r.y, a: r.a, speed: r.ts || 0 }, t, r.z ? 38 : 0); m.userData.p.visible = true; pose(m.userData.p, r.x, r.y, r.a, { o: r, sit: r.emote === "sit", ride: m.userData.v ? seat || 0 : null, anc: m.userData.v ? m.userData.v.userData.anc : null, ry: m.userData.v ? m.userData.v.position.y : 0, veh: r.veh || "", vsp: r.ts || 0, stand: r.veh === "skate", dance: r.emote === "dance", wave: r.emote === "wave", cheer: r.emote === "cheer", sad: r.emote === "sad" }, t); }, 400);
    sync("places", Z.intro && Z.intro.on ? [] : Z.placeList, function (p) { var col = p.role === "food" ? 0xfb923c : p.role === "home" ? 0x60a5fa : p.role === "class" ? 0xa78bfa : p.role === "shop" || p.role === "bank" ? 0x4ade80 : p.role === "heal" ? 0xf87171 : 0xfde047, m = ring(col, 2); m.rotation.x = Math.PI / 2; var gl2 = new T.Mesh(geo.disc || (geo.disc = new T.CircleGeometry(2, 20)), mat(col, "t")); gl2.rotation.x = Math.PI; m.add(gl2); return m; }, function (m, p) { m.position.set(p.mx, .15 + Math.sin(t * 3 + p.mx) * .05, p.my); }, 140);
    var toks = []; for (i = 0; i < Z.tokens.length; i++) if (!P.tokens[i]) toks.push(Z.tokens[i]);
    if (Z.intro && Z.intro.on) toks = []; /* no pickups in the opening film */
    sync("tokens", toks, function () { var m = new T.Mesh(geo.kola || (geo.kola = new T.IcosahedronGeometry(.34, 1)), mat(0x9a3412)); m.scale.set(1, .75, .8); return m; }, function (m, o) { m.position.set(o.x, .9 + Math.sin(t * 3 + o.x) * .15, o.y); m.rotation.y = t * 2; }, 90);
    sync("drops", Z.drops.filter(function (d) { return P.flags["d" + d.i] !== P.day; }), function (d) { return new T.Mesh(box(.5, .6, .5), mat({ water: 0x7dd3fc, pie: 0xfdba74, card: 0x4ade80, glucose: 0xfde047, agbo: 0x86efac }[d.k])); }, function (m, o) { m.position.set(o.x, .8 + Math.sin(t * 4 + o.y) * .12, o.y); m.rotation.y = t * 1.5; }, 90);
    sync("pocketDrops", Z.inv && !Z.inside ? Z.inv.ground : [], function (g) { var c = parseInt(String(Z.inv.def(g.id).col || "#94a3b8").slice(1), 16) || 0x94a3b8, grp = new T.Group(), b = new T.Mesh(box(.42, .3, .32), mat(0xf5e6c8)), l = new T.Mesh(box(.44, .14, .34), mat(c)); b.position.y = .15; l.position.y = .2; grp.add(b); grp.add(l); return grp; }, function (m, o) { m.position.set(o.x, .02 + Math.abs(Math.sin(t * 2.4 + o.x)) * .06, o.y); m.rotation.y = t * .8 + o.y; }, 90); /* things dropped from your pockets (samaru-inv.js) */
    sync("hazards", Z.hazards, function (h) { var m; if (h.k === "pothole") { m = new T.Mesh(geo.pot || (geo.pot = new T.CircleGeometry(1.1, 9)), mat(0x241c14)); m.rotation.x = -Math.PI / 2; m.position.set(h.x, .09, h.y); } else { m = new T.Group(); part(m, 3.2, .04, .9, 0x17120d, 0, .09); part(m, .6, .12, 1, 0x8b8378, -1.9, .1); part(m, .6, .12, 1, 0x8b8378, 1.9, .1); m.position.set(h.x, 0, h.y); m.rotation.y = -h.a; } return m; }, function () {}, 110);
    sync("props", Z.inside ? [] : (Z.props || []), function (p) { var g = new T.Group(); (p.parts || []).forEach(function (q) { part(g, q[0], q[1], q[2], q[3], q[4], q[5], q[6], q[7]); }); return g; }, function (m, p) { m.position.set(p.x, (p.z || 0) + (p.bob ? Math.abs(Math.sin(t * p.bob + p.x)) * .08 : 0), p.y); m.rotation.y = p.spin ? t * p.spin : -(p.a || 0); m.visible = !p.hidden; }, 240); /* simple box-built things from the story systems (samaru-kit.js): stoves, benches, the cliff tower, statues, a football */
    var qs = []; if (Z.quest) qs.push(Z.quest); if (P.job && P.job.kind === "lost") qs.push(P.job.hide);
    sync("quest", qs, function () { var m = new T.Mesh(geo.gem || (geo.gem = new T.OctahedronGeometry(.5)), mat(0xfde047, "b")); return m; }, function (m, o) { var near = Math.hypot(o.x - me.x, o.y - me.y) < 40; m.visible = near; m.position.set(o.x, 1 + Math.sin(t * 5) * .2, o.y); m.rotation.y = t * 3; }, 60);
    sync("gates", Z.race ? Z.race.gates.slice(Z.race.gate, Z.race.gate + 3) : [], function () { return ring(0xfde047, 5); }, function (m, g) { m.position.set(g.x, me.alt > .05 ? 38 : 4.4, g.y); m.rotation.y = -g.a + Math.PI / 2; var first = g === Z.race.gates[Z.race.gate]; m.scale.setScalar(first ? 1 + Math.sin(t * 6) * .05 : .8); }, 600);
    sync("tele", Z.tele, function (tl) { var m = new T.Mesh(geo.tele || (geo.tele = new T.CircleGeometry(1, 20)), new T.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: .4, depthWrite: false })); m.rotation.x = -Math.PI / 2; m.scale.setScalar(tl.r); return m; }, function (m, tl) { m.position.set(tl.x, .12, tl.y); m.material.opacity = tl.done ? .9 : .2 + Math.min(1, tl.t / tl.at) * .5; m.material.color.setHex(tl.done ? 0xffffff : 0xef4444); });
    sync("shots", Z.shots, function (s) { return s.mine ? new T.Mesh(box(.7, .12, .3), mat(0xe11d48)) : new T.Mesh(geo.orb || (geo.orb = new T.SphereGeometry(.45, 8, 6)), mat(0xc084fc, "b")); }, function (m, s) { m.position.set(s.x, 1.1, s.y); if (s.mine) m.rotation.y = s.spin || 0; });
    Z.lod.farEnd(); void dk;
  }

  // World point to the HUD's 960×540 logical space. Returns null when behind the camera.
  R.project = function (x, h, y) {
    tmpV.set(x, h, y).project(camera); if (tmpV.z > 1 || tmpV.z < -1) return null;
    var w = stage.clientWidth, hh = stage.clientHeight, sc = Math.min(w / 960, hh / 540), ox = (w - 960 * sc) / 2, oy = (hh - 540 * sc) / 2;
    return { x: ((tmpV.x * .5 + .5) * w - ox) / sc, y: ((-tmpV.y * .5 + .5) * hh - oy) / sc };
  };
  function controls(cv) { // click to capture the mouse and look freely (Esc releases); drag also works; wheel zooms
    var id = null, lx = 0, ly = 0, moved = 0;
    cv.addEventListener("pointerdown", function (e) { if (Z.mode !== "play" || e.pointerType !== "mouse") return; id = e.pointerId; lx = e.clientX; ly = e.clientY; moved = 0; });
    window.addEventListener("pointermove", function (e) { if (R.locked || e.pointerId !== id) return; R.yaw += (e.clientX - lx) * .006 * (Z.lookSens || 1); R.pitch = S.clamp(R.pitch + (e.clientY - ly) * .004 * (Z.lookSens || 1) * (Z.invertY ? -1 : 1), .06, 1.2); moved += Math.abs(e.clientX - lx) + Math.abs(e.clientY - ly); lx = e.clientX; ly = e.clientY; R.manual = 2.5; });
    function up(e) { if (e.pointerId !== id) return; id = null; if (e.pointerType === "mouse" && moved < 6 && Z.mode === "play" && !Z.api.overlayOpen() && !Z.bigOpen() && cv.requestPointerLock) { try { var pr = cv.requestPointerLock(); if (pr && pr.catch) pr.catch(function () {}); } catch (err) {} } }
    window.addEventListener("pointerup", up); window.addEventListener("pointercancel", function (e) { if (e.pointerId === id) id = null; });
    document.addEventListener("pointerlockchange", function () { R.locked = document.pointerLockElement === cv; if (R.locked && !R.told) { R.told = 1; Z.toast("Mouse look is on. <b>Click</b> to hit, <b>Esc</b> to free the mouse."); } });
    document.addEventListener("mousemove", function (e) { if (!R.locked) return; R.yaw += e.movementX * .0026 * (Z.lookSens || 1); R.pitch = S.clamp(R.pitch + e.movementY * .002 * (Z.lookSens || 1) * (Z.invertY ? -1 : 1), .06, 1.2); R.manual = 1.6; });
    document.addEventListener("mousedown", function (e) { if (R.locked && e.button === 0) Z.mouseHit = true; });
    cv.addEventListener("wheel", function (e) { if (Z.mode !== "play") return; e.preventDefault(); R.zoom = S.clamp((R.zoom || 1) * (e.deltaY > 0 ? 1.1 : .9), .55, 2.4); }, { passive: false });
  }
  R.turn = function (d) { R.yaw += d; R.manual = 1.2; };
  R.info = function () { var i = renderer.info; return { calls: i.render.calls, tris: i.render.triangles, geo: i.memory.geometries, tex: i.memory.textures, prog: i.programs ? i.programs.length : 0 }; };
})();
