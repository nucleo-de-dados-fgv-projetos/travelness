/* Comprovante da rota do cupom de combustível.

   Mapa gerado a partir da origem e do destino, tudo no navegador e sem chave:
     1. endereço → coordenadas: Nominatim (busca de endereços do OpenStreetMap);
     2. rota de carro, km e tempo: OSRM (servidor público; se falhar, o da FOSSGIS);
     3. desenho: blocos do mapa do OpenStreetMap num canvas, com a rota, os pontos A e B,
        um quadro com os nomes e os km, e a atribuição exigida pelo OpenStreetMap.
   São serviços gratuitos de uso leve: no máximo uma busca de endereço por segundo, como pede
   o Nominatim, e alguns blocos de mapa por rota. Sem internet, ou se um serviço falhar, as
   funções lançam um erro com mensagem em português, que a tela mostra.

   Alternativa: o print da rota (do Google Maps, por exemplo), que só é reduzido e vira JPEG; o
   leitor de texto do app procura os km nele (kmDeRota, no fim deste arquivo). */

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const ROTEADORES = [
  "https://router.project-osrm.org/route/v1/driving/",
  "https://routing.openstreetmap.de/routed-car/route/v1/driving/",
];
const BLOCO = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const ATRIBUICAO = "© OpenStreetMap contributors · rota: OSRM";

const SEM_REDE = "Sem conexão com o serviço de mapas. Confira a internet e tente de novo.";

/* ------------------------------------------------------------- números */
export const fmtKm = (km) =>
  Number(km).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function fmtDuracao(min) {
  const m = Math.max(1, Math.round(min));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}

/* ------------------------------------------------------------- endereços */
const cacheGeo = new Map();
let ultimaBusca = 0;

async function esperaVez() {           // Nominatim: no máximo 1 pedido por segundo
  const falta = ultimaBusca + 1100 - Date.now();
  if (falta > 0) await new Promise((r) => setTimeout(r, falta));
  ultimaBusca = Date.now();
}

async function pega(url) {
  try { return await fetch(url); } catch { throw new Error(SEM_REDE); }
}

/** "Campinas/SP", "Avenida Paulista, 1000 · São Paulo/SP" — para conferir o que foi achado. */
export function nomeCurto(hit) {
  const a = hit.address || {};
  const cidade = a.city || a.town || a.village || a.municipality || a.city_district || a.county || "";
  const uf = (a["ISO3166-2-lvl4"] || "").replace(/^[A-Z]{2}-/, "");
  const cidadeUf = [cidade, uf].filter(Boolean).join("/");
  let local = hit.name || "";
  if (!local && a.road) local = a.house_number ? `${a.road}, ${a.house_number}` : a.road;
  if (local && local !== cidade) return cidadeUf ? `${local} · ${cidadeUf}` : local;
  return cidadeUf || String(hit.display_name || "").split(",").slice(0, 2).join(",").trim();
}

/** Coordenadas de um endereço, cidade ou lugar. Tenta primeiro no Brasil. null se não achar. */
export async function geocodifica(q) {
  const chave = q.trim().toLowerCase();
  if (cacheGeo.has(chave)) return cacheGeo.get(chave);
  for (const pais of ["br", ""]) {
    await esperaVez();
    const r = await pega(`${NOMINATIM}?format=jsonv2&limit=1&addressdetails=1&accept-language=pt-BR`
      + `${pais ? `&countrycodes=${pais}` : ""}&q=${encodeURIComponent(q.trim())}`);
    if (!r.ok) throw new Error(`A busca de endereços respondeu ${r.status}. Tente de novo em instantes.`);
    const j = await r.json();
    if (j[0]) {
      const hit = { lat: +j[0].lat, lon: +j[0].lon, nome: nomeCurto(j[0]) };
      cacheGeo.set(chave, hit);
      return hit;
    }
  }
  return null;
}

/** Rota de carro entre dois pontos: { km, min, coords: [[lon, lat], ...] }. */
export async function tracaRota(a, b) {
  let erro = null;
  for (const base of ROTEADORES) {
    let r;
    try { r = await fetch(`${base}${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson&alternatives=false&steps=false`); }
    catch { erro = new Error(SEM_REDE); continue; }
    const j = await r.json().catch(() => ({}));
    if (j.code === "Ok" && j.routes?.[0]) {
      const rt = j.routes[0];
      return { km: rt.distance / 1000, min: rt.duration / 60, coords: rt.geometry.coordinates };
    }
    if (j.code === "NoRoute") throw new Error("Não há rota de carro entre esses dois lugares.");
    erro = new Error(`O serviço de rotas respondeu ${j.code || r.status}. Tente de novo em instantes.`);
  }
  throw erro || new Error("Não consegui traçar a rota.");
}

/* ------------------------------------------------------------- desenho */
const lon2x = (lon, z) => ((lon + 180) / 360) * 256 * 2 ** z;
const lat2y = (lat, z) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * 256 * 2 ** z;
};

