#!/usr/bin/python3
# Teste do host: python3 host/test_host.py   (precisa de internet; baixa clipes de 19s para uma pasta temporária)
import json, os, struct, subprocess, sys, tempfile, time

HOST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ytdl_host.py")
URL = "https://www.youtube.com/watch?v=jNQXAC9IVRw"  # "Me at the zoo", 19s


def start(msg, out):
    p = subprocess.Popen([sys.executable, HOST], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                         env={**os.environ, "YTDL_OUT": out})
    b = json.dumps(msg).encode()
    p.stdin.write(struct.pack("@I", len(b)) + b)
    p.stdin.flush()
    return p


def read_one(p):
    n = p.stdout.read(4)
    return json.loads(p.stdout.read(struct.unpack("@I", n)[0])) if len(n) == 4 else None


def call(msg, out):  # devolve todas as respostas até o host sair
    p = start(msg, out)  # stdin fica aberto (como a porta da extensão); fechar = cancelar
    replies = []
    while (r := read_one(p)) is not None:
        replies.append(r)
        if "done" in r or "error" in r:
            break
    p.stdin.close()
    p.wait()
    return replies


with tempfile.TemporaryDirectory() as out:
    # validação (fronteira de confiança)
    for bad in ({"action": "formats", "url": "https://evil.com/x"}, {"action": "formats", "url": "file:///etc/passwd"},
                {"action": "download", "url": URL, "mode": "audio", "value": "--exec"},
                {"action": "download", "url": URL, "mode": "audio", "value": "all"},
                {"action": "reveal", "path": "/etc/passwd"}):
        assert "error" in call(bad, out)[0], bad
    assert call({"action": "config"}, out)[0]["out"] == out
    assert "error" in call({"action": "playlist_info", "url": URL}, out)[0]  # vídeo avulso não é playlist

    f = call({"action": "formats", "url": URL}, out)[0]
    assert f["video"] and f["audio"], f
    print("vídeo:", [(v["height"], v["fps"], v["size"]) for v in f["video"]])
    print("áudio:", f["audio"])

    # áudio original (m4a) com capa e metadados
    a = next(x for x in f["audio"] if x["ext"] == "m4a")
    r = call({"action": "download", "url": URL, "mode": "audio", "value": a["id"], "ext": "m4a", "meta": True}, out)
    assert "done" in r[-1] and os.path.exists(r[-1]["done"]), r
    print("baixado:", os.path.basename(r[-1]["done"]))

    # MP3 convertido
    r = call({"action": "download", "url": URL, "mode": "mp3", "meta": True}, out)
    assert r[-1]["done"].endswith(".mp3") and os.path.exists(r[-1]["done"]), r
    print("baixado:", os.path.basename(r[-1]["done"]))

    # vídeo com legendas e barra de progresso (0..99, monotônica)
    v = f["video"][-1]
    r = call({"action": "download", "url": URL, "mode": "video", "value": v["height"], "subs": True,
              "expected": v["size"]}, out)
    pcts = [x["progress"] for x in r if "progress" in x]
    assert pcts and max(pcts) <= 99 and pcts == sorted(pcts), pcts
    assert "done" in r[-1] and os.path.exists(r[-1]["done"]), r
    print("baixado:", os.path.basename(r[-1]["done"]), "| progresso:", pcts[0], "->", pcts[-1])

    # reveal só aceita caminhos dentro do home (aqui devolve ok sem abrir o Finder se for inválido)
    assert "error" in call({"action": "reveal", "path": "/tmp/nao-existe-xyz"}, out)[0]

    # cancelar: fechar o stdin mata o host e o yt-dlp
    with tempfile.TemporaryDirectory() as out2:
        p = start({"action": "download", "url": URL, "mode": "video", "value": f["video"][0]["height"]}, out2)
        assert "progress" in read_one(p)
        p.stdin.close()
        t = time.time()
        while p.poll() is None and time.time() - t < 15:
            time.sleep(0.2)
        assert p.poll() is not None, "host não encerrou após cancelar"
        time.sleep(1)
        assert subprocess.run(["pgrep", "-f", out2], capture_output=True).returncode != 0, "yt-dlp ainda rodando"
        print("cancelamento ok")

    # SIGTERM (Firefox encerra o host assim) também mata o yt-dlp
    with tempfile.TemporaryDirectory() as out3:
        p = start({"action": "download", "url": URL, "mode": "video", "value": f["video"][0]["height"]}, out3)
        assert "progress" in read_one(p)
        p.terminate()
        p.wait(timeout=15)
        time.sleep(1)
        assert subprocess.run(["pgrep", "-f", out3], capture_output=True).returncode != 0, "yt-dlp sobrou após SIGTERM"
        print("sigterm ok")
print("OK")
