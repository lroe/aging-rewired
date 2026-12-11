#!/usr/bin/env python3
"""Tiny Chrome DevTools screenshot helper for reviewing the player.
Launches a disposable headless Chrome with a unique profile so it never
touches the user's browser session."""
import asyncio, base64, json, os, signal, subprocess, sys, tempfile, time, urllib.request
import websockets

CHROME = "/usr/bin/google-chrome"
PORT = 9350 + (os.getpid() % 200)
URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8100/?hud=0&instant=1"
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/opencode/shots/cdp.png"
SEEK = float(sys.argv[3]) if len(sys.argv) > 3 else None
WAIT = float(sys.argv[4]) if len(sys.argv) > 4 else 2.0

async def main():
    profile = tempfile.mkdtemp(prefix="opencode-chrome-", dir="/tmp/opencode")
    proc = subprocess.Popen([
        CHROME, "--headless=new", "--disable-gpu", "--hide-scrollbars",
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
        async with websockets.connect(page["webSocketDebuggerUrl"], max_size=60_000_000) as ws:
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
            await cmd("Page.bringToFront")
            await cmd("Emulation.setFocusEmulationEnabled", {"enabled": True})
            await cmd("Page.navigate", {"url": URL})
            await asyncio.sleep(WAIT)
            if SEEK is not None:
                await cmd("Runtime.evaluate", {
                    "expression": f"document.getElementById('start').classList.add('hidden'); window.__player && window.__player.seek({SEEK});",
                    "awaitPromise": False
                })
                await asyncio.sleep(3.0)
            res = await cmd("Page.captureScreenshot", {"format": "png"})
            with open(OUT, "wb") as fh:
                fh.write(base64.b64decode(res["result"]["data"]))
            print("saved", OUT)
    finally:
        try:
            os.killpg(os.getpgid(proc.pid), signal.SIGTERM)
        except Exception:
            pass
        try:
            proc.wait(timeout=5)
        except Exception:
            pass

asyncio.run(main())
