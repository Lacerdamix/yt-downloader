const $ = (id) => document.getElementById(id);
const mb = (n) => (n ? ` · ~${n >= 1e9 ? (n / 1e9).toFixed(1) + " GB" : Math.round(n / 1e6) + " MB"}` : "");
const kind = () => document.querySelector("input[name=kind]:checked").value;

let url, data;

// Cada opção carrega o pedido ({mode, value}) que o botão envia ao background.
function fill() {
  const opt = $("opt");
  opt.replaceChildren();
  const add = (label, req) => opt.add(new Option(label, JSON.stringify(req)));
  if (kind() === "video") {
    $("lbl").textContent = "Resolução (vídeo + áudio juntos, em mp4/mkv)";
    data.video.forEach((v, i) => add(`${v.height}p${v.fps > 30 ? v.fps : ""}${i === 0 ? " (máxima)" : ""}${mb(v.size)}`, { mode: "video", value: v.height }));
  } else {
    $("lbl").textContent = "Formato do áudio";
    add("MP3 — melhor qualidade (convertido)", { mode: "mp3" });
    data.audio.forEach((a) => add(`${a.ext.toUpperCase()} ${a.abr} kbps — original, sem conversão${mb(a.size)}`, { mode: "audio", value: a.id }));
  }
}

(async () => {
  const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  url = tab.url;
  if (!/^https:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//.test(url)) {
    $("msg").textContent = "Abra um vídeo do YouTube e clique de novo.";
    return;
  }
  try { data = await browser.runtime.sendNativeMessage("ytdl_host", { action: "formats", url }); }
  catch (e) { data = { error: "Host nativo indisponível (rode install.sh). " + e.message }; }
  if (data.error) { $("msg").textContent = data.error; return; }

  $("title").textContent = data.title;
  $("msg").hidden = true;
  $("form").hidden = false;
  fill();
  document.querySelectorAll("input[name=kind]").forEach((r) => (r.onchange = fill));
  $("go").onclick = () => {
    browser.runtime.sendMessage({ action: "download", url, ...JSON.parse($("opt").value) });
    $("go").disabled = true;
    $("go").textContent = "Baixando… (veja o ícone)";
    setTimeout(() => window.close(), 1200);
  };
})();
