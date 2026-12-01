/* Interface React, compartilhada pelas duas versões do app.
   O módulo "./backend.js" é trocado em tempo de build (esbuild --alias):
     backend.server.js -> fala com o Flask     backend.local.js -> IndexedDB + OCR no aparelho */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { backend } from "./backend.js";
import { LOGO, LOGO_ALT } from "./logo.js";
import { buildCsvLayout, buildHtmlLayout } from "./xlsx.js";
import { buildMessage, loadTemplate, canShareFiles, compartilhaSoTiposSimples, downloadBlob } from "./mailkit.js";
import { gerarMapaRota, reduzImagem, linkGoogleMaps, enderecoDoPosto, fmtKm, fmtDuracao, letra } from "./rota.js";
import { imagemComoAbrir, NOME_IMAGEM } from "./como-abrir.js";

/* ------------------------------------------------------------------ util */
const CATS = [
  { id: "alimentacao", label: "Alimentação", icon: "utensils" },
  { id: "combustivel", label: "Combustível", icon: "fuel" },
  { id: "transporte", label: "Transporte", icon: "car" },
  { id: "estacionamento", label: "Estacionamento", icon: "parking" },
  { id: "outros", label: "Outros", icon: "tag" },
];
const CAT_LABEL = Object.fromEntries(CATS.map((c) => [c.id, c.label]));
const brl = (v) => (Number(v) || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const todayISO = () => new Date().toLocaleDateString("sv-SE");
const IS_LOCAL = backend.kind === "local";
const APP_VERSION = (typeof document !== "undefined" && document.querySelector('meta[name="app-version"]')?.content) || "";

const pick = (o, ks) => Object.fromEntries(ks.filter((k) => k in o).map((k) => [k, o[k]]));

function fmtDate(iso, opts) {
  if (!iso) return "Sem data";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y) return "Sem data";
  return new Date(y, m - 1, d).toLocaleDateString("pt-BR",
    opts || { day: "2-digit", month: "2-digit", year: "numeric" });
}
function dayLabel(iso) {
  if (!iso) return "Sem data";
  if (iso === todayISO()) return "Hoje";
  return fmtDate(iso, { weekday: "short", day: "2-digit", month: "short" }).replaceAll(".", "");
}
const maskCPF = (v) =>
  v.replace(/\D/g, "").slice(0, 11)
    .replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");

function parseMoneyInput(s) {
  if (typeof s === "number") return s;
  let t = String(s ?? "").replace(/[^\d.,-]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if ((t.match(/\./g) || []).length > 1) t = t.replace(/\.(?=.*\.)/g, "");
  const n = parseFloat(t);
  return isNaN(n) ? 0 : n;
}
const api = (path, opts) => backend.api(path, opts);

/** Entrega o arquivo: menu de compartilhar no celular, download no resto. */
/** Nome do arquivo baixado com a data e a hora. No celular, baixar de novo com o mesmo nome cria
    "arquivo (1).pdf", "arquivo (2).pdf"… e era fácil abrir na pasta Downloads uma versão antiga
    (sem os mapas, por exemplo) achando que era a nova. */
function nomeComHora(filename) {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, "0");
  const carimbo = `${p2(d.getDate())}-${p2(d.getMonth() + 1)} ${p2(d.getHours())}h${p2(d.getMinutes())}`;
  return filename.replace(/(\.[a-z0-9]+)$/i, ` (gerado ${carimbo})$1`);
}

async function deliver({ blob, filename, type }, { share = false } = {}) {
  if (share && navigator.canShare) {
    const file = new File([blob], filename, { type: type || blob.type });
    if (navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: filename }); return "shared"; }
      catch (e) { if (e?.name === "AbortError") return "cancelled"; }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return "downloaded";
}

/* ------------------------------------------------------------------ ícones */
const PATHS = {
  camera: "M3 8.5A2.5 2.5 0 0 1 5.5 6h1.2a2 2 0 0 0 1.7-1l.5-.8A2 2 0 0 1 10.6 3h2.8a2 2 0 0 1 1.7 1.2l.5.8a2 2 0 0 0 1.7 1h1.2A2.5 2.5 0 0 1 21 8.5v8A2.5 2.5 0 0 1 18.5 19h-13A2.5 2.5 0 0 1 3 16.5zM12 9.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  image: "M4 5h16v14H4zM4 16l4.5-4.5 3 3L15 11l5 5M9 9.5a1 1 0 1 1-2 0 1 1 0 0 1 2 0z",
  utensils: "M5 3v8a2 2 0 0 0 2 2v8M9 3v7M13 3v18M17 3c-1.5 2-2 4-2 6s.5 3 2 3 2-1 2-3-.5-4-2-6z",
  fuel: "M4 20V5a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v15M3 20h12M7 9h4M16 8l3 3v6a1.5 1.5 0 0 1-3 0v-3h-3",
  car: "M5 16v2M19 16v2M4 15h16M5.5 15l1.4-5.2A2 2 0 0 1 8.8 8h6.4a2 2 0 0 1 1.9 1.8L18.5 15M4 15h16v-3H4zM7 12.5h.01M17 12.5h.01",
  tag: "M3 11V5a2 2 0 0 1 2-2h6l10 10-8 8L3 11zM8 8h.01",
  back: "M15 5l-7 7 7 7",
  plus: "M12 5v14M5 12h14",
  user: "M4 20c0-3.3 3.6-5.5 8-5.5s8 2.2 8 5.5M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  trash: "M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3",
  share: "M12 15V3m0 0L8 7m4-4 4 4M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5",
  check: "M4 12.5l5 5L20 6.5",
  close: "M6 6l12 12M18 6L6 18",
  warn: "M12 9v4m0 3.5h.01M10.3 3.9 2.6 17.3A2 2 0 0 0 4.3 20.3h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
  file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4",
  mail: "M3 7l9 6 9-6M3 6h18v12H3z",
  chat: "M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1zM8 10h8M8 13h5",
  pencil: "M4 20h4L20 8l-4-4L4 16zM14 6l4 4",
  receipt: "M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2zM9 8h6M9 12h6M9 16h3",
  pending: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  briefcase: "M3 9h18v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM8 9V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v3M3 13h18",
  parking: "M4 4h16v16H4zM9.5 16V8h3a2.5 2.5 0 0 1 0 5h-3",
  gear: "M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-3-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0-1.2-2.9H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-3l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 2.9-1.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 3 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  cloud: "M7 18a4 4 0 0 1-.4-8 5.5 5.5 0 0 1 10.6-1.3A3.8 3.8 0 0 1 18 18z",
  map: "M9 4 3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20",
  clip: "M20.5 11.5 12 20a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.7a1.7 1.7 0 0 1-2.4-2.4L15 7.6",
};
const Icon = ({ name, size = 20, style }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor"
       strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>
    <path d={PATHS[name] || ""} />
  </svg>
);

/* ------------------------------------------------------------------ marca */
/**
 * Logo institucional. O arquivo é embutido em base64 por build-docs.mjs a partir
 * de static/logo.png, para a marca aparecer também offline. Se não houver
 * arquivo, o componente simplesmente não renderiza nada.
 */
/* A marca é um lockup horizontal (350x27): ao lado do título ela ocuparia a
   barra inteira num celular. Vai numa faixa própria acima, que rola junto com
   a página e deixa a barra de navegação fixa logo abaixo. O fundo é branco
   porque o azul da marca desapareceria no tema escuro. */
const Logo = () => (LOGO
  ? <div className="brandbar"><img src={LOGO} alt={LOGO_ALT} /></div>
  : null);

/* ------------------------------------------------------------------ base UI */
const Field = ({ label, hint, children }) => (
  <div className="field"><label>{label}</label>{children}{hint && <p className="hint">{hint}</p>}</div>
);

function Sheet({ title, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = ""; };
  }, [onClose]);
  return (
    <div className="scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <div className="grabber" />
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="iconbtn ghost" onClick={onClose} aria-label="Fechar"><Icon name="close" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

const Confirm = ({ text, confirmLabel = "Excluir", onConfirm, onClose }) => (
  <Sheet title="Confirmar" onClose={onClose}>
    <p style={{ margin: "4px 2px 20px", color: "var(--ink-2)" }}>{text}</p>
    <div className="btn-row">
      <button className="btn" onClick={onClose}>Cancelar</button>
      <button className="btn danger" onClick={() => { onConfirm(); onClose(); }}>{confirmLabel}</button>
    </div>
  </Sheet>
);

/** Imagem do cupom: URL direta no servidor, objeto do IndexedDB no app local. */
function ReceiptImage({ receipt, kind = "thumb", pagina = 1, className, alt = "", onClick }) {
  const [src, setSrc] = useState(null);
  useEffect(() => {
    let live = true;
    setSrc(null);
    backend.loadImage(receipt, kind, pagina).then((u) => live && setSrc(u)).catch(() => {});
    return () => { live = false; };
  }, [receipt.id, receipt.image_key, receipt.image_path, kind, pagina]);
  if (!src) return <div className={className}><Icon name="pencil" size={18} /></div>;
  return <img className={className} src={src} alt={alt} loading="lazy" onClick={onClick} />;
}

/* ------------------------------------------------------------------ toasts */
function useToasts() {
  const [items, setItems] = useState([]);
  const push = useCallback((msg, kind = "") => {
    const id = Math.random();
    setItems((t) => [...t, { id, msg, kind }]);
    setTimeout(() => setItems((t) => t.filter((x) => x.id !== id)), kind === "err" ? 5200 : 3200);
  }, []);
  const view = (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          <Icon name={t.kind === "err" ? "warn" : "check"} size={18} /><span>{t.msg}</span>
        </div>
      ))}
    </div>
  );
  return [push, view];
}

