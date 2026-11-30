/* Gerador de .xlsx no navegador: escreve o OOXML direto e compacta com JSZip.
   Reproduz o layout de exporters.py (seções A/B/C, fechamento, assinaturas + aba de dados).
   Escolhi montar o XML à mão em vez de usar uma biblioteca de planilhas porque o layout
   depende de mesclagens, preenchimentos e fórmulas — justamente o que as versões leves
   dessas bibliotecas não escrevem. */

import JSZip from "jszip";

const esc = (s) => String(s ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/\x00-\x08|\x0B|\x0C|\x0E-\x1F/g, "");

const colName = (n) => {
  let s = "";
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = ((n - m) / 26) | 0; }
  return s;
};
const refToRC = (ref) => {
  const m = /^([A-Z]+)(\d+)$/.exec(ref);
  let c = 0;
  for (const ch of m[1]) c = c * 26 + (ch.charCodeAt(0) - 64);
  return [parseInt(m[2], 10), c];
};
/** Serial de data do Excel (base 1899-12-30). */
const dateSerial = (iso) => {
  if (!iso) return null;
  const [y, m, d] = iso.split("-").map(Number);
  if (!y) return null;
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
};

/* ------------------------------------------------------------------ estilos */
// índices usados no corpo: devem bater com a ordem de cellXfs abaixo
const S = {
  base: 0, titulo: 1, secao: 2, cabec: 3, cell: 4, wrap: 5, money: 6, date: 7,
  totLabel: 8, totMoney: 9, nota: 10, fechKey: 11, fechVal: 12,
  dHead: 13, dMoney: 14, dDate: 15, dPct: 16, label: 17,
};

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="4">
 <numFmt numFmtId="164" formatCode="&quot;R$&quot;\\ #,##0.00"/>
 <numFmt numFmtId="165" formatCode="DD/MM/YYYY"/>
 <numFmt numFmtId="166" formatCode="0%"/>
 <numFmt numFmtId="167" formatCode="#,##0.00"/>
</numFmts>
<fonts count="7">
 <font><sz val="11"/><name val="Calibri"/></font>
 <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
 <font><b/><sz val="11"/><name val="Calibri"/></font>
 <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
 <font><i/><sz val="9"/><color rgb="FF555555"/><name val="Calibri"/></font>
 <font><b/><sz val="12"/><name val="Calibri"/></font>
 <font><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
</fonts>
<fills count="5">
 <fill><patternFill patternType="none"/></fill>
 <fill><patternFill patternType="gray125"/></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FF1F3A5F"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F2"/><bgColor indexed="64"/></patternFill></fill>
 <fill><patternFill patternType="solid"><fgColor rgb="FFF2F5F9"/><bgColor indexed="64"/></patternFill></fill>
</fills>
<borders count="2">
 <border><left/><right/><top/><bottom/><diagonal/></border>
 <border>
  <left style="thin"><color rgb="FF9AA4B2"/></left><right style="thin"><color rgb="FF9AA4B2"/></right>
  <top style="thin"><color rgb="FF9AA4B2"/></top><bottom style="thin"><color rgb="FF9AA4B2"/></bottom>
  <diagonal/></border>
</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="18">
 <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
 <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
 <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
 <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
 <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
 <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
 <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>
 <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="top"/></xf>
 <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="right"/></xf>
 <xf numFmtId="164" fontId="2" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>
 <xf numFmtId="0" fontId="4" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>
 <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>
 <xf numFmtId="164" fontId="5" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>
 <xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
 <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
 <xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
 <xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
 <xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/* ----------------------------------------------- estilos do formulário FGV */
/* A aba "RELATÓRIO DESPESAS" segue o modelo oficial da FGV (tabela_Reembolso.xlsx): faixas cinza,
   campos verde-claros, Calibri 10, bordas finas e moldura média. Cada combinação de fonte,
   preenchimento, bordas e alinhamento vira um <xf> criado sob demanda, depois dos 18 fixos acima
   (que a aba de dados continua usando). XF_SPEC guarda a receita de cada um para o HTML e o CSV. */
export const FGV = { cinza: "FFA6A6A6", verde: "FFD7E4BD", branco: "FFFFFFFF" };
const BASE = { fonts: 7, fills: 5, borders: 2, xfs: 18 };
const EXTRA = { fonts: [], fills: [], borders: [], xfs: [] };
const IDX = { fonts: new Map(), fills: new Map(), borders: new Map(), xfs: new Map() };
const XF_SPEC = [];
const NUMFMT = { money: 164, date: 165, dec2: 167 };

function idxDe(tipo, chave, xml) {
  if (!IDX[tipo].has(chave)) { IDX[tipo].set(chave, BASE[tipo] + EXTRA[tipo].length); EXTRA[tipo].push(xml); }
  return IDX[tipo].get(chave);
}
const lado = (nome, est) => (est ? `<${nome} style="${est}"><color rgb="FF000000"/></${nome}>` : `<${nome}/>`);

