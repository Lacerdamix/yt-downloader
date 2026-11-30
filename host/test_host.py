#!/usr/bin/python3
# Teste do host: python3 host/test_host.py   (precisa de internet; baixa 1 áudio de 19s para uma pasta temporária)
import json, os, struct, subprocess, sys, tempfile

HOST = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ytdl_host.py")
URL = "https://www.youtube.com/watch?v=jNQXAC9IVRw"  # "Me at the zoo", 19s


def call(msg, out):
    b = json.dumps(msg).encode()
    r = subprocess.run([sys.executable, HOST], input=struct.pack("@I", len(b)) + b,
                       capture_output=True, env={**os.environ, "YTDL_OUT": out})
    data, replies = r.stdout, []
    while data:
        n = struct.unpack("@I", data[:4])[0]
        replies.append(json.loads(data[4:4 + n]))
        data = data[4 + n:]
    return replies


with tempfile.TemporaryDirectory() as out:
    assert "error" in call({"action": "formats", "url": "https://evil.com/x"}, out)[0]
    assert "error" in call({"action": "formats", "url": "file:///etc/passwd"}, out)[0]
    assert "error" in call({"action": "download", "url": URL, "mode": "audio", "value": "--exec"}, out)[0]

    f = call({"action": "formats", "url": URL}, out)[0]
    assert f["video"] and f["audio"], f
    print("vídeo:", [(v["height"], v["fps"]) for v in f["video"]])
    print("áudio:", f["audio"])

    last = call({"action": "download", "url": URL, "mode": "audio", "value": f["audio"][0]["id"]}, out)[-1]
    assert "done" in last and os.path.exists(last["done"]), last
    print("baixado:", os.path.basename(last["done"]))

    r = call({"action": "download", "url": URL, "mode": "video", "value": f["video"][-1]["height"]}, out)
    assert any("progress" in x for x in r) and "done" in r[-1] and os.path.exists(r[-1]["done"]), r
    print("baixado:", os.path.basename(r[-1]["done"]))
print("OK")
