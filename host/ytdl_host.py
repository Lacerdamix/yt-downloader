#!/usr/bin/python3
# Native messaging host: recebe UMA mensagem da extensão, chama o yt-dlp, responde e sai.
import json, os, re, struct, subprocess, sys
from urllib.parse import urlparse

# Firefox aberto pelo Finder não herda o PATH do shell (yt-dlp/ffmpeg ficam no Homebrew).
os.environ["PATH"] += ":/opt/homebrew/bin:/usr/local/bin"
OUT = os.environ.get("YTDL_OUT") or os.path.expanduser("~/Downloads")
HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}


def send(obj):
    b = json.dumps(obj).encode()
    sys.stdout.buffer.write(struct.pack("@I", len(b)) + b)
    sys.stdout.buffer.flush()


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
    r = subprocess.run(["yt-dlp", "--ignore-config", "-J", "--no-playlist", "--", url], capture_output=True, text=True)
    if r.returncode:
        return {"error": r.stderr.strip()[-300:] or "yt-dlp falhou"}
    info = json.loads(r.stdout)
    if "formats" not in info:  # playlist/canal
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


def download(url, mode, value):
    if mode == "video" and isinstance(value, int):
        sel = ["-f", f"bv*[height={value}]+ba/b[height<={value}]"]  # container: yt-dlp escolhe mp4 ou mkv
    elif mode == "audio" and re.fullmatch(r"[0-9][\w.-]*", str(value)):
        sel = ["-f", str(value)]
    elif mode == "mp3":
        sel = ["-x", "--audio-format", "mp3", "--audio-quality", "0"]
    else:
        return send({"error": "pedido inválido"})
    p = subprocess.Popen(
        ["yt-dlp", "--ignore-config", "--no-playlist", "--progress", "--newline",
         "--progress-template", "download:%(progress._percent_str)s",
         "--print", "after_move:FILE:%(filepath)s",
         "-o", os.path.join(OUT, "%(title)s [%(id)s].%(ext)s"), *sel, "--", url],
        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    path = err = None
    for line in p.stdout:
        line = line.strip()
        if re.fullmatch(r"[\d.]+%", line):  # o "download:" do template é consumido pelo yt-dlp, a linha vem só com o %
            send({"progress": line})  # ponytail: % reinicia a cada stream (vídeo, depois áudio)
        elif line.startswith("FILE:"):
            path = line[5:]
        elif "ERROR" in line:
            err = line
    p.wait()
    send({"done": path} if p.returncode == 0 and path else {"error": err or "yt-dlp falhou"})


def main():
    m = recv()
    if not valid_url(m.get("url")):
        return send({"error": "URL não é do YouTube"})
    if m.get("action") == "formats":
        send(formats(m["url"]))
    elif m.get("action") == "download":
        download(m["url"], m.get("mode"), m.get("value"))
    else:
        send({"error": "ação desconhecida"})


if __name__ == "__main__":
    main()
