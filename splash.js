/* Start-Animation: Popcorn fällt durchs Bild, der Eimer wird von unten rechts hindurchgeschwungen und losgelassen, fliegt hoch, fällt und landet auf seinem Platz.
   Darunter blendet „FilmSwipe“ weich ein. Zum Schluss fährt die Kamera in den Play-Knopf, das Dreieck wird zum Fenster in die App.
   Der ganze Ablauf wird VORHER ausgerechnet (Schwung, Flug, Aufprall, jedes Popcorn) und als fertige Bewegung an die Grafikkarte gegeben: nur Verschieben, Drehen, Durchsichtigkeit.
   Während sie läuft, rechnet und zeichnet die Seite nichts mehr. Deshalb darf app.js nebenbei starten, ohne dass etwas hakt (auch im Stromsparmodus des iPhones).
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


  /* iPhone, App vom Startbildschirm: Direkt beim Start fehlt in der gemeldeten Höhe oft noch der Bereich hinter der Insel → gleich die echte Bildschirmhöhe nehmen (Unterschied klein = kein geteilter Bildschirm) */
  if (navigator.standalone && innerWidth < innerHeight && screen.height > root.clientHeight && screen.height - root.clientHeight < 130) root.style.height = screen.height + 'px';
  const W = root.clientWidth, H = root.clientHeight, B = Math.min(128, W * .29, H * .17), BH = B * 1.18, top = H * .455 - BH / 2, D = Math.min(3, window.devicePixelRatio || 1);
  const BG = getComputedStyle(root).backgroundColor, IN = .25, CUT = .4;                                      // Sekunde, in der der Schwung beginnt; Sekunde, mit der das erste Bild einsteigt (der Eimer ist da schon ganz im Bild)
  const TX = (W - B) / 2 + 101 * B / 200, TY = top + 134 * B / 200, y0 = top + BH + H * .028;      // Mitte des Play-Dreiecks, Oberkante der Schrift

  /* Rechnet alles aus und baut die Bühne. Gibt die Bewegungen zurück (angehalten) */
  function build(){
    const U = B / 200, left = (W - B) / 2, Z = U * D * 1.2;      // U = eine Einheit der Zeichnung (200 × 236)
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647, r = (a, b) => a + rnd() * (b - a);
    const sheet = (w, h, k, draw) => { const q = Object.assign(document.createElement('canvas'), {width:Math.ceil(w * k), height:Math.ceil(h * k)}), x = q.getContext('2d'); x.scale(k, k); x.lineCap = 'round'; draw(x); return q };
    const grad = (g, ...s) => { s.forEach(([p, f]) => g.addColorStop(p, f)); return g };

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
    const CORN = [corn(6, 15, 11, 1), corn(8, 17, 9.5, 2), corn(5, 13, 13, 0), corn(9, 18, 8, 1), corn(4, 14, 12, 1), corn(10, 16, 7.5, 0), corn(6, 20, 8.5, 2), corn(8, 14, 12, 1)];
    const dark = (k, f) => CORN.map(q => sheet(60, 60, k, x => { x.imageSmoothingQuality = 'high'; x.drawImage(q, 0, 0, 60, 60); x.globalCompositeOperation = 'source-atop'; x.fillStyle = f; x.fillRect(0, 0, 60, 60) }));
    const DIM = dark(Z * .5, 'rgba(34,18,10,.62)'), MID = dark(Z * .7, 'rgba(34,18,10,.3)');      // weiter hinten: dunkler
    /* Popcorn im Eimer: Licht immer von oben links, unten rechts dunkler, dazu ein weicher Schatten auf das, was dahinter liegt. Alles fest im Bild (80 statt 60 breit, damit der Schatten Platz hat), kostet beim Abspielen also nichts.
       deep = wie weit hinten (0 vorn, 1 ganz hinten): dunkler und wärmer */
    const lit = (q, k, deep) => { const body = sheet(60, 60, k, x => { x.imageSmoothingQuality = 'high'; x.drawImage(q, 0, 0, 60, 60); x.globalCompositeOperation = 'source-atop';
        x.fillStyle = grad(x.createRadialGradient(20, 15, 8, 26, 24, 42), [0, 'rgba(255,250,235,.16)'], [.45, 'rgba(120,62,14,0)'], [1, 'rgba(84,38,8,.62)']); x.fillRect(0, 0, 60, 60);
        if (deep){ x.fillStyle = `rgba(96,42,8,${deep * .6})`; x.fillRect(0, 0, 60, 60) } });
      return sheet(80, 80, k, x => { x.shadowColor = 'rgba(38,14,4,.8)'; x.shadowBlur = 7 * k; x.shadowOffsetX = 1.5 * k; x.shadowOffsetY = 3.5 * k; x.drawImage(body, 10, 10, 60, 60) }) };
    const FRONT = CORN.map(q => lit(q, Z, 0)), BACK = CORN.map(q => lit(q, Z, .42));
    const SOFT = CORN.slice(0, 5).map(q => sheet(60, 60, .3, x => { x.imageSmoothingQuality = 'high'; x.drawImage(q, 0, 0, 60, 60) }));          // ganz vorn: unscharf
    const pick = a => a[rnd() * a.length | 0];
    const SHADE = sheet(190, 28, U, x => { x.scale(1, 28 / 190); x.fillStyle = grad(x.createRadialGradient(95, 95, 0, 95, 95, 95), [0, 'rgba(0,0,0,.62)'], [.55, 'rgba(0,0,0,.4)'], [1, 'rgba(0,0,0,0)']); x.fillRect(0, 0, 190, 190) });
    const back = sheet(200, 236, Z * 1.5, x => { x.fillStyle = '#8f1f19'; x.fill(new Path2D('M8 44Q20 20 32 30Q44 14 56 26Q67 12 78 25Q89 11 100 25Q111 11 122 25Q133 12 144 26Q156 14 168 30Q180 20 192 44L180 70H20Z')) });
    const frontArt = x => {
      x.save(); x.clip(new Path2D('M8 44Q20 28 32 42Q44 26 56 40Q67 25 78 40Q89 25 100 40Q111 25 122 40Q133 25 144 40Q156 26 168 42Q180 28 192 44L167 218Q165 232 151 232H49Q35 232 33 218Z'));
      for (let i = 0; i < 7; i++){ const a = 8 + i * 184 / 7, b = a + 184 / 7 + .4, k = 34 + i * 132 / 7, d = k + 132 / 7 + .4; x.fillStyle = i % 2 ? '#fff4e2' : '#ff4b3e'; x.fill(new Path2D(`M${a} 20L${b} 20L${d} 236L${k} 236Z`)) }
      x.fillStyle = grad(x.createLinearGradient(0, 24, 0, 68), [0, 'rgba(74,8,5,.38)'], [1, 'rgba(74,8,5,0)']); x.fillRect(0, 24, 200, 44);
      x.fillStyle = grad(x.createLinearGradient(0, 0, 200, 0), [0, 'rgba(74,8,5,.5)'], [.22, 'rgba(255,255,255,.12)'], [.55, 'rgba(0,0,0,0)'], [1, 'rgba(74,8,5,.55)']); x.fillRect(0, 0, 200, 236); x.restore();
      x.fillStyle = '#1a1516'; x.beginPath(); x.arc(100, 134, 37, 0, 7); x.fill();
      x.strokeStyle = '#ffc247'; x.lineWidth = 2.5; x.beginPath(); x.arc(100, 134, 31.5, 0, 7); x.stroke();
      x.fillStyle = '#ffc247'; x.fill(new Path2D('M91 119.5Q91 115 95 117L119 131Q123 134 119 137L95 151Q91 153 91 148.5Z'));
    }, front = sheet(200, 236, U * D * 3, x => { frontArt(x); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(100, 134, 34, 0, 7); x.fill() });      // groß angelegt: bleibt beim Hineinfahren scharf
    /* Der Play-Knopf liegt als eigenes, sehr großes Bild im Loch des Eimers: Scheibe und Ring mit ausgeschnittenem Dreieck, darüber das goldene Dreieck, das beim Hineinfahren verschwindet */
    const PLAY = new Path2D('M91 119.5Q91 115 95 117L119 131Q123 134 119 137L95 151Q91 153 91 148.5Z'), knob = draw => sheet(76, 76, 1024 / 76, x => { x.translate(-62, -96); draw(x) });
    const disc = knob(x => { x.fillStyle = '#1a1516'; x.beginPath(); x.arc(100, 134, 37, 0, 7); x.fill(); x.strokeStyle = '#ffc247'; x.lineWidth = 2.5; x.beginPath(); x.arc(100, 134, 31.5, 0, 7); x.stroke(); x.globalCompositeOperation = 'destination-out'; x.fill(PLAY) });
    const gold = knob(x => { x.fillStyle = x.strokeStyle = '#ffc247'; x.lineWidth = .5; x.fill(PLAY); x.stroke(PLAY) });      // hauchdünn größer als das Loch, damit kein Rand durchscheint


    /* --- Bewegung --- Welt in Einheiten der Zeichnung, Ursprung = linke obere Ecke des Eimers in seiner Endposition, Zeit in Sekunden */
    const DT = 1 / 240, MX = 100, MY = 130, wide = W / U, high = H / U, X0 = -left / U, Y0 = -top / U;      // Zeitschritt, Drehpunkt des Eimers, sichtbarer Ausschnitt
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
    const LEN = KN[KN.length - 1] / (SUM[M] / M), GO = IN + LEN, STOP = GO + air.hit * FT, WORD = STOP - .5;      // GO = losgelassen, STOP = Aufprall. Die Schrift kommt schon im Flug und steht mit der Landung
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
    HEAP.forEach((h, i) => { h[2] *= h[3] ? [1.16, .86, 1.3, .98, .78, 1.08][i % 6] : [.88, .72, .98, .8][i % 4] });                     // vorn größer und sehr verschieden, hinten kleiner
    HEAP.splice(-9, 0, [44, 38, 33, 2], [158, 41, 37, 2], [78, 34, 27, 2], [127, 37, 30, 2], [182, 37, 25, 2], [160, 14, 41, 1], [139, -8, 36, 1], [112, -25, 32, 1]);      // die mit 2 liegen über dem vorderen Rand, die letzten drei füllen rechts auf
    HEAP.forEach(h => { h[2] = Math.min(50, h[2]); const w = h[1] + h[2] * .3 > 34 ? 11 + Math.max(0, h[1] - 30) * .14 : 5 - Math.min(0, h[1]) * .55, e = w + h[2] * .47; h[0] = Math.max(e, Math.min(200 - e, h[0])) });      // nichts guckt seitlich durch die Pappe, nach oben wird der Haufen schmaler
    const T0 = IN + LEN * .32, T1 = GO, T2 = STOP - .08;
    const heap = HEAP.map(([sx, sy, size, z], i) => {
      const n = i / HEAP.length, t = n < .72 ? T0 + n / .72 * (T1 - T0) + r(-.02, .02) : T1 + (n - .72) / .28 * (T2 - T1), b = pose(t);
      const lx = sx * .9 + 10 - MX, ly = Math.min(16, sy - 14) - MY;
      return {sx, sy, z, size, t, v:r(1000, 1300), wx:b.x + lx * b.c - ly * b.s, wy:b.y + lx * b.s + ly * b.c, x:lx + MX, y:ly + MY, vx:0, vy:0, a:r(0, 6.28), w:r(-4, 4), img:pick(z ? FRONT : BACK), pad:4 / 3, in:false};
    });

    /* dicht im Weg des Eimers: da zieht er mitten durch. Dazu welches, das irgendwo vorbeifällt */
    const loose = [], add = (x, y, v, o) => loose.push({x, y, v, vx:0, vy:v, a:r(0, 6.28), w:r(-4, 4), size:r(28, 48), img:pick(CORN), z:0, from:CUT, K:[], ...o});
    for (let i = 0; i < 26; i++){ const t = IN + LEN * (.2 + .75 * i / 26), b = pose(t), v = r(840, 1080); add(b.x + r(-150, 110), b.y + r(-190, 120) - v * t, v, {z:i % 3 ? 0 : 1}) }
    for (let i = 0; i < 30; i++){ const v = r(840, 1080); add(X0 + rnd() * wide, Y0 + high - v * (i + rnd()) / 30 * (STOP - .1 + high / v), v, {z:i % 2}) }
    // das schafft es nicht in den Eimer: fliegt am Ende des Zugs mit Schwung über den Rand weiter oder kullert beim Aufsetzen runter [Sekunde, Platz am Rand, Schubs]
    const spill = [];
    for (let i = 0; i < 7; i++) spill.push([IN + LEN * (.76 + .045 * i), r(30, 150), r(-10, 20), r(-160, 60), r(-420, -120)]);
    spill.push([STOP + .005, 186, 14, 330, -900], [STOP + .01, 14, 12, -300, -820], [STOP + .015, 160, -6, 190, -1150], [STOP + .02, 40, -8, -210, -1050], [STOP + .025, 178, 6, 430, -640]);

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
        const [, lx, ly, kx, ky] = spill.shift(), x = lx - MX, y = ly - MY; add(b.x + x * b.c - y * b.s, b.y + x * b.s + y * b.c, 1250, {vx:v.x * .75 + kx, vy:v.y * .75 + ky, w:r(-9, 9), size:r(32, 44), z:1, free:true, from:t});
      }
      for (const p of loose){                                             // der Eimer schiebt es beim Durchziehen zur Seite und reißt es ein Stück mit
        const dx = p.x - b.x, dy = p.y - b.y, d = Math.hypot(dx, dy);
        if (d < 190 && d && !p.free){ const n = (1 - d / 190) * fast, f = n * 8000 * DT, g = n * 9 * DT; p.vx += dx / d * f + (v.x * .7 - p.vx) * g; p.vy += dy / d * f + (v.y * .7 - p.vy) * g }
        const air = p.free ? G / p.v : 3; p.vx -= p.vx * (p.free ? 1.5 : 3) * DT; p.vy += (p.v - p.vy) * air * DT; p.x += p.vx * DT; p.y += p.vy * DT; p.a += p.w * DT;      // Schwerkraft gegen Luft
      }
    };
    /* Einmal komplett durchrechnen und dabei mitschreiben: Eimer 80-mal, Popcorn 48-mal pro Sekunde, dazwischen gleitet die Grafikkarte */
    const N0 = Math.round(CUT / DT), N1 = Math.ceil((STOP + .5) / DT / 15) * 15 + N0 % 15, SEC = (N1 - N0) * DT, f2 = v => v.toFixed(2), rest = t => Math.max(0, Math.min(1, (STOP + .3 - t) / .4));
    const KB = [], KS = []; heap.forEach(p => p.K = []);
    const KM = []; let mx = 0, my = 0;                                      // der hintere Berg wächst beim Füllen hoch und schwappt so mit wie das Popcorn davor
    for (let n = 1; n <= N1; n++){
      const t = n * DT; step(t); if (n < N0) continue;
      const off = (n - N0) / (N1 - N0), b = pose(t);
      if ((n - N0) % 3 === 0){
        KB.push({offset:off, transform:`translate(${f2((b.x - MX) * U)}px,${f2((b.y - MY) * U)}px) rotate(${b.a.toFixed(4)}rad)`});
        const sh = Math.max(0, 1 - Math.hypot(b.x - MX, b.y - MY) / 90); KS.push({offset:off, opacity:sh * sh, transform:`translateX(${f2((b.x - MX) * .6 * U)}px)`});
      }
      if ((n - N0) % 5) continue;
      for (const p of heap){
        let x = p.x - MX, y = p.y - MY, a = p.a;
        if (!p.in){ const dx = p.wx - b.x, dy = p.wy + p.v * (t - p.t) - b.y; x = dx * b.c + dy * b.s; y = -dx * b.s + dy * b.c; a -= b.a }      // noch in der Luft: Platz vom Eimer aus gesehen
        p.K.push({offset:off, transform:`translate(${f2((x + MX) * U)}px,${f2((y + MY) * U)}px)`, rot:a});
      }
      { const l = heap.filter(p => p.in && p.sy < 25), m = k => l.length ? l.reduce((v, p) => v + Math.max(-22, Math.min(22, p[k] - p['s' + k])), 0) / l.length : 0, f = ease((t - T0 - .05) / (T2 - T0 - .05)); mx += (m('x') - mx) * .5; my += (m('y') - my) * .5;
        KM.push({offset:off, transform:`translate(${f2(mx * .6 * f * U)}px,${f2((my * .6 * f + 96 * (1 - f)) * U)}px) scaleX(${(.78 + .22 * f).toFixed(3)})`}) }
      for (const p of loose){
        p.seen ||= p.y > Y0 - 60 && p.y < Y0 + high + 60 && p.x > X0 - 60 && p.x < X0 + wide + 60;
        p.K.push({offset:off, opacity:rest(t), transform:`translate(${f2(p.x * U)}px,${f2(p.y * U)}px) rotate(${p.a.toFixed(3)}rad)`});
      }
    }

    /* --- Bühne --- dive (Fahrt in den Play-Knopf) > cam (Kamera fährt zurück) > Popcorn und Eimer */
    const div = (css, ...kids) => { const e = document.createElement('div'); e.style.cssText = 'position:absolute;' + css; e.append(...kids); return e };
    const put = (cv, x, y, w, h) => { cv.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px`; return cv };
    const all = [], ms = SEC * 1000, go = (e, K, o) => { const a = e.animate(K, {duration:ms, fill:'both', easing:'linear', ...o}); a.pause(); all.push(a); return e };
    const urls = new Map(), imgs = [], url = q => { if (!urls.has(q)){ const u = q.toDataURL(), i = new Image(); i.src = u; imgs.push(i.decode().catch(() => {})); urls.set(q, u) } return urls.get(q) };      // ein Bild für alle gleichen Stücke
    heap.forEach(p => { const e = p.K[p.K.length - 1].rot; p.K.forEach(k => { k.transform += ` rotate(${(k.rot - e).toFixed(3)}rad)`; delete k.rot }) });      // jedes dreht sich so, dass es am Ende gerade liegt: Dann kommt das Licht bei allen von derselben Seite
    const piece = p => { const s = p.size * U * (p.pad || 1), e = new Image(); e.alt = ''; e.src = url(p.img); e.style.cssText = `position:absolute;left:${-s / 2}px;top:${-s / 2}px;width:${s}px;height:${s}px;will-change:transform`;
      if (p.from > CUT){ const o = p.K[0].offset; p.K.unshift({...p.K[0], offset:0, opacity:0}, {...p.K[0], offset:Math.max(0, o - .0001), opacity:0}) }
      return go(e, p.K) };
    /* weit hinten und in der Mitte: je ein langer Streifen, der als Ganzes durchs Bild fällt */
    const strip = (n, v, s0, s1, pics, k) => { const way = v * U * SEC, h = H + way, q = sheet(W, h, k, x => { for (let i = 0; i < n; i++){ const s = r(s0, s1) * U; x.save(); x.translate(rnd() * W, (i + rnd()) / n * h); x.rotate(r(0, 6.28)); x.drawImage(pick(pics), -s / 2, -s / 2, s, s); x.restore() } });
      const o = t => (t - CUT) / SEC;
      return go(div(`left:0;top:0;width:${W}px;height:${h}px;will-change:transform`, go(put(q, 0, 0, W, h), [{opacity:1}, {opacity:1, offset:o(STOP - .45)}, {opacity:0, offset:o(STOP + .15)}, {opacity:0}])), [{transform:`translateY(${-way}px)`}, {transform:'none'}]) };
    const near = Array.from({length:5}, (_, i) => { const s = r(95, 140) * U, x = (rnd() < .4 ? r(-.06, .04) : r(.86, 1.06)) * W, T = 700 + 160 * rnd(), a = r(0, 6), e = put(new Image(), -s / 2, -s / 2, s, s); e.alt = ''; e.src = url(pick(SOFT));      // ganz vorn: groß, unscharf, am Rand
      return go(e, [{transform:`translate(${x}px,${-s}px) rotate(${a}rad)`}, {transform:`translate(${x}px,${H + s}px) rotate(${a + 1.5}rad)`}], {duration:T, delay:-250 + i * (STOP - CUT) * 190}) });
    const world = l => div(`left:${left}px;top:${top}px;width:0;height:0`, ...l.filter(p => p.seen).map(piece));
    /* Der Berg ganz hinten im Eimer: viele kleine, dunklere Stücke in Reihen hintereinander, als EIN Bild */
    const mound = sheet(220, 190, U * D * 1.6, x => {
      const rows = 6, tint = [1.02, .76, .48].map(d => CORN.slice(0, 5).map(q => lit(q, Z * .6, d)));
      for (let i = 0; i < rows; i++) for (let j = 0, n = 9 - (i % 2); j < n; j++){
        const u = (j + .5 + r(-.25, .25)) / n * 2 - 1, half = 73 + i * 2, size = (21 + i * 2.4) * r(.82, 1.25) * 4 / 3, py = 84 - 64 * (1 - Math.abs(u) ** 2.4) + i * 12 + r(-5, 5), in0 = 23 + Math.max(0, py - 105) * .14 + size * .36, px = Math.max(in0, Math.min(220 - in0, 110 + u * half));      // Kuppel, jede Reihe etwas weiter vorn und tiefer
        x.save(); x.translate(px, py); x.drawImage(pick(tint[i >> 1]), -size / 2, -size / 2, size, size); x.restore();
      }
    });
    const hill = go(put(mound, -10 * U, -75 * U, 220 * U, 190 * U), KM); hill.style.transformOrigin = '50% 60%'; hill.style.willChange = 'transform';
    const inside = heap.filter(p => p.sy < 62).sort((a, b) => a.z - b.z || a.sy - b.sy), row = f => inside.filter(f).map(piece);      // weiter unten = weiter vorn.                  // was tiefer liegt, verdeckt der Eimer ganz
    const bucket = go(div(`left:${left}px;top:${top}px;width:${B}px;height:${BH}px;transform-origin:${MX * U}px ${MY * U}px;will-change:transform`, put(back, 0, 0, B, BH), hill, ...row(p => p.z < 2), put(front, 0, 0, B, BH), ...row(p => p.z === 2), put(disc, 62 * U, 96 * U, 76 * U, 76 * U), put(gold, 62 * U, 96 * U, 76 * U, 76 * U)), KB);
    front.style.willChange = disc.style.willChange = gold.style.willChange = 'transform';                       // eigene Ebene, damit sie sicher über dem Popcorn liegt
    const shade = go(put(SHADE, left + 5 * U, top + 218 * U, 190 * U, 28 * U), KS);
    const C = Array.from({length:13}, (_, i) => ({offset:i / 12, transform:`scale(${(1 + .14 * (1 - ease((CUT + SEC * i / 12) / (STOP + .3)))).toFixed(4)})`}));
    const cam = go(div(`inset:0;transform-origin:50% 47%;will-change:transform`, strip(80, 540, 15, 28, DIM, Math.min(D, 1.25)), strip(60, 740, 24, 42, MID, Math.min(D, 1.75)), shade, world(loose.filter(p => !p.z)), bucket, world(loose.filter(p => p.z)), ...near), C);
    const BIG = 2.5, word = div(`left:0;right:auto;top:${y0}px;width:${W * BIG}px;font-size:${Math.min(36, W * .088) * BIG}px;transform-origin:0 0;transform:scale(${1 / BIG})`); word.className = 'sp-w';      // so viel größer angelegt und wieder verkleinert: bleibt beim Heranfahren scharf
    [...'FilmSwipe'].forEach((ch, i) => { const s = document.createElement('span'); s.textContent = ch; if (i > 3) s.className = 'r'; word.append(s);
      go(s, [{opacity:0, transform:`translateY(${12 * BIG}px)`}, {opacity:1, transform:'none'}], {duration:380, delay:(WORD - CUT) * 1000 + i * 15, easing:'cubic-bezier(.22,.7,.25,1)'}) });
    const glow = document.createElement('div'); glow.className = 'sp-glow'; go(glow, [{opacity:0}, {opacity:1}], {duration:700, easing:'ease-out'});
    /* Steht der Eimer, zieht die Kamera schon ganz langsam heran, falls die App noch lädt: Es steht nie still */
    const idle = go(div(`inset:0;transform-origin:${TX}px ${TY}px;will-change:transform`, cam, word), [{transform:'none'}, {transform:'scale(1.12)'}], {duration:2600, delay:(STOP + .12 - CUT) * 1000, easing:'cubic-bezier(.35,0,.6,1)'});
    const dive = div(`inset:0;transform-origin:${TX}px ${TY}px;will-change:transform;opacity:.01`, idle);
    /* Hintergrund mit Loch hinter dem Play-Knopf. Sieht genauso aus wie der normale und löst ihn direkt vor dem Hineinfahren ab, denn durch das Dreieck soll man ja die App sehen */
    const plate = put(sheet(W, H, 1, x => { x.fillStyle = BG; x.fillRect(0, 0, W, H); x.save(); x.translate(W / 2, H * .45); x.scale(W * .9, H * .55); x.fillStyle = grad(x.createRadialGradient(0, 0, 0, 0, 0, 1), [0, '#5a1f22'], [1, BG]); x.beginPath(); x.arc(0, 0, 1, 0, 7); x.fill(); x.restore(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(TX, TY, 34 * U, 0, 7); x.fill() }), 0, 0, W, H);
    plate.style.opacity = .01; plate.style.willChange = 'transform,opacity'; dive.prepend(plate);
    return {glow, dive, plate, gold, hide:[plate, back, front, word], U, all, imgs, end:(STOP + .3 - CUT) * 1000};
  }

  let go; window.fsCalm = new Promise(f => go = f);              // App-Dateien erst starten, wenn alle Bewegungen bei der Grafikkarte liegen (index.html)
  let over = false, dive = null, S = null, finish; const ended = new Promise(f => finish = f), frame = () => new Promise(f => requestAnimationFrame(f));
  const gone = () => { isGone(); root.remove() };
  const out = () => {                                            // angetippt: kurz ausblenden
    if (over) return; over = true; root.style.pointerEvents = 'none';
    root.animate([{opacity:1}, {opacity:0}], {duration:260, fill:'forwards', easing:'ease-in-out'}); setTimeout(gone, 280);
  };
  /* Hinein in den Play-Knopf: Das Dreieck rückt in die Mitte und kommt immer schneller näher, dabei wird es zum Fenster. Dahinter steht die App, und am Ende ist das Dreieck größer als das Bild */
  const enter = async () => {
    if (over) return; if (!S) return out(); over = true; root.style.pointerEvents = 'none';
    const calm = () => Promise.race([frame().then(frame), new Promise(f => setTimeout(f, 200))]);
    await calm(); S.plate.style.opacity = 1; await calm(); root.style.background = 'none'; S.glow.style.display = 'none'; await calm();
    const T = 900, N = 90, FULL = Math.hypot(W, H) / 2 / (9.5 * S.U) * 1.15, K = [];      // FULL = so groß füllt das Dreieck alles
    let shut = 0;                                                // ab hier füllt die dunkle Scheibe das Bild: Was dahinter liegt, kann weg
    for (let i = 0; i <= N; i++){
      const u = i / N, p = Math.min(1, u * 1.25), m = p * p * (3 - 2 * p), k = FULL ** (u * u * (1.6 - .6 * u));
      K.push({transform:`translate(${((W / 2 - TX) * m).toFixed(2)}px,${((H / 2 - TY) * m).toFixed(2)}px) scale(${k.toFixed(4)})`}); if (!shut && 34 * S.U * k > Math.hypot(W, H) * .6) shut = u;
    }
    const o = {duration:T, fill:'forwards', easing:'linear'};
    const a = dive.animate(K, o); S.gold.animate([{opacity:1}, {opacity:1, offset:.1}, {opacity:0, offset:.42}, {opacity:0}], o);
    S.hide.forEach(e => e.animate([{opacity:1}, {opacity:1, offset:shut}, {opacity:0, offset:shut + .001}, {opacity:0}], o));
    await Promise.race([a.finished.catch(() => {}), new Promise(f => setTimeout(f, T + 300))]); gone();
  };
  (async () => {
    try{
      const s = S = build(); dive = s.dive; root.append(s.glow, dive);
      await Promise.race([Promise.all(s.imgs), new Promise(f => setTimeout(f, 400))]);
      await frame(); await frame();                              // alles liegt fast unsichtbar bereit, dann laufen alle im selben Moment los
      dive.style.opacity = 1; s.all.forEach(a => a.play());
      setTimeout(go, 120); setTimeout(finish, s.end);
    }catch(e){ console.error(e); go(); finish(); dive ||= root }
  })();

  const ready = new Promise(f => window.fsLoaded = f);           // ruft index.html, sobald alle App-Dateien gelaufen sind
  const shown = new Promise(f => window.fsShown = f);            // ruft app.js, sobald die erste Ansicht steht
  Promise.all([ended, ready.then(() => Promise.race([shown, new Promise(r => setTimeout(r, 1200))]))]).then(enter);
  root.addEventListener('pointerdown', () => { go(); ready.then(out) });
  setTimeout(() => { go(); ready.then(out) }, 6000);             // Netz, falls der Browser Animationen anhält
})();
