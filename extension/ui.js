// UI compartilhada: o popup da barra e o diálogo dentro do YouTube usam este mesmo código.
// mountUI(root, url) desenha tudo dentro de `root` (um elemento) e devolve destroy().
globalThis.browser ??= chrome; // Chrome só tem `chrome`
globalThis.mountUI = (root, url) => {
  const send = (type, extra) => browser.runtime.sendMessage({ type, ...extra });
  const native = (payload) => send("native", { payload });
  const mb = (n) => (n ? ` · ~${n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : Math.round(n / 1e6) + " MB"}` : "");
  const clock = (s) => (s == null ? "" : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`);
  const ICON = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" rx="20" fill="#e62117"/><path d="M48 18v38M30 40l18 18 18-18M24 72h48" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/></svg>');

  root.innerHTML = `
<style>
  .yd { font: 14px system-ui, sans-serif; color: CanvasText; width: 100%; box-sizing: border-box; }
  .yd * { box-sizing: border-box; }
  .head { display: flex; gap: 10px; align-items: center; margin-bottom: 12px; }
  .head img { width: 32px; height: 32px; flex: none; }
  .title { font-weight: 600; line-height: 1.25; max-height: 2.5em; overflow: hidden; }
  .msg { opacity: .7; margin: 6px 0 10px; }
  .tabs { display: flex; gap: 6px; margin: 10px 0 12px; }
  .tabs label { flex: 1; text-align: center; padding: 7px; border: 1px solid #8886; border-radius: 8px; cursor: pointer; }
  .tabs input { display: none; }
  .tabs label:has(input:checked) { background: #e62117; border-color: #e62117; color: #fff; font-weight: 600; }
  .f { display: block; font-size: 12px; opacity: .7; margin-bottom: 4px; }
  select { width: 100%; padding: 8px; font-size: 14px; border-radius: 8px; }
  .chk { display: flex; gap: 8px; align-items: center; margin: 10px 0 0; cursor: pointer; }
  .dest { display: flex; gap: 8px; align-items: center; margin-top: 12px; font-size: 12px; }
  .out { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; opacity: .8; }
  button { font: inherit; cursor: pointer; border-radius: 8px; padding: 4px 10px; }
  .go { width: 100%; margin-top: 12px; padding: 9px; background: #e62117; color: #fff; border: 0; font-weight: 600; font-size: 14px; }
  .go:disabled { opacity: .5; cursor: default; }
  .queue { margin-top: 14px; }
  .job { border-top: 1px solid #8884; padding: 8px 0; font-size: 12px; }
  .jt { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .js { opacity: .75; margin: 2px 0 4px; }
  .bar { height: 5px; border-radius: 3px; background: #8884; overflow: hidden; }
  .bar i { display: block; height: 100%; width: 0; background: #e62117; transition: width .3s; }
  .job[data-st=done] .bar i { background: #188038; }
  .job[data-st=error] .bar i, .job[data-st=cancelled] .bar i { background: #888; }
  .ja { margin-top: 6px; display: flex; gap: 6px; }
  .ja button { font-size: 12px; padding: 2px 8px; }
</style>
<div class="yd">
  <div class="head"><img alt=""><div class="title">YT Downloader</div></div>
  <div class="msg"></div>
  <div class="form" hidden>
    <label class="chk pl" hidden><input type="checkbox" class="plchk"><span class="pltxt"></span></label>
    <div class="tabs">
      <label><input type="radio" name="kind" value="video" checked>🎬 Vídeo</label>
      <label><input type="radio" name="kind" value="audio">🎵 Só áudio</label>
    </div>
    <label class="f lbl"></label>
    <select class="opt"></select>
    <label class="chk"><input type="checkbox" class="extra"><span class="extratxt"></span></label>
    <div class="dest">📁 <span class="out"></span><button class="chg">Alterar…</button></div>
    <button class="go">Baixar</button>
  </div>
  <div class="queue"></div>
</div>`;
  const $ = (s) => root.querySelector(s);
  $(".head img").src = ICON;
  const radios = root.querySelectorAll("input[name=kind]");
  const kind = () => $("input[name=kind]:checked").value;

  let data, pl, plTitle = "", onlyPlaylist = false, alive = true;

  // --- opções de qualidade -------------------------------------------------
  function fill() {
    const opt = $(".opt"), playlist = $(".plchk").checked;
    opt.replaceChildren();
    const add = (label, req) => opt.add(new Option(label, JSON.stringify(req)));
    if (kind() === "video") {
      $(".lbl").textContent = playlist ? "Qualidade máxima de cada vídeo" : "Resolução (vídeo + áudio juntos)";
      if (playlist) [2160, 1440, 1080, 720, 480, 360].forEach((h) => add(`até ${h}p`, { mode: "video", value: h }));
      else data.video.forEach((v, i) => add(`${v.height}p${v.fps > 30 ? v.fps : ""}${i === 0 ? " (máxima)" : ""}${mb(v.size)}`, { mode: "video", value: v.height, expected: v.size }));
      $(".extratxt").textContent = "Legendas embutidas (português/inglês, se existirem)";
      $(".extra").checked = false;
    } else {
      $(".lbl").textContent = "Formato do áudio";
      add("MP3 — melhor qualidade (convertido)", { mode: "mp3" });
      if (playlist) add("Melhor áudio original (m4a/webm, sem conversão)", { mode: "bestaudio" });
      else data.audio.forEach((a) => add(`${a.ext.toUpperCase()} ${a.abr} kbps — original, sem conversão${mb(a.size)}`, { mode: "audio", value: a.id, ext: a.ext, expected: a.size }));
      $(".extratxt").textContent = "Capa e informações (artista, título) no arquivo";
      $(".extra").checked = true;
    }
  }

  // --- fila de downloads ---------------------------------------------------
  const rows = new Map();
  function renderJobs(list) {
    const seen = new Set(list.map((j) => j.id));
    for (const j of [...list].reverse()) { // mais antigo primeiro; cada novo vai para o topo
      let row = rows.get(j.id);
      if (!row) {
        const el = document.createElement("div");
        el.className = "job";
        el.dataset.id = j.id;
        el.innerHTML = '<div class="jt"></div><div class="js"></div><div class="bar"><i></i></div><div class="ja"></div>';
        row = { el, j };
        rows.set(j.id, row);
        $(".queue").prepend(el);
      }
      row.j = j;
      const e = row.el;
      e.querySelector(".jt").textContent = `${j.title} — ${j.label}`;
      e.querySelector(".bar i").style.width = j.pct + "%";
      e.querySelector(".js").textContent = j.status === "queued" ? "Na fila…"
        : j.status === "running"
        ? [j.pct + "%", j.total && `vídeo ${j.index}/${j.total}`, j.speed && (j.speed / 1e6).toFixed(1) + " MB/s", j.eta != null && "faltam " + clock(j.eta)].filter(Boolean).join(" · ")
        : j.status === "done" ? "✓ Concluído" + (j.count > 1 ? ` (${j.count} arquivos)` : "")
        : j.status === "cancelled" ? "Cancelado" : "Erro: " + (j.msg || "falhou");
      if (e.dataset.st !== j.status) { // botões só mudam quando o estado muda
        e.dataset.st = j.status;
        const ja = e.querySelector(".ja");
        ja.replaceChildren();
        const btn = (t, act) => { const b = document.createElement("button"); b.textContent = t; b.dataset.act = act; ja.append(b); };
        if (j.status === "running" || j.status === "queued") btn("Cancelar", "cancel");
        else { if (j.status === "done") btn("Abrir pasta", "open"); btn("✕", "dismiss"); }
      }
    }
    for (const [id, row] of rows) if (!seen.has(id)) { row.el.remove(); rows.delete(id); }
  }
  $(".queue").onclick = (e) => {
    const b = e.target.closest("button");
    const row = b && rows.get(b.closest(".job").dataset.id);
    if (!row) return;
    const act = b.dataset.act;
    if (act === "open") native({ action: "reveal", path: row.j.path });
    else send(act, { id: row.j.id }).then(poll);
  };
  const poll = () => send("jobs").then((l) => alive && renderJobs(l || [])).catch(() => {});
  poll();
  const timer = setInterval(poll, 1000);

  // --- formulário ---------------------------------------------------------
  $(".chg").onclick = async () => {
    const r = await native({ action: "choose_folder" });
    $(".out").textContent = r.out;
  };
  $(".go").onclick = () => {
    const playlist = $(".plchk").checked, opt = JSON.parse($(".opt").value), extra = $(".extra").checked;
    const label = $(".opt").selectedOptions[0].textContent.split(" · ~")[0];
    send("download", {
      payload: {
        title: playlist ? "Playlist: " + plTitle : data.title,
        label,
        request: { mode: opt.mode, value: opt.value, ext: opt.ext, expected: opt.expected, action: "download", url, playlist, subs: kind() === "video" && extra, meta: kind() === "audio" && extra },
      },
    }).then(poll);
    $(".go").textContent = "Adicionado à fila ✓";
    setTimeout(() => ($(".go").textContent = "Baixar"), 1500);
  };

  async function init() {
    if (!url) { $(".msg").textContent = "Abra um vídeo do YouTube para baixar. Downloads em andamento aparecem abaixo."; return; }
    const u = new URL(url);
    onlyPlaylist = u.pathname === "/playlist";
    $(".msg").textContent = "Carregando formatos…";
    const [cfg, fm, plist] = await Promise.all([
      native({ action: "config" }),
      onlyPlaylist ? null : native({ action: "formats", url }),
      u.searchParams.has("list") ? native({ action: "playlist_info", url }) : null,
    ]);
    data = fm;
    pl = plist && !plist.error ? plist : null;
    if (onlyPlaylist ? !pl : data.error) { $(".msg").textContent = (onlyPlaylist ? plist?.error : data.error) || "Não foi possível ler este link."; return; }

    $(".title").textContent = onlyPlaylist ? pl.title : data.title;
    $(".msg").hidden = true;
    $(".form").hidden = false;
    $(".out").textContent = cfg.out;
    if (pl) {
      plTitle = pl.title;
      $(".pl").hidden = false;
      $(".pltxt").textContent = `Baixar a playlist inteira (${pl.count} vídeos)`;
      $(".plchk").checked = onlyPlaylist;
      $(".plchk").disabled = onlyPlaylist;
      $(".plchk").onchange = fill;
    }
    fill();
    radios.forEach((r) => (r.onchange = fill));
  }
  init().catch((e) => ($(".msg").textContent = "Erro: " + e.message));

  return () => { alive = false; clearInterval(timer); };
};
