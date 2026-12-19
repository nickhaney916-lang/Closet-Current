"""Review-only local TLS adapter. It does not create tokens or implement Auth."""
import http.client
import json
import re
import socket
import ssl
from http.server import BaseHTTPRequestHandler, HTTPServer

UUID = r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}"
DOC_MAX = 32 * 1024 * 1024
JPEG_MAX = 8 * 1024 * 1024
SMALL = 64 * 1024

def route(method, path):
    if method == "POST" and path in (
        "/auth/v1/token?grant_type=password", "/auth/v1/token?grant_type=refresh_token",
    ):
        return SMALL, SMALL, "application/json", False
    if method == "GET" and path == "/auth/v1/user":
        return 0, SMALL, None, True
    if method == "GET" and re.fullmatch(r"/rest/v1/closet_backups\?select=revision(?:,document)?&owner_id=eq\." + UUID, path):
        return 0, DOC_MAX if ",document" in path else SMALL, None, True
    if method == "POST" and path == "/rest/v1/rpc/save_closet_backup":
        return DOC_MAX, SMALL, "application/json", True
    if method in ("GET", "POST") and re.fullmatch(r"/storage/v1/object/closet-private/" + UUID + r"/[a-f0-9]{64}\.jpg", path):
        return (JPEG_MAX, SMALL, "image/jpeg", True) if method == "POST" else (0, JPEG_MAX, None, True)
    return None

class UnixHTTP(http.client.HTTPConnection):
    def __init__(self, path):
        super().__init__("127.0.0.1", 54321, timeout=8)
        self.path = path
    def connect(self):
        s = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        try:
            s.settimeout(8)
            s.connect(self.path)
            self.sock = s
        except OSError:
            s.close()
            raise

def handler(host, origin, app_key, fixture_key, connect):
    class Handler(BaseHTTPRequestHandler):
        server_version = "ClosetFixture"
        sys_version = ""
        def log_message(self, *args):
            pass
        def setup(self):
            self.request.settimeout(8)
            super().setup()
        def single(self, name):
            values = self.headers.get_all(name, [])
            if len(values) > 1:
                raise ValueError
            return values[0] if values else None
        def emit(self, code, body=b"", content_type=None, cors=False, preflight=False):
            self.send_response(code)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Connection", "close")
            if cors:
                self.send_header("Access-Control-Allow-Origin", origin)
                self.send_header("Vary", "Origin")
            if preflight:
                self.send_header("Access-Control-Allow-Methods", self.single("Access-Control-Request-Method"))
                self.send_header("Access-Control-Allow-Headers", "apikey,authorization,content-type")
            if content_type:
                self.send_header("Content-Type", content_type)
            self.end_headers()
            self.wfile.write(body)
        def run_scoped(self):
            self.close_connection = True
            try:
                cors = self.single("Origin") == origin
                if not (cors and self.single("Host") == host) or self.headers.get_all("Transfer-Encoding"):
                    raise ValueError
                if self.command == "OPTIONS":
                    method = self.single("Access-Control-Request-Method")
                    names = (self.single("Access-Control-Request-Headers") or "").lower().split(",")
                    if not route(method, self.path) or not set(x.strip() for x in names) <= {"apikey", "authorization", "content-type", ""}:
                        raise ValueError
                    return self.emit(204, cors=True, preflight=True)
                spec = route(self.command, self.path)
                if not spec or self.single("apikey") != app_key:
                    raise ValueError
                request_max, reply_max, mime, auth = spec
                token = self.single("Authorization")
                if auth != bool(token) or (token and not re.fullmatch(r"Bearer [A-Za-z0-9_.-]{16,8192}", token)):
                    raise ValueError
                length = self.single("Content-Length")
                if length is not None and not re.fullmatch(r"[0-9]{1,8}", length):
                    raise ValueError
                n = int(length or 0)
                if n > request_max or (mime and (not n or self.single("Content-Type") != mime)):
                    raise ValueError
                body = self.rfile.read(n)
                if len(body) != n:
                    raise ValueError
                if self.path == "/auth/v1/token?grant_type=password":
                    account = json.loads(body)
                    if not isinstance(account, dict) or set(account) != {"email", "password"} or not isinstance(account["email"], str) or not re.fullmatch(r"closet-[a-f0-9]{24}@example\.test", account["email"]):
                        raise ValueError
                headers = {"apikey": fixture_key, "Accept-Encoding": "identity", "Connection": "close"}
                if token:
                    headers["Authorization"] = token
                if mime:
                    headers["Content-Type"] = mime
            except (ValueError, OSError):
                return self.emit(403)
            connection = None
            try:
                connection = connect()
                connection.request(self.command, self.path, body=body if n else None, headers=headers)
                with connection.getresponse() as result:
                    if not (200 <= result.status < 300 or 400 <= result.status < 500) or result.getheader("Location"):
                        raise ValueError
                    content = result.read(reply_max + 1)
                    ctype = result.getheader("Content-Type", "").split(";")[0]
                    if len(content) > reply_max or (content and ctype not in {"application/json", "image/jpeg"}):
                        raise ValueError
                    if ctype == "image/jpeg" and not (self.command == "GET" and self.path.startswith("/storage/v1/") and result.status == 200):
                        raise ValueError
                    status = result.status
            except (ValueError, OSError, http.client.HTTPException):
                return self.emit(502, cors=True)
            finally:
                if connection is not None:
                    connection.close()
            return self.emit(status, content, ctype or None, cors=True)
        do_GET = do_POST = do_OPTIONS = run_scoped
    return Handler

def tls_server(port, handler_type, certificate, key):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(certificate, key)
    server = HTTPServer(("127.0.0.1", port), handler_type)
    # Wrap individual connections, not the listening socket, so every handshake has a timeout.
    get_request = server.get_request
    def accept():
        connection, peer = get_request()
        try:
            connection.settimeout(8)
            return context.wrap_socket(connection, server_side=True), peer
        except OSError:
            connection.close()
            raise
    server.get_request = accept
    return server
