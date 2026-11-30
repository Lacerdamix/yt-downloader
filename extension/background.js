// Fila de downloads. Cada download = uma porta nativa (connectNative); fechar a porta cancela o yt-dlp no host.
// Funciona em Firefox (scripts persistentes) e Chrome (service worker: a porta nativa aberta o mantém vivo).
globalThis.browser ??= chrome;
const HOST = "ytdl_host";
const MAX_RUNNING = 2;
const jobs = new Map(); // id -> job (Map mantém a ordem de criação)
let seq = 0;

// Chrome (MV3) descarta as variáveis quando o service worker suspende: guarda a fila em storage.session.
// Firefox (scripts persistentes) não precisa; lá storage.session pode nem existir.
const store = browser.storage?.session;
const pub = ({ port, request, ...rest }) => rest;
const save = () => store?.set({ jobs: [...jobs.values()].map(pub), seq });
const ready = (store?.get(["jobs", "seq"]) ?? Promise.resolve({})).then((d) => {
  seq = d.seq || 0;
  for (const j of d.jobs || []) // download que estava em andamento morreu junto com o worker
    jobs.set(j.id, j.status === "running" || j.status === "queued" ? { ...j, status: "error", msg: "interrompido" } : j);
});

function badge() {
  save();
  const active = [...jobs.values()].filter((j) => j.status === "running" || j.status === "queued");
  const text = !active.length ? "" : active.length > 1 ? String(active.length) : active[0].pct + "%";
  (browser.action || browser.browserAction).setBadgeText({ text });
  (browser.action || browser.browserAction).setBadgeBackgroundColor({ color: "#e62117" });
}

function notify(job, text) {
  browser.notifications.create({ type: "basic", iconUrl: "icons/128.png", title: "YT Downloader", message: `${job.title}\n${text}` });
}

function finish(job, status, extra = {}) {
  if (job.status !== "running") return;
  Object.assign(job, { status, port: null }, extra);
  if (status === "done") notify(job, "Download concluído ✓");
  if (status === "error") notify(job, "Erro: " + job.msg);
  badge();
  pump();
}

function start(job) {
  job.status = "running";
  const port = (job.port = browser.runtime.connectNative(HOST));
  port.onMessage.addListener((r) => {
    if (job.status !== "running") return;
    if (r.error) return finish(job, "error", { msg: r.error });
    if (r.done !== undefined) {
      if (!r.done) return finish(job, "error", { msg: "nenhum arquivo foi gerado" });
      // várias faixas (playlist): "abrir pasta" abre a pasta do último arquivo
      return finish(job, "done", { pct: 100, count: r.count, path: r.count > 1 ? r.done.slice(0, r.done.lastIndexOf("/")) : r.done });
    }
    Object.assign(job, { pct: r.progress, speed: r.speed, eta: r.eta, index: r.index, total: r.total });
    badge();
  });
  port.onDisconnect.addListener(() => {
    const e = browser.runtime.lastError; // host indisponível ou morreu
    finish(job, "error", { msg: e?.message ? "Host nativo indisponível (rode install.sh). " + e.message : "o host encerrou" });
  });
  port.postMessage(job.request);
  badge();
}

function pump() { // ponytail: fila FIFO simples, sem prioridade nem persistência entre reinícios do navegador
  const all = [...jobs.values()];
  let running = all.filter((j) => j.status === "running").length;
  for (const j of all) if (j.status === "queued" && running < MAX_RUNNING) { start(j); running++; }
}

const actions = {
  jobs: () => [...jobs.values()].reverse().map(pub), // mais novo primeiro
  native: ({ payload }) => browser.runtime.sendNativeMessage(HOST, payload).catch((e) => ({ error: "Host nativo indisponível (rode install.sh). " + e.message })),
  download: ({ payload }) => {
    const id = String(++seq);
    jobs.set(id, { id, status: "queued", pct: 0, ...payload });
    pump();
    badge();
    return { id };
  },
  cancel: ({ id }) => {
    const j = jobs.get(id);
    if (j && (j.status === "running" || j.status === "queued")) {
      j.port?.disconnect(); // EOF no host = mata o yt-dlp
      Object.assign(j, { status: "cancelled", port: null });
      badge();
      pump();
    }
  },
  dismiss: ({ id }) => { if (jobs.get(id)?.status !== "running") { jobs.delete(id); save(); } },
};

browser.runtime.onMessage.addListener((m, _sender, sendResponse) => {
  ready.then(() => actions[m.type]?.(m)).then(sendResponse);
  return true; // resposta assíncrona (Chrome não aceita Promise como retorno)
});
