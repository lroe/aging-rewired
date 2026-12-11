#!/usr/bin/env python3
import asyncio, base64, json, os, signal, subprocess, tempfile, time, urllib.request
import websockets

PORT = 9700 + (os.getpid() % 80)

async def main():
    profile = tempfile.mkdtemp(prefix="opencode-sc-", dir="/tmp/opencode")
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
            await cmd("Page.navigate", {"url": "http://localhost:8100/?record=1&hold=1"})
            await asyncio.sleep(4)
            await cmd("Runtime.evaluate", {"expression": "window.__player && window.__player.seek(0)"})
            await asyncio.sleep(1)
            await cmd("Page.startScreencast", {
                "format": "png", "maxWidth": 1600, "maxHeight": 900, "everyNthFrame": 1
            })
            frames = []
            stop = time.time() + 22
            trigger_at = time.time() + 1.0
            triggered = False
            while time.time() < stop:
                if not triggered and time.time() >= trigger_at:
                    await cmd("Runtime.evaluate", {"expression": "window.__recordStart && window.__recordStart()"})
                    triggered = True
                    print("triggered", flush=True)
                try:
                    raw = await asyncio.wait_for(ws.recv(), timeout=0.2)
                except asyncio.TimeoutError:
                    continue
                msg = json.loads(raw)
                if msg.get("method") == "Page.screencastFrame":
                    p = msg["params"]
                    frames.append((p["metadata"]["timestamp"], p["data"], p["sessionId"]))
                    await cmd("Page.screencastFrameAck", {"sessionId": p["sessionId"]})
            print("frames", len(frames), flush=True)
            if frames:
                ts = [f[0] for f in frames]
                print("span", ts[0], ts[-1], "rate", len(frames) / max(0.1, ts[-1] - ts[0]), flush=True)
                for idx in [0, len(frames)//4, len(frames)//2, 3*len(frames)//4, len(frames)-1]:
                    t, data, _ = frames[idx]
                    open(f"/tmp/opencode/shots/sc-{idx}.png", "wb").write(base64.b64decode(data))
                # find the brightest frame (the flash)
                import io
                from PIL import Image
                best = None
                for i, (t, data, _) in enumerate(frames):
                    im = Image.open(io.BytesIO(base64.b64decode(data))).convert("L").resize((80, 45))
                    m = sum(im.getdata()) / (80 * 45)
                    if best is None or m > best[0]:
                        best = (m, i, t)
                print("brightest", best, flush=True)
            await cmd("Page.stopScreencast")
    finally:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except Exception:
            pass

asyncio.run(main())
