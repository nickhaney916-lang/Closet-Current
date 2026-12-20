"""Only a disposable /check reply. No browser or signed backend."""
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread
import subprocess
import sys

from unix_fixture_listener import fixture_unix_listener

class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass
    def do_GET(self):
        if self.path != "/check" or self.headers.get("Host") != "qualification.example.test":
            self.send_error(404)
            return
        raw = b"disposable fixture"
        self.send_response(200)
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

def main():
    with TemporaryDirectory(prefix="cc-wk-listener-") as d:
        root=Path(d)
        export=root/"socket"
        export.mkdir(mode=0o700)
        key, cert=root/"key.pem",root/"cert.pem"
        subprocess.run(["openssl","req","-x509","-newkey","ec","-pkeyopt","ec_paramgen_curve:prime256v1",
                        "-nodes","-keyout",str(key),"-out",str(cert),"-days","1",
                        "-subj","/CN=qualification.example.test","-addext","subjectAltName=DNS:qualification.example.test"],
                       check=True,capture_output=True,timeout=10)
        key.chmod(0o600)
        with fixture_unix_listener(export,Fixture,cert,key) as (server,path):
            worker=Thread(target=server.serve_forever,daemon=True)
            worker.start()
            try:
                p=subprocess.run(["curl","--silent","--show-error","--fail","--max-time","8",
                                  "--noproxy","*","--unix-socket",str(path),"--cacert",str(cert),
                                  "https://qualification.example.test/check"],check=True,capture_output=True,timeout=12)
                if p.stdout!=b"disposable fixture":
                    raise ValueError("wrong local fixture response")
            finally:
                server.shutdown()
                worker.join(5)
                if worker.is_alive():
                    raise RuntimeError("listener did not stop")
        assert not path.exists()
        print("LOCAL_FIXTURE_TLS_AND_CLEANUP_OK; no browser or signed service")

if __name__=="__main__":
    try:
        main()
    except PermissionError as e:
        print("LOCAL_FIXTURE_BLOCKED_SOCKET_PERMISSION",e.errno)
        sys.exit(78)