/** spec: { sz, b, i, fill, l, r, t, bt (bordas: "", "thin", "medium"), h, v, wrap, fmt } */
function xf(spec) {
  const o = { sz: 10, b: 0, i: 0, fill: "", l: "", r: "", t: "", bt: "", h: "", v: "", wrap: 0, fmt: "", ...spec };
  const chave = JSON.stringify(o);
  if (IDX.xfs.has(chave)) return IDX.xfs.get(chave);
  const font = idxDe("fonts", `${o.sz}|${o.b}|${o.i}`,
    `<font>${o.b ? "<b/>" : ""}${o.i ? "<i/>" : ""}<sz val="${o.sz}"/><color rgb="FF000000"/><name val="Calibri"/><family val="2"/></font>`);
  const fill = o.fill ? idxDe("fills", o.fill,
    `<fill><patternFill patternType="solid"><fgColor rgb="${o.fill}"/><bgColor indexed="64"/></patternFill></fill>`) : 0;
  const border = idxDe("borders", `${o.l}|${o.r}|${o.t}|${o.bt}`,
    `<border>${lado("left", o.l)}${lado("right", o.r)}${lado("top", o.t)}${lado("bottom", o.bt)}<diagonal/></border>`);
  const num = NUMFMT[o.fmt] || 0;
  const al = o.h || o.v || o.wrap
    ? `<alignment${o.h ? ` horizontal="${o.h}"` : ""}${o.v ? ` vertical="${o.v}"` : ""}${o.wrap ? ' wrapText="1"' : ""}/>` : "";
  const id = idxDe("xfs", chave,
    `<xf numFmtId="${num}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"${al ? ' applyAlignment="1">' + al + "</xf>" : "/>"}`);
  XF_SPEC[id] = o;
  return id;
}

function stylesXml() {
  let x = STYLES_XML;
  for (const [tag, tipo] of [["fonts", "fonts"], ["fills", "fills"], ["borders", "borders"], ["cellXfs", "xfs"]]) {
    x = x.replace(new RegExp(`<${tag} count="(\\d+)">([\\s\\S]*?)</${tag}>`), (m, n, corpo) =>
      `<${tag} count="${Number(n) + EXTRA[tipo].length}">${corpo}${EXTRA[tipo].join("")}</${tag}>`);
  }
  return x;
}

/* Logo da Fundação Getulio Vargas, do modelo oficial (242×42 px). */
const LOGO_FGV_PNG = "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";
const b64bytes = (b64) => {
  const bin = atob(b64), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

/* ------------------------------------------------------------------ builder */
class Sheet {
  constructor(name) {
    this.name = name;
    this.cells = new Map();   // "A1" -> {v, t, s, f}
    this.merges = [];
    this.cols = [];
    this.heights = new Map();
    this.freeze = null;
    this.fit = false;
  }
  put(ref, cell) { this.cells.set(ref, cell); return this; }
  str(ref, v, s = S.cell) { return this.put(ref, { t: "s", v, s }); }
  num(ref, v, s = S.cell) { return this.put(ref, { t: "n", v: Number(v) || 0, s }); }
  money(ref, v, s = S.money) { return this.put(ref, { t: "n", v: Math.round((Number(v) || 0) * 100) / 100, s }); }
  date(ref, iso, s = S.date) {
    const d = dateSerial(iso);
    return d == null ? this.str(ref, "", s) : this.put(ref, { t: "n", v: d, s, d: iso });
  }
  formula(ref, f, cached, s = S.money) { return this.put(ref, { t: "n", f, v: cached, s }); }
  blank(ref, s = S.cell) { return this.put(ref, { t: "s", v: "", s }); }

  /** Mescla e já aplica o estilo em todas as células da faixa (senão a borda some). */
  mergeStr(range, v, s = S.cell) {
    const [a, b] = range.split(":");
    this.merges.push(range);
    this.str(a, v, s);
    const [r1, c1] = refToRC(a), [r2, c2] = refToRC(b);
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const ref = colName(c) + r;
        if (ref !== a) this.blank(ref, s);
      }
    }
    return this;
  }
  mergeCell(range, cell) {
    const [a, b] = range.split(":");
    this.merges.push(range);
    this.put(a, cell);
    const [r1, c1] = refToRC(a), [r2, c2] = refToRC(b);
    for (let r = r1; r <= r2; r++)
      for (let c = c1; c <= c2; c++) {
        const ref = colName(c) + r;
        if (ref !== a) this.blank(ref, cell.s);
      }
    return this;
  }
  /** Aplica borda nas células de um retângulo que ainda não foram escritas. */
  box(r1, r2, c1 = 1, c2 = 8) {
    for (let r = r1; r <= r2; r++)
      for (let c = c1; c <= c2; c++) {
        const ref = colName(c) + r;
        if (!this.cells.has(ref)) this.blank(ref);
      }
    return this;
  }

  toXML() {
    const byRow = new Map();
    for (const [ref, cell] of this.cells) {
      const [r] = refToRC(ref);
      if (!byRow.has(r)) byRow.set(r, []);
      byRow.get(r).push([ref, cell]);
    }
    const rows = [...byRow.entries()].sort((a, b) => a[0] - b[0]).map(([r, cells]) => {
      cells.sort((a, b) => refToRC(a[0])[1] - refToRC(b[0])[1]);
      const inner = cells.map(([ref, c]) => {
        const s = ` s="${c.s || 0}"`;
        if (c.f !== undefined) {
          const v = c.v === undefined || c.v === null ? "" : `<v>${c.v}</v>`;
          return `<c r="${ref}"${s}><f>${esc(c.f)}</f>${v}</c>`;
        }
        if (c.t === "n") return `<c r="${ref}"${s}><v>${c.v}</v></c>`;
        if (c.v === "" || c.v == null) return `<c r="${ref}"${s}/>`;
        return `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(c.v)}</t></is></c>`;
      }).join("");
      const h = this.heights.get(r);
      return `<row r="${r}"${h ? ` ht="${h}" customHeight="1"` : ""}>${inner}</row>`;
    }).join("");

    const cols = this.cols.length
      ? `<cols>${this.cols.map((w, i) =>
          `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols>`
      : "";
    const pane = this.freeze
      ? `<pane ySplit="1" topLeftCell="${this.freeze}" activePane="bottomLeft" state="frozen"/>`
      : "";
    const merges = this.merges.length
      ? `<mergeCells count="${this.merges.length}">${
          this.merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>`
      : "";
    const page = this.fit
      ? `<printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="portrait" fitToWidth="1" fitToHeight="0"/>`
      : `<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>`;
    const props = this.fit ? `<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>` : "";
    const drawing = this.logo ? `<drawing r:id="rId1"/>` : "";

    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${props}<sheetViews><sheetView workbookViewId="0"${this.semGrade ? ' showGridLines="0"' : ""}>${pane}</sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/>${cols}<sheetData>${rows}</sheetData>${merges}${page}${drawing}</worksheet>`;
  }
}

