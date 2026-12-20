"""Single-use signed JPEG test. Only the named TLS socket enters the browser."""
import hashlib
import json
import os
from pathlib import Path
import re
import secrets
import socket
import stat
import struct
import subprocess
import threading
import time

from adapter import UUID
from unix_fixture_listener import fixture_unix_listener

DOCKER = ["/usr/bin/docker", "--host", "unix:///var/run/docker.sock"]
ENV = {"PATH": "/usr/bin:/bin", "LC_ALL": "C"}
APP = "4d6707271af689941169cb9baa9a6867eefdab5c"
def require(ok):
    if not ok:
        raise ValueError("WebKit boundary")

def account(roster):
    require(type(roster) is list and len(roster) == 1)
    row = roster[0]
    require(set(row) == {"owner", "width", "credentials"} and type(row["width"]) is int and row["width"] in (320,390,430))
    require(re.fullmatch(UUID, row["owner"]))
    c = row["credentials"]
    require(set(c) == {"email", "password"} and re.fullmatch(r"closet-[a-f0-9]{24}@example\.test", c["email"])
            and re.fullmatch(r"[A-Za-z0-9_-]{48}", c["password"]))
    return row

def strict_handler(base, owner):
    # The storage witness uses the original adapter on its own unmounted port.
    # No save, object, second owner, or arbitrary request is exposed here.
    class Restricted(base):
        def run_scoped(self):
            verb = self.headers.get("Access-Control-Request-Method") if self.command == "OPTIONS" else self.command
            if (verb, self.path) not in {
                ("POST", "/auth/v1/token?grant_type=password"),
                ("GET", "/rest/v1/closet_backups?select=revision&owner_id=eq." + owner)
            }:
                self.close_connection = True
                return self.emit(403)
            return super().run_scoped()
        do_GET = do_POST = do_OPTIONS = run_scoped
    return Restricted

