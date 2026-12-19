"""One disposable signed backup transport qualification. No Chromium here."""
import hashlib
import http.client
import json
from itertools import combinations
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

def jpeg_diagnostic_lines(stdout):
    # Both process boundaries share the same finite vocabulary. No raw browser output.
    allowed={b"SANDBOX_PREFLIGHT",b"SANDBOX_RECEIPT",b"INPUT",b"BROWSER_START",b"ALL_THREE_WIDTHS",b"BROWSER_RESULT"}
    steps={b"PAGE_LOAD",b"SANDBOX",b"SIGNED_LOGIN",b"FRESH_OWNER",b"CONTROL_FIXTURE",b"BACKUP_CONTROLS",
           b"CONTROL_SNAPSHOT",b"STARTUP_SETTLED",b"STARTUP_EMPTY",b"EXPORT_ORIGINAL_FIXTURE",b"EXPORT_INVOKE",b"EXPORT_REJECTION",
           b"EXPORT_UNEXPECTED_DOWNLOAD",b"EXPORT_WRONG_HASH",b"EXPORT_WARDROBE_GUARD",b"EXPORT_OTHER",
           b"EXPORT_UNCHANGED",b"FIXTURE_RESTORATION",b"TRANSPORT_RECEIPT"}
    steps.update(label+b"_"+detail for label in (b"TRUNCATED",b"EARLY_END") for detail in (
        b"SELECT",b"REJECTION",b"UNCHANGED",b"BAD_ENCODING",b"WRONG_HASH",b"BACKUP_SHAPE",
        b"GARMENT_SHAPE",b"OWNER_REQUIRED",b"OTHER",b"UNEXPECTED_CONFIRM"))
    flags=(b"STORE_LIST",b"ITEMS",b"STATE",b"OTHER_STORE",b"DIALOG",b"DOWNLOAD")
    for check in (b"TRUNCATED",b"EARLY_END",b"EXPORT",b"RESTORED",b"CONTROL"):
        steps.update(check+b"_"+phase for phase in (b"SNAPSHOT_READ",b"COMPARE"))
        steps.update(check+b"_CHANGED_"+b"_".join(group)
                     for count in range(1,len(flags)+1) for group in combinations(flags,count))
    allowed.update(b"CHROMIUM_"+str(width).encode()+suffix for width in (320,390,430)
                   for suffix in [b"",*(b"_"+step for step in steps)])
    canonical={b"JPEG_CHROMIUM_HOLD "+label for label in allowed}
    lines=stdout[:8192].split(b"\n")
    if len(stdout)>8192:
        lines.pop()  # Drop the possibly truncated final line.
    return tuple(row.decode("ascii") for row in lines if row in canonical)

def run(args, **kwargs):
    return subprocess.run(args, env=SAFE_ENV, capture_output=True, check=True, **kwargs).stdout

def local_dial(address, timeout, source):
    if address[0] != HOST or not (0 < address[1] < 65536) or source is not None:
        raise ValueError("non-fixture HTTPS address")
    return socket.create_connection(("127.0.0.1", address[1]), timeout)

def child(directory, host_net, browser_root):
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
            node=browser_root/"node"
            process_env={**SAFE_ENV,"HOME":str(browser_root/"home"),
                         "PLAYWRIGHT_BROWSERS_PATH":str(browser_root/"browsers")}
            def invoke(path, args, seconds):
                return subprocess.run([str(node),str(browser_root/path),*args],env=process_env,
                                      cwd=browser_root,capture_output=True,check=False,timeout=seconds)
            pre=invoke("runner-preflight.mjs",["--qualification-only"],90)
            expected={'qualificationOnly':True,'appTestsRun':0,'chromium':'141.0.7390.37',
                      'chromiumSandboxEvidence':True,'scope':'chromium-only','loopbackOnly':True}
            if pre.returncode!=0 or not (0<len(pre.stdout)<4096):
                print("JPEG_CHROMIUM_HOLD SANDBOX_PREFLIGHT")
                return 78
            got=json.loads(pre.stdout)
            if got!=expected or any(type(got[k])!=type(v) for k,v in expected.items()):
                print("JPEG_CHROMIUM_HOLD SANDBOX_RECEIPT")
                return 78
            result=invoke("runner.mjs",[str(w/"browser-roster.json"),str(browser_root/"app/dist"),
                                       str(w/"cert.pem"),str(server.server_port)],350)
            if result.returncode!=0 or len(result.stdout)>8192:
                for line in jpeg_diagnostic_lines(result.stdout):
                    print(line)
                print("JPEG_CHROMIUM_HOLD BROWSER_RESULT")
                return 78
            lines=result.stdout.splitlines()
            prefix=b"JPEG_CHROMIUM_WIDTH_OK "
            if len(lines)!=3 or not all(line.startswith(prefix) for line in lines):
                raise ValueError("browser receipt count")
            for row,width in zip(lines,(320,390,430),strict=True):
                expected={'width':width,'cases':{'truncated-entropy':True,'forged-eoi':True,'import-unchanged':True,'export-rejected':True},
                          'downloads':0,'fixtureRestored':True}
                got=json.loads(row[len(prefix):])
                if (got!=expected or any(type(got[k])!=type(v) for k,v in expected.items())
                    or any(type(v) is not bool for v in got['cases'].values())):
                    raise ValueError("browser receipt mismatch")
            require_isolated(host_net)
        finally:
            server.shutdown()
            thread.join(10)
            if thread.is_alive():
                raise RuntimeError("fixture adapter cleanup incomplete")
    print("NAMESPACE_SIGNED_STORAGE_OK identity=match exact_jpeg=true backup_revision=1")
    print("JPEG_CHROMIUM_OK widths=320,390,430 cases_per_width=4 downloads=0")
    return 0