/* ------------------------------------------------------------------ layout */
const CAT_LABEL = {
  alimentacao: "Alimentação", combustivel: "Combustível", transporte: "Transporte",
  estacionamento: "Estacionamento", outros: "Outros",
};

export function periodo(trip, receipts) {
  const datas = receipts.map((r) => r.data).filter(Boolean).sort();
  const di = trip.data_inicio || datas[0];
  const df = trip.data_fim || datas[datas.length - 1];
  if (!di || !df) return "";
  const f = (iso) => { const [, m, d] = iso.split("-"); return `${d}_${m}`; };
  return `${f(di)} a ${f(df)}`;
}

export function baseFilename(trip, receipts, ext) {
  const slug = (trip.projeto || "prestacao").normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "").toLowerCase() || "prestacao";
  const p = periodo(trip, receipts);
  return `reembolso_${slug}${p ? ` - ${p}` : ""}.${ext}`;
}

/** Linhas que um texto ocupa numa largura (em caracteres de coluna), para a altura da linha:
    o Excel não ajusta sozinho a altura de células mescladas. */
/** Destino com as paradas do caminho (combustível): "Campinas, SP (via Jundiaí, SP; Valinhos)". */
export const destinoComParadas = (r) => {
  const p = (Array.isArray(r?.paradas) ? r.paradas : []).filter(Boolean);
  return p.length ? `${r.destino || ""} (via ${p.join("; ")})` : (r?.destino || "");
};

/** Quantas linhas o texto ocupa numa célula com quebra automática, simulando a quebra por
    palavra (a conta só por letras subestimava e cortava a última linha, como o CEP de um
    endereço longo). Cabem cerca de 1,25 caractere por unidade de largura da coluna, na fonte 10. */
const linhasPara = (texto, larg) => {
  const cabe = Math.max(4, Math.floor(larg * 1.25));
  let total = 0;
  for (const paragrafo of String(texto || "").split("\n")) {
    let linhas = 1, atual = 0;
    for (const palavra of paragrafo.split(/\s+/).filter(Boolean)) {
      const n = palavra.length;
      if (n > cabe) {                         // palavra maior que a linha: quebra no meio
        linhas += (atual ? 1 : 0) + Math.ceil(n / cabe) - 1;
        atual = n % cabe || cabe;
      } else if (!atual) atual = n;
      else if (atual + 1 + n <= cabe) atual += 1 + n;
      else { linhas++; atual = n; }
    }
    total += linhas;
  }
  return Math.max(1, total);
};

