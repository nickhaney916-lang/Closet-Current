"""Review-only binding for the existing Closet Current disposable TLS handler."""
from contextlib import contextmanager
from http.server import HTTPServer
from pathlib import Path
from socketserver import TCPServer
import os
import socket
import ssl
import stat

ENDPOINT_NAME = "qualification.sock"
HOST = "qualification.example.test"

def _private_directory(value):
    p = Path(value)
    resolved = p.resolve(strict=True)
    st = p.lstat()
    if (not p.is_absolute() or resolved != p or not stat.S_ISDIR(st.st_mode)
            or stat.S_IMODE(st.st_mode) != 0o700 or st.st_uid != os.geteuid()):
        raise ValueError("private socket directory required")
    return p

def _input(value, export, secret=False):
    p = Path(value)
    resolved = p.resolve(strict=True)
    st = p.lstat()
    if (not p.is_absolute() or resolved != p or not stat.S_ISREG(st.st_mode)
            or p.is_relative_to(export) or st.st_uid != os.geteuid()
            or (secret and (stat.S_IMODE(st.st_mode) & 0o077))):
        raise ValueError("unsafe TLS input")
    return p

class _UnixHTTPS(HTTPServer):
    address_family = socket.AF_UNIX
    allow_reuse_address = False
    request_queue_size = 4

    def server_bind(self):
        TCPServer.server_bind(self)
        self.server_name, self.server_port = HOST, 0

    def get_request(self):
        raw, _ = super().get_request()
        try:
            raw.settimeout(8)
            return self.tls.wrap_socket(raw, server_side=True), ("127.0.0.1", 0)
        except OSError:
            raw.close()
            raise

@contextmanager
def fixture_unix_listener(export_directory, handler_type, certificate, key):
    """Caller supplies the existing endpoint-restricted disposable fixture handler."""
    w = _private_directory(export_directory)
    cert, key = _input(certificate, w), _input(key, w, secret=True)
    path = w / ENDPOINT_NAME
    if os.path.lexists(path):
        raise FileExistsError("refusing to replace existing socket")
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(cert, key)
    server = _UnixHTTPS(str(path), handler_type, bind_and_activate=False)
    identity = None
    try:
        server.tls = context
        server.server_bind()
        verified = path.lstat()
        if not stat.S_ISSOCK(verified.st_mode) or verified.st_uid != os.geteuid():
            raise ValueError("bound path is not the private socket")
        identity = verified.st_dev, verified.st_ino
        path.chmod(0o600)
        server.server_activate()
        yield server, path
    finally:
        server.server_close()
        if identity is not None:
            try:
                old = path.lstat()
            except FileNotFoundError:
                pass
            else:
                if (old.st_dev, old.st_ino) != identity or not stat.S_ISSOCK(old.st_mode):
                    raise RuntimeError("socket identity changed; no replacement removed")
                path.unlink()