def command_class(exc):
    if isinstance(exc, subprocess.TimeoutExpired):
        return "TIMED_OUT"
    if isinstance(exc, FileNotFoundError):
        return "COMMAND_UNAVAILABLE"
    if not isinstance(exc, subprocess.CalledProcessError):
        return "INVOCATION_FAILED"
    data = (exc.stderr or b"")[:32768]
    if isinstance(data,str):
        data = data.encode(errors="replace")
    if b"No such file or directory" in data or b"executable file not found" in data:
        return "LOCAL_SOCKET_OR_BINARY_MISSING"
    if b"no password supplied" in data or b"authentication failed" in data:
        return "LOCAL_DB_AUTH_REFUSED"
    if b"Disposable catalog precondition failed" in data:
        return "CATALOG_PRECONDITION_REFUSED"
    if b"Disposable catalog readback failed" in data:
        return "CATALOG_READBACK_REFUSED"
    codes = re.findall(rb"(?:ERROR|FATAL):\s+([0-9A-Z]{5}):",data)
    allowed = {
        b"42501":"INSUFFICIENT_PRIVILEGE", b"42883":"UNDEFINED_FUNCTION",
        b"42703":"UNDEFINED_COLUMN", b"42P01":"UNDEFINED_RELATION",
        b"42804":"DATATYPE_MISMATCH", b"42601":"SQL_SYNTAX",
        b"23503":"FOREIGN_KEY_CONSTRAINT", b"23505":"DUPLICATE_KEY",
        b"42710":"DUPLICATE_OBJECT", b"42P07":"DUPLICATE_RELATION",
        b"28P01":"LOCAL_DB_AUTH_REFUSED", b"28000":"LOCAL_DB_AUTH_REFUSED",
    }
    return allowed.get(codes[0], "COMMAND_REFUSED") if codes else "COMMAND_REFUSED"

def checked_command(stage, argv, **kwargs):
    try:
        return run(argv, **kwargs)
    except (OSError,subprocess.SubprocessError) as exc:
        print(f"STORAGE_REASON {stage} {command_class(exc)}")
        raise ValueError(stage) from None

PGDATA = "/var/lib/postgresql/data"
PSQL = "/opt/postgres/bin/psql"
SOCKET_DIRECTORIES = frozenset({"/tmp","/run/postgresql","/var/run/postgresql"})

def socket_from_lock(data):
    if len(data)>1024:
        raise ValueError("POSTMASTER_LOCK_SHAPE")
    lines=data.decode("ascii").splitlines()
    if (len(lines)!=5 or not re.fullmatch(r"[1-9][0-9]{0,9}",lines[0])
        or lines[1]!=PGDATA or not re.fullmatch(r"[1-9][0-9]{0,13}",lines[2])
        or lines[3]!="5432" or lines[4] not in SOCKET_DIRECTORIES):
        raise ValueError("POSTMASTER_LOCK_SCOPE")
    return lines[4]

