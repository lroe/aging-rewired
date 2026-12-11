#!/usr/bin/env python3
import asyncio, json, os, signal, subprocess, sys, tempfile, time, urllib.request
import websockets

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8100/?record=1"
WAIT = float(sys.argv[2]) if len(sys.argv) > 2 else 8.0
PORT = 9560 + (os.getpid() % 200)

async def main():
    profile = tempfile.mkdtemp(prefix="opencode-probe-", dir="/tmp/opencode")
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
            await cmd("Runtime.enable")
            await cmd("Page.bringToFront")
            await cmd("Page.navigate", {"url": URL})
            await asyncio.sleep(WAIT)
            expr = """JSON.stringify({
              t: window.__player && window.__player.time(),
              d: window.__player && window.__player.duration,
              scene: window.__player && window.__player.scene(), bridge: window.__player && window.__player.bridge(), rec: window.__player && window.__player.recordStarted(), rs: window.__recordState, playing: window.__player && window.__player.time()>-1,
              mode: window.__player && window.__player.mode(),
              card: document.getElementById('stage').dataset.card,
              frames: [...document.querySelectorAll('.sceneFrame')].map(f => ({
                src: f.getAttribute('src'), on: f.classList.contains('on'),
                api: !!(f.contentWindow && f.contentWindow.__scene)
              })),
              boot: document.getElementById('screenBoot').classList.contains('on'),
              mouth: (() => { try { return document.getElementById('alienObj').contentDocument.documentElement.dataset.mouth } catch(e){ return 'x' } })()
            })"""
            r = await cmd("Runtime.evaluate", {"expression": expr, "returnByValue": True})
            print(r.get("result", {}).get("result", {}).get("value"))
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