function buildMain(profile, trip, receipts) {
  const ws = new Sheet("RELATÓRIO DESPESAS");
  ws.cols = [24.4, 18.4, 11.7, 15.9, 13, 18.8, 14, 21.6, 13.9];   // A–I do modelo (E um pouco mais larga, F mais estreita: o valor a pagar cabe em E)
  ws.fit = true;
  ws.semGrade = true;
  ws.logo = { col: 6, colOff: 381000, row: 0, rowOff: 76201, cx: 1597409, cy: 247650 };

  /* Escreve uma célula ou faixa mesclada. Bordas finas por padrão; a coluna A tem a moldura
     média à esquerda e a I, à direita, como no modelo. */
  const put = (range, val, o = {}) => {
    const [a, b = a] = range.split(":");
    const [r1, c1] = refToRC(a), [r2, c2] = refToRC(b);
    if (a !== b) ws.merges.push(`${a}:${b}`);
    for (let r = r1; r <= r2; r++) {
      for (let c = c1; c <= c2; c++) {
        const s = xf({ t: "thin", bt: "thin", ...o, l: c === 1 ? "medium" : (o.l ?? "thin"), r: c === 9 ? "medium" : (o.r ?? "thin") });
        const ref = colName(c) + r;
        if (ref !== a || val == null || val === "") { ws.put(ref, { t: "s", v: "", s }); continue; }
        if (typeof val === "number") ws.put(ref, { t: "n", v: Math.round(val * 100) / 100, s });
        else if (typeof val === "object" && "date" in val) {
          const d = dateSerial(val.date);
          ws.put(ref, d == null ? { t: "s", v: "", s } : { t: "n", v: d, s, d: val.date });
        } else if (typeof val === "object" && "f" in val) ws.put(ref, { t: "n", f: val.f, v: Math.round((val.v || 0) * 100) / 100, s });
        else ws.put(ref, { t: "s", v: String(val), s });
      }
    }
  };
  const verde = { fill: FGV.verde }, cinza = { fill: FGV.cinza }, centro = { h: "center" };
  const barra = (r, texto, o = {}) => put(`A${r}:I${r}`, texto, { ...cinza, b: 1, h: "center", ...o });
  const preencher = (lista, min) => [...lista, ...Array(Math.max(0, min - lista.length)).fill(null)];
  const byCat = {};
  for (const k of Object.keys(CAT_LABEL)) byCat[k] = receipts.filter((r) => r.categoria === k);
  const soma = (l) => Math.round(l.reduce((s, r) => s + (Number(r.valor) || 0), 0) * 100) / 100;

  /* ---- cabeçalho */
  put("A1:E1", "Prestação de Contas de Viagens", { sz: 14, b: 1, t: "medium", bt: "", r: "", v: "center" });
  put("F1:I1", null, { t: "medium", bt: "", l: "" });
  ws.heights.set(1, 27.75);
  barra(2, "Passageiro/Hóspede", { t: "medium", bt: "medium" });
  put("A3:G3", "Nome:", { bt: "" });
  put("H3:I3", "Data da Solicitação", { bt: "" });
  put("A4:G4", profile.nome || "", { ...verde, t: "" });
  put("H4:I4", { date: new Date().toLocaleDateString("sv-SE") }, { ...verde, t: "", h: "center", fmt: "date" });
  put("A5:C5", "CPF:", { bt: "", v: "center" });
  put("D5:F5", "Centro de Custo", { bt: "" });
  put("G5", "Unidade", { bt: "", v: "top" });
  put("H5:I6", "FGV Projetos São Paulo", { ...verde, h: "center", v: "center" });
  put("A6:C6", profile.cpf || "", { ...verde, t: "" });
  put("D6:F6", trip.centro_custo || trip.projeto || "", { ...verde, t: "", wrap: 1 });
  put("G6", "Projetos", { t: "" });
  const p = periodo(trip, receipts).replace(/_/g, "/");
  let motivo = trip.motivo || "";
  if (p && !motivo.includes(p)) motivo += `${motivo ? " " : ""}De ${p}.`;
  put("A7:I7", "Motivo da Viagem:", { bt: "" });
  put("A8:I8", motivo, { t: "", wrap: 1, v: "top" });
  ws.heights.set(8, Math.max(27.75, 13 * linhasPara(motivo, 151)));

  /* ---- (A) táxi / aplicativo */
  let r = 9;
  barra(r++, "Táxi (A)");
  put(`A${r}`, "Data", centro); put(`B${r}:D${r}`, "Origem", centro);
  put(`E${r}:H${r}`, "Destino", centro); put(`I${r}`, "Valor", centro);
  r++;
  let ini = r;
  for (const x of preencher(byCat.transporte, 5)) {
    const orig = x ? (x.origem || x.descricao || x.estabelecimento || "") : null;
    const dest = x ? (x.destino || "") : null;
    put(`A${r}`, x ? { date: x.data } : null, { ...verde, h: "center", fmt: "date", v: "top" });
    put(`B${r}:D${r}`, orig, { ...verde, wrap: 1, v: "top" });
    put(`E${r}:H${r}`, dest, { ...verde, wrap: 1, v: "top" });
    put(`I${r}`, x ? x.valor : null, { fmt: "money", v: "top" });
    const n = Math.max(linhasPara(orig, 46), linhasPara(dest, 67));
    if (n > 1) ws.heights.set(r, 13 * n);
    r++;
  }
  const totA = soma(byCat.transporte);
  put(`A${r}:D${r}`, null, { ...cinza, bt: "medium" });
  put(`E${r}:H${r}`, "TOTAL", { ...cinza, b: 1, h: "right", bt: "medium" });
  put(`I${r}`, { f: `SUM(I${ini}:I${r - 1})`, v: totA }, { b: 1, fmt: "money", bt: "medium" });
  const refA = `I${r}`;
  r++;

  /* ---- (B) combustível: consumo = litros do cupom (ou km ÷ 7); valor do litro = valor ÷ consumo */
  barra(r++, "Combustível (B)");
  const h1 = r, h2 = r + 1;
  put(`A${h1}:A${h2}`, "Data", { h: "center", v: "center" });
  put(`B${h1}:C${h1}`, "Trecho Percorrido", centro);
  put(`B${h2}`, "Origem", centro); put(`C${h2}`, "Destino", centro);
  put(`D${h1}:D${h2}`, "Distância\n(km)", { h: "center", v: "center", wrap: 1 });
  put(`E${h1}:G${h2}`, "Consumo (7km)", { h: "center", v: "center" });
  put(`H${h1}:H${h2}`, "Valor da\ngasolina comum", { h: "center", v: "center", wrap: 1 });
  put(`I${h1}:I${h2}`, "Valor do\nReembolso", { h: "center", v: "center", wrap: 1 });
  ws.heights.set(h1, 15.75); ws.heights.set(h2, 15.75);
  r += 2;
  ini = r;
  for (const x of preencher(byCat.combustivel, 4)) {
    let consumo = null;
    if (x && x.litros) consumo = Number(x.litros);
    else if (x && x.km) consumo = { f: `D${r}/7`, v: Number(x.km) / 7 };
    const litros = consumo == null ? 0 : (typeof consumo === "number" ? consumo : consumo.v);
    put(`A${r}`, x ? { date: x.data } : null, { ...verde, h: "center", fmt: "date" });
    put(`B${r}`, x ? (x.origem || "") : null, { ...verde, wrap: 1, v: "top" });
    put(`C${r}`, x ? destinoComParadas(x) : null, { ...verde, wrap: 1, v: "top" });
    const nTrecho = x ? Math.max(linhasPara(x.origem, 18.4), linhasPara(destinoComParadas(x), 11.7)) : 1;
    if (nTrecho > 1) ws.heights.set(r, 13 * nTrecho);
    put(`D${r}`, x && x.km != null ? Number(x.km) : null, { ...verde, h: "center", fmt: "dec2" });
    put(`E${r}:G${r}`, consumo, { h: "center", fmt: "dec2" });
    put(`H${r}`, litros ? x.valor / litros : null, { ...verde, h: "center", fmt: "money" });
    put(`I${r}`, x ? x.valor : null, { fmt: "money" });
    r++;
  }
  const totB = soma(byCat.combustivel);
  put(`A${r}:G${r}`, null, { ...cinza, bt: "medium" });
  put(`H${r}`, "TOTAL", { ...cinza, b: 1, h: "right", bt: "medium" });
  put(`I${r}`, { f: `SUM(I${ini}:I${r - 1})`, v: totB }, { b: 1, fmt: "money", bt: "medium" });
  const refB = `I${r}`;
  r++;

  /* ---- (C) refeição, hotel, estacionamento e outros */
  barra(r++, "Extra Refeição/Hotel/Estacionamento/Outros (C)");
  put(`A${r}`, "Data", centro); put(`B${r}:G${r}`, "Descrição", centro); put(`H${r}:I${r}`, "Valor", centro);
  r++;
  ini = r;
  const extras = [...byCat.alimentacao, ...byCat.estacionamento, ...byCat.outros]
    .sort((a, b) => (a.data || "9").localeCompare(b.data || "9") || a.id - b.id);
  for (const x of preencher(extras, 13)) {
    let desc = null;
    if (x) {
      desc = x.descricao || x.estabelecimento || "";
      if (x.estabelecimento && !desc.includes(x.estabelecimento)) desc = `${desc} – ${x.estabelecimento}`;
    }
    put(`A${r}`, x ? { date: x.data } : null, { ...verde, h: "center", fmt: "date", v: "top" });
    put(`B${r}:G${r}`, desc, { ...verde, wrap: 1, v: "top" });
    put(`H${r}:I${r}`, x ? x.valor : null, { fmt: "money", h: "center", v: "top" });
    if (linhasPara(desc, 92) > 1) ws.heights.set(r, 13 * linhasPara(desc, 92));
    r++;
  }
  const totC = soma(extras);
  put(`A${r}`, null, { ...cinza, t: "medium", bt: "medium" });
  put(`B${r}:G${r}`, "TOTAL", { ...cinza, b: 1, h: "right", t: "medium", bt: "medium" });
  put(`H${r}:I${r}`, { f: `SUM(H${ini}:H${r - 1})`, v: totC }, { b: 1, fmt: "money", h: "center", t: "medium", bt: "medium" });
  const refC = `H${r}`;
  r++;
  barra(r++, null, { t: "medium", bt: "medium" });

  /* ---- dados bancários */
  put(`A${r}`, "Dados Bancários:", { b: 1, fill: FGV.branco, v: "center" });
  put(`B${r}:C${r}`, `Banco: ${profile.banco || ""}`, { b: 1, v: "center" });
  put(`D${r}:E${r}`, `Agência: ${profile.agencia || ""}`, { b: 1, v: "center" });
  put(`F${r}:G${r}`, `C/c: ${profile.conta || ""}`, { b: 1, v: "center" });
  put(`H${r}:I${r}`, null, verde);
  ws.heights.set(r, 15);
  r++;
  put(`A${r}:I${r + 2}`, null, { ...verde, t: "", bt: "" });
  r += 3;

  /* ---- fechamento */
  const geral = Math.round((totA + totB + totC) * 100) / 100;
  const adi = Math.round((Number(trip.adiantamento) || 0) * 100) / 100;
  const restituir = adi > geral;
  barra(r++, "Fechamento", { t: "medium" });
  const hf = r;
  const cab = { h: "center", v: "top", wrap: 1 };
  put(`A${hf}`, "Valor Geral de Despesas\n(A+B+C)", cab);
  put(`B${hf}`, "Total/Diária/Adiantamento recebido", cab);
  put(`C${hf}:D${hf + 1}`, `${restituir ? "[   ]" : "[ X ]"} Valor a Pagar\n${restituir ? "[ X ]" : "[   ]"} Valor a Restituir`,
    { h: "center", v: "center", wrap: 1 });
  put(`E${hf}`, "Valor em R$\nou US$ (1)", cab);
  put(`F${hf}:G${hf}`, "Taxa de Câmbio\n(se aplicável) (2)", cab);
  put(`H${hf}:I${hf}`, "Valor em R$ (3)", cab);
  ws.heights.set(hf, 41.4);
  r++;
  const val = { b: 1, fmt: "money", h: "center", v: "center" };
  put(`A${r}`, { f: `${refA}+${refB}+${refC}`, v: geral }, val);
  put(`B${r}`, adi, val);
  put(`E${r}`, { f: `ABS(A${r}-B${r})`, v: Math.abs(geral - adi) }, val);
  put(`F${r}:G${r}`, null, val);
  put(`H${r}:I${r}`, null, val);
  ws.heights.set(r, 22.5);
  r++;

  /* ---- autorização e notas */
  barra(r++, "Autorização do Documento");
  put(`A${r}:A${r + 2}`, "Data", { h: "center", v: "top" });
  put(`B${r}:I${r + 2}`, "Aprovador (Coordenação do Projeto)", { h: "center", v: "bottom" });
  r += 3;
  put(`A${r}:D${r}`, "Espaço Reservado para assinatura da Administração Superior", { ...cinza, b: 1, r: "" });
  put(`E${r}:I${r}`, "Nota:", { b: 1, sz: 8, fill: FGV.branco, v: "top", bt: "" });
  r++;
  const notas = [
    "* Para todos os casos devem ser anexados",
    "os “Comprovantes de Despesas” (seguem no PDF gerado pelo Travelness).",
    "*(1) O valor calculado será a diferença entre o Total Geral de Despesas",
    "e o Total Diária/Adiantamento recebido, na moeda da prestação de",
    "contas.",
    "*(2) Utilizar a mesma taxa de câmbio das diárias/adiantamentos recebi-",
    "dos.",
    "*(3) Este campo somente será utilizado e calculado para conversão das",
    "despesas em moeda estrangeira.",
  ];
  put(`A${r}:A${r + notas.length - 1}`, "Data", { h: "center", v: "bottom", bt: "medium" });
  put(`B${r}:D${r + notas.length - 1}`, "Carimbo / Assinatura", { h: "center", v: "bottom", bt: "medium" });
  notas.forEach((t, i) => {
    put(`E${r + i}:I${r + i}`, t, { sz: 8, h: "left", v: "top", t: "", bt: i === notas.length - 1 ? "medium" : "" });
    ws.heights.set(r + i, 12);
  });
  return ws;
}

