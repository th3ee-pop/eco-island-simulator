#!/usr/bin/env python3
"""Serve the built classroom app on loopback; no external Python packages."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading
import webbrowser
import sys

ROOT = Path(__file__).resolve().parent.parent / 'dist'

class Handler(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.wasm': 'application/wasm'}
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()
    def list_directory(self, path):
        self.send_error(404)
        return None

if __name__ == '__main__':
    if not (ROOT / 'index.html').is_file():
        raise SystemExit('缺少课堂版文件。开发者请先运行 npm install 和 npm run build。')
    server = None
    for port in range(8780, 8801):
        try:
            server = ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=str(ROOT)))
            break
        except OSError:
            continue
    if server is None:
        raise SystemExit('本地端口均被占用，请关闭之前的课堂版窗口后重试。')
    url = f'http://127.0.0.1:{server.server_port}/'
    print(f'生态岛行动已启动：{url}\n请保留这个窗口。按 Ctrl+C 结束。', flush=True)
    if '--no-browser' not in sys.argv:
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
