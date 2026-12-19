"""Qualification boundary for a disposable loopback-only browser namespace."""
import json
import os
import re
import subprocess

IP = "/usr/sbin/ip"

def check_snapshot(host_net, child_net, links, addresses, ipv4, ipv6):
    def insist(ok):
        if not ok:
            raise ValueError("browser namespace is not isolated")
    insist(bool(re.fullmatch(r"net:\[\d+\]", host_net)))
    insist(bool(re.fullmatch(r"net:\[\d+\]", child_net)) and host_net != child_net)
    insist(len(links) == len(addresses) == 1)
    insist(links[0]["ifname"] == addresses[0]["ifname"] == "lo")
    insist({"LOOPBACK", "UP"} <= set(links[0]["flags"]))
    seen = {(row["family"], row["local"], row["prefixlen"]) for row in addresses[0]["addr_info"]}
    insist(seen in ({("inet","127.0.0.1",8)}, {("inet","127.0.0.1",8),("inet6","::1",128)}))
    for routes, dests in ((ipv4, {"127.0.0.0/8", "127.0.0.1", "127.255.255.255"}), (ipv6, {"::1"})):
        insist(all(row.get("dev") == "lo" and row.get("dst") in dests
                   and row.get("type") in {"local", "broadcast"} and row.get("table") == "local"
                   and not {"gateway", "via", "nexthops"} & row.keys() for row in routes))

def read_json(*options):
    data = subprocess.run([IP, "-j", *options], env={"PATH":"/usr/bin:/bin","LC_ALL":"C"},
                          capture_output=True, check=True, timeout=4).stdout
    if len(data) > 65536:
        raise ValueError("invalid namespace inventory")
    return json.loads(data)

def require_isolated(host_net):
    if os.geteuid() == 0:
        raise ValueError("browser namespace must be non-root")
    check_snapshot(host_net, os.readlink("/proc/self/ns/net"), read_json("link", "show"),
                   read_json("address", "show"), read_json("-4","route","show","table","all"),
                   read_json("-6","route","show","table","all"))