function buildData(receipts) {
  const ws = new Sheet("Cupons (dados)");
  ws.cols = [5, 12, 14, 30, 20, 28, 26, 26, 8, 8, 13, 48, 9, 13];
  ws.freeze = "A2";
  ["#", "Data", "Categoria", "Estabelecimento", "CNPJ", "Descrição", "Origem", "Destino",
   "Litros", "Km", "Valor", "Chave de acesso", "Revisar", "Confiança OCR"]
    .forEach((t, i) => ws.str(colName(i + 1) + 1, t, S.dHead));
  receipts.forEach((r, i) => {
    const row = i + 2;
    ws.num(`A${row}`, i + 1, S.base);
    ws.date(`B${row}`, r.data, S.dDate);
    ws.str(`C${row}`, CAT_LABEL[r.categoria] || r.categoria, S.base);
    ws.str(`D${row}`, r.estabelecimento, S.base);
    ws.str(`E${row}`, r.cnpj, S.base);
    ws.str(`F${row}`, r.descricao, S.base);
    ws.str(`G${row}`, r.origem, S.base);
    ws.str(`H${row}`, destinoComParadas(r), S.base);
    if (r.litros != null) ws.num(`I${row}`, r.litros, S.base);
    if (r.km != null) ws.num(`J${row}`, r.km, S.base);
    ws.money(`K${row}`, r.valor, S.dMoney);
    ws.str(`L${row}`, r.chave_acesso, S.base);
    ws.str(`M${row}`, r.revisar ? "Sim" : "Não", S.base);
    ws.num(`N${row}`, r.confianca, S.dPct);
  });
  const last = receipts.length + 1;
  const tot = Math.round(receipts.reduce((s, r) => s + r.valor, 0) * 100) / 100;
  ws.str(`J${last + 2}`, "Total", S.totLabel);
  ws.formula(`K${last + 2}`, `SUM(K2:K${Math.max(last, 2)})`, tot, S.dMoney);
  return ws;
}

