import { CanvasTexture, RepeatWrapping, SRGBColorSpace, TextureLoader, type Texture } from "three";

/** Dokular dosyadan değil, burada çizilir: indirme yok, her ekranda net. */

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (!g) throw new Error("canvas 2d yok");
  return [c, g];
}

/** Her açılışta aynı görünsün diye sabit tohumlu rastgele sayı. */
function random(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function finish(c: HTMLCanvasElement, anisotropy: number, srgb = true): CanvasTexture {
  const t = new CanvasTexture(c);
  if (srgb) t.colorSpace = SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

/** Ceviz: damarlar x ekseni boyunca. */
export function woodTexture(anisotropy: number): Texture {
  const [c, g] = canvas(1024, 256);
  const r = random(7);
  g.fillStyle = "#6E4528";
  g.fillRect(0, 0, 1024, 256);
  for (let i = 0; i < 26; i++) {
    g.fillStyle = r() < 0.5 ? "rgba(38,20,9,0.16)" : "rgba(186,126,74,0.12)";
    g.fillRect(0, r() * 256, 1024, 4 + r() * 22);
  }
  for (let i = 0; i < 330; i++) {
    const y = r() * 256;
    const a = 1 + r() * 5;
    const p = r() * 6;
    g.strokeStyle = r() < 0.66 ? `rgba(34,17,8,${0.08 + r() * 0.24})` : `rgba(205,146,92,${0.05 + r() * 0.13})`;
    g.lineWidth = 0.5 + r() * 1.5;
    g.beginPath();
    for (let x = 0; x <= 1024; x += 32) {
      // 1024'te başa dönen dalga: doku uç uca eklenince iz kalmaz.
      const yy = y + a * Math.sin((x / 1024) * Math.PI * 2 + p) + a * 0.5 * Math.sin((x / 1024) * Math.PI * 6 + p * 2);
      if (x === 0) g.moveTo(x, yy);
      else g.lineTo(x, yy);
    }
    g.stroke();
  }
  for (let i = 0; i < 1500; i++) {
    g.fillStyle = `rgba(28,13,6,${0.12 + r() * 0.25})`;
    g.fillRect(r() * 1024, r() * 256, 5 + r() * 24, 0.8);
  }
  const t = finish(c, anisotropy);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Saha: biçilmiş çim şeritleri, kireç çizgiler ve duvar diplerindeki karartı. */
export function fieldTexture(W: number, L: number, goalW: number, anisotropy: number): Texture {
  const k = 3;
  const [c, g] = canvas(W * k, L * k);
  const r = random(21);
  g.scale(k, k);
  const bands = 12;
  for (let i = 0; i < bands; i++) {
    g.fillStyle = i % 2 ? "#2F6A2B" : "#265A25";
    g.fillRect(0, (i * L) / bands, W, L / bands + 1);
  }
  for (let i = 0; i < 26000; i++) {
    g.fillStyle = r() < 0.5 ? `rgba(12,34,10,${r() * 0.2})` : `rgba(160,205,110,${r() * 0.13})`;
    g.fillRect(r() * W, r() * L, 0.5, 1 + r() * 2.4);
  }
  g.strokeStyle = "rgba(234,238,226,0.86)";
  g.fillStyle = "rgba(234,238,226,0.86)";
  g.lineWidth = 2.2;
  const m = 10;
  g.strokeRect(m, m, W - 2 * m, L - 2 * m);
  g.beginPath();
  g.moveTo(m, L / 2);
  g.lineTo(W - m, L / 2);
  g.stroke();
  g.beginPath();
  g.arc(W / 2, L / 2, 46, 0, Math.PI * 2);
  g.stroke();
  g.beginPath();
  g.arc(W / 2, L / 2, 2.6, 0, Math.PI * 2);
  g.fill();
  const BW = 172;
  const BD = 84;
  for (const top of [true, false]) {
    const y = top ? m : L - m;
    const d = top ? 1 : -1;
    g.strokeRect(W / 2 - BW / 2, top ? m : L - m - BD, BW, BD);
    g.strokeRect(W / 2 - goalW / 2, top ? m : L - m - 32, goalW, 32);
    g.beginPath();
    g.arc(W / 2, y + d * 60, 2.2, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.beginPath();
    g.rect(0, top ? m + BD : 0, W, top ? L : L - m - BD);
    g.clip();
    g.beginPath();
    g.arc(W / 2, y + d * 60, 40, 0, Math.PI * 2);
    g.stroke();
    g.restore();
    for (const x of [m, W - m]) {
      g.beginPath();
      g.arc(x, y, 9, 0, Math.PI * 2);
      g.save();
      g.clip();
      g.beginPath();
      g.rect(m, m, W - 2 * m, L - 2 * m);
      g.clip();
      g.beginPath();
      g.arc(x, y, 8, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
  }
  // Çizgiler basılı görünsün: üstlerinden hafif doku geçer.
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(30,60,26,${r() * 0.22})`;
    g.fillRect(r() * W, r() * L, 0.6, 1.4);
  }
  const edge = (x0: number, y0: number, x1: number, y1: number, a: number) => {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    gr.addColorStop(0, `rgba(0,0,0,${a})`);
    gr.addColorStop(0.4, `rgba(0,0,0,${a * 0.32})`);
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, W, L);
  };
  edge(0, 0, 34, 0, 0.55);
  edge(W, 0, W - 34, 0, 0.55);
  edge(0, 0, 0, 44, 0.6);
  edge(0, L, 0, L - 44, 0.6);
  return finish(c, anisotropy);
}

/** Top: gerçek top fotoğrafından bütün küreye yayılmış deri ve dikiş dokusu. */
export async function loadBallTexture(): Promise<Texture> {
  const t = await new TextureLoader().loadAsync("/langirt-top.webp");
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Forma numarası. */
export function numberTexture(n: number, color: string, font: string): Texture {
  const [c, g] = canvas(192, 256);
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `700 ${n > 9 ? 190 : 214}px ${font}`;
  g.fillText(String(n), 96, 132, 180);
  return finish(c, 4);
}

/** Kale içi: karanlık boşluk ve file. */
export function netTexture(): Texture {
  const [c, g] = canvas(416, 160);
  const gr = g.createLinearGradient(0, 0, 0, 160);
  gr.addColorStop(0, "#020302");
  gr.addColorStop(1, "#121710");
  g.fillStyle = gr;
  g.fillRect(0, 0, 416, 160);
  g.strokeStyle = "rgba(225,230,218,0.3)";
  g.lineWidth = 1.6;
  for (let x = -160; x < 576; x += 20) {
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x + 160, 160);
    g.moveTo(x + 160, 0);
    g.lineTo(x, 160);
    g.stroke();
  }
  return finish(c, 4);
}

/** Masanın önündeki pirinç isim levhası. */
export function plateTexture(text: string, font: string): Texture {
  const [c, g] = canvas(640, 112);
  const gr = g.createLinearGradient(0, 0, 640, 112);
  gr.addColorStop(0, "#C9A65A");
  gr.addColorStop(0.5, "#E2C685");
  gr.addColorStop(1, "#B08D45");
  g.fillStyle = gr;
  g.fillRect(0, 0, 640, 112);
  g.strokeStyle = "rgba(60,40,12,0.7)";
  g.lineWidth = 3;
  g.strokeRect(10, 10, 620, 92);
  g.fillStyle = "#2E2009";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `600 70px ${font}`;
  try {
    g.letterSpacing = "8px";
  } catch {
    // eski tarayıcı: aralıksız yazılır
  }
  g.fillText(text, 324, 60, 590);
  return finish(c, 4);
}

/** Yumuşak yuvarlak leke: temas gölgesi. */
export function blobTexture(): Texture {
  const [c, g] = canvas(128, 128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, "rgba(0,0,0,0.85)");
  gr.addColorStop(0.45, "rgba(0,0,0,0.4)");
  gr.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return finish(c, 1, false);
}

/** Masanın yere düşen gölgesi (kenarları yumuşak dikdörtgen). */
export function floorShadowTexture(w: number, h: number, blur: number): Texture {
  const s = 0.5;
  const [c, g] = canvas(Math.round((w + 4 * blur) * s), Math.round((h + 4 * blur) * s));
  // Tuvalin dışına çizilip gölgesi içeri düşürülür: ctx.filter'ı desteklemeyen Safari'de de çalışır.
  g.shadowColor = "rgba(0,0,0,0.75)";
  g.shadowBlur = blur * s * 1.6;
  g.shadowOffsetX = 5000;
  g.fillStyle = "#000";
  g.fillRect(2 * blur * s - 5000, 2 * blur * s, w * s, h * s);
  return finish(c, 1, false);
}
