#!/usr/bin/python3
# Native messaging host: recebe UMA mensagem da extensão, chama o yt-dlp, responde (1+ mensagens) e sai.
# Fechar a conexão (cancelar) = EOF no stdin = mata o yt-dlp.
import json, os, re, signal, struct, subprocess, sys, threading
from urllib.parse import urlparse

# Navegador aberto pelo Finder não herda o PATH do shell (yt-dlp/ffmpeg ficam no Homebrew).
os.environ["PATH"] += ":/opt/homebrew/bin:/usr/local/bin"
CONF = os.path.expanduser("~/Library/Application Support/YTDownloader/config.json")
HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}
YT = ["yt-dlp", "--ignore-config"]
CHILD = None  # download em andamento


def kill_child():  # mata yt-dlp e ffmpeg (grupo de processos próprio)
    if CHILD:
        try:
            os.killpg(CHILD.pid, signal.SIGTERM)
        except ProcessLookupError:
            pass


def out_dir():
    try:
        saved = json.load(open(CONF))["out"]
    except (OSError, ValueError, KeyError):
        saved = None
    return os.path.expanduser(os.environ.get("YTDL_OUT") or saved or "~/Downloads")


def send(obj):
    b = json.dumps(obj).encode()
    try:
        sys.stdout.buffer.write(struct.pack("@I", len(b)) + b)
        sys.stdout.buffer.flush()
    except BrokenPipeError:  # navegador fechou a porta (cancelou)
        kill_child()
        os._exit(0)


def recv():
    n = sys.stdin.buffer.read(4)
    if len(n) < 4:
        sys.exit(0)
    return json.loads(sys.stdin.buffer.read(struct.unpack("@I", n)[0]))


def valid_url(url):  # fronteira de confiança: só URLs do YouTube chegam ao yt-dlp
    try:
        u = urlparse(url)
        return u.scheme == "https" and u.hostname in HOSTS
    except (ValueError, AttributeError):  # URL malformada ou não-string
        return False


def formats(url):
    r = subprocess.run([*YT, "-J", "--no-playlist", "--", url], capture_output=True, text=True)
    if r.returncode:
        return {"error": r.stderr.strip()[-300:] or "yt-dlp falhou"}
    info = json.loads(r.stdout)
    if "formats" not in info:  # página de playlist/canal, sem vídeo
        return {"error": "Abra a página de um vídeo, não de uma playlist."}
    video, audio, vsize, asize = {}, {}, {}, 0
    size = lambda f: f.get("filesize") or f.get("filesize_approx") or 0
    for f in info["formats"]:
        v, a = f.get("vcodec") or "none", f.get("acodec") or "none"
        if v != "none" and f.get("height"):
            h = f["height"]
            video[h] = max(video.get(h, 0), round(f.get("fps") or 0))
            vsize[h] = max(vsize.get(h, 0), size(f))
        elif a != "none" and v == "none" and f.get("abr") and not f["format_id"].endswith("-drc"):  # -drc = versão comprimida
            audio.setdefault((f["ext"], round(f["abr"])), (f["format_id"], size(f)))
            asize = max(asize, size(f))  # ponytail: tamanho do vídeo = maior stream + maior áudio (estimativa)
    return {
        "title": info.get("title", ""),
        "video": [{"height": h, "fps": video[h], "size": vsize[h] and vsize[h] + asize} for h in sorted(video, reverse=True)],
        "audio": [{"id": i, "ext": e, "abr": b, "size": z} for (e, b), (i, z) in sorted(audio.items(), key=lambda x: -x[0][1])],
    }


def playlist_info(url):
    r = subprocess.run([*YT, "-J", "--flat-playlist", "--", url], capture_output=True, text=True)
    if r.returncode:
        return {"error": r.stderr.strip()[-300:] or "yt-dlp falhou"}
    info = json.loads(r.stdout)
    if "entries" not in info:
        return {"error": "Não é uma playlist."}
    return {"title": info.get("title", ""), "count": len(info["entries"])}


def choose_folder():  # diálogo nativo do macOS
    cur = out_dir()
    script = ('tell application "System Events"\nactivate\n'
              'POSIX path of (choose folder with prompt "Salvar downloads em:" default location (POSIX file "%s"))\n'
              'end tell') % cur.replace("\\", "\\\\").replace('"', '\\"')
    r = subprocess.run(["osascript", "-e", script], capture_output=True, text=True)
    path = r.stdout.strip().rstrip("/") if r.returncode == 0 else ""
    if not path:
        return {"out": cur, "cancelled": True}
    os.makedirs(os.path.dirname(CONF), exist_ok=True)
    json.dump({"out": path}, open(CONF, "w"))
    return {"out": path}


