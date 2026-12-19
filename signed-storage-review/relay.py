#!/usr/bin/env python3
"""Review-only loopback transport; fixed destination, no HTTP or credential handling."""
import asyncio
import os
import socket
import stat
import struct
import sys
from pathlib import Path

GATEWAY = ("127.0.0.1", 54321)
MAX_CONNECTIONS = 12
IDLE_SECONDS = 15

async def copy(src, dst):
    while True:
        data = await asyncio.wait_for(src.read(32768), IDLE_SECONDS)
        if not data:
            if dst.can_write_eof():
                dst.write_eof()
            return
        dst.write(data)
        await asyncio.wait_for(dst.drain(), IDLE_SECONDS)

async def bridge(reader, writer, dial):
    target = None
    tasks = []
    try:
        response, target = await asyncio.wait_for(dial(), 3)
        tasks = [asyncio.create_task(copy(reader, target)), asyncio.create_task(copy(response, writer))]
        await asyncio.gather(*tasks)
    except (OSError, TimeoutError):
        pass
    finally:
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
        for stream in (target, writer):
            if stream is not None:
                stream.close()

def check_directory(path):
    p = Path(path)
    info = p.lstat()
    if not stat.S_ISDIR(info.st_mode) or stat.S_IMODE(info.st_mode) != 0o700 or info.st_uid != os.getuid():
        raise ValueError("private runner directory required")
    return p / "gateway.sock"

async def serve(directory):
    path = check_directory(directory)
    os.umask(0o077)
    active = 0
    async def receive(reader, writer):
        nonlocal active
        permitted = active < MAX_CONNECTIONS
        if permitted:
            try:
                peer = writer.get_extra_info("socket")
                _, uid, _ = struct.unpack("3i", peer.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))
                permitted = uid == os.getuid()
            except (OSError, AttributeError, struct.error):
                permitted = False
        if not permitted:
            writer.close()
            return
        active += 1
        try:
            await bridge(reader, writer, lambda: asyncio.open_connection(*GATEWAY))
        finally:
            active -= 1
    # Refuse pre-existing paths. Bind explicitly so start_unix_server cannot unlink a stale path.
    with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
        sock.bind(str(path))
        identity = path.lstat()
        try:
            server = await asyncio.start_unix_server(receive, sock=sock.dup(), start_serving=False)
            if stat.S_IMODE(path.lstat().st_mode) != 0o700:
                server.close()
                await server.wait_closed()
                raise ValueError("socket did not inherit private permissions")
            async with server:
                await server.serve_forever()
        finally:
            current = path.lstat()
            if (current.st_dev, current.st_ino) == (identity.st_dev, identity.st_ino):
                path.unlink()

if __name__ == "__main__":
    if os.geteuid() == 0 or len(sys.argv) != 2:
        sys.exit(78)
    try:
        asyncio.run(serve(sys.argv[1]))
    except (ValueError, OSError, KeyboardInterrupt):
        sys.exit(78)