def same_peer(sock):
    _, uid, _ = struct.unpack("3i", sock.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
    return uid == os.getuid() != 0

def mounted_handler(base, owner):
    class Bound(strict_handler(base, owner)):
        def setup(self):
            if self.request.family != socket.AF_UNIX or not same_peer(self.request):
                raise PermissionError("fixture identity mismatch")
            super().setup()
    return Bound

def verified_socket(export):
    expected = export/"qualification.sock"
    directory = export.lstat()
    require(directory.st_uid == os.getuid() != 0 and stat.S_ISDIR(directory.st_mode)
            and export.resolve(strict=True) == export and stat.S_IMODE(directory.st_mode) == 0o700)
    require(list(export.iterdir()) == [expected])
    info = expected.lstat()
    require(stat.S_ISSOCK(info.st_mode) and stat.S_IMODE(info.st_mode) == 0o600 and info.st_uid == os.getuid())
    return info.st_dev,info.st_ino

def serve(w, base):
    row = account(json.loads((w/"browser-roster.json").read_text()))
    export = w/"socket"
    export.mkdir(mode=0o700)
    handler = mounted_handler(base, row["owner"])
    with fixture_unix_listener(export, handler, w/"cert.pem", w/"key.pem") as (server, path):
        identity = verified_socket(export)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            (w/"ready").touch(exist_ok=False)
            deadline = time.monotonic()+360
            while not (w/"done").exists():
                require(thread.is_alive() and time.monotonic()<deadline)
                time.sleep(0.1)
            require(identity == verified_socket(export))
        finally:
            server.shutdown()
            thread.join(12)
            require(not thread.is_alive())
    require(not os.path.lexists(path))
    export.rmdir()

def validate_output(stdout, width):
    require(width in (320,390,430))
    # Byte-exact JSON, including key order and types. Never print untrusted output.
    expected = dict(app=APP, engine="webkit", version="26.0", build=2215,
                    signedDisposable=True, otherPathDenied=True, emptyRevisionRead=True,
                    unexpected=0, dialogs=0, width=width,
                    cases={"truncated-entropy":True, "forged-eoi":True, "import-unchanged":True, "export-rejected":True},
                    downloads=0, fixtureRestored=True)
    body = json.dumps(expected, separators=(",", ":")).encode("ascii")
    digest = hashlib.sha256(body).hexdigest().encode()
    require(stdout == b"JPEG_WEBKIT_RESULT "+body+b"\nJPEG_WEBKIT_SHA256 "+digest+b"\n")
    return stdout

def docker(*args, seconds=20, data=None):
    return subprocess.run([*DOCKER,*args], env=ENV, input=data, capture_output=True,
                          check=True, timeout=seconds).stdout

def browser(w, root, roster):
    export = w/"socket"
    identity = verified_socket(export)
    uid, gid = os.getuid(), os.getgid()
    require(uid > 0 and gid > 0)
    image = (root/"image.id").read_text().strip()
    require(re.fullmatch(r"sha256:[a-f0-9]{64}", image))
    selected = account(roster)
    width = selected["width"]
    packet = json.dumps(dict(account=selected,ca=(w/"cert.pem").read_text())).encode()
    require(len(packet) < 16384)
    name = "cc-jpeg-wk-" + secrets.token_hex(12)
    user = str(uid)+":"+str(gid)
    cid = docker("create","--pull=never","--interactive","--name",name,"--user",user,
                 "--network","none","--read-only","--cap-drop","ALL","--security-opt","no-new-privileges",
                 "--pids-limit","128","--shm-size","256m","--tmpfs","/tmp:rw,nosuid,nodev,size=768m,mode=1777",
                 "--mount","type=bind,src="+str(export)+",dst=/run/closet-backend,readonly",
                 "-e","HOME=/tmp","-e","M181_ENGINE=webkit","-e",f"M181_WIDTH={width}",image).decode("ascii").strip()
    require(re.fullmatch(r"[0-9a-f]{64}",cid))
    try:
        spec, = json.loads(docker("inspect",cid))
        h = spec["HostConfig"]
        require(spec["Image"] == image and spec["Config"]["User"] == user and h["NetworkMode"] == "none")
        require(not h["Privileged"] and not h["CapAdd"] and h["ReadonlyRootfs"] and
                not h.get("PortBindings") and not h.get("PublishAllPorts") and h.get("PidMode","") != "host")
        require(any(x in ("ALL","CAP_ALL") for x in h["CapDrop"]) and
                any(x in ("no-new-privileges","no-new-privileges:true","no-new-privileges=true") for x in h["SecurityOpt"]))
        # Docker may enumerate the private tmpfs alongside the socket.
        mounts = spec["Mounts"]
        require(all(m["Type"] == "bind" or (m["Type"] == "tmpfs" and m["Destination"] == "/tmp") for m in mounts))
        mount, = [m for m in mounts if m["Type"] == "bind"]
        require(mount["Source"] == str(export) and mount["Destination"] == "/run/closet-backend" and mount["RW"] is False)
        require(identity == verified_socket(export))
        try:
            result = docker("start","-ai",cid,seconds=275,data=packet)
        except subprocess.CalledProcessError as error:
            line = (error.stdout or b"").strip()
            if line in {b"JPEG_WEBKIT_HOLD "+x for x in (
                    b"INPUT",b"TLS_PREFLIGHT",b"LOOPBACK",b"BROWSER_START",b"PAGE_LOAD",b"SANDBOX",
                    b"SIGNED_LOGIN",b"FRESH_OWNER",b"STARTUP_SETTLED",b"STARTUP_EMPTY",b"CONTROL_FIXTURE",
                    b"BACKUP_CONTROLS",b"CONTROL_SNAPSHOT",b"CONTROL_COMPARE",b"TRUNCATED_REJECTION",
                    b"EARLY_END_REJECTION",b"EXPORT_REJECTION",b"FIXTURE_RESTORATION",b"RECEIPT")}:
                print(line.decode("ascii"))
            raise
        require(docker("inspect","--format","{{.State.Status}} {{.State.ExitCode}}",cid).strip() == b"exited 0")
        require(identity == verified_socket(export))
        return validate_output(result, width)
    finally:
        docker("rm","-f",cid)
        require(not docker("ps","-aq","--no-trunc","--filter","id="+cid).strip())

def supervise_browser(argv, w, root, roster, env):
    # Docker stays with the host controller. The isolated child owns the TLS endpoint.
    with subprocess.Popen(argv,env=env,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL) as child:
        try:
            deadline = time.monotonic()+110
            while not (w/"ready").exists():
                require(child.poll() is None and time.monotonic() < deadline)
                time.sleep(0.1)
            receipt = browser(w, root, roster)
        finally:
            (w/"done").touch(exist_ok=False)
            stdout,_ = child.communicate(timeout=90)
    require(child.returncode == 0 and not os.path.lexists(w/"socket"))
    require(stdout == b"WEBKIT_SIGNED_CHANNEL_CLOSED\n")
    with (root/"result").open("xb") as f:
        f.write(receipt)
    print("WEBKIT_SIGNED_CHANNEL_CLOSED")
