#!/usr/bin/env python3
import asyncio, base64, json, os, signal, subprocess, tempfile, time, urllib.request
import websockets

PORT = 9660 + (os.getpid() % 100)

async def main():
    profile = tempfile.mkdtemp(prefix="opencode-ft-", dir="/tmp/opencode")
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
            await cmd("Page.navigate", {"url": "http://localhost:8100/?t=100&hud=0&instant=1"})
            await asyncio.sleep(5)
            # warm the scene
            await cmd("Runtime.evaluate", {"expression": "window.__player.seek(100.0)"})
            await asyncio.sleep(1.5)
            t0 = time.time()
            for i in range(20):
                tt = 100.0 + i / 30.0
                await cmd("Runtime.evaluate", {"expression": f"window.__player.seek({tt:.3f})"})
                r = await cmd("Page.captureScreenshot", {"format": "png"})
                if i == 0:
                    open("/tmp/opencode/shots/ft0.png", "wb").write(base64.b64decode(r["result"]["data"]))
            dt = time.time() - t0
            print(f"20 frames in {dt:.2f}s => {dt/20*1000:.1f} ms/frame")
            r = await cmd("Page.captureScreenshot", {"format": "png"})
            data = base64.b64decode(r["result"]["data"])
            open("/tmp/opencode/shots/ftlast.png", "wb").write(data)
            print("png bytes", len(data))
    finally:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except Exception:
            pass

asyncio.run(main())
