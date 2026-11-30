/* Comprovante da rota do cupom de combustível.

   Mapa gerado a partir da origem, das paradas e do destino, tudo no navegador e sem chave:
     1. endereço → coordenadas, numa cadeia que tenta do mais preciso ao mais genérico:
        CEP (AwesomeAPI, que devolve o ponto do CEP), o texto como foi escrito e uma versão
        simplificada (abreviações por extenso, sem CEP nem bairro) no Nominatim do OpenStreetMap,
        a busca estruturada (rua, cidade, UF), o Photon (tolerante a erros de digitação) e, por
        último, o centro da cidade, avisando que o ponto é aproximado;
     2. rota de carro, km e tempo passando pelas paradas: OSRM (servidor público; se falhar, o
        da FOSSGIS);
     3. desenho: blocos do mapa do OpenStreetMap num canvas, com a rota, os pontos A, B, C…,
        um quadro com os nomes e os km, e a atribuição exigida pelo OpenStreetMap.
   São serviços gratuitos de uso leve: no máximo uma busca por segundo no Nominatim, como ele
   pede, e alguns blocos de mapa por rota. Sem internet, ou se um serviço falhar, as funções
   lançam um erro com mensagem em português, que a tela mostra.

   O endereço do posto sai do CNPJ da nota (BrasilAPI, com os dados da Receita Federal) ou,
   sem CNPJ, do cabeçalho do texto lido da nota.

   Alternativa ao mapa: o print da rota (do Google Maps, por exemplo), que só é reduzido e vira
   JPEG; o leitor de texto do app procura os km nele (kmDeRota, no fim deste arquivo). */

