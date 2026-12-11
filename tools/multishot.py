#!/usr/bin/env python3
"""Capture several player timestamps in one disposable Chrome session."""
import asyncio, base64, json, os, signal, subprocess, sys, tempfile, time, urllib.request
import websockets

PORT = 9750 + (os.getpid() % 100)
OUTDIR = "/tmp/opencode/shots/contact3"
TIMES = [float(x) for x in sys.argv[1:]] or [5, 20, 100, 120, 145, 210, 225, 250, 265, 345, 400, 420, 450, 490, 535, 580, 600, 615, 645, 665]

async def main():
    os.makedirs(OUTDIR, exist_ok=True)
    profile = tempfile.mkdtemp(prefix="opencode-ms-", dir="/tmp/opencode")
    proc = subprocess.Popen([
        "/usr/bin/google-chrome", "--headless=new", "--disable-gpu", "--hide-scrollbars",
        "--no-first-run", "--no-default-browser-check", "--disable-extensions",
        f"--user-data-dir={profile}", f"--remote-debugging-port={PORT}",
        "--window-size=1600,900", "about:blank"
    ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        tabs = None
        for _ in range(120):
            try:
                tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/list"))
                if any(t.get("type") == "page" for t in tabs):
                    break
            except Exception:
                pass
            time.sleep(0.15)
        page = [t for t in tabs if t.get("type") == "page"][0]
        async with websockets.connect(page["webSocketDebuggerUrl"], max_size=80_000_000) as ws:
            n = 0
            async def cmd(method, params=None):
                nonlocal n
                n += 1
                await ws.send(json.dumps({"id": n, "method": method, "params": params or {}}))
                while True:
                    msg = json.loads(await ws.recv())
                    if msg.get("id") == n:
                        return msg
            await cmd("Page.enable")
            await cmd("Runtime.enable")
            await cmd("Emulation.setDeviceMetricsOverride", {
                "width": 1600, "height": 900, "deviceScaleFactor": 1, "mobile": False
            })
            await cmd("Page.navigate", {"url": "http://localhost:8100/?t=0&hud=0&instant=1"})
            await asyncio.sleep(5)
            for t in TIMES:
                await cmd("Runtime.evaluate", {
                    "expression": f"document.getElementById('start').classList.add('hidden'); window.__player.seek({t})"
                })
                await asyncio.sleep(2.2)
                res = await cmd("Page.captureScreenshot", {"format": "png"})
                path = os.path.join(OUTDIR, f"t{t:07.2f}.png")
                with open(path, "wb") as fh:
                    fh.write(base64.b64decode(res["result"]["data"]))
                print("saved", path, flush=True)
    finally:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except Exception:
            pass

asyncio.run(main())
