/* Start-Animation: Popcorn fällt durchs Bild, der Eimer wird von unten rechts hindurchgeschwungen und losgelassen, fliegt hoch, fällt und landet auf seinem Platz.
   Darunter blendet „FilmSwipe“ weich ein. Zum Schluss fährt die Kamera in den Play-Knopf, das Dreieck wird zum Fenster in die App. Der Schwung ist eine feste Kurve, Flug und Landung sind gerechnet; das Popcorn fällt, wird mitgerissen und hüpft beim Aufprall.
   Gezeichnet wird alles in EINE Leinwand, wenn möglich in einem eigenen Worker: So ruckelt nichts, während app.js noch lädt.
   Safari/iPhone taktet Worker unregelmäßig: dort läuft sie direkt auf der Seite, und die App startet erst danach (window.fsCalm).
   Antippen überspringt sie. Lädt sich die App direkt nach dem Start selbst neu (z. B. nach dem Login), kommt sie nicht nochmal. */
/* iPhone, App vom Startbildschirm: iOS meldet die Höhe manchmal ohne den Bereich hinter der Insel, dann bliebe unten ein Streifen frei.
   Liegt die App hinter der Insel (oberer Rand > 0), gilt deshalb die echte Bildschirmhöhe. */
(() => {
  if (!navigator.standalone) return;
  const fit = () => {
    const p = document.createElement('div'); p.style.cssText = 'position:fixed;visibility:hidden;height:env(safe-area-inset-top,0px)'; document.documentElement.append(p);
    const inset = p.offsetHeight; p.remove();
    const full = inset > 0 && innerWidth < innerHeight && screen.height - innerHeight <= inset + 1 ? Math.max(screen.height, innerHeight) : 0;
    /* iOS legt bei Startbildschirm-Apps selbst einen Weichzeichner über den oberen Rand, der bis etwa 38px unter die Insel reicht (WebKit-Fehler 301994).
       Abschalten geht nicht, deshalb rutscht die Kopfzeile bei „Für dich“ darunter (style.css: --iob) */
    document.documentElement.style.setProperty('--iob', inset > 0 ? '20px' : '0px');
    if (full) document.documentElement.style.setProperty('--apph', full + 'px'); else document.documentElement.style.removeProperty('--apph');
  };
  fit(); addEventListener('resize', fit); addEventListener('pageshow', fit); setTimeout(fit, 400);
})();
(() => {
  let isGone; window.fsGone = new Promise(f => isGone = f);      // Intro ganz weg → erst dann darf die App schwere Arbeit im Hintergrund anfangen
  const root = document.getElementById('splash'); if (!root) return isGone();
  try{
    const last = +sessionStorage.getItem('fs_splash') || 0;
    sessionStorage.setItem('fs_splash', Date.now());
    if (Date.now() - last < 15000){ isGone(); return root.remove() }
  }catch{}
  if (!root.animate){ isGone(); return root.remove() }

  /* Läuft im Worker oder (ältere Handys) direkt auf der Seite – darf deshalb nichts von außen benutzen */
  function engine(cv, o, tell){
    const {W, H, B, top, D, IN, CUT} = o, U = B / 200, left = (W - B) / 2;   // U = eine Einheit der Zeichnung (200 × 236)
    const c = cv.getContext('2d');
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, r = (a, b) => a + rnd() * (b - a);
    const sheet = (w, h, k, draw) => { const q = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(Math.ceil(w * k), Math.ceil(h * k)) : Object.assign(document.createElement('canvas'), {width:Math.ceil(w * k), height:Math.ceil(h * k)}); const x = q.getContext('2d'); x.scale(k, k); x.lineCap = 'round'; draw(x); return q.transferToImageBitmap ? q.transferToImageBitmap() : q };      // fertiges Bild statt Leinwand: lässt sich viel schneller zeichnen
    const grad = (g, ...s) => { s.forEach(([p, f]) => g.addColorStop(p, f)); return g };
    const Z = U * D * 1.2;                                       // Bilder etwas größer anlegen: Am Anfang ist die Kamera näher dran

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
    const dim = f => CORN.map(q => sheet(60, 60, Z * .55, x => { x.drawImage(q, 0, 0, 60, 60); x.globalCompositeOperation = 'source-atop'; x.fillStyle = `rgba(34,18,10,${f})`; x.fillRect(0, 0, 60, 60) })), DIM = dim(.62), MID = dim(.3), BACK = CORN.map(q => sheet(60, 60, Z, x => { x.drawImage(q, 0, 0, 60, 60); x.globalCompositeOperation = 'source-atop'; x.fillStyle = 'rgba(70,32,8,.26)'; x.fillRect(0, 0, 60, 60) }));   // weiter hinten: dunkler
    const SOFT = CORN.slice(0, 5).map(q => sheet(60, 60, .3, x => { x.imageSmoothingQuality = 'high'; x.drawImage(q, 0, 0, 60, 60) }));          // ganz vorn: unscharf
    const pick = a => a[rnd() * a.length | 0];
    const SHADE = sheet(190, 28, Z, x => { x.scale(1, 28 / 190); x.fillStyle = grad(x.createRadialGradient(95, 95, 0, 95, 95, 95), [0, 'rgba(0,0,0,.62)'], [.55, 'rgba(0,0,0,.4)'], [1, 'rgba(0,0,0,0)']); x.fillRect(0, 0, 190, 190) });
    const back = sheet(200, 236, Z, x => { x.fillStyle = '#8f1f19'; x.fill(new Path2D('M8 44Q20 20 32 30Q44 14 56 26Q67 12 78 25Q89 11 100 25Q111 11 122 25Q133 12 144 26Q156 14 168 30Q180 20 192 44L180 70H20Z')) });
    const frontArt = x => {
      x.save(); x.clip(new Path2D('M8 44Q20 28 32 42Q44 26 56 40Q67 25 78 40Q89 25 100 40Q111 25 122 40Q133 25 144 40Q156 26 168 42Q180 28 192 44L167 218Q165 232 151 232H49Q35 232 33 218Z'));
      for (let i = 0; i < 7; i++){ const a = 8 + i * 184 / 7, b = a + 184 / 7 + .4, k = 34 + i * 132 / 7, d = k + 132 / 7 + .4; x.fillStyle = i % 2 ? '#fff4e2' : '#ff4b3e'; x.fill(new Path2D(`M${a} 20L${b} 20L${d} 236L${k} 236Z`)) }
      x.fillStyle = grad(x.createLinearGradient(0, 24, 0, 68), [0, 'rgba(74,8,5,.38)'], [1, 'rgba(74,8,5,0)']); x.fillRect(0, 24, 200, 44);
      x.fillStyle = grad(x.createLinearGradient(0, 0, 200, 0), [0, 'rgba(74,8,5,.5)'], [.22, 'rgba(255,255,255,.12)'], [.55, 'rgba(0,0,0,0)'], [1, 'rgba(74,8,5,.55)']); x.fillRect(0, 0, 200, 236); x.restore();
      x.fillStyle = '#1a1516'; x.beginPath(); x.arc(100, 134, 37, 0, 7); x.fill();
      x.strokeStyle = '#ffc247'; x.lineWidth = 2.5; x.beginPath(); x.arc(100, 134, 31.5, 0, 7); x.stroke();
      x.fillStyle = '#ffc247'; x.fill(new Path2D('M91 119.5Q91 115 95 117L119 131Q123 134 119 137L95 151Q91 153 91 148.5Z'));
    }, front = sheet(200, 236, Z, frontArt), PLAY = new Path2D('M91 119.5Q91 115 95 117L119 131Q123 134 119 137L95 151Q91 153 91 148.5Z');

    /* --- Bewegung --- Welt in Einheiten der Zeichnung, Ursprung = linke obere Ecke des Eimers in seiner Endposition, Zeit in Sekunden */
    const DT = 1 / 240, MX = 100, MY = 130;                                 // Zeitschritt, Drehpunkt des Eimers
    const wide = W / U, high = H / U, X0 = -left / U, Y0 = -top / U;        // sichtbarer Ausschnitt
    const ease = u => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u) };
    /* Erst die Hand, dann nur noch Physik. Losgelassen wird links unten im Schwung nach oben (FREE: x, y als Anteil der Bildbreite, Neigung, Drehung pro Sekunde).
       Ab da: Flug mit Schwerkraft, Aufprall auf die Bodenkanten mit wenig Rückprall und Reibung, auskippeln, liegen. Alles gerechnet, nichts gezeichnet. */
    const G = 10 * wide, RISE = .27, FREE = [-.225, .08, -.24, .62], FT = 1 / 960, up = Math.sqrt(2 * G * (FREE[1] + RISE) * wide);
    const fly = vx => {
      let x = MX + FREE[0] * wide, y = MY + FREE[1] * wide, a = FREE[2], vy = -up, w = FREE[3], hit = 0, turn = 5000;      // turn = Trägheit gegen Drehen (Kasten in Eimergröße)
      const way = [[x, y, a]];
      for (let i = 1; i < 1500; i++){
        vy += G * FT; x += vx * FT; y += vy * FT; a += w * FT;
        if (hit || vy > 0) for (let k = 0; k < 2; k++) for (const side of [-51, 51]){                                           // die zwei Bodenkanten
          const c = Math.cos(a), s = Math.sin(a), rx = side * c - 102 * s, ry = side * s + 102 * c, deep = y + ry - 232; if (deep < 0) continue;
          const n = vy + w * rx, e = n > 260 ? .2 : 0; hit ||= i;
          if (n > 0){ const j = (1 + e) * n / (1 + rx * rx / turn); vy -= j; w -= j * rx / turn;
            const t = vx - w * ry, f = Math.max(-.6 * j, Math.min(.6 * j, t / (1 + ry * ry / turn))); vx -= f; w += f * ry / turn }          // Reibung bremst das Rutschen
          y -= deep * .5;
        }
        if (hit) w *= 1 - 5 * FT;                                          // das Popcorn drin schluckt Schwung
        way.push([x, y, a]);
      }
      return {way, hit};
    };
    let toss = FREE[0] * -2 * wide, air = fly(toss);                         // so loslassen, dass er genau auf seinem Platz liegen bleibt
    for (let i = 0; i < 8; i++){ toss -= (air.way[air.way.length - 1][0] - MX) / .5; air = fly(toss) }
    const V = Math.hypot(toss, up) / wide;
    /* Der Schwung der Hand bis dahin: von unten rechts rein, tief durchs Popcorn, links hoch. Die Öffnung zeigt dahin, wo es hingeht */
    const WAY = [[.92, .6, -1.2], [.52, .65, -1.45], [.13, .615, -1.32], [-.135, .42, -.82], FREE];
    const KN = WAY.map(() => 0); for (let i = 1; i < WAY.length; i++) KN[i] = KN[i - 1] + Math.hypot(WAY[i][0] - WAY[i - 1][0], WAY[i][1] - WAY[i - 1][1]);
    /* weiche Kurve durch alle Punkte (kubischer Spline über der Weglänge); endet genau in Richtung und Drehung des Flugs, beim Loslassen ruckt nichts */
    const curve = (k, end) => {
      const n = WAY.length, Y = WAY.map(w => w[k]), h = KN.slice(1).map((t, i) => t - KN[i]), A = [0], R = [0], M = Array(n).fill(0), z = h[n - 2];
      for (let i = 1; i < n - 1; i++){ const l = h[i - 1], e = h[i], q = 2 * (l + e) - l * A[i - 1]; A[i] = e / q; R[i] = (6 * ((Y[i + 1] - Y[i]) / e - (Y[i] - Y[i - 1]) / l) - l * R[i - 1]) / q }
      M[n - 1] = (6 * (end - (Y[n - 1] - Y[n - 2]) / z) - z * R[n - 2]) / (2 * z - z * A[n - 2]);
      for (let i = n - 1; --i > 0;) M[i] = R[i] - A[i] * M[i + 1];
      return s => { let i = 0; while (i < n - 2 && s > KN[i + 1]) i++; const a = KN[i + 1] - s, b = s - KN[i], H = h[i];
        return (M[i] * a ** 3 + M[i + 1] * b ** 3) / (6 * H) + (Y[i] / H - M[i] * H / 6) * a + (Y[i + 1] / H - M[i + 1] * H / 6) * b };
    };
    const KX = curve(0, toss / wide / V), KY = curve(1, -up / wide / V), KA = curve(2, FREE[3] / V);
    /* Tempo der Hand in Bildbreiten pro Sekunde: zieht durch und lässt mit genau dem Tempo los, mit dem der Flug beginnt */
    const SUM = [0], M = 400, PACE = [[0, 1.5], [.55, 2.95], [1, V]];
    for (let i = 0; i < M; i++){ const u = (i + .5) / M; let k = 0; while (u > PACE[k + 1][0]) k++; const [a, p] = PACE[k], [b, q] = PACE[k + 1]; SUM.push(SUM[i] + p + (q - p) * ease((u - a) / (b - a))) }
    const LEN = KN[KN.length - 1] / (SUM[M] / M), GO = IN + LEN, STOP = GO + air.hit * FT, WORD = STOP - .5, TOT = STOP + .1;      // GO = losgelassen, STOP = Aufprall. Die Schrift kommt schon im Flug und steht mit der Landung, dann geht es sofort hinein
    const QUIET = (() => { const w = air.way, z = w[w.length - 1]; let i = w.length - 1; while (i > air.hit && Math.abs(w[i][0] - z[0]) + Math.abs(w[i][1] - z[1]) < .8 && Math.abs(w[i][2] - z[2]) < .006) i--; return GO + i * FT })();      // ab hier steht der Eimer still
    const run = t => { const u = Math.max(0, Math.min(1, (t - IN) / LEN)) * M, i = Math.min(M - 1, u | 0); return (SUM[i] + (SUM[i + 1] - SUM[i]) * (u - i)) / SUM[M] * KN[KN.length - 1] };
    const pose = t => {
      if (t > GO){
        const w = air.way, u = Math.min(w.length - 1.001, (t - GO) / FT), i = u | 0, f = u - i, p = w[i], q = w[i + 1], a = p[2] + (q[2] - p[2]) * f; return {x:p[0] + (q[0] - p[0]) * f, y:p[1] + (q[1] - p[1]) * f, a, c:Math.cos(a), s:Math.sin(a)};
      }
      const s = run(t), a = KA(s); return {x:MX + KX(s) * wide, y:MY + KY(s) * wide, a, c:Math.cos(a), s:Math.sin(a)};
    };
    const speed = t => { const e = 1 / 480, p = pose(t - e), q = pose(t + e); return {x:(q.x - p.x) * 240, y:(q.y - p.y) * 240, a:(q.a - p.a) * 240} };

    /* Popcorn im Eimer: Ruhelage im fertigen Haufen [x, y, Größe, Reihe (0 hinten, 1 vorn)], einmal ausgerechnet, unten zuerst.
       Jedes fällt so, dass es genau in die Öffnung trifft. Ab da hängt es an einer gedämpften Feder an seinem Platz und schwappt mit dem Eimer mit. */
    const HEAP = [[169,82,36,0],[74,82,36,0],[143,82,37,1],[91,82,37,1],[169,82,36,1],[64,82,37,1],[141,80,41,0],[33,79,44,0],[110,78,46,0],[34,78,47,1],[117,69,43,1],[57,61,39,0],[87,60,36,0],[77,59,35,1],[159,56,41,0],[53,56,34,1],[130,55,37,0],[140,53,35,1],[169,52,47,1],[27,48,39,1],[30,47,46,0],[100,44,40,1],[106,40,40,0],[72,40,34,0],[67,35,37,1],[176,33,40,0],[125,31,40,1],[151,30,34,1],[133,29,33,0],[184,28,33,1],[50,24,40,0],[38,20,45,1],[90,19,37,1],[88,18,40,0],[114,15,34,0],[154,14,39,0],[65,8,38,1],[184,4,42,0],[144,4,39,1],[115,3,43,1],[65,-3,47,0],[132,-4,38,0],[100,-8,40,0],[87,-9,40,1],[28,-10,41,1],[57,-19,42,1],[133,-23,45,1],[43,-26,43,0],[119,-26,34,0],[82,-27,34,0],[83,-39,44,1]];
    const T0 = IN + LEN * .32, T1 = GO, T2 = STOP - .08;
    const heap = HEAP.map(([sx, sy, size, z], i) => {
      const n = i / HEAP.length, t = n < .72 ? T0 + n / .72 * (T1 - T0) + r(-.02, .02) : T1 + (n - .72) / .28 * (T2 - T1), b = pose(t);
      const lx = sx * .9 + 10 - MX, ly = Math.min(16, sy - 14) - MY;
      return {sx, sy, z, size, t, v:r(1000, 1300), wx:b.x + lx * b.c - ly * b.s, wy:b.y + lx * b.s + ly * b.c, x:lx + MX, y:ly + MY, vx:0, vy:0, a:r(0, 6.28), w:r(-4, 4), img:pick(z ? CORN : BACK), in:false};
    });
    /* der Rest fällt vorbei: weit hinten klein und dunkel, davor mittel, auf Höhe des Eimers hell, ganz vorn wenige, groß und unscharf */
    const loose = [], far = [], mid = [], near = [], END = STOP - .1;
    const layer = (n, to, v0, v1, s0, s1, imgs) => { for (let i = 0; i < n; i++){ const v = r(v0, v1); to.push({x:X0 + rnd() * wide, y:Y0 + high - v * (i + rnd()) / n * (END + high / v), v, vx:0, vy:v, a:r(0, 6.28), w:r(-4, 4), size:r(s0, s1), img:rnd() < .06 && to === loose ? pick(KERN) : pick(imgs), z:i % 2}) } };
    // hängt dicht im Weg des Eimers: da zieht er mitten durch
    for (let i = 0; i < 64; i++){ const t = IN + LEN * (.2 + .75 * i / 64), b = pose(t), v = r(840, 1080); loose.push({x:b.x + r(-150, 110), y:b.y + r(-190, 120) - v * t, v, vx:0, vy:v, a:r(0, 6.28), w:r(-4, 4), size:r(28, 48), img:pick(CORN), z:i % 3 ? 0 : 1}) }
    // das schafft es nicht in den Eimer: fliegt am Ende des Zugs mit Schwung über den Rand weiter oder kullert beim Aufsetzen runter [Sekunde, Platz am Rand, Schubs]
    const spill = [];
    for (let i = 0; i < 9; i++) spill.push([IN + LEN * (.76 + .035 * i), r(30, 150), r(-10, 20), r(-160, 60), r(-420, -120)]);
    spill.push([STOP + .005, 186, 14, 330, -900], [STOP + .01, 14, 12, -300, -820], [STOP + .015, 160, -6, 190, -1150], [STOP + .02, 40, -8, -210, -1050], [STOP + .025, 178, 6, 430, -640]);
    /* etwas langsamer und weniger dicht: Bei zu großen Sprüngen von Bild zu Bild sieht es nach wenig FPS aus, auch wenn nichts hängt */
    layer(150, far, 480, 600, 15, 28, DIM); layer(115, mid, 660, 820, 24, 42, MID); layer(90, loose, 840, 1080, 28, 48, CORN); layer(8, near, 1400, 1750, 95, 140, SOFT);

    near.forEach(p => p.x = X0 + (rnd() < .4 ? r(-.06, .04) : r(.86, 1.06)) * wide);          // am Rand, damit sie den Eimer nicht verdecken
    /* Kommt das Handy nicht mit, fällt weniger nach: nur Stücke streichen, die noch über dem Bild sind, dann merkt man es nicht */
    let slow = 0, thin = 0;
    const relax = dt => { if (dt > .021) slow++; if (slow < 5 || thin > 1) return; slow = 0; thin++; for (const l of [far, mid, loose]) for (let i = l.length; i--;) if (i % 2 && l[i].y < Y0 - 40) l.splice(i, 1) };
    let down = false;
    const step = t => {
      const hit = !down && t >= STOP; down ||= hit;
      const b = pose(t), v = speed(t), v2 = speed(t - DT), fast = Math.min(1, Math.hypot(v.x, v.y) / 1500);
      const gx = -(v.x - v2.x) / DT, gy = -(v.y - v2.y) / DT, ax = gx * b.c + gy * b.s, ay = -gx * b.s + gy * b.c;      // Trägheit, im Eimer gemessen
      for (const p of heap){
        if (t < p.t) continue;
        if (!p.in){                                                       // taucht ein: Tempo gegenüber dem Eimer mitnehmen
          p.in = true; const rx = p.wx - b.x, ry = p.wy - b.y, dx = -v.x + v.a * ry, dy = p.v - v.y - v.a * rx, k = Math.min(1, 900 / Math.hypot(dx, dy));
          p.vx = (dx * b.c + dy * b.s) * k; p.vy = (-dx * b.s + dy * b.c) * k; p.a -= b.a;
        }
        const top = Math.max(0, Math.min(1, (60 - p.sy) / 90)), lim = q => Math.max(-9000, Math.min(9000, q));            // oben liegt es lockerer als unten
        const k = 620 - 300 * top, f = 34 - 14 * top;
        if (hit) { p.vy -= (150 + 520 * top) * (.7 + .6 * (p.size % 5) / 4); p.w += (p.size % 7 - 3) * .7 }                // Aufsetzen: der Haufen hüpft
        p.vx += ((p.sx - p.x) * k - p.vx * f + lim(ax) * .34 * top) * DT; p.vy += ((p.sy - p.y) * k - p.vy * f + lim(ay) * .34 * top) * DT;
        p.x += p.vx * DT; p.y += p.vy * DT; p.w *= 1 - 9 * DT; p.a += p.w * DT;
      }
      while (spill.length && t >= spill[0][0]){                             // löst sich vom Eimer, nimmt dessen Tempo mit
        const [, lx, ly, kx, ky] = spill.shift(), x = lx - MX, y = ly - MY; loose.push({x:b.x + x * b.c - y * b.s, y:b.y + x * b.s + y * b.c, v:1250, vx:v.x * .75 + kx, vy:v.y * .75 + ky, a:r(0, 6.28), w:r(-9, 9), size:r(32, 44), img:pick(CORN), z:1, free:true});
      }
      if (t < STOP + .25) for (const p of loose){                                             // der Eimer schiebt es beim Durchziehen zur Seite und reißt es ein Stück mit
        const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy);
        if (d < 190 && d && !p.free){ const n = (1 - d / 190) * fast, f = n * 8000 * DT, g = n * 9 * DT; p.vx += dx / d * f + (v.x * .7 - p.vx) * g; p.vy += dy / d * f + (v.y * .7 - p.vy) * g }
        const air = p.free ? G / p.v : 3; p.vx -= p.vx * (p.free ? 1.5 : 3) * DT; p.vy += (p.v - p.vy) * air * DT; p.x += p.vx * DT; p.y += p.vy * DT; p.a += p.w * DT;      // Schwerkraft gegen Luft
      }
      if (t < STOP + .25) for (const l of [far, mid, near]) for (const p of l){ p.y += p.v * DT; p.a += p.w * DT }
    };

    /* --- Bild --- Die Kamera ist am Anfang etwas näher dran und fährt weich zurück */
    let TITLE = null;
    const REACH = Math.hypot(cv.width, cv.height) * .62;                        // so groß, und die dunkle Scheibe um das Dreieck füllt das ganze Bild
    const GLOW = sheet(128, 128, 1, x => { x.fillStyle = grad(x.createRadialGradient(64, 64, 0, 64, 64, 64), [0, '#5a1f22'], [1, o.bg]); x.fillRect(0, 0, 128, 128) });
    const cam = t => 1 + .14 * (1 - ease(t / (STOP + .3)));
    [...CORN, ...MID, ...BACK].forEach(q => { q.lo = sheet(60, 60, Z * .5, x => { x.imageSmoothingQuality = 'high'; x.drawImage(q, 0, 0, 60, 60) }) });   // kleine Fassung für kleine Stücke
    const draw = (t, d = 0, u = -1) => {                                          // d = Zeit seit dem letzten Rechenschritt: Alles wird genau für diesen Moment gezeichnet, sonst zittert es
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
      const b = pose(t), z = cam(t); let q = z * U * D, ox = (W / 2 + (left - W / 2) * z) * D, oy = (H * .47 + (top - H * .47) * z) * D;       // Welt → Pixel
      if (u >= 0){                                                        // Flug in den Play-Knopf: Kamera fährt auf das Dreieck zu, der Hintergrund kommt jetzt auch von hier
        const [k, px, py] = o.dive[Math.round(u * (o.dive.length - 1))]; q *= k; ox = (px - 101 * U * k) * D; oy = (py - 134 * U * k) * D;
        c.fillStyle = o.bg; c.fillRect(0, 0, cv.width, cv.height);
        if (37 * q < REACH){ c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(GLOW, (W / 2 - .9 * W) * D, (.45 - .55) * H * D, 1.8 * W * D, 1.1 * H * D) }
      }
      const put = (x, y, a, size, img) => {
        const X = ox + x * q, Y = oy + y * q, R = size * q;
        if (Y < -R || Y > cv.height + R || X < -R || X > cv.width + R) return;
        const C = Math.cos(a) * R / 60, S = Math.sin(a) * R / 60;
        c.setTransform(C, S, -S, C, X, Y); c.drawImage(img.lo && R < 30 * Z ? img.lo : img, -30, -30, 60, 60);
      };
      const piece = p => put(p.x + p.vx * d, p.y + p.vy * d, p.a + p.w * d, p.size, p.img);
      const inside = p => {
        if (!p.in) return put(p.wx, p.wy + p.v * (t - p.t), p.a, p.size, p.img);
        const x = p.x + p.vx * d - MX, y = p.y + p.vy * d - MY; put(b.x + x * b.c - y * b.s, b.y + x * b.s + y * b.c, p.a + b.a, p.size, p.img);
      };
      const part = img => { c.setTransform(b.c * q, b.s * q, -b.s * q, b.c * q, ox + b.x * q, oy + b.y * q); c.drawImage(img, -MX, -MY, 200, 236) };
      const deep = u >= 0 && 37 * q >= REACH && Math.hypot(ox + 101 * q - cv.width / 2, oy + 134 * q - cv.height / 2) < 37 * q - Math.hypot(cv.width, cv.height) / 2;      // schon mitten in der Scheibe: nur noch sie zeichnen
      const face = () => { if (deep){ c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#1a1516'; c.fillRect(0, 0, cv.width, cv.height); if (31.5 * q < REACH * 1.7){ c.setTransform(q, 0, 0, q, ox, oy); c.strokeStyle = '#ffc247'; c.lineWidth = 2.5; c.beginPath(); c.arc(100, 134, 31.5, 0, 7); c.stroke(); } c.setTransform(q, 0, 0, q, ox, oy); c.fillStyle = '#ffc247'; c.fill(PLAY); return }
        if (u < 0) return part(front); c.setTransform(q, 0, 0, q, ox, oy); c.save(); frontArt(c); c.restore() };      // beim Hineinfliegen frisch gezeichnet, bleibt gestochen scharf
      const haze = Math.max(0, Math.min(1, (STOP + .15 - t) / .6)); if (haze){ c.globalAlpha = haze; far.forEach(piece); mid.forEach(piece); c.globalAlpha = 1 }
      const lift = Math.hypot(b.x - MX, b.y - MY), sh = Math.max(0, 1 - lift / 90);                                       // Schatten auf dem Boden: wird dichter, je näher er kommt
      if (sh){ c.globalAlpha = sh * sh; c.setTransform(q, 0, 0, q, ox + (MX + (b.x - MX) * .6) * q, oy + 232 * q); c.drawImage(SHADE, -95, -14, 190, 28); c.globalAlpha = 1 }
      /* Was nach der Landung noch fällt, ist bis STOP + .2 ausgeblendet: Danach lädt auf dem iPhone die App, da bliebe es sonst mitten in der Luft hängen */
      const rest = Math.max(0, Math.min(1, (STOP + .2 - t) / .4)), fall = (l, z) => { if (!rest) return; c.globalAlpha = rest; l.forEach(p => (z === undefined || !p.z === !z) && piece(p)); c.globalAlpha = 1 };
      if (!deep){ fall(loose, 0); part(back); heap.forEach(p => p.z || inside(p)); heap.forEach(p => p.z && inside(p)) } face(); fall(loose, 1); fall(near);
      const open = ease((u - .1) / .28);                                  // das Dreieck wird zum Fenster: dahinter liegt die App
      if (open > 0){ c.globalCompositeOperation = 'destination-out'; c.globalAlpha = open; c.setTransform(q, 0, 0, q, ox, oy); c.fill(PLAY); c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1 }
      /* Der Titel hängt im selben Bild wie der Eimer: gleiche Vergrößerung, gleicher Mittelpunkt, sie können nie auseinanderlaufen */
      if (u >= 0 && TITLE){
        const [k, px, py] = o.dive[Math.round(u * (o.dive.length - 1))], X = (px - o.TX * k) * D, Y = (py + (o.y0 - o.TY) * k) * D;
        if (Y < cv.height){ c.setTransform(k * D, 0, 0, k * D, X, Y); c.drawImage(TITLE.img, 0, 0, TITLE.w, TITLE.h) }
      }
    };
    const next = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : f => setTimeout(() => f(performance.now()), 16);
    /* Erst alle Bilder einmal unsichtbar zeichnen (lädt sie in die Grafikkarte), dann die Uhr starten. Hängt ein Bild,
       läuft die Uhr höchstens 40 ms weiter: Die Bewegung wird kurz langsamer, springt aber nie. */
    let warm = 0, prev = 0, t = CUT, n = 0; while ((n + 1) * DT <= t) step(++n * DT);      // der Anfang ist abgeschnitten: still vorrechnen, los geht's mit dem Eimer mitten im Bild
    const cues = [['glow', 0], ['word', WORD], ['still', Math.max(QUIET, STOP + .06)], ['end', TOT]].sort((a, b) => a[1] - b[1]);
    const frame = now => {
      if (warm < 3){
        if (!warm){ c.globalAlpha = .01; [back, front, SHADE, ...KERN, ...DIM, ...CORN, ...MID, ...BACK, ...SOFT].forEach(q => { c.drawImage(q, 0, 0, 60, 60); if (q.lo) c.drawImage(q.lo, 0, 0, 60, 60) }); c.globalAlpha = 1 }
        warm++; prev = now; draw(t, t - n * DT); return next(frame);
      }
      const dt = Math.min(40, Math.max(0, now - prev)) / 1000; prev = now; relax(dt); t = Math.min(Math.max(TOT, QUIET + .02), t + dt);
      while ((n + 1) * DT <= t) step(++n * DT);
      draw(t, t - n * DT);
      while (cues.length && t >= cues[0][1]) tell(cues.shift()[0]);
      if (t < TOT || cues.length) next(frame);
    };
    next(frame);
    /* Ruft die Seite, sobald die App dahinter steht: hinein in den Play-Knopf und durch das Dreieck hindurch */
    let k = 0, e = 0, free = 0, held = 0;
    const dive = now => {
      const dt = k ? Math.min(40, Math.max(0, now - prev)) / 1000 : 0; prev = now; k++;
      if (k > 2 && !free && held++ < 30) k = 2;                               // stehen bleiben, bis die Seite ihren eigenen Titel weggenommen hat (sonst wäre er kurz doppelt)
      t += dt; while ((n + 1) * DT <= t) step(++n * DT);
      if (k > 2) e = Math.min(1, e + dt / o.diveT);                       // zwei stehende Bilder, damit die Seite ihren eigenen Hintergrund unbemerkt wegnehmen kann
      draw(t, t - n * DT, e);
      if (k === 1) tell('bare');
      if (e < 1) next(dive); else tell('gone');
    };
    return ttl => { if (ttl){ TITLE = ttl; next(dive) } else free = 1 };      // erster Ruf: Titel als Bild, los; zweiter Ruf: Seite ist aufgeräumt
  }

  const SAFARI = 'GestureEvent' in window;
  /* iPhone, App vom Startbildschirm: Direkt beim Start fehlt in der gemeldeten Höhe oft noch der Bereich hinter der Insel. Die Leinwand wird aber
     nur einmal angelegt, unten bliebe dann ein schwarzer Balken. Deshalb gleich die echte Bildschirmhöhe nehmen (Unterschied klein = kein geteilter Bildschirm). */
  if (navigator.standalone && innerWidth < innerHeight && screen.height > root.clientHeight && screen.height - root.clientHeight < 130) root.style.height = screen.height + 'px';
  const W = root.clientWidth, H = root.clientHeight, B = Math.min(128, W * .29, H * .17), BH = B * 1.18, top = H * .455 - BH / 2;
  const o = {W, H, B, top, D:Math.min(SAFARI ? 1.75 : 2, window.devicePixelRatio || 1), IN:.25, CUT:.4, bg:getComputedStyle(root).backgroundColor, diveT:.9};      // Sekunde, in der der Schwung beginnt; Sekunde, mit der das erste Bild einsteigt (der Eimer ist da schon ganz im Bild); Dauer des Flugs in die App
  /* Kamerafahrt in den Play-Knopf als Tabelle [Vergrößerung, x, y des Dreiecks], gleich für Leinwand und Schrift: zieht weich an und wird immer schneller, bis das Dreieck das ganze Bild ist */
  const TX = (W - B) / 2 + 101 * B / 200, TY = top + 134 * B / 200, FULL = Math.hypot(W, H) / 2 / (9.5 * B / 200) * 1.15;
  o.dive = Array.from({length:301}, (_, i) => { const u = i / 300, p = Math.min(1, u * 1.25), m = p * p * (3 - 2 * p); return [FULL ** (u * u * (1.6 - .6 * u)), TX + (W / 2 - TX) * m, TY + (H / 2 - TY) * m] });
  o.TX = TX; o.TY = TY;
  const glow = document.createElement('div'); glow.className = 'sp-glow';
  const cv = document.createElement('canvas'); cv.className = 'sp-cv'; cv.width = Math.round(W * o.D); cv.height = Math.round(H * o.D); cv.style.opacity = .01;      // solange die Bilder in die Grafikkarte laden, stünde das Popcorn sonst still im Bild
  [glow, cv].forEach(x => { x.style.width = W + 'px'; x.style.height = H + 'px' });      // feste Maße: Ändert das iPhone beim Start die Höhe, verzerrt sich nichts
  const word = document.createElement('div'); word.className = 'sp-w'; const y0 = top + BH + H * .028, BIG = 2.5;      // BIG = so viel größer angelegt und wieder verkleinert: bleibt beim Heranfahren scharf
  word.style.cssText = `top:${y0}px;right:auto;width:${W * BIG}px;font-size:${Math.min(36, W * .088) * BIG}px;transform-origin:0 0;transform:scale(${1 / BIG});will-change:transform`;
  [...'FilmSwipe'].forEach((ch, i) => { const s = document.createElement('span'); s.textContent = ch; if (i > 3) s.className = 'r'; word.append(s) });
  /* Bühne: Mit der Landung beginnt sie sofort heranzuziehen. Das macht die Grafikkarte allein, es läuft also auch weiter, während auf dem iPhone gerade die App startet; der Flug in den Play-Knopf setzt nahtlos darauf auf */
  const stage = document.createElement('div'); stage.style.cssText = `position:absolute;left:0;top:0;width:${W}px;height:${H}px;transform-origin:${TX}px ${TY}px;will-change:transform`;
  o.y0 = y0; stage.append(cv, word); root.append(glow, stage);

  const dom = {glow:[glow.animate([{opacity:0}, {opacity:1}], {duration:700, fill:'both', easing:'ease-out'})], word:[...word.children].map((s, i) => s.animate([
    {opacity:0, transform:`translateY(${12 * BIG}px)`}, {opacity:1, transform:'none'}      // ohne Weichzeichner: neun davon genau beim Aufprall ließen das iPhone haken
  ], {duration:380, delay:i * 15, fill:'both', easing:'cubic-bezier(.22,.7,.25,1)'}))};
  Object.values(dom).flat().forEach(a => a.pause());
  /* Die Leinwand gibt den Takt vor und ruft: Schein an, Schrift rein, fertig */
  let finish; const ended = new Promise(f => finish = f);
  const tell = cue => {
    if (cue === 'end') finish(); else if (cue === 'still'){ stage.animate([{transform:'scale(1)'}, {transform:'scale(1.55)'}], {duration:1700, easing:'cubic-bezier(.4,0,.8,.6)', fill:'forwards'}); setTimeout(() => go?.(), 34) } else if (cue === 'gone') gone();
    else if (cue === 'bare'){ root.style.background = 'none'; glow.style.display = 'none'; word.style.visibility = 'hidden'; dive() }
    else { if (cue === 'glow') cv.style.opacity = 1; dom[cue].forEach(a => a.play()) }
  };

  /* Der Titel als Bild, Buchstabe für Buchstabe genau da, wo er auf der Seite steht */
  const titleImg = () => {
    const f = getComputedStyle(word), h = word.offsetHeight, z = o.D * 2 / BIG, cw = Math.round(W * BIG * z), ch = Math.round(h * z);
    const x = worker ? new OffscreenCanvas(cw, ch) : Object.assign(document.createElement('canvas'), {width:cw, height:ch}), g = x.getContext('2d');
    g.scale(z, z); g.font = `${f.fontWeight} ${f.fontSize} ${f.fontFamily}`;
    [...word.children].forEach(s => { const m = g.measureText(s.textContent), a = m.fontBoundingBoxAscent, d = m.fontBoundingBoxDescent; g.fillStyle = getComputedStyle(s).color; g.fillText(s.textContent, s.offsetLeft, s.offsetTop + (s.offsetHeight - a - d) / 2 + a) });
    return {img:worker ? x.transferToImageBitmap() : x, w:W, h:h / BIG};
  };

  /* Safari: App-Dateien erst starten, wenn sich nichts mehr bewegt (oder angetippt wurde) */
  let go; if (SAFARI) window.fsCalm = new Promise(f => go = f);
  let worker = null, dive = null;
  const local = () => dive = engine(cv, o, tell);
  if (!SAFARI && cv.transferControlToOffscreen && window.Worker){
    try{
      const url = URL.createObjectURL(new Blob([`let dive; onmessage = e => { if (e.data.cv) dive = (${engine})(e.data.cv, e.data.o, postMessage); else dive(e.data.ttl) }`], {type:'text/javascript'}));
      worker = new Worker(url); worker.onmessage = e => tell(e.data);
      const off = cv.transferControlToOffscreen(); worker.postMessage({cv:off, o}, [off]); dive = ttl => worker.postMessage({ttl}, ttl ? [ttl.img] : []);
    }catch{ if (!worker) local() }
  } else local();

  /* Ende: erst wenn die Animation durch ist UND die App dahinter steht. Dann geht es durch den Play-Knopf in die App; angetippt wird nur kurz ausgeblendet */
  let over = false;
  const gone = () => { isGone(); root.remove(); worker?.terminate(); worker = null };
  const out = () => {
    if (over) return; over = true; root.style.pointerEvents = 'none';
    root.animate([{opacity:1}, {opacity:0}], {duration:260, fill:'forwards', easing:'ease-in-out'});
    setTimeout(gone, 280);
  };
  const enter = () => {
    if (over) return; over = true; root.style.pointerEvents = 'none';
    /* Erst losfliegen, wenn die Seite wieder flüssig ist: Direkt nach dem Start arbeitet die App noch kurz, der Flug würde mit einem Haker beginnen */
    let p = 0, calm = 0, begun = 0;
    const start = () => { if (begun) return; begun = 1; dive(titleImg()); setTimeout(gone, 3000) };      // Netz, falls keine Bilder mehr kommen
    const wait = now => { calm = p && now - p < 25 ? calm + 1 : 0; p = now; if (calm > 1) start(); else if (!begun) requestAnimationFrame(wait) };
    requestAnimationFrame(wait); setTimeout(start, 350);
  };
  ended.then(() => setTimeout(() => go?.(), 60));
  const ready = new Promise(f => window.fsLoaded = f);           // ruft index.html, sobald alle App-Dateien gelaufen sind
  const shown = new Promise(f => window.fsShown = f);            // ruft app.js, sobald die erste Ansicht steht
  Promise.all([ended, ready.then(() => Promise.race([shown, new Promise(r => setTimeout(r, 1200))]))]).then(enter);
  root.addEventListener('pointerdown', () => { go?.(); ready.then(out) });
  setTimeout(() => { go?.(); ready.then(out) }, 6000);           // Netz, falls der Browser Animationen anhält
})();