const NOMINATIM = "https://nominatim.openstreetmap.org/search";
const PHOTON = "https://photon.komoot.io/api/";
const CEP_COORD = (cep) => `https://cep.awesomeapi.com.br/json/${cep}`;
const CNPJ_API = (cnpj) => `https://brasilapi.com.br/api/cnpj/v1/${cnpj}`;
const ROTEADORES = [
  "https://router.project-osrm.org/route/v1/driving/",
  "https://routing.openstreetmap.de/routed-car/route/v1/driving/",
];
const BLOCO = (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`;
const ATRIBUICAO = "© OpenStreetMap contributors · rota: OSRM";
const BRASIL = "-74.1,-33.8,-34.7,5.3";        // caixa do Brasil para o Photon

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

/* ------------------------------------------------------------- texto de endereço */
const UFS = new Set("AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(" "));
const ESTADOS = {
  acre: "AC", alagoas: "AL", amapa: "AP", amazonas: "AM", bahia: "BA", ceara: "CE", "distrito federal": "DF",
  "espirito santo": "ES", goias: "GO", maranhao: "MA", "mato grosso": "MT", "mato grosso do sul": "MS",
  "minas gerais": "MG", para: "PA", paraiba: "PB", parana: "PR", pernambuco: "PE", piaui: "PI",
  "rio de janeiro": "RJ", "rio grande do norte": "RN", "rio grande do sul": "RS", rondonia: "RO", roraima: "RR",
  "santa catarina": "SC", "sao paulo": "SP", sergipe: "SE", tocantins: "TO",
};
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const chave = (s) => semAcento(s).toLowerCase().replace(/\s+/g, " ").trim();

const ABREVIACOES = [
  [/\bAV\.?\s+/gi, "Avenida "], [/\bR\.\s*/gi, "Rua "], [/^R\s+/i, "Rua "], [/\bROD\.?\s+/gi, "Rodovia "],
  [/\bESTR?\.\s*/gi, "Estrada "], [/\bAL\.\s*/gi, "Alameda "], [/\bP[CÇ]A\.?\s+/gi, "Praça "],
  [/\bTRAV?\.\s*/gi, "Travessa "], [/\bTV\.\s*/gi, "Travessa "], [/\bLGO?\.\s*/gi, "Largo "],
  [/\bDR\.\s*/gi, "Doutor "], [/\bPROF\.\s*/gi, "Professor "], [/\bENG\.\s*/gi, "Engenheiro "],
  [/\bGOV\.\s*/gi, "Governador "], [/\bPRES\.\s*/gi, "Presidente "], [/\bSTA\.\s*/gi, "Santa "],
  [/\bSTO\.\s*/gi, "Santo "], [/\bN[º°o]\.?\s*(?=\d)/gi, ""], [/\bS\/N\b/gi, ""],
];
const expande = (s) => ABREVIACOES.reduce((t, [re, por]) => t.replace(re, por), String(s || "")).replace(/\s+/g, " ").trim();

/** "AV WASHINGTON LUIS" → "Av Washington Luis"; preposições em minúscula, UF em maiúscula. */
export function titulo(s) {
  return String(s || "").toLowerCase().replace(/\s+/g, " ").trim()
    .replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase())
    .replace(/\s(De|Da|Do|Das|Dos|E)\s/g, (m) => m.toLowerCase());
}

/** Separa CEP, cidade e UF, logradouro e número de um endereço escrito à brasileira, como vem
    nas notas: "AV. WASHINGTON LUIS, 6817 - JARDIM ALEDA, SAO PAULO - SP, 04627-005". */
export function analisaEndereco(texto) {
  const t = String(texto || "").replace(/\s+/g, " ").trim();
  const mc = t.match(/\b(\d{5})-?(\d{3})\b/);
  const cep = mc ? mc[1] + mc[2] : "";
  let resto = t.replace(/\bCEP:?\s*/i, "").replace(/\b\d{5}-?\d{3}\b/, "").replace(/[\s,.-]+$/, "");
  let cidade = "", uf = "";
  const mu = resto.match(/([^\d,;()-]+?)\s*[-/,]\s*([A-Za-z]{2})$/);
  if (mu && UFS.has(mu[2].toUpperCase())) {
    cidade = mu[1].trim(); uf = mu[2].toUpperCase();
    resto = resto.slice(0, mu.index).replace(/[\s,-]+$/, "");
  }
  const partes = resto.split(/\s*,\s*|\s+-\s+/).map((p) => p.trim()).filter(Boolean);
  let logradouro = partes[0] || "", numero = "";
  const km = /\bKM\s*\d+([.,]\d+)?$/i.test(logradouro);      // "Rod. Anhanguera km 23": marco, não número
  const mp = partes[1]?.match(/^(\d+[A-Za-z]?)\b/);              // "6817" ou "6817 Jardim Aleda"
  if (mp) numero = mp[1];
  else if (!km) {
    const mn = logradouro.match(/^(.*\D)\s+(\d+[A-Za-z]?)$/);
    if (mn) { logradouro = mn[1]; numero = mn[2]; }
  }
  // sem palavra de rua, a primeira parte é um lugar ou a própria cidade
  const ehRua = /^(rua|avenida|av\b|r\b|rodovia|rod\b|estrada|alameda|al\b|pra[cç]a|travessa|largo|via|viela|marginal)/i
    .test(expande(logradouro));
  return { cep, cidade, uf, logradouro: ehRua ? expande(logradouro) : "", numero, lugar: ehRua ? "" : partes[0] || "", original: t };
}

/** Versão simplificada para a busca: abreviações por extenso, sem CEP e sem bairro. */
export function simplifica(texto) {
  const e = analisaEndereco(texto);
  if (!e.logradouro || !e.cidade) return expande(texto.replace(/\b\d{5}-?\d{3}\b/, "").replace(/\bCEP:?\s*/i, ""));
  return [e.logradouro, e.numero, e.cidade, e.uf].filter(Boolean).join(", ");
}

/* ------------------------------------------------------------- busca de endereços */
const cacheGeo = new Map();
let ultimaBusca = 0;

async function esperaVez() {           // Nominatim: no máximo 1 pedido por segundo
  const falta = ultimaBusca + 1100 - Date.now();
  if (falta > 0) await new Promise((r) => setTimeout(r, falta));
  ultimaBusca = Date.now();
}

async function pegaJson(url) {
  let r;
  try { r = await fetch(url); } catch { throw new Error(SEM_REDE); }
  if (!r.ok) return null;
  return r.json().catch(() => null);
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

async function nominatim(params) {
  await esperaVez();
  const j = await pegaJson(`${NOMINATIM}?format=jsonv2&limit=1&addressdetails=1&accept-language=pt-BR&countrycodes=br&${params}`);
  return j?.[0] ? { lat: +j[0].lat, lon: +j[0].lon, nome: nomeCurto(j[0]), cidade: chave(j[0].address?.city || j[0].address?.town || j[0].address?.village || j[0].address?.municipality || "") } : null;
}
const livre = (q) => nominatim(`q=${encodeURIComponent(q)}`);

async function porCep(e) {
  const j = await pegaJson(CEP_COORD(e.cep));
  if (!j || !j.lat || !j.lng) return null;
  const rua = [j.address?.replace(/,.*$/, ""), e.numero].filter(Boolean).join(", ");
  return { lat: +j.lat, lon: +j.lng, nome: `${rua ? `${rua} · ` : ""}${j.city}/${j.state}`, cidade: chave(j.city) };
}

async function photon(q, cidadeEsperada) {
  const j = await pegaJson(`${PHOTON}?q=${encodeURIComponent(q)}&limit=3&bbox=${BRASIL}`);
  for (const f of j?.features || []) {
    const p = f.properties || {};
    const cidade = p.city || p.county || p.name || "";
    if (cidadeEsperada && chave(cidade) !== chave(cidadeEsperada)) continue;    // outra cidade: descarta
    const uf = ESTADOS[chave(p.state)] || "";
    const rua = p.street ? [p.street, p.housenumber].filter(Boolean).join(", ") : "";
    const local = p.name && chave(p.name) !== chave(cidade) ? p.name : rua;
    const [lon, lat] = f.geometry.coordinates;
    return { lat, lon, nome: `${local ? `${local} · ` : ""}${[cidade, uf].filter(Boolean).join("/")}`, cidade: chave(cidade) };
  }
  return null;
}

/** Coordenadas de um endereço, cidade ou lugar: { lat, lon, nome, aproximado }, ou null.
    `aproximado` = só achou a cidade (o ponto é o centro dela). */
export async function geocodifica(q) {
  const texto = String(q || "").trim();
  const k = chave(texto);
  if (cacheGeo.has(k)) return cacheGeo.get(k);
  const e = analisaEndereco(texto);
  const simples = simplifica(texto);
  const tentativas = [];
  if (e.cep) tentativas.push(() => porCep(e));
  tentativas.push(() => livre(texto));
  if (chave(simples) !== k) tentativas.push(() => livre(simples));
  if (e.logradouro && e.cidade) {
    tentativas.push(() => nominatim(`street=${encodeURIComponent([e.numero, e.logradouro].filter(Boolean).join(" "))}`
      + `&city=${encodeURIComponent(e.cidade)}${e.uf ? `&state=${e.uf}` : ""}`));
  }
  tentativas.push(() => photon(simples, e.cidade));
  const ruaSemKm = e.logradouro.replace(/\s*\bKM\b.*$/i, "");
  if (e.logradouro && e.cidade && (e.numero || ruaSemKm !== e.logradouro)) {
    tentativas.push(() => livre(`${ruaSemKm}, ${e.cidade}, ${e.uf}`));          // só a rua
  }
  if (e.cidade) {
    tentativas.push(async () => {
      const h = await livre(`${e.cidade}, ${e.uf}`);
      return h && { ...h, aproximado: true };
    });
  }
  // um serviço fora do ar não derruba a busca: segue para a próxima tentativa
  let falhas = 0;
  for (const t of tentativas) {
    let hit = null;
    try { hit = await t(); } catch { falhas++; continue; }
    if (hit && (!e.cidade || !hit.cidade || hit.cidade === chave(e.cidade) || hit.aproximado)) {
      cacheGeo.set(k, hit);
      return hit;
    }
  }
  if (falhas === tentativas.length) throw new Error(SEM_REDE);
  return null;
}

/* ------------------------------------------------------------- endereço do posto */
function enderecoDaReceita(j) {
  const tipo = titulo(j.descricao_tipo_de_logradouro || "");
  let rua = titulo(j.logradouro || "");
  if (!rua) return "";
  if (tipo && !chave(rua).startsWith(chave(tipo))) rua = `${tipo} ${rua}`;
  const cep = String(j.cep || "").replace(/\D/g, "");
  return [
    `${rua}, ${j.numero && !/^s\/?n$/i.test(j.numero) ? j.numero : "s/n"}`,
    j.bairro ? ` - ${titulo(j.bairro)}` : "",
    j.municipio ? `, ${titulo(j.municipio)}${j.uf ? ` - ${j.uf}` : ""}` : "",
    cep.length === 8 ? `, ${cep.slice(0, 5)}-${cep.slice(5)}` : "",
  ].join("");
}

/** Endereço do emitente no cabeçalho do texto lido da nota (NFC-e): a linha com rua/avenida
    e, se vier logo abaixo, a de bairro, cidade, UF ou CEP. */
export function enderecoDoTexto(texto) {
  const linhas = String(texto || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 20);
  const rua = /\b(RUA|R\.|AV\.?|AVENIDA|ROD\.?|RODOVIA|ESTRADA|ESTR?\.|ALAMEDA|AL\.|PRA[CÇ]A|P[CÇ]A\.?|TRAVESSA|TV\.|LARGO|MARGINAL|BR[- ]?\d{3}|SP[- ]?\d{3})\b/i;
  const fora = /CNPJ|CPF|\bI\.?E\.?\b|INSCRI|DOCUMENTO|DANFE|NFC|CONSUMIDOR|EXTRATO|CUPOM/i;
  const i = linhas.findIndex((l) => rua.test(l) && !fora.test(l));
  if (i < 0) return "";
  let end = linhas[i];
  const prox = linhas[i + 1] || "";
  if (!fora.test(prox) && (/\b\d{5}-?\d{3}\b/.test(prox) || /[-/,]\s*[A-Z]{2}\s*$/.test(prox))) end += `, ${prox}`;
  return end.replace(/\s+/g, " ").replace(/\s*,\s*,/g, ",").trim();
}

/** Endereço do posto da nota: { endereco, nome, fonte: "cnpj" | "nota" } ou null. */
export async function enderecoDoPosto(receipt) {
  const cnpj = String(receipt.cnpj || "").replace(/\D/g, "")
    || String(receipt.chave_acesso || "").replace(/\D/g, "").slice(6, 20);
  if (cnpj.length === 14) {
    const j = await pegaJson(CNPJ_API(cnpj)).catch(() => null);
    const endereco = j && enderecoDaReceita(j);
    if (endereco) return { endereco, nome: titulo(j.nome_fantasia || j.razao_social || ""), fonte: "cnpj" };
  }
  const doTexto = enderecoDoTexto(receipt.ocr_text);
  return doTexto ? { endereco: doTexto, nome: "", fonte: "nota" } : null;
}

/* ------------------------------------------------------------- rota */
/** Rota de carro passando pelos pontos, na ordem: { km, min, coords, pinos }. */
export async function tracaRota(pontos) {
  const caminho = pontos.map((p) => `${p.lon},${p.lat}`).join(";");
  let erro = null;
  for (const base of ROTEADORES) {
    let r;
    try { r = await fetch(`${base}${caminho}?overview=full&geometries=geojson&alternatives=false&steps=false`); }
    catch { erro = new Error(SEM_REDE); continue; }
    const j = await r.json().catch(() => ({}));
    if (j.code === "Ok" && j.routes?.[0]) {
      const rt = j.routes[0];
      const pinos = (j.waypoints || []).map((w) => w.location);
      return { km: rt.distance / 1000, min: rt.duration / 60, coords: rt.geometry.coordinates, pinos };
    }
    if (j.code === "NoRoute") throw new Error("Não há rota de carro entre esses lugares.");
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

const FONTE = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const VERDE = "#0f9d6e", VERMELHO = "#c8372d", LARANJA = "#d9631e", AZUL = "#1a6fe0";
export const letra = (i) => String.fromCharCode(65 + i);          // A, B, C…
const corDo = (i, n) => (i === 0 ? VERDE : i === n - 1 ? VERMELHO : LARANJA);

function pino(g, x, y, cor, l) {
  g.beginPath(); g.arc(x, y, 17, 0, Math.PI * 2);
  g.fillStyle = "#fff"; g.fill();
  g.beginPath(); g.arc(x, y, 13, 0, Math.PI * 2);
  g.fillStyle = cor; g.fill();
  g.fillStyle = "#fff"; g.font = `700 16px ${FONTE}`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(l, x, y + 1);
}

function arredonda(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** Desenha o mapa com a rota e devolve um JPEG. Sem os blocos do mapa (sem internet no meio
    do caminho), sai a rota sobre fundo liso, ainda com os nomes e os km. */
export async function desenhaMapa({ coords, km, min, pontos, pinos = [] }, { largura = 1200 } = {}) {
  const MAX_LINHAS = 6;
  const linhas = Math.min(pontos.length, MAX_LINHAS);
  const TOPO = 52 + 38 * linhas, MARGEM = 64;
  const altura = 820 + 38 * Math.max(0, linhas - 2);
  const marcas = pontos.map((p, i) => pinos[i] || [p.lon, p.lat]);
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const [lon, lat] of [...coords, ...marcas]) {
    if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
  }
  const livreW = largura - 2 * MARGEM, livreH = altura - TOPO - 2 * MARGEM;
  let z = 17, w = 0, h = 0;
  for (; z > 2; z--) {
    w = lon2x(maxLon, z) - lon2x(minLon, z);
    h = lat2y(minLat, z) - lat2y(maxLat, z);
    if (w <= livreW && h <= livreH) break;
  }
  /* O zoom dos blocos anda em degraus (cada um dobra a escala), e a rota podia ocupar só metade
     do espaço. Quando sobra muito, usa os blocos do degrau seguinte, desenhados um pouco menores
     (fator k entre 0,6 e 1): a rota preenche o quadro e o mapa continua nítido. */
  const sobra = Math.min(livreW / Math.max(w, 1), livreH / Math.max(h, 1));
  let k = 1;
  if (z < 17 && sobra >= 1.25) { z += 1; k = Math.min(sobra, 2) / 2; }
  const T = 256 * k;                                             // lado do bloco no desenho
  const X = (lon) => lon2x(lon, z) * k, Y = (lat) => lat2y(lat, z) * k;
  const cx = (X(minLon) + X(maxLon)) / 2;
  const cy = (Y(maxLat) + Y(minLat)) / 2;
  const x0 = cx - largura / 2;
  const y0 = cy - (TOPO + (altura - TOPO) / 2);

  const cv = document.createElement("canvas");
  cv.width = largura; cv.height = altura;
  const g = cv.getContext("2d");
  g.fillStyle = "#eef1f4"; g.fillRect(0, 0, largura, altura);

  // blocos do mapa
  const n = 2 ** z, pedidos = [];
  for (let ty = Math.floor(y0 / T); ty <= Math.floor((y0 + altura - 1) / T); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(x0 / T); tx <= Math.floor((x0 + largura - 1) / T); tx++) {
      const wx = ((tx % n) + n) % n;
      pedidos.push(carregaBloco(BLOCO(z, wx, ty)).then((im) => ({ im, tx, ty })));
    }
  }
  const blocos = await Promise.all(pedidos);
  let comMapa = 0;
  g.imageSmoothingQuality = "high";
  for (const { im, tx, ty } of blocos) {
    if (!im) continue;
    const bx = Math.floor(tx * T - x0), by = Math.floor(ty * T - y0);
    g.drawImage(im, bx, by, Math.ceil(T) + 1, Math.ceil(T) + 1);   // +1: sem frestas entre os blocos
    comMapa++;
  }

  // a rota e os pontos (o último por cima; a origem por cima de tudo)
  const px = ([lon, lat]) => [X(lon) - x0, Y(lat) - y0];
  const linha = coords.map(px);
  g.lineJoin = "round"; g.lineCap = "round";
  for (const [cor, larg] of [["rgba(255,255,255,.95)", 11], [AZUL, 6]]) {
    g.beginPath();
    linha.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = cor; g.lineWidth = larg; g.stroke();
  }
  for (let i = marcas.length - 1; i >= 0; i--) {
    const [x, y] = px(marcas[i]);
    pino(g, x, y, corDo(i, marcas.length), letra(i));
  }

  // quadro de cima: os pontos à esquerda, km e tempo à direita
  g.save();
  g.shadowColor = "rgba(0,0,0,.18)"; g.shadowBlur = 14; g.shadowOffsetY = 3;
  arredonda(g, 20, 18, largura - 40, TOPO - 34, 14);
  g.fillStyle = "#fff"; g.fill();
  g.restore();
  g.textAlign = "right"; g.textBaseline = "alphabetic"; g.fillStyle = "#141a22";
  g.font = `800 40px ${FONTE}`;
  g.fillText(`${fmtKm(km)} km`, largura - 44, 70);
  g.font = `500 21px ${FONTE}`; g.fillStyle = "#4a5566";
  g.fillText(`de carro · ${fmtDuracao(min)}`, largura - 44, 100);
  if (pontos.length > 2) g.fillText(`${pontos.length - 2} parada${pontos.length > 3 ? "s" : ""}`, largura - 44, 128);
  const larguraNomes = largura - 44 - 300 - 90;
  for (let i = 0; i < linhas; i++) {
    const ultimo = i === linhas - 1;
    const idx = ultimo ? pontos.length - 1 : i;                  // a última linha é sempre o destino
    const p = pontos[idx];
    const y = 52 + 38 * i;
    g.beginPath(); g.arc(56, y - 7, 13, 0, Math.PI * 2); g.fillStyle = corDo(idx, pontos.length); g.fill();
    g.fillStyle = "#fff"; g.font = `700 15px ${FONTE}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(letra(idx), 56, y - 6);
    g.textAlign = "left"; g.textBaseline = "alphabetic"; g.fillStyle = "#141a22";
    g.font = `600 24px ${FONTE}`;
    let nome = p.nome + (p.aproximado ? " (centro da cidade)" : "");
    if (i === MAX_LINHAS - 2 && pontos.length > MAX_LINHAS) nome = `… e mais ${pontos.length - MAX_LINHAS + 1} paradas`;
    g.fillText(cabe(g, nome, larguraNomes), 82, y);
  }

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

