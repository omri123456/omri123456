"""Local server for testing the browser build.  python serve.py <dir> [port]"""
import functools, http.server, sys
H = http.server.SimpleHTTPRequestHandler; H.extensions_map |= {".js": "text/javascript", ".wasm": "application/wasm", ".webp": "image/webp"}; H.log_message = lambda *a: None
# the same kind of policy a published page runs under
CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com data:; img-src 'self' data: blob:"
end = H.end_headers
def end_headers(self): self.send_header("Content-Security-Policy", CSP); end(self)
H.end_headers = end_headers
http.server.ThreadingHTTPServer(("127.0.0.1", int(sys.argv[2]) if len(sys.argv) > 2 else 8123), functools.partial(H, directory=sys.argv[1])).serve_forever()