function carregaBloco(url, ms = 9000) {
  return new Promise((ok) => {
    const im = new Image();
    im.crossOrigin = "anonymous";           // sem isso o canvas não pode virar imagem
    const t = setTimeout(() => { im.src = ""; ok(null); }, ms);
    im.onload = () => { clearTimeout(t); ok(im); };
    im.onerror = () => { clearTimeout(t); ok(null); };
    im.src = url;
  });
}

function cabe(g, texto, larg) {             // corta com reticências até caber na largura
  if (g.measureText(texto).width <= larg) return texto;
  let t = texto;
  while (t.length > 1 && g.measureText(`${t}…`).width > larg) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

function pino(g, x, y, cor, letra) {
  g.beginPath(); g.arc(x, y, 17, 0, Math.PI * 2);
  g.fillStyle = "#fff"; g.fill();
  g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2);
  g.fillStyle = cor; g.fill();
  g.fillStyle = "#fff"; g.font = "700 16px system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(letra, x, y + 1);
}

function arredonda(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

const VERDE = "#0f9d6e", VERMELHO = "#c8372d", AZUL = "#1a6fe0";
const FONTE = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";

/** Desenha o mapa com a rota e devolve um JPEG. Sem os blocos do mapa (sem internet no meio
    do caminho), sai a rota sobre fundo liso, ainda com os nomes e os km. */
export async function desenhaMapa({ coords, km, min, a, b }, { largura = 1200, altura = 820 } = {}) {
  const TOPO = 128, MARGEM = 64;
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const [lon, lat] of coords) {
    if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
  }
  let z = 17;
  for (; z > 2; z--) {
    const w = lon2x(maxLon, z) - lon2x(minLon, z);
    const h = lat2y(minLat, z) - lat2y(maxLat, z);
    if (w <= largura - 2 * MARGEM && h <= altura - TOPO - 2 * MARGEM) break;
  }
  const cx = (lon2x(minLon, z) + lon2x(maxLon, z)) / 2;
  const cy = (lat2y(maxLat, z) + lat2y(minLat, z)) / 2;
  const x0 = cx - largura / 2;
  const y0 = cy - (TOPO + (altura - TOPO) / 2);

  const cv = document.createElement("canvas");
  cv.width = largura; cv.height = altura;
  const g = cv.getContext("2d");
  g.fillStyle = "#eef1f4"; g.fillRect(0, 0, largura, altura);

  // blocos do mapa
  const n = 2 ** z, pedidos = [];
  for (let ty = Math.floor(y0 / 256); ty <= Math.floor((y0 + altura - 1) / 256); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(x0 / 256); tx <= Math.floor((x0 + largura - 1) / 256); tx++) {
      const wx = ((tx % n) + n) % n;
      pedidos.push(carregaBloco(BLOCO(z, wx, ty)).then((im) => ({ im, tx, ty })));
    }
  }
  const blocos = await Promise.all(pedidos);
  let comMapa = 0;
  for (const { im, tx, ty } of blocos) {
    if (!im) continue;
    g.drawImage(im, Math.round(tx * 256 - x0), Math.round(ty * 256 - y0));
    comMapa++;
  }

  // a rota
  const px = coords.map(([lon, lat]) => [lon2x(lon, z) - x0, lat2y(lat, z) - y0]);
  g.lineJoin = "round"; g.lineCap = "round";
  for (const [cor, larg] of [["rgba(255,255,255,.95)", 11], [AZUL, 6]]) {
    g.beginPath();
    px.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = cor; g.lineWidth = larg; g.stroke();
  }
  const [ax, ay] = px[0], [bx, by] = px[px.length - 1];
  pino(g, bx, by, VERMELHO, "B");
  pino(g, ax, ay, VERDE, "A");

  // quadro de cima: A e B à esquerda, km e tempo à direita
  g.save();
  g.shadowColor = "rgba(0,0,0,.18)"; g.shadowBlur = 14; g.shadowOffsetY = 3;
  arredonda(g, 20, 18, largura - 40, TOPO - 34, 14);
  g.fillStyle = "#fff"; g.fill();
  g.restore();
  const direita = 300;
  g.textAlign = "right"; g.textBaseline = "alphabetic"; g.fillStyle = "#141a22";
  g.font = `800 40px ${FONTE}`;
  g.fillText(`${fmtKm(km)} km`, largura - 44, 70);
  g.font = `500 21px ${FONTE}`; g.fillStyle = "#4a5566";
  g.fillText(`de carro · ${fmtDuracao(min)}`, largura - 44, 100);
  const larguraNomes = largura - 44 - direita - 90;
  [[a, VERDE, "A", 52], [b, VERMELHO, "B", 90]].forEach(([p, cor, letra, y]) => {
    g.beginPath(); g.arc(56, y - 7, 13, 0, Math.PI * 2); g.fillStyle = cor; g.fill();
    g.fillStyle = "#fff"; g.font = `700 15px ${FONTE}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(letra, 56, y - 6);
    g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = "#141a22";
    g.font = `600 24px ${FONTE}`;
    g.fillText(cabe(g, p.nome, larguraNomes), 82, y);
  });

  // atribuição (exigida pelo OpenStreetMap)
  g.font = `500 15px ${FONTE}`;
  const at = comMapa ? ATRIBUICAO : "Mapa indisponível agora: só a rota · rota: OSRM";
  const wAt = g.measureText(at).width + 20;
  g.fillStyle = "rgba(255,255,255,.88)";
  g.fillRect(largura - wAt, altura - 28, wAt, 28);
  g.fillStyle = "#333"; g.textAlign = "right"; g.textBaseline = "middle";
  g.fillText(at, largura - 10, altura - 13);

  return new Promise((ok, falha) => cv.toBlob(
    (bl) => (bl ? ok(bl) : falha(new Error("Não consegui gerar a imagem do mapa."))), "image/jpeg", 0.82));
}

/** Endereços → rota → mapa. onEtapa(texto) avisa o andamento para o botão. */
export async function gerarMapaRota(origem, destino, onEtapa = () => {}) {
  if (!origem?.trim() || !destino?.trim()) throw new Error("Preencha a origem e o destino.");
  onEtapa("Buscando os endereços…");
  const a = await geocodifica(origem);
  if (!a) throw new Error(`Não achei “${origem.trim()}” no mapa. Escreva cidade e estado, por exemplo: Campinas, SP.`);
  const b = await geocodifica(destino);
  if (!b) throw new Error(`Não achei “${destino.trim()}” no mapa. Escreva cidade e estado, por exemplo: Campinas, SP.`);
  onEtapa("Traçando a rota…");
  const rota = await tracaRota(a, b);
  onEtapa("Desenhando o mapa…");
  const blob = await desenhaMapa({ ...rota, a, b });
  return { blob, km: rota.km, min: rota.min, a, b };
}

/* ------------------------------------------------------------- print */
/** Reduz o print anexado (lado maior até 1800 px) e devolve JPEG. */
export async function reduzImagem(file, max = 1800) {
  let fonte;
  try { fonte = await createImageBitmap(file); }
  catch {
    fonte = await new Promise((ok, falha) => {
      const im = new Image();
      im.onload = () => ok(im);
      im.onerror = () => falha(new Error("Não consegui abrir essa imagem. Anexe um print (foto ou captura de tela)."));
      im.src = URL.createObjectURL(file);
    });
  }
  const s = Math.min(1, max / Math.max(fonte.width, fonte.height));
  const cv = document.createElement("canvas");
  cv.width = Math.round(fonte.width * s); cv.height = Math.round(fonte.height * s);
  const g = cv.getContext("2d");
  g.fillStyle = "#fff"; g.fillRect(0, 0, cv.width, cv.height);
  g.drawImage(fonte, 0, 0, cv.width, cv.height);
  return new Promise((ok, falha) => cv.toBlob(
    (bl) => (bl ? ok(bl) : falha(new Error("Não consegui ler essa imagem."))), "image/jpeg", 0.88));
}

/** Link da mesma rota no Google Maps (abre o app no celular), para quem prefere tirar o print. */
export const linkGoogleMaps = (origem, destino) =>
  `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origem.trim())}`
  + `&destination=${encodeURIComponent(destino.trim())}&travelmode=driving`;

/* Km num print de rota do Google Maps. No app, a rota escolhida aparece como
   "1 h 15 min (95,7 km)"; na versão web, "1 h 15 min" e "95,7 km" em seguida. Por isso a ordem:
   número entre parênteses; número logo depois de "min"; primeiro número seguido de "km".
   Aceita "1.234 km" (milhar) e "95.7 km". Devolve null se não achar. */
const NUM = String.raw`(\d{1,3}(?:\.\d{3})+|\d{1,4}(?:[.,]\d{1,2})?)`;
const numero = (s) => (/^\d{1,3}(?:\.\d{3})+$/.test(s) ? +s.replace(/\./g, "") : +s.replace(",", "."));

export function kmDeRota(texto) {
  const t = String(texto || "").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase().replace(/\s+/g, " ");
  const padroes = [
    new RegExp(String.raw`\(\s*${NUM}\s*KM\s*\)`),
    new RegExp(String.raw`MIN\W{0,4}${NUM}\s*KM\b`),
    new RegExp(String.raw`(?:^|[^\d.,])${NUM}\s*KM\b`),
  ];
  for (const re of padroes) {
    const m = re.exec(t);
    if (m) {
      const km = numero(m[1]);
      if (km > 0 && km < 5000) return Math.round(km * 10) / 10;
    }
  }
  return null;
}