/** Endereços (origem, paradas, destino) → rota → mapa. onEtapa(texto) avisa o andamento. */
export async function gerarMapaRota(enderecos, onEtapa = () => {}) {
  const lista = enderecos.map((s) => String(s || "").trim()).filter(Boolean);
  if (lista.length < 2) throw new Error("Preencha a origem e o destino.");
  const pontos = [];
  for (let i = 0; i < lista.length; i++) {
    onEtapa(lista.length > 2 ? `Buscando o endereço ${i + 1} de ${lista.length}…` : "Buscando os endereços…");
    const p = await geocodifica(lista[i]);
    if (!p) throw new Error(`Não achei “${lista[i]}” no mapa. Escreva rua, número, cidade e UF (ex.: Rua X, 100, Campinas, SP) ou só cidade e UF.`);
    pontos.push(p);
  }
  onEtapa("Traçando a rota…");
  const rota = await tracaRota(pontos);
  onEtapa("Desenhando o mapa…");
  const blob = await desenhaMapa({ ...rota, pontos });
  return { blob, km: rota.km, min: rota.min, pontos, aproximados: lista.filter((_, i) => pontos[i].aproximado) };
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

/** Link da mesma rota no Google Maps, com as paradas (abre o app no celular). */
export const linkGoogleMaps = (origem, destino, paradas = []) => {
  const ps = paradas.map((p) => String(p || "").trim()).filter(Boolean);
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origem.trim())}`
    + `&destination=${encodeURIComponent(destino.trim())}`
    + (ps.length ? `&waypoints=${ps.map(encodeURIComponent).join("%7C")}` : "") + "&travelmode=driving";
};

/* Km num print de rota do Google Maps. No app, a rota escolhida aparece como
   "1 h 15 min (95,7 km)"; na versão web, "1 h 15 min" e "95,7 km" em seguida. Por isso a ordem:
   número entre parênteses; número logo depois de "min"; primeiro número seguido de "km".
   Aceita "1.234 km" (milhar) e "95.7 km". Devolve null se não achar. */
const NUM = String.raw`(\d{1,3}(?:\.\d{3})+|\d{1,4}(?:[.,]\d{1,2})?)`;
const numero = (s) => (/^\d{1,3}(?:\.\d{3})+$/.test(s) ? +s.replace(/\./g, "") : +s.replace(",", "."));

export function kmDeRota(texto) {
  const t = semAcento(texto).toUpperCase().replace(/\s+/g, " ");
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