def reveal(path):  # só mostra no Finder (nunca abre/executa); só dentro do home ou da pasta de destino
    real = os.path.realpath(path) if isinstance(path, str) else ""
    roots = [os.path.realpath(os.path.expanduser("~")), os.path.realpath(out_dir())]
    ok = any(real == r or real.startswith(r + os.sep) for r in roots)
    if not ok or not os.path.exists(real):
        return {"error": "arquivo não encontrado"}
    subprocess.run(["open", "-R", real])
    return {"ok": True}


def num(x):
    try:
        return float(x)
    except (TypeError, ValueError):  # "NA"
        return None


def download(m):
    mode, value, ext = m.get("mode"), m.get("value"), m.get("ext")
    playlist = bool(m.get("playlist"))
    if mode == "video" and isinstance(value, int):
        sel = ["-f", f"bv*[height<={value}]+ba/b[height<={value}]"]  # container: yt-dlp escolhe mp4 ou mkv
        if m.get("subs"):
            sel += ["--write-subs", "--write-auto-subs", "--sub-langs", "pt,pt-BR,en", "--embed-subs"]
    elif mode in ("audio", "bestaudio", "mp3"):
        if mode == "audio" and re.fullmatch(r"[0-9][\w.-]*", str(value)):
            sel = ["-f", str(value)]
        elif mode == "bestaudio":
            sel = ["-f", "ba"]
        elif mode == "mp3":
            sel = ["-x", "--audio-format", "mp3", "--audio-quality", "0"]
        else:
            return send({"error": "pedido inválido"})
        if m.get("meta"):
            sel += ["--embed-metadata"]
            if mode == "mp3" or ext == "m4a":  # webm/opus não aceitam capa embutida
                sel += ["--embed-thumbnail", "--convert-thumbnails", "jpg"]
    else:
        return send({"error": "pedido inválido"})

    out = out_dir()
    name = "%(playlist_title)s/%(playlist_index)03d - %(title)s [%(id)s].%(ext)s" if playlist else "%(title)s [%(id)s].%(ext)s"
    tpl = "download:" + "|".join(f"%({k})s" for k in (
        "info.format_id", "progress.downloaded_bytes", "progress.total_bytes", "progress.total_bytes_estimate",
        "progress.speed", "progress.eta", "info.playlist_index", "info.n_entries"))
    p = subprocess.Popen(
        [*YT, "--yes-playlist" if playlist else "--no-playlist", "--ignore-errors", "--progress", "--newline",
         "--progress-template", tpl, "--print", "after_move:FILE:%(filepath)s",
         "-o", os.path.join(out, name), *sel, "--", m["url"]],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
    global CHILD
    CHILD = p
    signal.signal(signal.SIGTERM, lambda *_: (kill_child(), os._exit(0)))  # Firefox encerra o host por sinal

    def watch_cancel():  # EOF no stdin = a extensão fechou a porta
        sys.stdin.buffer.read()
        kill_child()
    threading.Thread(target=watch_cancel, daemon=True).start()

    expected = m.get("expected") if isinstance(m.get("expected"), int) else 0
    streams, path, count, err = {}, None, 0, None
    for line in p.stdout:
        line = line.strip()
        f = line.split("|")
        if len(f) == 8:
            fid, dl, tot, est, speed, eta, idx, n = f
            idx, n = int(num(idx) or 1), int(num(n) or 1)
            streams[(idx, fid)] = num(dl) or 0
            stream_total = num(tot) or num(est) or 0
            if playlist:  # ponytail: a barra volta um pouco quando troca de stream (vídeo -> áudio) dentro do item
                frac = ((idx - 1) + (streams[(idx, fid)] / stream_total if stream_total else 0)) / n
            elif expected:
                frac = sum(streams.values()) / expected
            else:
                frac = streams[(idx, fid)] / stream_total if stream_total else 0
            send({"progress": min(99, int(frac * 100)), "speed": num(speed), "eta": num(eta),
                  "index": idx if playlist else None, "total": n if playlist else None})
        elif line.startswith("FILE:"):
            path, count = line[5:], count + 1
        elif "ERROR" in line:
            err = line
    p.wait()
    ok = path and (p.returncode == 0 or playlist)  # playlist: vídeos indisponíveis não invalidam o resto
    send({"done": path, "count": count, "dir": out} if ok else {"error": err or "cancelado ou falhou"})
    os._exit(0)  # a thread do watch_cancel segue presa no stdin; sair direto evita crash no shutdown do Python


def main():
    m = recv()
    a = m.get("action")
    if a == "config":
        return send({"out": out_dir()})
    if a == "choose_folder":
        return send(choose_folder())
    if a == "reveal":
        return send(reveal(m.get("path")))
    if not valid_url(m.get("url")):
        return send({"error": "URL não é do YouTube"})
    if a == "formats":
        send(formats(m["url"]))
    elif a == "playlist_info":
        send(playlist_info(m["url"]))
    elif a == "download":
        download(m)
    else:
        send({"error": "ação desconhecida"})


if __name__ == "__main__":
    main()
