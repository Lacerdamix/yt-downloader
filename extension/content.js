// Botão "Baixar" ao lado de Curtir/Compartilhar no YouTube; abre o mesmo painel do popup num diálogo.
(() => {
  const ID = "ytdl-btn";

  function openDialog() {
    const u = new URL(location.href);
    const url = `https://www.youtube.com/watch?v=${u.searchParams.get("v")}` + (u.searchParams.has("list") ? `&list=${u.searchParams.get("list")}` : "");
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#0008";
    const shadow = host.attachShadow({ mode: "closed" }); // isola o CSS do YouTube
    const dark = document.documentElement.hasAttribute("dark");
    shadow.innerHTML = `<div style="width:380px;max-width:92vw;max-height:90vh;overflow:auto;padding:16px;border-radius:14px;background:${dark ? "#212121" : "#fff"};color-scheme:${dark ? "dark" : "light"};color:CanvasText;box-shadow:0 8px 32px #0008"></div>`;
    const panel = shadow.firstChild; // shadow fechado: scripts da página não alcançam os controles
    const destroy = mountUI(panel, url);
    const close = () => { destroy(); host.remove(); document.removeEventListener("keydown", onKey, true); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    host.addEventListener("mousedown", (e) => { if (e.composedPath()[0] === host) close(); });
    document.addEventListener("keydown", onKey, true);
    document.body.append(host);
  }

  function inject() {
    if (location.pathname !== "/watch" || document.getElementById(ID)) return;
    const bar = document.querySelector("#actions #top-level-buttons-computed, ytd-watch-metadata #top-level-buttons-computed");
    if (!bar) return;
    const b = document.createElement("button");
    b.id = ID;
    b.textContent = "⬇ Baixar";
    b.style.cssText = "margin-left:8px;padding:0 16px;height:36px;border:0;border-radius:18px;background:#e62117;color:#fff;font:500 14px Roboto,Arial,sans-serif;cursor:pointer;white-space:nowrap";
    b.onclick = openDialog;
    bar.append(b);
  }

  // ponytail: o YouTube recria a barra a cada navegação (SPA); um intervalo barato é mais simples que MutationObserver
  setInterval(inject, 1000);
  inject();
})();
