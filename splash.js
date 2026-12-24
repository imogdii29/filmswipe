/* Start-Animation: Die Kamera steht still und filmt ganz nah, wie Popcorn in Zeitlupe fällt. Dann zoomt sie nur raus: Der Eimer fängt,
   was in die Mitte fällt, der Rest fällt vorbei. Ist er voll, hüpft er in die Mitte, darunter erscheint „FilmSwipe“.
   Gezeichnet wird alles in EINE Leinwand, wenn möglich in einem eigenen Worker: So ruckelt nichts, während app.js noch lädt.
   Safari/iPhone taktet Worker unregelmäßig: dort läuft sie direkt auf der Seite, und die App startet erst danach (window.fsCalm).
   (Einzelne DOM-Elemente pro Popcorn waren viel zu langsam.) Antippen überspringt sie. Lädt sich die App direkt nach dem Start
   selbst neu (z. B. nach dem Login), kommt sie nicht nochmal. */
/* iPhone, App vom Startbildschirm: iOS meldet die Höhe manchmal ohne den Bereich hinter der Insel, dann bliebe unten ein Streifen frei.
   Liegt die App hinter der Insel (oberer Rand > 0), gilt deshalb die echte Bildschirmhöhe. */
(() => {
  if (!navigator.standalone) return;
  const fit = () => {
    const p = document.createElement('div'); p.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top,0px)'; document.documentElement.append(p);
    const inset = p.offsetHeight; p.remove();
    const full = inset > 0 && innerWidth < innerHeight && screen.height - innerHeight <= inset + 1 ? Math.max(screen.height, innerHeight) : 0;
    if (full) document.documentElement.style.setProperty('--apph', full + 'px'); else document.documentElement.style.removeProperty('--apph');
  };
  fit(); addEventListener('resize', fit); addEventListener('pageshow', fit); setTimeout(fit, 400);
})();
(() => {
  const root = document.getElementById('splash'); if (!root) return;
  try{
    const last = +sessionStorage.getItem('fs_splash') || 0;
    sessionStorage.setItem('fs_splash', Date.now());
    if (Date.now() - last < 15000) return root.remove();
  }catch{}
  if (!root.animate) return root.remove();

  /* Läuft im Worker oder (ältere Handys) direkt auf der Seite – darf deshalb nichts von außen benutzen */
  function engine(cv, o, tell){
    const {W, H, B, top, down, D, TOT, LAG, SLOW, HIT, FULL, JUMP, LAND, WORD} = o, U = B / 200, BH = 236 * U, left = (W - B) / 2;   // U = eine Einheit der Zeichnung (200 × 236)
    const c = cv.getContext('2d');
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, r = (a, b) => a + rnd() * (b - a);
    const sheet = (w, h, k, draw) => { const q = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(Math.ceil(w * k), Math.ceil(h * k)) : Object.assign(document.createElement('canvas'), {width:Math.ceil(w * k), height:Math.ceil(h * k)}); const x = q.getContext('2d'); x.scale(k, k); x.lineCap = 'round'; draw(x); return q.transferToImageBitmap ? q.transferToImageBitmap() : q };      // fertiges Bild statt Leinwand: lässt sich viel schneller zeichnen
    const grad = (g, ...s) => { s.forEach(([p, f]) => g.addColorStop(p, f)); return g };
    const Z = U * D * 2.4;                                       // Bilder etwas größer anlegen, die Kamera ist nah dran

    /* --- Zeichnungen --- */
    // Jedes Popcorn wird ausgewürfelt: Blasen in verschiedenen Größen mit Licht, Schatten in den Falten, Butterflecken und braunen Schalenresten
    const ball = (x, a, b, q, warm) => {
      x.fillStyle = grad(x.createRadialGradient(a + q * .12, b + q * .16, q * .55, a + q * .12, b + q * .16, q * 1.28), [0, 'rgba(122,66,10,.55)'], [1, 'rgba(122,66,10,0)']); x.beginPath(); x.arc(a + q * .12, b + q * .16, q * 1.28, 0, 7); x.fill();
      x.fillStyle = grad(x.createRadialGradient(a - q * .35, b - q * .42, 0, a - q * .1, b - q * .1, q * 1.12), [0, '#fffef8'], [.42, warm ? '#fff3cd' : '#fff9e8'], [.76, warm ? '#fbdc92' : '#fbe9bd'], [1, warm ? '#dc9f3f' : '#e2b566']); x.beginPath(); x.arc(a, b, q, 0, 7); x.fill();
    };
    const corn = (n, spread, big, hull) => sheet(60, 60, Z, x => {
      const L = [], a0 = r(0, 7);
      for (let i = 0; i < n; i++){ const a = a0 + i / n * 6.283 + r(-.45, .45), d = spread * r(.55, 1.1), q = big * r(.6, 1.12); L.push([Math.cos(a) * d, Math.sin(a) * d * r(.7, 1), q]) }
      for (let i = 0; i < 3; i++) L.push([r(-6, 6), r(-6, 6), big * r(.75, 1.1)]);
      const m = Math.max(...L.map(([a, b, q]) => Math.hypot(a, b) + q)); x.translate(30, 30); x.scale(27 / m, 27 / m);
      L.forEach(([a, b, q]) => { x.fillStyle = 'rgba(30,15,6,.2)'; x.beginPath(); x.arc(a, b, q + 1.8, 0, 7); x.fill() });       // dunkler Saum trennt Stücke, die sich überdecken
      L.forEach(([a, b, q]) => { x.fillStyle = '#c98a30'; x.beginPath(); x.arc(a, b, q + .7, 0, 7); x.fill() });
      x.globalCompositeOperation = 'source-atop';
      L.forEach(([a, b, q]) => {
        const warm = rnd() < .4; ball(x, a, b, q, warm);
        for (let k = 4 + rnd() * 5 | 0; k--;){ const w = r(0, 6.283), e = q * r(.3, .85); ball(x, a + Math.cos(w) * e, b + Math.sin(w) * e, q * r(.13, .36), warm) }
        x.fillStyle = 'rgba(255,255,255,.75)'; x.beginPath(); x.ellipse(a - q * .38, b - q * .45, q * .2, q * .11, -.7, 0, 7); x.fill();
        if (rnd() < .45){ const g = q * r(.35, .6), u = a + r(-.4, .4) * q, v = b + r(-.2, .5) * q; x.fillStyle = grad(x.createRadialGradient(u, v, 0, u, v, g), [0, 'rgba(255,190,40,.5)'], [1, 'rgba(255,190,40,0)']); x.beginPath(); x.arc(u, v, g, 0, 7); x.fill() }
      });
      x.strokeStyle = 'rgba(168,100,26,.5)'; x.lineWidth = .9;
      for (let i = 0; i < 2; i++){ const a = r(-12, 12), b = r(-12, 12); x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + r(-4, 4), b + r(1, 5), a + r(-8, 8), b + r(-3, 5)); x.stroke() }
      for (let i = 0; i < hull; i++){ x.save(); x.translate(r(-16, 16), r(-14, 16)); x.rotate(r(0, 6.283)); const w = r(4.5, 8); x.fillStyle = grad(x.createLinearGradient(-w, 0, w, 0), [0, '#7a3d0c'], [.5, '#c4761f'], [1, '#8d4a12']); x.beginPath(); x.moveTo(-w, 0); x.quadraticCurveTo(0, -w * .75, w, 0); x.quadraticCurveTo(0, -w * .2, -w, 0); x.fill(); x.restore() }
    });
    const CORN = [corn(6, 15, 11, 1), corn(8, 17, 9.5, 2), corn(5, 13, 13, 0), corn(9, 18, 8, 1), corn(7, 19, 9, 1), corn(4, 14, 12, 1), corn(10, 16, 7.5, 0), corn(6, 20, 8.5, 2), corn(5, 17, 11, 1), corn(7, 13, 10, 0), corn(3, 15, 11, 1), corn(8, 14, 12, 1)];
    const KERN = [0, 1].map(k => sheet(60, 60, Z * .6, x => {                                          // ungepopptes Korn
      x.translate(30, 30); x.fillStyle = grad(x.createRadialGradient(-7, -9, 1, 0, 2, 30), [0, '#ffe59a'], [.35, k ? '#f0a52a' : '#f7b93c'], [1, '#8f4d0e']);
      x.beginPath(); x.moveTo(0, 27); x.bezierCurveTo(-13, 19, -25, -2, -17, -17); x.bezierCurveTo(-9, -28, 9, -28, 17, -17); x.bezierCurveTo(25, -2, 13, 19, 0, 27); x.fill();
      x.fillStyle = 'rgba(255,250,225,.8)'; x.beginPath(); x.ellipse(0, 17, 5, 7, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.7)'; x.beginPath(); x.ellipse(-8, -13, 5, 2.6, -.6, 0, 7); x.fill();
    }));
    const dim = f => CORN.map(q => sheet(60, 60, Z * .55, x => { x.drawImage(q, 0, 0, 60, 60); x.globalCompositeOperation = 'source-atop'; x.fillStyle = `rgba(34,18,10,${f})`; x.fillRect(0, 0, 60, 60) })), DIM = dim(.62), MID = dim(.3);   // weiter hinten: dunkler
    const pick = a => a[rnd() * a.length | 0], any = () => { const k = rnd(); return k < .07 ? [pick(KERN), r(13, 18)] : k < .27 ? [pick(CORN), r(20, 31)] : k < .8 ? [pick(CORN), r(34, 50)] : [pick(CORN), r(52, 68)] };
    const back = sheet(200, 236, Z, x => { x.fillStyle = '#8f1f19'; x.fill(new Path2D('M8 44Q20 20 32 30Q44 14 56 26Q67 12 78 25Q89 11 100 25Q111 11 122 25Q133 12 144 26Q156 14 168 30Q180 20 192 44L180 70H20Z')) });
    const front = sheet(200, 236, Z, x => {
      x.save(); x.clip(new Path2D('M8 44Q20 28 32 42Q44 26 56 40Q67 25 78 40Q89 25 100 40Q111 25 122 40Q133 25 144 40Q156 26 168 42Q180 28 192 44L167 218Q165 232 151 232H49Q35 232 33 218Z'));
      for (let i = 0; i < 7; i++){ const a = 8 + i * 184 / 7, b = a + 184 / 7 + .4, k = 34 + i * 132 / 7, d = k + 132 / 7 + .4; x.fillStyle = i % 2 ? '#fff4e2' : '#ff4b3e'; x.fill(new Path2D(`M${a} 20L${b} 20L${d} 236L${k} 236Z`)) }
      x.fillStyle = grad(x.createLinearGradient(0, 24, 0, 68), [0, 'rgba(74,8,5,.38)'], [1, 'rgba(74,8,5,0)']); x.fillRect(0, 24, 200, 44);
      x.fillStyle = grad(x.createLinearGradient(0, 0, 200, 0), [0, 'rgba(74,8,5,.5)'], [.22, 'rgba(255,255,255,.12)'], [.55, 'rgba(0,0,0,0)'], [1, 'rgba(74,8,5,.55)']); x.fillRect(0, 0, 200, 236); x.restore();
      x.fillStyle = '#1a1516'; x.beginPath(); x.arc(100, 134, 37, 0, 7); x.fill();
      x.strokeStyle = '#ffc247'; x.lineWidth = 2.5; x.beginPath(); x.arc(100, 134, 31.5, 0, 7); x.stroke();
      x.fillStyle = '#ffc247'; x.fill(new Path2D('M91 119.5Q91 115 95 117L119 131Q123 134 119 137L95 151Q91 153 91 148.5Z'));
    });

    /* --- Bewegung: Schlüsselbilder [Zeit, Werte …, Kurve bis zum nächsten] --- */
    const bez = (x1, y1, x2, y2) => p => { let t = p; for (let i = 0; i < 6; i++){ const u = 1 - t, x = 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t - p, d = 3 * u * u * x1 + 6 * u * t * (x2 - x1) + 3 * t * t * (1 - x2); if (Math.abs(x) < 1e-4 || !d) break; t -= x / d } const u = 1 - t; return 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t };
    const UP = bez(.15, .6, .5, 1), DN = bez(.5, 0, .85, .4), IO = bez(.42, 0, .58, 1);
    const at = (kf, t, n) => { let i = 0; while (i < kf.length - 1 && kf[i + 1][0] <= t) i++; const a = kf[i], b = kf[i + 1]; if (!b || t <= a[0]) return a; let p = (t - a[0]) / (b[0] - a[0]); if (a[n + 1]) p = a[n + 1](p); const v = [t]; for (let k = 1; k <= n; k++) v[k] = a[k] + (b[k] - a[k]) * p; return v };
    const V = H * .00125 / U, from = (y, land, v = 1) => y - V * v * land;     // gleichmäßiger Fall: Wo ist ein Stück bei 0 ms, das bei „land“ auf Höhe y ankommt?
    const rain = [], pop = [], side = [], rim = [], far = [], fly = (kf, to, [img, size] = any()) => to.push({kf, size, img});
    const edge = (W / U - 200) / 2, wide = Math.max(1, W / U / 440), gold = i => i * .61803 % 1;
    const gust = u => 75 * Math.sin(u * 17) + 45 * Math.sin(u * 41 + 1);                             // mal kommt mehr, mal weniger
    const drop = (x, v, land, to, what) => { const end = land + (H - top - down) / U / (V * v) + 80, a = r(0, 360), spin = r(-.45, .45), dx = r(-14, 14); fly([[0, x - dx, from(0, land, v), a], [end, x + dx, from(0, land, v) + V * v * end, a + spin * end]], to, what) };
    // 0. weit hinten: klein, dunkler, langsamer, über die ganze Breite
    for (let i = 0, n = Math.min(420, 150 * wide); i < n; i++) drop(-edge + rnd() * (200 + 2 * edge), r(.62, .8), i / n * (FULL + 250) + r(-60, 60), far, [pick(DIM), r(13, 30)]);
    // dahinter: überall, auch in der Nahaufnahme
    for (let i = 0, n = Math.min(420, 165 * wide); i < n; i++){ const u = i / n; drop(-edge + rnd() * (200 + 2 * edge), r(.8, .95), u * (FULL + 130) + gust(1 - u) + r(-60, 60), rain, rnd() < .1 ? [pick(KERN), r(11, 15)] : [pick(MID), r(20, 46)]) }
    // 1. fällt links und rechts am Eimer vorbei
    for (let i = 0, n = Math.min(420, 140 * wide); i < n; i++){ const q = 24 + rnd() * (edge + 8), u = i / n; drop(rnd() < .5 ? 200 + q : -q, r(.88, 1.18), 110 + u * (FULL - 30) + gust(u) + r(-50, 50), rain) }
    // füllt den Eimer (verschwindet hinter der Vorderwand)
    let past = [];
    for (let i = 0; i < 72; i++){ const u = i / 72, land = Math.max(90, 110 + u * (HIT + 170) + gust(u) * .6 + r(-30, 30)), what = any(), m = 28 + what[1] * .45, tries = [0, 1, 2].map(() => m + rnd() * (200 - 2 * m)), room = v => Math.min(99, ...past.map(p => Math.abs(p - v))), x = tries.sort((p, q) => room(q) - room(p))[0]; past = [x, ...past].slice(0, 3); fly([[0, x + r(-10, 10), from(100, land), r(-260, 260)], [land, x, 100, 0]], pop, what) }
    // 2. der sichtbare Berg, von unten nach oben
    [[9, 30, 170, 47], [8, 31, 171, 34], [8, 36, 160, 21], [6, 50, 154, 8], [6, 56, 146, -5], [5, 68, 134, -16], [3, 84, 116, -25], [4, 26, 172, 41]].forEach(([n, a, b, y], row) => {
      const w = [...Array(n).keys()].map(k => gold(k + row * 3)), order = w.map(v => w.filter(u => u < v).length);       // Nachbarn landen nie direkt nacheinander
      order.forEach((j, k) => {
        const land = HIT + 240 + row % 7 * 64 + k * 64 / n + r(-14, 14), x = a + (n > 1 ? (b - a) * j / (n - 1) : 0) + r(-6, 6), yy = y + r(-6, 6), rot = r(-180, 180), hop = row > 6 ? r(2, 7) : 5 + row * 4 + r(0, 15), far = (x - 100) * r(.03, .1), up = 95 + hop * 1.9, turn = r(-28, 28);
        // im Flug liegt das Popcorn still; erst wenn die Packung aufkommt, hüpft es leicht hoch und wieder rein
        const h = LAND + r(0, 25), d = h + up * 2, e = d + 60 + hop * .6, z = e + 60 + hop * .6;
        fly([[0, x, from(yy, land), rot + r(-400, 400)], [land, x, yy, rot, UP], [land + 90, x + r(-4, 4), yy - r(16, 30), rot + r(-25, 25), DN], [land + 180, x, yy + 2, rot, UP], [land + 225, x, yy - 5, rot, DN], [land + 270, x, yy, rot],
          [h, x, yy, rot, UP], [h + up, x + far, yy - hop, rot + turn, DN], [d, x, yy + 1, rot, UP], [e, x, yy - hop * .18, rot + turn * .1, DN], [z, x, yy, rot]], row > 6 ? rim : pop, [pick(CORN), row > 6 ? r(24, 36) : row > 3 ? r(33, 47) : rnd() < .25 ? r(26, 36) : r(38, 60)]);
      });
    });
    // 3. ein paar prallen vom Rand ab und fliegen zur Seite weg
    for (let i = 0; i < 11; i++){
      const s = rnd() < .5 ? 1 : -1, x = 100 + s * r(92, 104), land = HIT + 60 + i * 54 + r(-40, 40), vx = s * r(.16, .34), vy = -r(.42, .62), a0 = r(0, 360), spin = s * r(.4, .9), kf = [[0, x, from(34, land), a0 - 300]];
      for (let m = 0; m <= 1080; m += 60) kf.push([land + m, x + vx * m, 34 + vy * m + .00155 * m * m, a0 + spin * m]);
      fly(kf, side);
    }
    /* Kamera [Zeit, Zoom]: steht still (Brennpunkt F knapp über dem Eimer) und zoomt einmal ruhig raus */
    const CAM = [[0, Math.log(2.6)], [SLOW, Math.log(2.6), bez(.6, 0, .2, 1)], [SLOW + 780, 0]], F = .45;
    /* Zeitlupe, solange die Kamera nah dran ist; läuft beim Rauszoomen weich auf normales Tempo hoch. LAG = dadurch verlorene Zeit */
    const world = t => t < SLOW ? .42 * t : t < SLOW + 600 ? .42 * t + .58 * (t - SLOW) ** 2 / 1200 : t - LAG;
    /* Packung: Höhe [Zeit, y] – 0 ist die Endposition. Springt hoch, fliegt ein Stück darüber hinaus und landet genau darauf */
    const GY = [[JUMP + 120, down, bez(.2, .62, .45, 1)], [JUMP + 500, -H * .1, bez(.5, 0, .85, .55)], [LAND, 0]];
    /* Form [Zeit, Breite, Höhe]: wackelt unter den Treffern, holt Schwung, streckt sich im Flug, federt die Landung ab */
    const GS = [[0, 1, 1]];
    for (let t = HIT - 300, i = 0; t < JUMP - 90; t += 75, i++) GS.push([t, i % 2 ? 1 : 1.028, i % 2 ? 1 : .972, IO]);
    GS.push([JUMP, 1, 1, IO], [JUMP + 120, 1.12, .86, bez(.2, .6, .4, 1)], [JUMP + 230, .94, 1.08, IO], [JUMP + 490, 1, 1, IO], [LAND, .965, 1.045, bez(.15, .6, .4, 1)], [LAND + 75, 1.1, .885, IO], [LAND + 210, .975, 1.03, IO], [LAND + 330, 1.01, .99, IO], [LAND + 430, 1, 1]);

    [...CORN, ...MID].forEach(q => { q.lo = sheet(60, 60, Z * .4, x => { x.imageSmoothingQuality = 'high'; x.drawImage(q, 0, 0, 60, 60) }) });   // kleine Fassung für den Blick von weiter weg
    /* m = [Breite, Höhe, x, y] – Skalierung und Verschiebung der Ebene in echten Pixeln */
    const piece = (p, t, m) => {
      const [, x, y, a] = at(p.kf, t, 3), s = p.size, X = m[2] + x * m[0], Y = m[3] + y * m[1], R = s * Math.max(m[0], m[1]);
      if (Y < -R || Y > cv.height + R || X < -R || X > cv.width + R) return;
      const w = a * Math.PI / 180, C = Math.cos(w) * s / 60, S = Math.sin(w) * s / 60;
      c.setTransform(C * m[0], S * m[1], -S * m[0], C * m[1], X, Y); c.drawImage(p.img.lo && s * m[0] < 26 * Z ? p.img.lo : p.img, -30, -30, 60, 60);
    };
    const draw = real => {
      const t = world(real);
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
      const z = Math.exp(at(CAM, real, 1)[1]), cy = F + (.5 - F) / z, gy = at(GY, t, 1)[1], [, sx, sy] = at(GS, t, 2), q = z * D;
      const wx = x => (W / 2 + (x - W / 2) * z) * D, wy = y => (H / 2 + (y - cy * H) * z) * D;      // Welt → Pixel
      const M0 = [q * U, q * U, wx(left), wy(top + down)];                                             // Ebene am Boden
      const M = [q * U * sx, q * U * sy, wx(left + B * (1 - sx) / 2), wy(top + gy + BH * (1 - sy))];     // Eimer, steht auf seiner Unterkante
      const part = img => { c.setTransform(M[0], 0, 0, M[1], M[2], M[3]); c.drawImage(img, 0, 0, 200, 236) };
      far.forEach(p => piece(p, t, M0)); rain.forEach(p => piece(p, t, M0)); part(back); pop.forEach(p => piece(p, t, M)); part(front); rim.forEach(p => piece(p, t, M)); side.forEach(p => piece(p, t, M0));
    };
    const next = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : f => setTimeout(() => f(performance.now()), 16);
    /* Erst alle Bilder einmal unsichtbar zeichnen (lädt sie in die Grafikkarte), dann die Uhr starten. Hängt ein Bild,
       läuft die Uhr höchstens 40 ms weiter: Die Bewegung wird kurz langsamer, springt aber nie. */
    let warm = 0, prev = 0, t = 0; const cues = [['glow', JUMP + LAG], ['word', WORD], ['end', TOT]];
    const frame = now => {
      if (warm < 3){
        if (!warm){ c.globalAlpha = .01; [back, front, ...KERN, ...DIM, ...CORN, ...MID].forEach(q => { c.drawImage(q, 0, 0, 60, 60); if (q.lo) c.drawImage(q.lo, 0, 0, 60, 60) }); c.globalAlpha = 1 }
        warm++; prev = now; draw(0); return next(frame);
      }
      t = Math.min(TOT, t + Math.min(40, Math.max(0, now - prev))); prev = now; draw(t);
      while (cues.length && t >= cues[0][1]) tell(cues.shift()[0]);
      if (t < TOT) next(frame);
    };
    next(frame);
  }

  const SAFARI = 'GestureEvent' in window;
  const W = root.clientWidth, H = root.clientHeight, B = Math.min(190, W * .44, H * .26), BH = B * 1.18, top = H * .45 - BH / 2;
  const o = {W, H, B, top, down:H * .93 - BH - top, D:Math.min(SAFARI ? 1.75 : 2, window.devicePixelRatio || 1), SLOW:600, HIT:620, FULL:1350, JUMP:1430, LAND:2140};
  o.LAG = .58 * (o.SLOW + 300); o.TOT = 2760 + o.LAG;           // HIT/FULL/JUMP/LAND zählen in „Popcorn-Zeit“, SLOW/TOT in echter Zeit
  o.WORD = o.LAND + 30 + o.LAG;                                   // die Schrift ploppt mit der Landung rein
  const glow = document.createElement('div'); glow.className = 'sp-glow';
  const cv = document.createElement('canvas'); cv.className = 'sp-cv'; cv.width = Math.round(W * o.D); cv.height = Math.round(H * o.D);
  [glow, cv].forEach(x => { x.style.width = W + 'px'; x.style.height = H + 'px' });      // feste Maße: Ändert das iPhone beim Start die Höhe, verzerrt sich nichts
  const word = document.createElement('div'); word.className = 'sp-w'; word.style.top = top + BH + H * .035 + 'px'; word.style.fontSize = Math.min(50, W * .125) + 'px';
  [...'FilmSwipe'].forEach((ch, i) => { const s = document.createElement('span'); s.textContent = ch; if (i > 3) s.className = 'r'; word.append(s) });
  root.append(glow, cv, word);

  const dom = {glow:[glow.animate([{opacity:0}, {opacity:1}], {duration:700, fill:'both', easing:'ease-out'})], word:[...word.children].map((s, i) => s.animate([
    {offset:0, opacity:0, transform:'translateY(46px) scale(.4,.5)', easing:'cubic-bezier(.2,.7,.4,1)'}, {offset:.42, opacity:1, transform:'translateY(-13px) scale(.96,1.12)', easing:'ease-in-out'},
    {offset:.64, opacity:1, transform:'translateY(4px) scale(1.08,.9)', easing:'ease-in-out'}, {offset:.83, opacity:1, transform:'translateY(-2px) scale(.99,1.03)', easing:'ease-in-out'}, {offset:1, opacity:1, transform:'none'}
  ], {duration:420, delay:i * 20, fill:'both'}))};
  Object.values(dom).flat().forEach(a => a.pause());
  /* Die Leinwand gibt den Takt vor und ruft: Schein an, Schrift rein, fertig */
  let finish; const ended = new Promise(f => finish = f);
  const tell = cue => cue === 'end' ? finish() : dom[cue].forEach(a => a.play());

  let worker = null;
  const local = () => engine(cv, o, tell);
  if (!SAFARI && cv.transferControlToOffscreen && window.Worker){
    try{
      const url = URL.createObjectURL(new Blob([`onmessage = e => (${engine})(e.data.cv, e.data.o, postMessage)`], {type:'text/javascript'}));
      worker = new Worker(url); worker.onmessage = e => tell(e.data);
      const off = cv.transferControlToOffscreen(); worker.postMessage({cv:off, o}, [off]);
    }catch{ if (!worker) local() }
  } else local();

  /* Ende: erst wenn die Animation durch UND die App geladen ist */
  let over = false;
  const out = () => {
    if (over) return; over = true; root.style.pointerEvents = 'none';
    const E = {duration:300, fill:'forwards', easing:'cubic-bezier(.4,0,.8,.6)'};
    root.animate([{opacity:1}, {opacity:0}], E);
    [cv, word].forEach(x => x.animate([{transform:'none'}, {transform:'scale(1.12)'}], E));       // nur der Inhalt wächst, der Rahmen bleibt im Handyformat
    setTimeout(() => { root.remove(); worker?.terminate() }, 330);
  };
  /* Safari: App-Dateien erst starten, wenn das letzte Bild steht (oder angetippt wurde) */
  let go; if (SAFARI) window.fsCalm = new Promise(f => go = f);
  ended.then(() => go?.());
  const ready = new Promise(f => window.fsLoaded = f);           // ruft index.html, sobald alle App-Dateien gelaufen sind
  Promise.all([ended, ready]).then(out);
  root.addEventListener('pointerdown', () => { go?.(); ready.then(out) });
  setTimeout(() => { go?.(); ready.then(out) }, 6000);           // Netz, falls der Browser Animationen anhält
})();
