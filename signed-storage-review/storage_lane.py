"""One disposable signed backup transport qualification. No Chromium here."""
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import signal
import socket
import ssl
import subprocess
import sys
import tempfile
import threading
import time

from adapter import UnixHTTP, handler, tls_server
from catalog import compose
from fixture_witness import verify
from namespace_guard import require_isolated

HERE = Path(__file__).resolve().parent
HOST = "qualification.example.test"
ORIGIN = "http://127.0.0.1:3000"
CLIENT_KEY = "closet-qualification-client"
PHOTO_SHA = "34795875f8c18fdc0540f115093f8a17d43eb40f91aeac5731fbd39f60882959"
BLOCK = 32 * 1024 * 1024
SAFE_ENV = {"PATH":"/usr/bin:/bin","LC_ALL":"C","PYTHONDONTWRITEBYTECODE":"1"}

def run(args, **kwargs):
    return subprocess.run(args, env=SAFE_ENV, capture_output=True, check=True, **kwargs).stdout

def local_dial(address, timeout, source):
    if address[0] != HOST or not (0 < address[1] < 65536) or source is not None:
        raise ValueError("non-fixture HTTPS address")
    return socket.create_connection(("127.0.0.1", address[1]), timeout)

def child(directory, host_net):
    require_isolated(host_net)
    w = Path(directory)
    work = json.loads((w/"inputs.json").read_text())
    fixture_photo = (HERE/"fixture.jpg").read_bytes()
    if hashlib.sha256(fixture_photo).hexdigest() != PHOTO_SHA:
        raise ValueError("fixture image mismatch")
    ctx = ssl.create_default_context(cafile=str(w/"cert.pem"))
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    adapter = handler(HOST, ORIGIN, CLIENT_KEY, work["anon"], lambda: UnixHTTP(str(w/"gateway.sock")))
    with tls_server(0, adapter, w/"cert.pem", w/"key.pem") as server:
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        def request(method, path, body, mime, bearer=None):
            headers = {"Host":HOST,"Origin":ORIGIN,"apikey":CLIENT_KEY}
            if bearer is not None:
                headers["Authorization"] = "Bearer " + bearer
            if mime is not None:
                headers["Content-Type"] = mime
            conn = http.client.HTTPSConnection(HOST, server.server_port, context=ctx, timeout=8)
            conn._create_connection = local_dial
            try:
                conn.request(method,path,body,headers)
                with conn.getresponse() as reply:
                    if reply.getheader("Access-Control-Allow-Origin") != ORIGIN:
                        raise ValueError("fixture CORS")
                    data = reply.read(BLOCK+1)
                    if len(data)>BLOCK:
                        raise ValueError("fixture reply limit")
                    return reply.status,data
            finally:
                conn.close()
        try:
            credentials = json.dumps(work["body"]).encode()
            status, payload = request("POST","/auth/v1/token?grant_type=password",credentials,"application/json")
            if status != 200:
                raise ValueError("fixture sign-in failed")
            session = json.loads(payload)
            if session["user"]["id"] != work["owner"]:
                raise ValueError("fixture account mismatch")
            bearer = session["access_token"]
            def signed(method, path, body, mime):
                return request(method, path, body, mime, bearer)
            if verify(signed,work["owner"],fixture_photo) != {"signedIdentityMatches":True,"privateJPEGBytesMatch":True,"durableBackupRevision":1}:
                raise ValueError("fixture evidence incomplete")
            require_isolated(host_net)
        finally:
            server.shutdown()
            thread.join(10)
            if thread.is_alive():
                raise RuntimeError("fixture adapter cleanup incomplete")
    print("NAMESPACE_SIGNED_STORAGE_OK identity=match exact_jpeg=true backup_revision=1")

def supervise(*, owner, body, anon, db_id, sql_directory):
    if not re.fullmatch(r"[0-9a-f]{64}", db_id):
        raise ValueError("database container full ID required")
    catalog = compose(sql_directory)
    run(["/usr/bin/docker","--host","unix:///var/run/docker.sock","exec","-i",db_id,
         "psql","-X","-w","-h","/var/run/postgresql","-U","postgres","-d","postgres",
         "-v","ON_ERROR_STOP=1","-q"], input=catalog, timeout=35)
    print("DISPOSABLE_BACKUP_CATALOG_OK pinned_inputs=2")
    host_net = os.readlink("/proc/self/ns/net")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="cc-net-",dir="/tmp") as tmp:
        w = Path(tmp)
        (w/"inputs.json").write_text(json.dumps({"owner":owner,"body":body,"anon":anon}))
        run(["/usr/bin/openssl","req","-x509","-newkey","ec","-pkeyopt","ec_paramgen_curve:prime256v1",
             "-nodes","-keyout",str(w/"key.pem"),"-out",str(w/"cert.pem"),"-days","1",
             "-subj","/CN="+HOST,"-addext","subjectAltName=DNS:"+HOST],timeout=8)
        relay = subprocess.Popen(["/usr/bin/python3","-B",str(HERE/"relay.py"),tmp],
                                 env=SAFE_ENV,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                if relay.poll() is not None:
                    raise ValueError("private relay failed")
                if (w/"gateway.sock").is_socket():
                    break
                time.sleep(.05)
            else:
                raise ValueError("private relay socket did not start")
            uid,gid = str(os.getuid()),str(os.getgid())
            result = run(["/usr/bin/sudo","-n","/usr/bin/unshare","--net","/bin/bash","-ec",'''
                /usr/sbin/ip link set lo up
                exec /usr/bin/setpriv --reuid="$1" --regid="$2" --clear-groups --no-new-privs \
                     /usr/bin/env -i PATH=/usr/bin:/bin LC_ALL=C /usr/bin/python3 -B "$3" --child "$4" "$5"
            ''',"_",uid,gid,str(Path(__file__).resolve()),tmp,host_net],timeout=95)
            if result.strip() != b"NAMESPACE_SIGNED_STORAGE_OK identity=match exact_jpeg=true backup_revision=1":
                raise ValueError("namespace result incomplete")
        finally:
            if relay.poll() is None:
                relay.send_signal(signal.SIGINT)
                try:
                    relay.wait(7)
                except subprocess.TimeoutExpired:
                    relay.kill()
                    relay.wait(5)
                    raise ValueError("private relay forced stop")
            if (w/"gateway.sock").exists():
                raise ValueError("private relay socket not removed")
        print("NAMESPACE_SIGNED_STORAGE_OK identity=match exact_jpeg=true backup_revision=1")
        print("TRANSPORT_CLEANUP_OK")

if __name__ == "__main__":
    if len(sys.argv)!=4 or sys.argv[1]!="--child":
        sys.exit(78)
    try:
        child(sys.argv[2],sys.argv[3])
    except Exception:
        print("HOLD NAMESPACE_STORAGE_WITNESS")
        sys.exit(78)