def pinned_connection(db_id):
    if not re.fullmatch(r"[0-9a-f]{64}", db_id):
        raise ValueError("database container full ID required")
    scope=["/usr/bin/docker","--host","unix:///var/run/docker.sock","exec"]
    inventory=scope+[db_id,"/usr/bin/busybox"]
    print("STORAGE_STAGE PACKAGED_PSQL")
    checked_command("PACKAGED_PSQL",inventory+["test","-x",PSQL],timeout=8)
    print("STORAGE_STAGE POSTMASTER_SOCKET_READBACK")
    data=checked_command("POSTMASTER_SOCKET_READBACK",
                         inventory+["head","-n","5",PGDATA+"/postmaster.pid"],timeout=8)
    try:
        directory=socket_from_lock(data)
    except ValueError:
        print("STORAGE_REASON POSTMASTER_SOCKET_READBACK UNAPPROVED_LOCK_SHAPE_OR_SOCKET")
        raise
    checked_command("POSTMASTER_SOCKET_PRESENT",inventory+["test","-S",directory+"/.s.PGSQL.5432"],timeout=8)
    return scope+["-i",db_id,PSQL,"-X","-w","-h",directory,"-p","5432","-U","postgres","-d","postgres",
                  "-v","ON_ERROR_STOP=1","-v","VERBOSITY=verbose","-q"]

def supervise(*, owner, body, anon, db_id, sql_directory, browser_root, roster):
    if not re.fullmatch(r"[0-9a-f]{64}", db_id):
        raise ValueError("database container full ID required")
    print("STORAGE_STAGE PINNED_CATALOG_INPUT")
    try:
        catalog = compose(sql_directory)
    except (ValueError,OSError):
        print("STORAGE_REASON PINNED_CATALOG_INPUT INPUT_UNAVAILABLE_OR_MISMATCH")
        raise
    psql = pinned_connection(db_id)
    print("STORAGE_STAGE LOCAL_DB_CONNECTION")
    probe = checked_command("LOCAL_DB_CONNECTION",psql+["-At","-c",
        "select current_setting('server_version_num'), current_database(), current_user, inet_server_addr() is null"],
        timeout=12)
    if probe.strip()!=b"170012|postgres|postgres|t":
        print("STORAGE_REASON LOCAL_DB_CONNECTION IDENTITY_OR_SOCKET_MISMATCH")
        raise ValueError("LOCAL_DB_CONNECTION")
    print("STORAGE_STAGE ATOMIC_CATALOG")
    checked_command("ATOMIC_CATALOG",psql,input=catalog,timeout=35)
    print("DISPOSABLE_BACKUP_CATALOG_OK pinned_inputs=2")
    host_net = os.readlink("/proc/self/ns/net")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="cc-net-",dir="/tmp") as tmp:
        w = Path(tmp)
        (w/"inputs.json").write_text(json.dumps({"owner":owner,"body":body,"anon":anon}))
        (w/"browser-roster.json").write_text(json.dumps(roster))
        print("STORAGE_STAGE FIXTURE_TLS")
        checked_command("FIXTURE_TLS",["/usr/bin/openssl","req","-x509","-newkey","ec","-pkeyopt","ec_paramgen_curve:prime256v1",
             "-nodes","-keyout",str(w/"key.pem"),"-out",str(w/"cert.pem"),"-days","1",
             "-subj","/CN="+HOST,"-addext","subjectAltName=DNS:"+HOST],timeout=8)
        print("STORAGE_STAGE PRIVATE_RELAY")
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
            print("STORAGE_STAGE ISOLATED_NAMESPACE_WITNESS")
            proc = subprocess.run(["/usr/bin/sudo","-n","/usr/bin/unshare","--net","/bin/bash","-ec",'''
                /usr/sbin/ip link set lo up
                exec /usr/bin/setpriv --reuid="$1" --regid="$2" --clear-groups --no-new-privs \
                     /usr/bin/env -i PATH=/usr/bin:/bin LC_ALL=C /usr/bin/timeout --kill-after=6s 510s \
                     /usr/bin/python3 -B "$3" --child "$4" "$5" "$6"
            ''',"_",uid,gid,str(Path(__file__).resolve()),tmp,host_net,str(browser_root)],
                timeout=525,env=SAFE_ENV,capture_output=True)
            expected=b"NAMESPACE_SIGNED_STORAGE_OK identity=match exact_jpeg=true backup_revision=1\nJPEG_CHROMIUM_OK widths=320,390,430 cases_per_width=4 downloads=0"
            if proc.returncode!=0 or proc.stdout.strip()!=expected:
                for line in jpeg_diagnostic_lines(proc.stdout):
                    print(line)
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
        print("JPEG_CHROMIUM_OK widths=320,390,430 cases_per_width=4 downloads=0")
        print("TRANSPORT_CLEANUP_OK")

if __name__ == "__main__":
    if len(sys.argv)!=5 or sys.argv[1]!="--child":
        sys.exit(78)
    try:
        sys.exit(child(sys.argv[2],sys.argv[3],Path(sys.argv[4]).resolve()))
    except Exception:
        print("HOLD NAMESPACE_STORAGE_WITNESS")
        sys.exit(78)
