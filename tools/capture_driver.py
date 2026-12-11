#!/usr/bin/env python3
"""Drive the record-mode player over CDP and capture the Xvfb screen.

Assumes Xvfb :99 and Chrome with --app=http://localhost:8100/?record=1&hold=1
are already running, with remote debugging on 9222.
"""
import asyncio, json, subprocess, sys, time, urllib.request
import websockets

DUR = float(sys.argv[1]) if len(sys.argv) > 1 else 45
OUT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/opencode/capture.mkv"
PORT = int(sys.argv[3]) if len(sys.argv) > 3 else 9222
DISPLAY = sys.argv[4] if len(sys.argv) > 4 else ":99"

async def main():
    tabs = json.load(urllib.request.urlopen(f"http://127.0.0.1:{PORT}/json/list"))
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
        win = await cmd("Browser.getWindowForTarget", {})
        wid = win["result"]["windowId"]
        await cmd("Browser.setWindowBounds", {
            "windowId": wid,
            "bounds": {"left": 0, "top": 0, "width": 1600, "height": 900, "windowState": "normal"}
        })
        # wait for the bridge and the host player to be ready
        for _ in range(120):
            r = await cmd("Runtime.evaluate", {
                "expression": "JSON.stringify({b:!!(window.__player&&window.__player.bridge()),r:!!(window.__player&&window.__player.ready()),w:[innerWidth,innerHeight]})",
                "returnByValue": True
            })
            v = r.get("result", {}).get("result", {}).get("value")
            try:
                j = json.loads(v)
            except Exception:
                j = {}
            if j.get("b") and j.get("r"):
                break
            await asyncio.sleep(0.2)
        await asyncio.sleep(0.7)
        # force one compositor frame so the X11 window is definitely painting
        await cmd("Page.captureScreenshot", {"format": "png"})
        await asyncio.sleep(0.4)

        ff = subprocess.Popen([
            "ffmpeg", "-y", "-v", "error",
            "-f", "x11grab", "-draw_mouse", "0", "-framerate", "30",
            "-video_size", "1600x900", "-i", DISPLAY,
            "-t", str(DUR), "-fps_mode", "cfr",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "16",
            "-pix_fmt", "yuv420p", OUT
        ])
        await asyncio.sleep(0.6)
        await cmd("Runtime.evaluate", {"expression": "window.__recordStart && window.__recordStart()"})
        print("record trigger sent", flush=True)
        # sample the clock a few times while ffmpeg runs
        for _ in range(4):
            await asyncio.sleep(2.0)
            r = await cmd("Runtime.evaluate", {
                "expression": "JSON.stringify({t:window.__player.time(),scene:window.__player.scene(),mode:window.__player.mode()})",
                "returnByValue": True
            })
            print(r.get("result", {}).get("result", {}).get("value"), flush=True)
        ff.wait()
        print("ffmpeg exit", ff.returncode, flush=True)

asyncio.run(main())