/* ------------------------------------------------------------------ CSV */
/* Windows-1252: igual ao Latin-1, menos 0x80–0x9F, que guardam aspas curvas, travessões, € etc. */
const CP1252_EXTRA = {
  0x20ac: 0x80, 0x201a: 0x82, 0x0192: 0x83, 0x201e: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87,
  0x02c6: 0x88, 0x2030: 0x89, 0x0160: 0x8a, 0x2039: 0x8b, 0x0152: 0x8c, 0x017d: 0x8e, 0x2018: 0x91,
  0x2019: 0x92, 0x201c: 0x93, 0x201d: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02dc: 0x98,
  0x2122: 0x99, 0x0161: 0x9a, 0x203a: 0x9b, 0x0153: 0x9c, 0x017e: 0x9e, 0x0178: 0x9f,
};
export function encodeCp1252(texto) {
  const out = [];
  for (const ch of String(texto).normalize("NFC")) {
    const c = ch.codePointAt(0);
    if (c < 0x80 || (c >= 0xa0 && c <= 0xff)) out.push(c);
    else if (CP1252_EXTRA[c]) out.push(CP1252_EXTRA[c]);
    else out.push(0x3f);                                   // "?" para o que o cp1252 não tem
  }
  return new Uint8Array(out);
}

/**
 * A aba "RELATÓRIO DESPESAS" em CSV, célula por célula (colunas A–H), para viajar onde o .xlsx
 * não passa (o menu de compartilhar do Chrome recusa .xlsx). Sem cores nem mesclas, mas com as
 * mesmas linhas e colunas da planilha: cabeçalho, seções A/B/C, dados bancários e fechamento.
 * cp1252 com ";" e vírgula decimal: o Excel em português abre direto, com os acentos certos.
 */
