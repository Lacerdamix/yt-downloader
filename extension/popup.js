globalThis.browser ??= chrome;
browser.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  let url;
  try {
    const h = new URL(tab.url).hostname;
    if (/(^|\.)youtube\.com$|^youtu\.be$/.test(h)) url = tab.url;
  } catch {}
  mountUI(document.getElementById("app"), url);
});