/* ------------------------------------------------------------------ perfil */
function ProfileSheet({ profile, onSaved, onClose, push }) {
  const [f, setF] = useState({ ...profile });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: k === "cpf" ? maskCPF(e.target.value) : e.target.value });

  async function save() {
    if (!f.nome?.trim()) return push("Informe seu nome completo.", "err");
    setSaving(true);
    try {
      onSaved(await api("/api/profile", { method: "PUT", body: f }));
      push("Dados salvos.", "ok");
      onClose();
    } catch (e) { push(e.message, "err"); } finally { setSaving(false); }
  }
  return (
    <Sheet title="Meus dados" onClose={onClose}>
      <p className="hint" style={{ margin: "-4px 2px 16px" }}>
        {IS_LOCAL
          ? "Entram no cabeçalho da planilha e do PDF. Ficam só neste aparelho."
          : "Entram no cabeçalho da planilha e do PDF. Ficam guardados só neste servidor."}
      </p>
      <Field label="Nome completo">
        <input value={f.nome || ""} onChange={set("nome")} autoComplete="name" placeholder="Maria Souza" />
      </Field>
      <div className="row stack-sm">
        <Field label="CPF">
          <input value={f.cpf || ""} onChange={set("cpf")} inputMode="numeric" placeholder="000.000.000-00" />
        </Field>
        <Field label="E-mail">
          <input type="email" value={f.email || ""} onChange={set("email")} autoComplete="email"
                 placeholder="voce@email.com" />
        </Field>
      </div>
      <Field label="Banco"><input value={f.banco || ""} onChange={set("banco")} placeholder="Santander" /></Field>
      <div className="row">
        <Field label="Agência"><input value={f.agencia || ""} onChange={set("agencia")} inputMode="numeric" /></Field>
        <Field label="Conta"><input value={f.conta || ""} onChange={set("conta")} inputMode="numeric" /></Field>
      </div>
      <button className="btn primary block" onClick={save} disabled={saving}>
        {saving ? "Salvando…" : "Salvar"}
      </button>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ ajustes */
function SettingsSheet({ settings, onSaved, onClose, push }) {
  const [f, setF] = useState({ ...settings });
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [space, setSpace] = useState(null);
  const [warming, setWarming] = useState(null);

  useEffect(() => { backend.usage().then(setSpace).catch(() => {}); }, []);

  async function test() {
    setTesting(true);
    const url = String(f.serverUrl || "").trim().replace(/\/+$/, "");
    const ok = await backend.pingServer(url);
    push(ok ? "Servidor respondeu." : "Não consegui falar com o servidor.", ok ? "ok" : "err");
    setTesting(false);
  }
  async function save() {
    setSaving(true);
    try { onSaved(await backend.saveSettings(f)); push("Ajustes salvos.", "ok"); onClose(); }
    catch (e) { push(e.message, "err"); } finally { setSaving(false); }
  }
  async function warm() {
    setWarming(0);
    try {
      await backend.warmUpOcr(({ phase, progress }) => {
        if (phase === "download") setWarming(Math.round((progress || 0) * 100));
      });
      push("Motor de OCR guardado. Já funciona sem internet.", "ok");
    } catch (e) { push(e.message, "err"); } finally { setWarming(null); }
  }

  return (
    <Sheet title="Ajustes" onClose={onClose}>
      <div className="card tight">
        <div className="card-head"><h2>Leitura dos cupons</h2></div>
        <p className="hint" style={{ marginTop: 0 }}>
          O OCR roda no próprio aparelho (3 a 8s por cupom). Se você tiver o servidor Travelness
          ligado na mesma rede, ele faz a leitura em cerca de 1s e poupa bateria.
        </p>
        <Field label="Endereço do servidor (opcional)"
               hint="Ex.: http://192.168.0.12:5000 — deixe vazio para usar só o aparelho.">
          <input value={f.serverUrl || ""} inputMode="url" placeholder="http://192.168.0.12:5000"
                 onChange={(e) => setF({ ...f, serverUrl: e.target.value })} />
        </Field>
        <label className="check">
          <input type="checkbox" checked={!!f.useServerOcr} disabled={!f.serverUrl}
                 onChange={(e) => setF({ ...f, useServerOcr: e.target.checked })} />
          <span>Usar o servidor para ler os cupons quando ele estiver no ar</span>
        </label>
        <button className="btn sm block" onClick={test} disabled={!f.serverUrl || testing}>
          <Icon name="cloud" size={16} /> {testing ? "Testando…" : "Testar conexão"}
        </button>
      </div>

      <div className="card tight">
        <div className="card-head"><h2>Funcionar sem internet</h2></div>
        <p className="hint" style={{ marginTop: 0 }}>
          O motor de OCR tem cerca de 15 MB e é baixado na primeira leitura. Baixe agora se você
          for viajar para um lugar sem sinal.
        </p>
        <button className="btn sm block" onClick={warm} disabled={warming !== null}>
          {warming === null ? "Baixar motor de OCR agora" : `Baixando… ${warming}%`}
        </button>
      </div>

      {space && (
        <div className="card tight">
          <div className="card-head"><h2>Espaço usado</h2></div>
          <p className="hint" style={{ marginTop: 0 }}>
            {(space.usage / 1048576).toFixed(1)} MB guardados neste aparelho
            {space.quota ? ` de ${(space.quota / 1048576).toFixed(0)} MB disponíveis` : ""}.
            As fotos ficam só aqui — exporte antes de limpar os dados do navegador.
          </p>
        </div>
      )}

      <button className="btn primary block" onClick={save} disabled={saving}>
        {saving ? "Salvando…" : "Salvar ajustes"}
      </button>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ viagem */
function TripSheet({ trip, onSaved, onClose, push }) {
  const isNew = !trip?.id;
  const [f, setF] = useState({
    projeto: "", centro_custo: "", motivo: "", data_inicio: "", data_fim: "",
    email_destinatario: "", adiantamento: "", ...(trip || {}),
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const periodoInvalido = !!(f.data_inicio && f.data_fim && f.data_fim < f.data_inicio);

  async function save() {
    if (!f.projeto.trim()) return push("Dê um nome ao projeto.", "err");
    if (periodoInvalido) {
      return push("A data de fim não pode ser anterior à de início.", "err");
    }
    setSaving(true);
    try {
      const body = { ...f, adiantamento: parseMoneyInput(f.adiantamento) };
      const t = isNew
        ? await api("/api/trips", { method: "POST", body })
        : await api(`/api/trips/${trip.id}`, { method: "PUT", body });
      onSaved(t);
      onClose();
    } catch (e) { push(e.message, "err"); } finally { setSaving(false); }
  }
  return (
    <Sheet title={isNew ? "Nova prestação de contas" : "Editar viagem"} onClose={onClose}>
      <Field label="Projeto" hint="Aparece no topo da planilha e no nome do arquivo.">
        <input value={f.projeto} onChange={set("projeto")} placeholder="Ex.: Reembolso Sergipe" autoFocus />
      </Field>
      <Field label="Motivo da viagem">
        <textarea value={f.motivo} onChange={set("motivo")}
                  placeholder="Ex.: Reuniões com as equipes de RH da Secretaria Estadual de Saúde em Aracaju." />
      </Field>
      <div className="row">
        <Field label="Início">
          <input type="date" value={f.data_inicio || ""} max={f.data_fim || undefined}
                 onChange={set("data_inicio")} />
        </Field>
        <Field label="Fim">
          {/* min/max guiam o seletor nativo; o aviso abaixo cobre a digitação
              manual, que escapa deles. Aceitamos o valor e barramos no salvar:
              recusar a tecla faz a data sumir e o usuário não entende por quê. */}
          <input type="date" value={f.data_fim || ""} min={f.data_inicio || undefined}
                 aria-invalid={periodoInvalido} onChange={set("data_fim")} />
        </Field>
      </div>
      {periodoInvalido && (
        <p className="hint" role="alert" style={{ color: "var(--danger)", margin: "-8px 2px 14px" }}>
          A data de fim é anterior à de início.
        </p>
      )}
      <div className="row stack-sm">
        <Field label="Centro de custo"><input value={f.centro_custo} onChange={set("centro_custo")} /></Field>
        <Field label="Adiantamento recebido" hint="Deixe 0 se não houve.">
          <input value={f.adiantamento} onChange={set("adiantamento")} inputMode="decimal" placeholder="0,00" />
        </Field>
      </div>
      <Field label="E-mail de quem vai receber" hint="Para quem a prestação será enviada.">
        <input type="email" value={f.email_destinatario} onChange={set("email_destinatario")}
               placeholder="financeiro@organizacao.org" />
      </Field>
      <button className="btn primary block" onClick={save} disabled={saving || periodoInvalido}>
        {saving ? "Salvando…" : isNew ? "Criar viagem" : "Salvar alterações"}
      </button>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ cupom */
/** O que o OCR não conseguiu resolver sozinho, em português claro. */
function motivosDeRevisao(r) {
  const m = [];
  if (!r.valor) m.push("não achei o valor");
  if (!r.data) m.push("não achei a data");
  if (r.categoria === "outros") m.push("não reconheci o tipo de despesa");
  if (!r.estabelecimento && !r.cnpj) m.push("não identifiquei o estabelecimento");
  if (!m.length && r.confianca < 0.75) m.push("a leitura saiu com baixa confiança");
  return m;
}

function ReceiptSheet({ receipt, onSaved, onChanged, onDelete, onClose, push, review }) {
  const [f, setF] = useState({
    ...receipt,
    valor: receipt.valor ? String(receipt.valor).replace(".", ",") : "",
    litros: receipt.litros ?? "",
    km: receipt.km ?? "",
    paradas: Array.isArray(receipt.paradas) ? receipt.paradas : [],
  });
  const [saving, setSaving] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [pagina, setPagina] = useState(1);
  const totalPaginas = receipt.paginas || 1;
  const [confirm, setConfirm] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const hasImage = !!(receipt.image_key || receipt.image_path);

  /* Comprovante da rota (combustível): mapa gerado a partir da origem e do destino
     (OpenStreetMap), ou print anexado (do Google Maps, por exemplo), do qual o app lê os km.
     A imagem é gravada na hora, como um anexo; os demais campos seguem para o "Salvar". */
  const podeRota = typeof backend.setRota === "function";
  const [rotaUrl, setRotaUrl] = useState(null);
  const [rotaBusy, setRotaBusy] = useState("");        // "" | texto da etapa em andamento
  const printRef = useRef(null);
  const temTrecho = !!(f.origem?.trim() && f.destino?.trim());
  useEffect(() => {
    let vivo = true;
    if (!f.rota_key || !podeRota) { setRotaUrl(null); return undefined; }
    backend.loadRota(f).then((u) => { if (vivo) setRotaUrl(u); });
    return () => { vivo = false; };
  }, [f.rota_key]);

  function aplicaRota(novo, km) {
    setF((x) => ({ ...x, rota_key: novo.rota_key, rota_fonte: novo.rota_fonte, rota_info: novo.rota_info,
                   ...(km != null ? { km } : {}) }));
    onChanged?.(novo);
  }

  const kmVazio = () => f.km === "" || f.km == null;

  const paradas = f.paradas || [];
  const setParada = (i, v) => setF((x) => ({ ...x, paradas: x.paradas.map((p, j) => (j === i ? v : p)) }));
  const addParada = () => setF((x) => ({ ...x, paradas: [...(x.paradas || []), ""] }));
  const removeParada = (i) => setF((x) => ({ ...x, paradas: x.paradas.filter((_, j) => j !== i) }));

  async function gerarMapa() {
    if (!temTrecho) return push("Preencha a origem e o destino da viagem de carro.", "err");
    setRotaBusy("Buscando os endereços…");
    try {
      const r = await gerarMapaRota([f.origem, ...paradas, f.destino], setRotaBusy);
      const kmRota = Math.round(r.km * 10) / 10;
      const kmAtual = kmVazio() ? null : parseMoneyInput(f.km);
      const preenche = !kmAtual || Math.abs(kmAtual - kmRota) < 0.05;
      const nomes = r.pontos.map((p) => p.nome + (p.aproximado ? " (aprox.)" : "")).join(" → ");
      const info = `${nomes} · ${fmtKm(r.km)} km · ${fmtDuracao(r.min)}`;
      const novo = await backend.setRota(receipt.id, r.blob, { fonte: "mapa", info, km: preenche ? kmRota : undefined });
      aplicaRota(novo, preenche ? fmtKm(kmRota) : undefined);
      const aviso = r.aproximados.length
        ? ` Não achei o endereço exato de “${r.aproximados.join("”, “")}”: usei o centro da cidade. Confira o mapa.`
        : "";
      push((preenche
        ? `Rota de ${fmtKm(r.km)} km. Km rodados preenchido.`
        : `A rota deu ${fmtKm(r.km)} km; mantive os ${f.km} km que você digitou.`) + aviso, r.aproximados.length ? "err" : "ok");
    } catch (e) { push(e.message, "err"); } finally { setRotaBusy(""); }
  }

  /* Endereço do posto na origem: pelo CNPJ da nota (dados da Receita) ou, sem CNPJ, pelo
     cabeçalho do texto lido da nota. */
  const [buscandoPosto, setBuscandoPosto] = useState(false);
  async function usarEnderecoDoPosto() {
    setBuscandoPosto(true);
    try {
      const e = await enderecoDoPosto({ ...receipt, ...f });
      if (!e) return push("Não achei o endereço do posto na nota. Digite a origem.", "err");
      setF((x) => ({ ...x, origem: e.endereco }));
      push(`Origem: ${e.endereco}${e.fonte === "cnpj" ? " (pelo CNPJ da nota)" : " (lido da nota; confira)"}.`, "ok");
    } catch (err) { push(err.message, "err"); } finally { setBuscandoPosto(false); }
  }

  async function anexarPrint(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setRotaBusy("Anexando o print…");
    try {
      const blob = await reduzImagem(file);
      const vazio = kmVazio();
      let kmLido = null;
      if (vazio && typeof backend.kmDoPrint === "function") {
        setRotaBusy("Lendo os km do print…");
        kmLido = await backend.kmDoPrint(blob);
      }
      const trecho = f.origem || f.destino ? [f.origem || "?", ...paradas.filter((p) => p.trim()), f.destino || "?"].join(" → ") : "";
      const info = [trecho, kmLido ? `${fmtKm(kmLido)} km lidos do print` : ""].filter(Boolean).join(" · ");
      const novo = await backend.setRota(receipt.id, blob, { fonte: "print", info, km: kmLido ?? undefined });
      aplicaRota(novo, kmLido ? fmtKm(kmLido) : undefined);
      push(kmLido ? `Print anexado. Li ${fmtKm(kmLido)} km no print: confira o campo Km rodados.`
        : vazio ? "Print anexado. Não achei os km no print: preencha o campo Km rodados."
        : "Print da rota anexado.", "ok");
    } catch (err) { push(err.message, "err"); } finally { setRotaBusy(""); }
  }

  async function removerRota() {
    try { aplicaRota(await backend.removeRota(receipt.id)); }
    catch (e) { push(e.message, "err"); }
  }

  async function save() {
    const valor = parseMoneyInput(f.valor);
    if (!valor) return push("Informe o valor do cupom.", "err");
    if (!f.data) return push("Informe a data do cupom.", "err");
    setSaving(true);
    try {
      const body = {
        ...f, valor,
        litros: f.litros === "" ? null : parseMoneyInput(f.litros),
        km: f.km === "" ? null : parseMoneyInput(f.km),
        paradas: (f.paradas || []).map((p) => p.trim()).filter(Boolean),
      };
      // quem fecha (ou avança para o próximo da fila) é o pai
      onSaved(await api(`/api/receipts/${receipt.id}`, { method: "PUT", body }));
    } catch (e) { push(e.message, "err"); } finally { setSaving(false); }
  }

  async function openZoom() {
    const u = await backend.loadImage(receipt, "full", pagina);
    if (u) setZoom(u);
  }

  return (
    <Sheet title={review && review.total > 1
                    ? `Conferir cupom ${review.idx} de ${review.total}`
                    : "Conferir cupom"}
           onClose={onClose}>
      {receipt.revisar ? (() => {
        const motivos = motivosDeRevisao(receipt);
        return (
          <div className="banner">
            <Icon name="warn" size={18} />
            <span>
              {motivos.length
                ? <>Confira antes de exportar — {motivos.join("; ")}.</>
                : <>O OCR não teve certeza aqui. Confira valor, data e categoria.</>}
            </span>
          </div>
        );
      })() : review ? (
        <div className="banner info">
          <Icon name="check" size={18} />
          {receipt.fonte === "texto do PDF" ? (
            <span>Lido direto do texto do PDF: o valor é exato, não passou por OCR.
              Só confirme se é esta a despesa.</span>
          ) : (
            <span>Leitura feita. Confira o valor na foto — o OCR às vezes troca um
              dígito nos centavos sem perceber.</span>
          )}
        </div>
      ) : null}
      {hasImage && (
        <>
          <ReceiptImage receipt={receipt} kind="full" pagina={pagina} className="preview"
                        alt={`Comprovante, página ${pagina}`} onClick={openZoom} />
          {totalPaginas > 1 && (
            <div className="pager">
              <button className="iconbtn" onClick={() => setPagina((n) => Math.max(1, n - 1))}
                      disabled={pagina === 1} aria-label="Página anterior">
                <Icon name="back" size={18} />
              </button>
              <span>Página {pagina} de {totalPaginas}</span>
              <button className="iconbtn" onClick={() => setPagina((n) => Math.min(totalPaginas, n + 1))}
                      disabled={pagina === totalPaginas} aria-label="Próxima página">
                <Icon name="back" size={18} style={{ transform: "rotate(180deg)" }} />
              </button>
            </div>
          )}
        </>
      )}
      {zoom && <div className="lightbox" onClick={() => setZoom(null)}><img src={zoom} alt="" /></div>}

      <Field label="Categoria">
        <div className="seg">
          {CATS.map((c) => (
            <button key={c.id} aria-pressed={f.categoria === c.id}
                    style={{ color: f.categoria === c.id ? `var(--cat-${c.id})` : undefined }}
                    onClick={() => setF({ ...f, categoria: c.id })}>
              <Icon name={c.icon} /><span>{c.label}</span>
            </button>
          ))}
        </div>
      </Field>
      <div className="row">
        <Field label="Data"><input type="date" value={f.data || ""} onChange={set("data")} /></Field>
        <Field label="Valor (R$)">
          <input value={f.valor} onChange={set("valor")} inputMode="decimal" placeholder="0,00" />
        </Field>
      </div>
      <Field label="Estabelecimento">
        <input value={f.estabelecimento || ""} onChange={set("estabelecimento")} placeholder="Nome do local" />
      </Field>
      <Field label="Descrição" hint={f.categoria === "transporte" || f.categoria === "combustivel"
        ? "Aparece no PDF e na aba de dados; na planilha entram a origem e o destino."
        : "É o texto que aparece na planilha."}>
        <input value={f.descricao || ""} onChange={set("descricao")}
               placeholder={f.categoria === "alimentacao" ? "Almoço" : "Descrição da despesa"} />
      </Field>
      {f.categoria === "transporte" && (
        <div className="row stack-sm">
          <Field label="Origem"><input value={f.origem || ""} onChange={set("origem")} /></Field>
          <Field label="Destino"><input value={f.destino || ""} onChange={set("destino")} /></Field>
        </div>
      )}
      {f.categoria === "combustivel" && (
        /* o trecho percorrido com o carro, que vai para a seção (B) da planilha; as paradas
           entram no destino ("via …") e no mapa da rota */
        <div className="trecho">
          <Field label={`Origem${paradas.length ? " (A)" : ""}`}>
            <input value={f.origem || ""} onChange={set("origem")} placeholder="Endereço, cidade ou local de saída" />
            {podeRota && (
              <button className="link azul" onClick={usarEnderecoDoPosto} disabled={buscandoPosto}>
                <Icon name="fuel" size={14} /> {buscandoPosto ? "Buscando o endereço do posto…" : "Usar o endereço do posto (da nota)"}
              </button>
            )}
          </Field>
          {paradas.map((p, i) => (
            <Field key={i} label={`Parada ${i + 1} (${letra(i + 1)})`}>
              <div className="parada">
                <input value={p} onChange={(e) => setParada(i, e.target.value)} placeholder="Endereço ou cidade da parada" />
                <button className="iconbtn" onClick={() => removeParada(i)} aria-label={`Remover a parada ${i + 1}`}>
                  <Icon name="close" size={18} />
                </button>
              </div>
            </Field>
          ))}
          <button className="btn sm add-parada" onClick={addParada}><Icon name="plus" size={16} /> Adicionar parada</button>
          <Field label={`Destino${paradas.length ? ` (${letra(paradas.length + 1)})` : ""}`}
                 hint="Ida e volta: ponha o destino como parada e repita a origem aqui.">
            <input value={f.destino || ""} onChange={set("destino")} placeholder="Endereço, cidade ou local de chegada" />
          </Field>
        </div>
      )}
      {f.categoria === "combustivel" && podeRota && (
        <div className="rota">
          <div className="rota-head"><Icon name="map" size={18} /> Comprovante da rota</div>
          {f.rota_key && (
            <>
              {rotaUrl
                ? <img src={rotaUrl} alt="Rota da viagem de carro" onClick={() => setZoom(rotaUrl)} />
                : <div className="rota-vazia">Carregando a imagem…</div>}
              <div className="rota-info">
                <span>{f.rota_fonte === "mapa" ? "Mapa gerado pelo app" : "Print anexado"}
                  {f.rota_info ? ` · ${f.rota_info}` : ""}</span>
                <button className="link" onClick={removerRota} disabled={!!rotaBusy}>Remover</button>
              </div>
            </>
          )}
          <div className="btn-row">
            <button className="btn sm" onClick={gerarMapa} disabled={!!rotaBusy}>
              <Icon name="map" size={16} />
              {rotaBusy && !/print/.test(rotaBusy) ? rotaBusy : f.rota_key ? "Gerar mapa de novo" : "Gerar mapa da rota"}
            </button>
            <button className="btn sm" onClick={() => printRef.current?.click()} disabled={!!rotaBusy}>
              <Icon name="clip" size={16} />
              {/print/.test(rotaBusy) ? rotaBusy : f.rota_key ? "Trocar por print" : "Anexar print"}
            </button>
          </div>
          <input ref={printRef} type="file" accept="image/*" hidden onChange={anexarPrint} />
          <p className="hint">
            O mapa usa a origem, as paradas e o destino acima (OpenStreetMap) e preenche os km; precisa de internet.
            Se você não gerar, o app gera sozinho ao exportar. Prefere o Google Maps?{" "}
            {temTrecho
              ? <a href={linkGoogleMaps(f.origem, f.destino, paradas)} target="_blank" rel="noopener noreferrer">Abra a rota</a>
              : "Abra a rota"}, tire um print e anexe: o app lê os km do print. A imagem vai para o PDF,
            logo depois do cupom.
          </p>
        </div>
      )}
      {f.categoria === "combustivel" && (
        <div className="row">
          <Field label="Litros"><input value={f.litros} onChange={set("litros")} inputMode="decimal" /></Field>
          <Field label="Km rodados"><input value={f.km} onChange={set("km")} inputMode="decimal" /></Field>
        </div>
      )}
      <Field label="CNPJ"><input value={f.cnpj || ""} onChange={set("cnpj")} inputMode="numeric" /></Field>

      <div className="btn-row" style={{ marginTop: 6 }}>
        <button className="btn danger" style={{ flex: "0 0 56px" }} onClick={() => setConfirm(true)}
                aria-label="Excluir cupom"><Icon name="trash" /></button>
        <button className="btn primary" onClick={save} disabled={saving}>
          {saving ? "Salvando…"
            : review && review.idx < review.total ? "Salvar e conferir próximo"
            : "Salvar"}
        </button>
      </div>
      {review && review.idx < review.total && (
        <button className="btn sm block" style={{ marginTop: 8 }} onClick={onClose}>
          Conferir o resto depois
        </button>
      )}
      {confirm && (
        <Confirm text="Excluir este cupom e a imagem dele?"
                 onConfirm={() => { onDelete(receipt.id); onClose(); }} onClose={() => setConfirm(false)} />
      )}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ exportar */
function ExportSheet({ trip, receipts: recebidos, profile, features, onClose, push, onReceiptsChanged, onAbrirCupom }) {
  const [busy, setBusy] = useState(null);
  const [built, setBuilt] = useState({});            // arquivos já prontos: { xlsx, pdf }
  const [receipts, setReceipts] = useState(recebidos);
  const [etapaMapas, setEtapaMapas] = useState("");
  const pend = receipts.filter((r) => r.revisar).length;
  const canShare = typeof navigator !== "undefined" && !!navigator.canShare;

  /* O mapa da rota de cada cupom de combustível vai no PDF logo depois da nota. Ao abrir a tela,
     antes de montar os arquivos, o app gera os mapas que faltam (cupons com origem e destino) e
     avisa os que ficaram sem mapa. Uma vez por abertura da tela. */
  const mapasRef = useRef(null);
  const [falhasMapa, setFalhasMapa] = useState(new Map());    // id do cupom → motivo de ficar sem mapa
  function prepararMapas() {
    if (mapasRef.current) return mapasRef.current;
    if (typeof backend.garantirMapas !== "function") return (mapasRef.current = Promise.resolve());
    mapasRef.current = backend.garantirMapas(trip.id, setEtapaMapas).then(({ atualizados, falhas }) => {
      if (atualizados.length) {
        const porId = new Map(atualizados.map((r) => [r.id, r]));
        const mescla = (rs) => rs.map((x) => (porId.has(x.id)
          ? { ...x, ...pick(porId.get(x.id), ["rota_key", "rota_fonte", "rota_info", "km"]) } : x));
        setReceipts(mescla);
        onReceiptsChanged?.(mescla);
      }
      setFalhasMapa(new Map(falhas.map((f) => [f.r.id, f.motivo])));
    }).catch((e) => push(e.message, "err")).finally(() => setEtapaMapas(""));
    return mapasRef.current;
  }

  /* O menu de compartilhar do celular só abre enquanto o toque ainda está "fresco" (no
     iPhone, cerca de 1 segundo), e gerar o PDF com as fotos leva mais que isso. Por isso os
     arquivos são montados ao abrir a tela (depois dos mapas), e o toque no botão só chama o menu. */
  const vivo = useRef(true);
  useEffect(() => () => { vivo.current = false; }, []);
  async function montarArquivos() {
    await prepararMapas();
    if (!canShare || !vivo.current) return;
    for (const k of ["xlsx", "pdf"]) {
      try {
        const o = await backend.buildExport(trip.id, k);
        if (!vivo.current) return;
        const f = new File([o.blob], o.filename, { type: o.type || o.blob.type });
        setBuilt((b) => ({ ...b, [k]: f }));
      } catch (e) { if (vivo.current) push(e.message, "err"); return; }
    }
  }
  useEffect(() => { montarArquivos(); }, [canShare, trip.id]);

  /* Quadro "Mapas das rotas no PDF": cupom por cupom de combustível, se o mapa está pronto (e
     com quantos km) ou por que não está, com atalho para abrir o cupom e para tentar de novo. */
  const combustiveis = receipts.filter((r) => r.categoria === "combustivel");
  const situacao = (r) => {
    if (r.rota_key) return { ok: true, texto: `${r.rota_fonte === "print" ? "print anexado" : "mapa pronto"}${r.km ? ` · ${fmtKm(r.km)} km` : ""}` };
    if (!String(r.origem || "").trim() || !String(r.destino || "").trim()) return { ok: false, texto: "sem origem e destino" };
    if (falhasMapa.has(r.id)) return { ok: false, texto: falhasMapa.get(r.id) };
    return { ok: null, texto: "gerando o mapa…" };
  };
  const semMapa = combustiveis.filter((r) => situacao(r).ok === false).length;
  function tentarDeNovo() {
    mapasRef.current = null;
    setFalhasMapa(new Map());
    setBuilt({});
    montarArquivos();
  }

  const pronto = !!(built.xlsx && built.pdf);
  /* O Chrome (Android e computador), o Edge e o Samsung Internet recusam .xlsx no menu de
     compartilhar. Nesses navegadores a planilha vai formatada em HTML (cores, mesclas, valores),
     que abre no navegador do celular e no Excel do computador ("Abrir com → Excel"). Se o aparelho
     recusar o .html, vai o CSV no layout da planilha. Safari/iPhone levam a .xlsx de verdade.
     O PDF já leva a planilha Excel dentro (ver backend.local.js e pdf.js). */
  const soSimples = compartilhaSoTiposSimples();
  const xlsxNoMenu = pronto && !soSimples && canShareFiles([built.xlsx]);
  const csv = useMemo(() => (built.xlsx
    ? new File([buildCsvLayout(profile, trip, receipts)], built.xlsx.name.replace(/\.xlsx$/i, ".csv"),
        { type: "text/csv" })
    : null), [built.xlsx, profile, trip, receipts]);
  const html = useMemo(() => (built.xlsx
    ? new File([buildHtmlLayout(profile, trip, receipts)], built.xlsx.name.replace(/\.xlsx$/i, ".html"),
        { type: "text/html" })
    : null), [built.xlsx, profile, trip, receipts]);
  const planilha = !pronto ? null : xlsxNoMenu ? built.xlsx : canShareFiles([html]) ? html : csv;
  const tipoPlanilha = planilha === built.xlsx ? "xlsx" : planilha === html ? "html" : "csv";
  /* Print de como abrir a planilha Excel que está dentro do PDF, com o nome da planilha desta
     viagem. Vai anexado ao e-mail (o corpo do e-mail pelo menu do aparelho é só texto). */
  const [imgComoAbrir, setImgComoAbrir] = useState(undefined);      // undefined = preparando; null = sem
  useEffect(() => {
    if (!built.xlsx) return;
    imagemComoAbrir(built.xlsx.name).then(setImgComoAbrir).catch(() => setImgComoAbrir(null));
  }, [built.xlsx]);
  const comImagem = !!imgComoAbrir && canShareFiles([imgComoAbrir]);

  /* E-mail (Gmail, Outlook): aceita vários anexos de uma vez, com assunto e corpo. */
  const emailFiles = !pronto || imgComoAbrir === undefined ? null
    : [built.pdf, planilha, ...(comImagem ? [imgComoAbrir] : [])];
  const podeCompartilhar = canShare && pronto && canShareFiles(emailFiles || [built.pdf]);
  const textoPadrao = useMemo(() => buildMessage({
    template: loadTemplate(), profile, trip, receipts, products: { xlsx: true, pdf: true }, catLabels: CAT_LABEL,
  }), [profile, trip, receipts]);

  /* O texto diz que a planilha Excel está dentro do PDF e como abrir: no e-mail, apontando para o
     print anexado; no WhatsApp, só a instrução. A linha "Anexos:" lista o que vai de fato. */
  function comAnexos(body, linhaAnexos, paragrafo) {
    const ls = body.split("\n");
    const i = ls.findIndex((l) => /^anexos:/i.test(l.trim()));
    if (i >= 0) { if (linhaAnexos) ls[i] = linhaAnexos; ls.splice(i + 1, 0, "", paragrafo); }
    else ls.push("", paragrafo);
    return ls.join("\n").replace(/\n{3,}/g, "\n\n");
  }
  const planilhaAnexa = tipoPlanilha === "xlsx" ? "planilha Excel (.xlsx)"
    : tipoPlanilha === "html" ? "planilha formatada (.html, abre no navegador ou no Excel)" : "planilha em CSV";
  const textoEmail = {
    subject: textoPadrao.subject,
    body: comAnexos(textoPadrao.body,
      `Anexos: PDF com os comprovantes (com a planilha Excel dentro dele), ${planilhaAnexa}`
        + (comImagem ? " e uma imagem de como abrir a planilha." : "."),
      "A planilha Excel está dentro do PDF, como anexo do próprio arquivo. Para abrir: no computador, abra o PDF "
        + "no Adobe Acrobat Reader e clique duas vezes no clipe que aparece no fim da capa"
        + (comImagem ? ` (veja a imagem anexada, “${NOME_IMAGEM}”).` : ".")
        + " No celular e no navegador esse anexo não aparece."),
  };
  const textoWhats = {
    subject: textoPadrao.subject,
    body: comAnexos(textoPadrao.body, "",
      "A planilha Excel está dentro do PDF: no computador, abra o PDF no Adobe Acrobat Reader e clique duas vezes "
        + "no clipe que aparece no fim da capa. No celular esse anexo não aparece; a planilha também vai à parte."),
  };

  /* WhatsApp do celular: quando recebe dois ou mais documentos de uma vez pelo menu de
     compartilhar, ele descarta os arquivos (fica só o texto, ou "mensagem vazia" se não houver
     texto); e, com um documento, ignora o texto. Um item por vez ele aceita. Por isso o envio é
     feito em etapas, cada uma com um item só: o texto, o PDF e a planilha. Cada etapa precisa de
     um toque próprio, porque o menu do aparelho só abre logo depois de um toque. */
  const [wa, setWa] = useState(null);                 // null = etapas fechadas; { feitos: [ids] }
  const etapasWa = !pronto ? [] : [
    { id: "texto", titulo: "Texto da prestação de contas", detalhe: "o mesmo resumo que vai no e-mail",
      dados: { text: textoWhats.body } },
    { id: "pdf", titulo: "PDF das notas", detalhe: "capa, índice e fotos dos cupons, com a planilha Excel dentro",
      dados: { files: [built.pdf] } },
    { id: "planilha",
      titulo: tipoPlanilha === "xlsx" ? "Planilha Excel" : tipoPlanilha === "html" ? "Planilha formatada" : "Planilha (CSV)",
      detalhe: tipoPlanilha === "xlsx" ? "arquivo .xlsx no modelo FGV"
        : tipoPlanilha === "html" ? "layout do Excel; abre no navegador ou no Excel do computador"
        : "no layout da planilha; abre no Excel",
      dados: { files: [planilha] } },
  ];
  const feitosWa = wa?.feitos || [];
  const atualWa = etapasWa.findIndex((et) => !feitosWa.includes(et.id));

  async function enviarEtapaWa(i) {
    const et = etapasWa[i];
    if (!et) return;
    setBusy("wa" + i);
    try {
      await navigator.share(et.dados);               // chamado ainda dentro do toque
      setWa((w) => ({ feitos: [...new Set([...(w?.feitos || []), et.id])] }));
    } catch (e) {
      if (e?.name === "AbortError") return;
      push(e?.name === "NotAllowedError"
        ? "O navegador recusou o envio. Use “Baixar arquivos” e anexe na mão."
        : `Não consegui compartilhar: ${e?.message || e}`, "err");
    } finally { setBusy(null); }
  }

  async function grab(kind, share) {
    setBusy(kind + (share ? "-s" : ""));
    try {
      await prepararMapas();
      const out = await backend.buildExport(trip.id, kind);
      const nome = nomeComHora(out.filename);
      const how = await deliver({ ...out, filename: nome }, { share });
      if (how === "downloaded") push(`Baixado: “${nome}”. Na pasta Downloads, abra este (o de horário mais recente).`, "ok");
    } catch (e) { push(e.message, "err"); } finally { setBusy(null); }
  }

  /* Abre o menu do aparelho e espera a pessoa escolher o app (Outlook, Gmail…): o PDF e a planilha
     vão como anexos e o texto da viagem no corpo, com o assunto preenchido. */
  async function enviarEmail() {
    setBusy("mail");
    try {
      await navigator.share({ files: emailFiles, title: textoEmail.subject, text: textoEmail.body });
    } catch (e) {
      if (e?.name === "AbortError") return;
      push(e?.name === "NotAllowedError"
        ? "O navegador recusou os arquivos. Use “Baixar arquivos” e anexe na mão."
        : `Não consegui compartilhar: ${e?.message || e}`, "err");
    } finally { setBusy(null); }
  }

  /* Computador: o WhatsApp Web não recebe anexo por link; baixa os arquivos e abre a conversa
     com o texto, e a pessoa arrasta os arquivos para ela. */
  async function whatsappWeb() {
    const aba = window.open("about:blank", "_blank");   // abre já, enquanto o clique vale
    setBusy("wa");
    try {
      await prepararMapas();
      for (const k of ["xlsx", "pdf"]) {
        const f = built[k] || await (async () => {
          const o = await backend.buildExport(trip.id, k);
          return new File([o.blob], o.filename, { type: o.type || o.blob.type });
        })();
        downloadBlob(f, nomeComHora(f.name));
        await new Promise((r) => setTimeout(r, 400));
      }
      const url = `https://wa.me/?text=${encodeURIComponent(textoWhats.body.slice(0, 1800))}`;
      if (aba) aba.location.href = url; else window.open(url, "_blank");
      push("Arquivos baixados. Arraste-os para a conversa do WhatsApp.", "ok");
    } catch (e) { aba?.close(); push(e.message, "err"); } finally { setBusy(null); }
  }

  return (
    <Sheet title="Exportar" onClose={onClose}>
      {combustiveis.length > 0 && (
        <div className={`card tight mapas${semMapa ? " com-falta" : ""}`}>
          <div className="mapas-head">
            <Icon name="map" size={18} />
            <b>Mapas das rotas no PDF</b>
            <span>{etapaMapas || (semMapa ? `${semMapa} sem mapa` : combustiveis.every((r) => r.rota_key) ? "todos prontos" : "")}</span>
          </div>
          <ul>
            {combustiveis.map((r) => {
              const st = situacao(r);
              return (
                <li key={r.id} className={st.ok ? "ok" : st.ok === false ? "falta" : "andando"}>
                  <Icon name={st.ok ? "check" : st.ok === false ? "warn" : "map"} size={15} />
                  <span><b>{r.estabelecimento || "Combustível"}</b> ({fmtDate(r.data, { day: "2-digit", month: "2-digit" })}) · {st.texto}</span>
                  {st.ok === false && onAbrirCupom && (
                    <button className="link azul" onClick={() => onAbrirCupom(r)}>Abrir</button>
                  )}
                </li>
              );
            })}
          </ul>
          {semMapa > 0 && !etapaMapas && (
            <p className="hint">
              O mapa vai no PDF logo depois da nota. Preencha a origem e o destino no cupom (ou anexe um print da
              rota) e <button className="link azul" onClick={tentarDeNovo}>tente de novo</button>.
            </p>
          )}
        </div>
      )}
      {pend > 0 && (
        <div className="banner">
          <Icon name="warn" size={18} />
          <span><b>{pend}</b> {pend === 1 ? "cupom precisa" : "cupons precisam"} de conferência.
            Dá para exportar assim mesmo.</span>
        </div>
      )}

      {canShare ? (
        <div className="share-group">
          {podeCompartilhar || !pronto ? (
            <>
              <button className="btn primary block" onClick={enviarEmail}
                      disabled={!podeCompartilhar || !emailFiles || busy !== null}>
                <Icon name="mail" size={18} />{" "}
                {!pronto ? (etapaMapas || "Preparando arquivos…") : busy === "mail" ? "Abrindo…" : "Enviar por e-mail"}
              </button>
              {!wa ? (
                <button className="btn whats block" onClick={() => { setWa({ feitos: [] }); enviarEtapaWa(0); }}
                        disabled={!podeCompartilhar || busy !== null}>
                  <Icon name="chat" size={22} />
                  <span>{!pronto ? (etapaMapas || "Preparando arquivos…") : "Compartilhar por WhatsApp"}</span>
                </button>
              ) : (
                <div className="wa-steps" role="group" aria-label="Compartilhar por WhatsApp">
                  <div className="wa-steps-head">
                    <Icon name="chat" size={20} />
                    <span>WhatsApp: envio em {etapasWa.length} etapas</span>
                    <button onClick={() => setWa(null)} aria-label="Fechar" disabled={busy !== null}>
                      <Icon name="close" size={18} />
                    </button>
                  </div>
                  <p>
                    {atualWa === -1
                      ? "Pronto! Confira na conversa se chegaram o texto, o PDF e a planilha."
                      : "O WhatsApp aceita um item por vez. Toque em cada etapa e escolha a mesma conversa (depois da primeira vez, ela aparece no topo do menu)."}
                  </p>
                  {etapasWa.map((et, i) => {
                    const feito = feitosWa.includes(et.id);
                    const atual = i === atualWa;
                    return (
                      <button key={et.id} className={`wa-step${feito ? " feito" : ""}${atual ? " atual" : ""}`}
                              onClick={() => enviarEtapaWa(i)} disabled={busy !== null}>
                        <span className="num">{feito ? <Icon name="check" size={16} /> : i + 1}</span>
                        <span className="txt"><b>{et.titulo}</b><small>{et.detalhe}</small></span>
                        <span className="acao">{busy === "wa" + i ? "Abrindo…" : feito ? "Feito" : atual ? "Enviar" : ""}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </>
          ) : (
            <div className="banner info">
              <Icon name="warn" size={18} />
              <span>Este aparelho não aceita compartilhar esses arquivos. Use “Baixar arquivos” abaixo.</span>
            </div>
          )}
          {podeCompartilhar && !wa && (
            <p className="hint">
              Escolha o app no menu do aparelho. No e-mail vão o PDF, a planilha{" "}
              {tipoPlanilha === "xlsx" ? "Excel (.xlsx)" : tipoPlanilha === "html" ? "formatada (HTML)" : "em CSV"}{" "}
              e um print de como abrir a planilha Excel que está dentro do PDF, com o texto da prestação de
              contas no corpo. No WhatsApp, que aceita um item
              por vez, o envio é feito em {etapasWa.length} etapas: texto, PDF e planilha. O PDF leva a
              planilha Excel dentro (no Adobe Acrobat Reader do computador, clique no clipe da capa).
            </p>
          )}
        </div>
      ) : (
        <button className="btn block" onClick={whatsappWeb} disabled={busy !== null} style={{ marginBottom: 14 }}>
          <Icon name="share" size={18} /> {busy === "wa" ? "Preparando…" : "WhatsApp: baixar arquivos e abrir conversa"}
        </button>
      )}

      <div className="card tight">
        <div className="card-head"><h2>Baixar arquivos</h2></div>
        <div style={{ display: "grid", gap: 10 }}>
          <button className="btn dark block" onClick={() => grab("xlsx", false)} disabled={busy !== null}>
            <Icon name="file" size={18} /> {busy === "xlsx" ? "Gerando…" : "Planilha (Excel)"}
          </button>
          <button className="btn dark block" onClick={() => grab("pdf", false)} disabled={busy !== null}>
            <Icon name="receipt" size={18} /> {busy === "pdf" ? "Gerando…" : "PDF das notas"}
          </button>
        </div>
        <p className="hint" style={{ marginTop: 10 }}>
          Planilha no formato de prestação de contas, com uma aba extra de dados.
          PDF com capa, índice, uma página por comprovante e o mapa da rota depois de cada nota de
          combustível. Cada arquivo baixado leva a data e a hora no nome: abra sempre o mais recente.
        </p>
      </div>

      {APP_VERSION && <p className="hint" style={{ textAlign: "center", marginTop: 4 }}>Travelness v{APP_VERSION}</p>}
    </Sheet>
  );
}

/* ------------------------------------------------------------------ home */
function Home({ trips, profile, onOpen, onNew, onProfile, onSettings }) {
  const incomplete = !profile.nome || !profile.cpf;
  return (
    <>
      <div className="topbar">
        <div style={{ flex: 1, minWidth: 0 }}>
          <h1>Travelness<span className="sub">Prestação de contas de viagens</span></h1>
        </div>
        {IS_LOCAL && (
          <button className="iconbtn" onClick={onSettings} aria-label="Ajustes"><Icon name="gear" /></button>
        )}
        <button className="iconbtn" onClick={onProfile} aria-label="Meus dados"><Icon name="user" /></button>
      </div>

      {incomplete && (
        <div className="banner">
          <Icon name="warn" size={18} />
          <span>Complete <button onClick={onProfile}>seus dados</button> (nome, CPF e conta bancária)
            para a planilha sair preenchida.</span>
        </div>
      )}

      {trips.length === 0 ? (
        <div className="empty">
          <Icon name="briefcase" size={46} />
          <h3>Nenhuma viagem ainda</h3>
          <p>Crie uma prestação de contas e comece a fotografar os cupons.</p>
        </div>
      ) : (
        <div className="list">
          {trips.map((t) => (
            <button key={t.id} className="trip" onClick={() => onOpen(t.id)}>
              <div style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
                <h3 style={{ flex: 1 }}>{t.projeto}</h3>
                <span className="amount">{brl(t.total)}</span>
              </div>
              <div className="meta">
                <span>{t.qtd} {t.qtd === 1 ? "cupom" : "cupons"}</span>
                {t.data_inicio && (
                  <span>{fmtDate(t.data_inicio, { day: "2-digit", month: "short" })}
                    {t.data_fim ? ` – ${fmtDate(t.data_fim, { day: "2-digit", month: "short" })}` : ""}</span>
                )}
                {t.pendentes > 0 ? (
                  <span className="chip warn"><Icon name="pending" size={12} /> {t.pendentes} a conferir</span>
                ) : t.qtd > 0 && (
                  <span className="chip ok"><Icon name="check" size={12} /> conferido</span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      <div className="actionbar"><div className="inner">
        <button className="btn primary" onClick={onNew}><Icon name="plus" size={18} /> Nova viagem</button>
      </div></div>
    </>
  );
}

/* ------------------------------------------------------------------ viagem */
function TripView({ tripId, profile, features, onBack, onTripsChanged, push }) {
  const [trip, setTrip] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [queue, setQueue] = useState([]);
  const [editing, setEditing] = useState(null);
  const [reviewIds, setReviewIds] = useState([]);   // fila de conferência após um envio
  const [reviewTotal, setReviewTotal] = useState(0);
  const [sheet, setSheet] = useState(null);
  const [filter, setFilter] = useState("todos");
  const camRef = useRef(null);
  const galRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const d = await api(`/api/trips/${tripId}`);
      setTrip(d.trip);
      setReceipts(d.receipts);
    } catch (e) { push(e.message, "err"); onBack(); } finally { setLoading(false); }
  }, [tripId, onBack, push]);
  useEffect(() => { load(); }, [load]);

  const totals = useMemo(() => {
    const t = { alimentacao: 0, combustivel: 0, transporte: 0, estacionamento: 0, outros: 0, geral: 0 };
    receipts.forEach((r) => { t[r.categoria] += r.valor; t.geral += r.valor; });
    return t;
  }, [receipts]);
  const pend = receipts.filter((r) => r.revisar).length;

  const groups = useMemo(() => {
    const list = filter === "todos" ? receipts
      : filter === "revisar" ? receipts.filter((r) => r.revisar)
      : receipts.filter((r) => r.categoria === filter);
    const map = new Map();
    list.forEach((r) => {
      const k = r.data || "";
      if (!map.has(k)) map.set(k, { k, items: [], total: 0 });
      const g = map.get(k);
      g.items.push(r);
      g.total += r.valor;
    });
    return [...map.values()];
  }, [receipts, filter]);

  const upload = useCallback(async (files) => {
    const arr = [...files].filter((f) => f.type.startsWith("image/") || f.type === "application/pdf");
    if (!arr.length) return;
    const items = arr.map((f, i) => ({ id: `${Date.now()}-${i}`, name: f.name, file: f, state: "wait" }));
    setQueue((q) => [...q, ...items]);
    let ok = 0, dup = 0;
    const novos = [];
    for (const it of items) {
      const setState = (patch) => setQueue((q) => q.map((x) => (x.id === it.id ? { ...x, ...patch } : x)));
      setState({ state: "run" });
      try {
        const d = await backend.addReceipt(tripId, it.file, ({ phase, progress }) => {
          if (phase === "download") setState({ note: `baixando OCR ${Math.round((progress || 0) * 100)}%` });
          else if (phase === "fallback") setState({ note: "servidor fora do ar, lendo aqui" });
          else if (phase === "ocr") setState({ note: `lendo ${Math.round((progress || 0) * 100)}%` });
          else setState({ note: null });
        });
        setReceipts((rs) => [...rs, d.receipt].sort(
          (a, b) => (a.data || "9").localeCompare(b.data || "9") || a.id - b.id));
        novos.push(d.receipt);
        ok++;
        setQueue((q) => q.filter((x) => x.id !== it.id));
      } catch (e) {
        if (e.status === 409) { dup++; setQueue((q) => q.filter((x) => x.id !== it.id)); }
        else setState({ state: "failed", msg: e.message });
      }
    }
    if (ok) push(`${ok} ${ok === 1 ? "cupom lido" : "cupons lidos"}.${dup ? ` ${dup} repetido(s) ignorado(s).` : ""}`, "ok");
    else if (dup) push("Esse cupom já estava na lista.", "err");
    onTripsChanged();
    load();

    // Medimos que o Tesseract às vezes erra com confiança alta — trocar o "0"
    // por "6" nos centavos, por exemplo — e nenhum sinal automático pega isso
    // de forma confiável. Numa prestação de contas o valor errado é caro, então
    // todo cupom recém-lido passa por uma olhada humana. Quem está com pressa
    // usa "Conferir o resto depois"; o selo laranja continua marcando os piores.
    if (novos.length) {
      setReviewIds(novos.map((r) => r.id));
      setReviewTotal(novos.length);
      setEditing(novos[0]);
    }
  }, [tripId, push, onTripsChanged, load]);

  const fecharRevisao = useCallback(() => {
    setEditing(null);
    setReviewIds([]);
    setReviewTotal(0);
  }, []);

  const pick = (ref) => () => { ref.current.value = ""; ref.current.click(); };

  async function addManual() {
    try {
      const d = await api(`/api/trips/${tripId}/receipts`, {
        method: "POST", body: { categoria: "outros", data: todayISO(), valor: 0, descricao: "" },
      });
      setReceipts((rs) => [...rs, d.receipt]);
      setEditing(d.receipt);
    } catch (e) { push(e.message, "err"); }
  }

  function onReceiptSaved(r) {
    const atualizados = receipts.map((x) => (x.id === r.id ? r : x))
      .sort((a, b) => (a.data || "9").localeCompare(b.data || "9") || a.id - b.id);
    setReceipts(atualizados);
    onTripsChanged();
    load();

    const resto = reviewIds.filter((id) => id !== r.id);
    setReviewIds(resto);
    const proximo = resto.length ? atualizados.find((x) => x.id === resto[0]) : null;
    setEditing(proximo || null);
    if (!proximo) setReviewTotal(0);
  }
  async function removeReceipt(id) {
    await api(`/api/receipts/${id}`, { method: "DELETE" });
    setReceipts((rs) => rs.filter((r) => r.id !== id));
    push("Cupom excluído.");
    onTripsChanged();
    load();
  }

  if (loading || !trip) {
    return (
      <>
        <div className="topbar"><h1>Carregando…</h1></div>
        {[1, 2, 3].map((i) => <div key={i} className="skel" style={{ marginBottom: 12 }} />)}
      </>
    );
  }

  const filters = [
    ["todos", `Todos (${receipts.length})`],
    ...(pend ? [["revisar", `A conferir (${pend})`]] : []),
    ...CATS.map((c) => [c.id, c.label]).filter(([id]) => receipts.some((r) => r.categoria === id)),
  ];

  return (
    <>
      <div className="topbar">
        <button className="iconbtn ghost" onClick={onBack} aria-label="Voltar"><Icon name="back" /></button>
        <h1>{trip.projeto}
          <span className="sub">{trip.qtd} {trip.qtd === 1 ? "cupom" : "cupons"}
            {trip.motivo ? ` · ${trip.motivo.slice(0, 38)}${trip.motivo.length > 38 ? "…" : ""}` : ""}</span>
        </h1>
        <button className="iconbtn" onClick={() => setSheet("trip")} aria-label="Editar viagem">
          <Icon name="pencil" />
        </button>
      </div>

      <div className="grand" style={{ marginBottom: 14 }}>
        <div><div className="k">Total de despesas</div><div className="v">{brl(totals.geral)}</div></div>
        {trip.adiantamento > 0 && (
          <div style={{ textAlign: "right" }}>
            <div className="k">{totals.geral >= trip.adiantamento ? "A receber" : "A restituir"}</div>
            <div style={{ fontSize: 17, fontWeight: 700 }}>{brl(Math.abs(totals.geral - trip.adiantamento))}</div>
          </div>
        )}
      </div>
      <div className="totals" style={{ marginBottom: 16 }}>
        {CATS.map((c) => (
          <div key={c.id} className="tot">
            <div className="k" style={{ color: `var(--cat-${c.id})` }}>{c.label}</div>
            <div className="v">{brl(totals[c.id])}</div>
          </div>
        ))}
      </div>

      {pend > 0 && !editing && (
        <div className="banner" style={{ alignItems: "center" }}>
          <Icon name="warn" size={18} />
          <span style={{ flex: 1 }}>
            <b>{pend}</b> {pend === 1 ? "cupom precisa" : "cupons precisam"} de conferência.
          </span>
          <button className="btn sm" style={{ flex: "0 0 auto" }}
                  onClick={() => {
                    const alvos = receipts.filter((r) => r.revisar);
                    setReviewIds(alvos.map((r) => r.id));
                    setReviewTotal(alvos.length);
                    setEditing(alvos[0]);
                  }}>
            Conferir agora
          </button>
        </div>
      )}

      {queue.length > 0 && (
        <div className="queue">
          {queue.map((q) => (
            <div key={q.id}
                 className={`qitem ${q.state === "failed" ? "failed" : ""} ${q.state === "wait" ? "wait" : ""}`}>
              {q.state === "failed" ? <Icon name="warn" size={17} />
                : q.state === "wait" ? <Icon name="pending" size={17} /> : <div className="spinner" />}
              <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {q.state === "failed" ? q.msg
                  : q.state === "wait" ? `${q.name} · na fila`
                  : `Lendo ${q.name}…${q.note ? ` (${q.note})` : ""}`}
              </span>
              {q.state === "failed" && (
                <button className="iconbtn ghost" style={{ width: 28, height: 28, flex: "0 0 28px" }}
                        onClick={() => setQueue((x) => x.filter((i) => i.id !== q.id))} aria-label="Dispensar">
                  <Icon name="close" size={16} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {receipts.length > 1 && (
        <div style={{ display: "flex", gap: 8, overflowX: "auto", padding: "0 2px 12px" }}>
          {filters.map(([id, label]) => (
            <button key={id} className={`chip ${filter === id ? "ok" : ""}`} aria-pressed={filter === id}
                    style={{ cursor: "pointer", padding: "7px 13px", fontSize: 12.5 }}
                    onClick={() => setFilter(id)}>{label}</button>
          ))}
        </div>
      )}

      {receipts.length === 0 ? (
        <div className="empty">
          <Icon name="camera" size={46} />
          <h3>Fotografe o primeiro cupom</h3>
          <p>O app lê valor, data e categoria sozinho. Dá para enviar vários de uma vez.</p>
          <button className="btn sm" style={{ marginTop: 14 }} onClick={addManual}>
            <Icon name="pencil" size={16} /> Lançar sem foto
          </button>
        </div>
      ) : groups.map((g) => (
        <div key={g.k}>
          <div className="day-head"><span>{dayLabel(g.k)}</span><span>{brl(g.total)}</span></div>
          <div className="list">
            {g.items.map((r) => (
              <button key={r.id} className="receipt" onClick={() => setEditing(r)}>
                <ReceiptImage receipt={r} className="thumb" />
                <div style={{ minWidth: 0 }}>
                  <div className="title">{r.descricao || r.estabelecimento || CAT_LABEL[r.categoria]}</div>
                  <div className="sub">
                    <span className={`chip ${r.categoria}`}><span className="dot" />{CAT_LABEL[r.categoria]}</span>
                    {r.revisar
                      ? <span className="chip warn"><Icon name="pending" size={11} /> conferir</span>
                      : r.estabelecimento && r.descricao ? <span>{r.estabelecimento}</span> : null}
                    {(r.paginas || 1) > 1 && (
                      <span className="chip"><Icon name="file" size={11} /> {r.paginas} págs.</span>
                    )}
                  </div>
                </div>
                <div className="val">{brl(r.valor)}</div>
              </button>
            ))}
          </div>
        </div>
      ))}

      {receipts.length > 0 && (
        <div style={{ marginTop: 20, display: "grid", gap: 8 }}>
          <button className="btn sm" onClick={addManual}>
            <Icon name="pencil" size={16} /> Lançar despesa sem foto
          </button>
          <button className="btn sm" onClick={() => setSheet("delete")}
                  style={{ color: "var(--danger)", borderColor: "transparent", background: "transparent" }}>
            Excluir esta viagem
          </button>
        </div>
      )}

      <input ref={camRef} type="file" accept="image/*" capture="environment" multiple
             onChange={(e) => upload(e.target.files)} />
      <input ref={galRef} type="file" accept="image/*,application/pdf" multiple
             onChange={(e) => upload(e.target.files)} />

      <div className="actionbar">
        <div className="inner">
          <button className="btn primary" onClick={pick(camRef)}><Icon name="camera" size={18} /> Fotografar</button>
          <button className="btn" onClick={pick(galRef)} aria-label="Enviar da galeria"
                  style={{ flex: "0 0 56px" }}><Icon name="image" size={18} /></button>
          <button className="btn dark" onClick={() => setSheet("export")} disabled={receipts.length === 0}>
            <Icon name="share" size={18} /> Exportar
          </button>
        </div>
        <div className="fab-note">Na galeria dá para marcar vários cupons de uma vez.</div>
      </div>

      {editing && (
        /* key força remontagem ao avançar na fila: sem ela o formulário manteria
           o estado do cupom anterior e gravaria os valores dele no próximo. */
        <ReceiptSheet key={editing.id}
                      receipt={editing} push={push} onSaved={onReceiptSaved} onDelete={removeReceipt}
                      onChanged={(r) => setReceipts((rs) => rs.map((x) => (x.id === r.id ? { ...x, ...r } : x)))}
                      onClose={fecharRevisao}
                      review={reviewTotal > 0
                        ? { idx: reviewTotal - reviewIds.length + 1, total: reviewTotal }
                        : null} />
      )}
      {sheet === "trip" && (
        <TripSheet trip={trip} push={push} onClose={() => setSheet(null)}
                   onSaved={(t) => { setTrip({ ...trip, ...t }); onTripsChanged(); }} />
      )}
      {sheet === "export" && (
        <ExportSheet trip={trip} receipts={receipts} profile={profile} features={features} push={push}
                     onClose={() => setSheet(null)} onReceiptsChanged={setReceipts}
                     onAbrirCupom={(r) => { setSheet(null); setEditing(r); }} />
      )}
      {sheet === "delete" && (
        <Confirm text={`Excluir a viagem “${trip.projeto}” e seus ${receipts.length} cupons? Não dá para desfazer.`}
                 onConfirm={async () => {
                   await api(`/api/trips/${trip.id}`, { method: "DELETE" });
                   onTripsChanged();
                   onBack();
                 }}
                 onClose={() => setSheet(null)} />
      )}
    </>
  );
}

/* ------------------------------------------------------------------ app */
function App() {
  const [boot, setBoot] = useState(null);
  const [profile, setProfile] = useState({});
  const [trips, setTrips] = useState([]);
  const [settings, setSettings] = useState(null);
  const [tripId, setTripId] = useState(null);
  const [sheet, setSheet] = useState(null);
  const [push, toasts] = useToasts();

  useEffect(() => {
    backend.boot().then((b) => {
      setBoot(b); setProfile(b.profile); setTrips(b.trips); setSettings(b.settings);
    }).catch((e) => push(e.message, "err"));
  }, []);

  const reloadTrips = useCallback(async () => {
    try { setTrips(await api("/api/trips")); } catch { /* a tela já mostra o que tem */ }
  }, []);

  useEffect(() => {
    const onPop = () => setTripId(history.state?.tripId ?? null);
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  const openTrip = (id) => { history.pushState({ tripId: id }, "", `#viagem-${id}`); setTripId(id); };
  const back = useCallback(() => {
    if (history.state?.tripId) history.back(); else setTripId(null);
  }, []);

  if (!boot) {
    return (
      <div className="app">
        <Logo />
        <div className="topbar"><h1>Travelness<span className="sub">carregando…</span></h1></div>
        {[1, 2].map((i) => <div key={i} className="skel" style={{ marginBottom: 12 }} />)}
      </div>
    );
  }

  const features = { ...boot.features, email: IS_LOCAL ? !!settings?.serverUrl : boot.features.email };

  return (
    <div className="app">
      <Logo />
      {tripId ? (
        <TripView tripId={tripId} profile={profile} features={features} push={push}
                  onBack={back} onTripsChanged={reloadTrips} />
      ) : (
        <Home trips={trips} profile={profile} onOpen={openTrip} onProfile={() => setSheet("profile")}
              onSettings={() => setSheet("settings")} onNew={() => setSheet("trip")} />
      )}
      {sheet === "profile" && (
        <ProfileSheet profile={profile} push={push} onSaved={setProfile} onClose={() => setSheet(null)} />
      )}
      {sheet === "settings" && settings && (
        <SettingsSheet settings={settings} push={push} onSaved={setSettings} onClose={() => setSheet(null)} />
      )}
      {sheet === "trip" && (
        <TripSheet trip={null} push={push} onClose={() => setSheet(null)}
                   onSaved={(t) => { reloadTrips(); openTrip(t.id); }} />
      )}
      {toasts}
    </div>
  );
}

createRoot(document.getElementById("root")).render(<App />);
if ("serviceWorker" in navigator) {
  const sw = new URL("sw.js", document.baseURI).href;
  const jaTinhaVersao = !!navigator.serviceWorker.controller;   // 1ª instalação não recarrega
  let recarregando = false;

  /* Versão nova assumiu o controle: recarrega para o app mostrar a tela nova. Se houver uma
     janela aberta (editando cupom, exportando), espera fechar para não perder o que foi digitado. */
  function recarregarQuandoLivre() {
    if (recarregando) return;
    if (document.querySelector(".sheet, .scrim")) { setTimeout(recarregarQuandoLivre, 1500); return; }
    recarregando = true;
    location.reload();
  }
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (jaTinhaVersao) recarregarQuandoLivre(); });

  navigator.serviceWorker.register(sw, { scope: "./", updateViaCache: "none" }).then((reg) => {
    /* O app instalado fica "dormindo" em segundo plano e nunca navega: sem isto ele só
       procuraria versão nova quando o sistema o recriasse. Confere ao voltar para a tela. */
    const procurar = () => reg.update().catch(() => {});
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") procurar(); });
    setInterval(procurar, 30 * 60 * 1000);
  }).catch(() => {});
}