export function buildCsvLayout(profile, trip, receipts) {
  const ws = buildMain(profile, trip, receipts);
  let maxR = 0, maxC = 0;
  for (const ref of ws.cells.keys()) {
    const [r, c] = refToRC(ref);
    if (r > maxR) maxR = r;
    if (c > maxC) maxC = c;
  }
  const valor = (cell) => {
    if (!cell || cell.v === "" || cell.v == null) return "";
    if (cell.d) { const [y, m, d] = cell.d.split("-"); return `${d}/${m}/${y}`; }
    if (cell.t === "n") {
      const n = Number(cell.v) || 0;
      const fmt = (XF_SPEC[cell.s] || {}).fmt;
      return !fmt && Number.isInteger(n) ? String(n) : n.toFixed(2).replace(".", ",");
    }
    return String(cell.v).replace(/\s*\r?\n\s*/g, " ");
  };
  const celula = (t) => (/[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t);
  const linhas = [];
  for (let r = 1; r <= maxR; r++) {
    const l = [];
    for (let c = 1; c <= maxC; c++) l.push(celula(valor(ws.cells.get(colName(c) + r))));
    linhas.push(l.join(";"));
  }
  return encodeCp1252(linhas.join("\r\n") + "\r\n");
}

/* ------------------------------------------------------------------ HTML */
/* A mesma aba "RELATÓRIO DESPESAS" como página HTML que o Excel abre como planilha (cores,
   negrito, mesclas, larguras e valores numéricos). É o formato de planilha formatada que o menu
   de compartilhar do Chrome aceita (ele recusa .xlsx/.xls/.ods). x:num e mso-number-format são
   lidos pelo Excel; sdval/sdnum, pelo LibreOffice. Estilos espelham o cellXfs de STYLES_XML. */
const BORDA_CSS = { thin: ".5pt solid #000000", medium: "1.5pt solid #000000" };
const hexCss = (argb) => "#" + argb.slice(-6);
const brlNum = (n) => (Number(n) || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function buildHtmlLayout(profile, trip, receipts) {
  const ws = buildMain(profile, trip, receipts);
  /* A logo vai como imagem da própria página: o navegador mostra; o Excel pode ignorá-la. */
  const logo = `<img src="data:image/png;base64,${LOGO_FGV_PNG}" width="168" height="29" alt="Fundação Getulio Vargas" style="float:right;margin:4px 6px">`;
  let maxR = 0, maxC = 0;
  for (const ref of ws.cells.keys()) {
    const [r, c] = refToRC(ref);
    maxR = Math.max(maxR, r); maxC = Math.max(maxC, c);
  }
  const span = new Map(), coberta = new Set();
  for (const m of ws.merges) {
    const [a, b] = m.split(":");
    const [r1, c1] = refToRC(a), [r2, c2] = refToRC(b);
    span.set(a, [r2 - r1 + 1, c2 - c1 + 1]);
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) coberta.add(colName(c) + r);
  }
  const linhas = [];
  for (let r = 1; r <= maxR; r++) {
    const tds = [];
    for (let c = 1; c <= maxC; c++) {
      const ref = colName(c) + r;
      if (coberta.has(ref)) continue;
      const cell = ws.cells.get(ref) || { v: "", s: 0 };
      const st = XF_SPEC[cell.s] || {};
      const bg = st.fill ? hexCss(st.fill) : "";
      const css = ["font-family:Calibri,Arial,sans-serif", `font-size:${st.sz || 10}pt`, "color:#000000"];
      if (st.b) css.push("font-weight:700");
      if (st.i) css.push("font-style:italic");
      if (bg) css.push(`background:${bg}`);
      const [rs, cs] = span.get(ref) || [1, 1];
      /* numa faixa mesclada, a borda direita e a de baixo são as da última célula */
      const [r0, c0] = refToRC(ref);
      const fim = XF_SPEC[(ws.cells.get(colName(c0 + cs - 1) + (r0 + rs - 1)) || {}).s] || st;
      for (const [ladoCss, est] of [["top", st.t], ["left", st.l], ["right", fim.r], ["bottom", fim.bt]]) {
        if (est) css.push(`border-${ladoCss}:${BORDA_CSS[est]}`);
      }
      const va = { center: "middle", top: "top" }[st.v] || "bottom";
      css.push(`vertical-align:${va}`, st.wrap ? "white-space:normal" : "white-space:nowrap");
      let attrs = bg ? ` bgcolor="${bg}"` : "";
      if (rs > 1) attrs += ` rowspan="${rs}"`;
      if (cs > 1) attrs += ` colspan="${cs}"`;
      let txt = "";
      const vazio = cell.v === "" || cell.v == null;
      if (!vazio && cell.d) {
        const [y, m, d] = cell.d.split("-");
        txt = `${d}/${m}/${y}`;
        attrs += ` x:num="${cell.v}" sdval="${cell.v}" sdnum="1046;1046;DD/MM/AAAA"`;
        css.push("mso-number-format:'dd\\/mm\\/yyyy'");
      } else if (!vazio && cell.t === "n") {
        const n = Number(cell.v) || 0;
        attrs += ` x:num="${n}" sdval="${n}"`;
        if (st.fmt === "money") {
          txt = `R$ ${brlNum(n)}`;
          attrs += ` sdnum="1033;0;[$R$-416] #,##0.00"`;
          css.push("mso-number-format:'\\0022R$\\0022\\ \\#\\,\\#\\#0\\.00'");
        } else if (Number.isInteger(n)) {
          txt = String(n);
        } else {
          txt = brlNum(n);
          attrs += ` sdnum="1033;0;#,##0.00"`;
          css.push("mso-number-format:'\\#\\,\\#\\#0\\.00'");
        }
        if (!st.h) css.push("text-align:right");
      } else if (!vazio) {
        txt = String(cell.v);
      }
      if (st.h) css.push(`text-align:${st.h}`);
      let inner = esc(txt).replace(/\r?\n/g, "<br>");
      if (inner && st.b) inner = `<b>${inner}</b>`;
      if (ws.logo && ref === "F1") inner = logo;
      if (inner && st.i) inner = `<i>${inner}</i>`;
      tds.push(`<td${attrs} style="${css.join(";")}">${inner}</td>`);
    }
    linhas.push(`<tr style="height:${ws.heights.get(r) || 15}pt">${tds.join("")}</tr>`);
  }
  const cols = ws.cols.map((w) => `<col style="width:${Math.round(w * 7 + 5)}px">`).join("");
  const nome = esc(ws.name);
  return `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><meta name="ProgId" content="Excel.Sheet"><title>${nome}</title>
<!--[if gte mso 9]><xml><x:ExcelWorkbook><x:ExcelWorksheets><x:ExcelWorksheet><x:Name>${nome}</x:Name><x:WorksheetOptions><x:Print><x:FitWidth>1</x:FitWidth></x:Print></x:WorksheetOptions></x:ExcelWorksheet></x:ExcelWorksheets></x:ExcelWorkbook></xml><![endif]-->
<style>table{border-collapse:collapse;table-layout:fixed} td{padding:1px 3px;overflow:hidden}</style></head>
<body><table>${cols}${linhas.join("")}</table></body></html>`;
}

/* ------------------------------------------------------------------ pacote */
export async function buildXlsx(profile, trip, receipts, type = "blob") {
  const sheets = [buildMain(profile, trip, receipts), buildData(receipts)];
  const zip = new JSZip();

  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
${sheets[0].logo ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : ""}
</Types>`);

  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);

  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${sheets.map((s, i) =>
    `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>
<calcPr fullCalcOnLoad="1"/>
</workbook>`);

  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheets.map((_, i) =>
    `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}
<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);

  sheets.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, s.toXML()));
  zip.file("xl/styles.xml", stylesXml());          // depois das abas: os estilos nascem nelas
  const L = sheets[0].logo;
  if (L) {
    zip.file("xl/worksheets/_rels/sheet1.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>`);
    zip.file("xl/drawings/_rels/drawing1.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/logo_fgv.png"/></Relationships>`);
    zip.file("xl/drawings/drawing1.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:oneCellAnchor><xdr:from><xdr:col>${L.col}</xdr:col><xdr:colOff>${L.colOff}</xdr:colOff><xdr:row>${L.row}</xdr:row><xdr:rowOff>${L.rowOff}</xdr:rowOff></xdr:from><xdr:ext cx="${L.cx}" cy="${L.cy}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo FGV"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${L.cx}" cy="${L.cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>`);
    zip.file("xl/media/logo_fgv.png", b64bytes(LOGO_FGV_PNG));
  }

  return zip.generateAsync({
    type,                                   // "nodebuffer" nos testes, "blob" no navegador
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    compression: "DEFLATE",
  });
}
