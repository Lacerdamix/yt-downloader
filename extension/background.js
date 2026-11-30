// O download roda aqui (e não no popup) para continuar quando o popup fechar.
const HOST = "ytdl_host";
let clearTimer;

browser.runtime.onMessage.addListener((m) => {
  if (m.action !== "download") return;
  const port = browser.runtime.connectNative(HOST);
  const badge = (t, c) => { browser.browserAction.setBadgeText({ text: t }); c && browser.browserAction.setBadgeBackgroundColor({ color: c }); };
  const notify = (message) => browser.notifications.create({ type: "basic", title: "YT Downloader", message });
  clearTimeout(clearTimer);
  badge("…", "#555");
  port.onMessage.addListener((r) => {
    if (r.progress) badge(r.progress.replace(/\s|%/g, "") + "%", "#1a73e8"); // ponytail: badge mostra só o último download
    else if (r.done) { badge("✓", "#188038"); notify("Pronto: " + r.done.split("/").pop()); clearTimeout(clearTimer); clearTimer = setTimeout(() => badge(""), 8000); }
    else if (r.error) { badge("!", "#d93025"); notify("Erro: " + r.error); }
  });
  port.onDisconnect.addListener(() => { if (port.error) { badge("!", "#d93025"); notify("Host nativo indisponível: " + port.error.message); } });
  port.postMessage(m);
});
