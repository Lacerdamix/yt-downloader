# YT Downloader

Extensão para **Firefox e Chrome** (também Brave/Edge/Chromium) que baixa vídeo, áudio, playlists e legendas do YouTube usando o `yt-dlp` e o `ffmpeg` instalados no Mac. Uma extensão não consegue baixar sozinha (o YouTube cifra os links), então ela conversa com um pequeno programa local, o *host nativo* (`host/ytdl_host.py`).

## Recursos
- Botão **⬇ Baixar** na própria página do vídeo, ao lado de Curtir/Compartilhar, e também o ícone na barra do navegador.
- Escolha de **vídeo** (todas as resoluções, com tamanho estimado) ou **só áudio** (MP3 convertido ou M4A/WEBM originais).
- **Fila** com barra de progresso, velocidade, tempo restante, cancelar e "Abrir pasta" (2 downloads ao mesmo tempo, o resto espera).
- **Playlist inteira** (vai para uma subpasta com os vídeos numerados), **legendas embutidas** (pt/en) e **capa + metadados** nos áudios.
- **Pasta de destino** à escolha (padrão: `~/Downloads`).

## Instalar
Pré-requisitos: `brew install yt-dlp ffmpeg`.

```bash
./install.sh
```

Isso copia o host para `~/Library/Application Support/YTDownloader/`, registra-o nos navegadores instalados e monta `dist/firefox` e `dist/chrome`.

- **Firefox**: `about:debugging` → Este Firefox → Carregar extensão temporária → `dist/firefox/manifest.json` (temporária: some ao fechar o Firefox; para fixar use Developer Edition/Nightly com `xpinstall.signatures.required=false` e instale `dist/ytdl.xpi`).
- **Chrome/Brave/Edge**: `chrome://extensions` → Modo desenvolvedor → Carregar sem compactação → `dist/chrome`.

O ID da extensão no Chrome é fixo (`elkcommngmlmijhpaholibfapnmfkede`, vem da `key` do `manifest.chrome.json`); o `install.sh` já o autoriza. Se mover a pasta do projeto, rode `./install.sh` de novo.

## Estrutura
| Caminho | O quê |
|---|---|
| `host/ytdl_host.py` | host nativo: formatos, playlist, download com progresso, pasta, abrir no Finder |
| `host/test_host.py` | testes do host (precisam de internet; baixam um clipe de 19 s) |
| `extension/` | código compartilhado (`ui.js`, `background.js`, `content.js`, `popup.*`) + `manifest.firefox.json` (MV2) e `manifest.chrome.json` (MV3) |
| `build.sh` | monta `dist/firefox`, `dist/chrome` e `dist/ytdl.xpi` |

## Segurança
O host só aceita URLs `https` do YouTube, valida os parâmetros, nunca usa shell, e o manifesto nativo restringe quem pode chamá-lo (`allowed_extensions` / `allowed_origins`). "Abrir pasta" só funciona dentro da sua pasta pessoal.

## Observações
- Mantenha o yt-dlp atualizado (`pip install -U yt-dlp` ou `brew upgrade yt-dlp`): o YouTube muda com frequência.
- Baixar vídeos pode violar os Termos de Serviço do YouTube; use para conteúdo seu, livre ou com permissão.
- Só macOS (caminhos, `osascript`, `open`).
- Testes: `python3 host/test_host.py`.
