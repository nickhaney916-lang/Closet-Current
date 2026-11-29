"""Offline Assignment 49 audit. Exit 2 for HOLD, 1 for malformed evidence."""
import hashlib
import json
from pathlib import Path
import re
import sys

HERE = Path(__file__).resolve().parent
SHA = "4b48ba5230c737d913227a71263368d08c540ec9"
TREE = "7542b7bfe5972586f3ffdbe6e8f6f86c67791a49"
# Controller-reviewed artifact and per-gate receipt digests are independent
# of the submitted manifest. No such endorsements exist at this checkpoint.
BUILD = None
ENDORSED = {}


def unique(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"duplicate key {key}")
        result[key] = value
    return result


def read(path):
    return json.loads(path.read_text(), object_pairs_hook=unique)


def digest(value):
    data = json.dumps(value, sort_keys=True, separators=(",", ":"), allow_nan=False)
    return hashlib.sha256(data.encode()).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def hex256(value):
    return isinstance(value, str) and re.fullmatch("[0-9a-f]{64}", value) is not None


def audit(manifest, build, endorsed):
    rules = read(HERE / "policy.json")
    inherited = read(HERE.parent / "manifest.json")["releaseRequirements"]
    require(all(g["id"] in rules for g in inherited), "missing inherited gate")
    pin = manifest["candidate"]
    require(pin["sha"] == SHA and pin["tree"] == TREE, "candidate mismatch")
    require(pin["artifact"] == build, "unendorsed build")
    rows = manifest["gates"]
    require(len(rows) == len(rules) and {g["id"] for g in rows} == set(rules),
            "missing, duplicated or unknown gate")
    passed = []
    for gate in rows:
        key = gate["id"]
        rule = rules[key]
        require(gate["sha"] == SHA and gate["tree"] == TREE, f"{key}: mixed candidate")
        require(all(gate[f] == rule[f] for f in ("method", "owner", "scope")),
                f"{key}: wrong method, owner or scope")
        require(gate["status"] in ("PASS", "FAIL", "BLOCKED", "NOT TESTED"), key)
        require(gate["source"].startswith("https://github.com/nickhaney916-lang/Closet-Current/"), key)
        counts = gate["acceptanceCounts"]
        require(set(counts) == {"passed", "failed", "skipped"} and
                all(type(v) is int and v >= 0 for v in counts.values()), key)
        for obs in gate["observations"]:
            require(type(obs["passed"]) is int and type(obs["total"]) is int and
                    0 <= obs["passed"] <= obs["total"] and obs["url"] and obs["environment"]
                    and obs["method"], f"{key}: invalid observation")
        if gate["status"] != "PASS":
            require(gate["receipt"] is None and counts["passed"] == 0,
                    f"{key}: conflicting certification")
            continue
        require(hex256(build) and hex256(endorsed.get(key)), f"{key}: evidence not endorsed")
        r = gate["receipt"]
        require(isinstance(r, dict) and digest(r) == endorsed[key], f"{key}: untrusted receipt")
        require(all(r[f] == gate[f] for f in ("id", "sha", "tree", "owner", "method", "scope",
                                                "source", "environment", "acceptanceCounts")),
                f"{key}: receipt disagrees")
        require(r["artifact"] == build and gate["environment"] and hex256(r["evidenceDigest"]),
                f"{key}: missing artifact, evidence or environment")
        require(all(obs["passed"] == obs["total"] for obs in gate["observations"]),
                f"{key}: unresolved adverse observation")
        require(counts["passed"] >= len(rule["cases"]) and counts["failed"] == counts["skipped"] == 0
                and r["cases"] == rule["cases"], f"{key}: incomplete mandatory cases")
        if key in ("original-cutout", "photorealistic-source-3d"):
            require(hex256(r.get("originalSHA256")), f"{key}: missing original")
        if key == "recognition-category-color":
            require(type(r.get("uniqueLabeledPhotos")) is int and r["uniqueLabeledPhotos"] >= 50,
                    "insufficient independent recognition set")
        if key == "four-owner-local":
            require(r.get("distinctOwners") == 4, "four distinct owners required")
        if rule["method"] == "physical-phone":
            devices = r.get("devices", [])
            require(len(devices) == 2 and {d["platform"] for d in devices} ==
                    {"Android Chrome", "iPhone Safari"} and all(
                        d.get("physical") is True and all(isinstance(d.get(f), str) and d[f].strip()
                        for f in ("model", "osVersion", "browserVersion")) and
                        type(d.get("passed")) is int and d["passed"] > 0 for d in devices)
                    and sum(d["passed"] for d in devices) == counts["passed"],
                    "missing physical device observations")
        if key == "physical-phones":
            require(counts["passed"] >= 42 and r["hardware"] == ["Android Chrome", "iPhone Safari"],
                    "physical matrix incomplete")
        if key == "independent-release-signoff":
            require(r["decision"] == "controller-authorized protected pilot", "missing approval")
        passed.append(key)
    return len(passed), len(rules)


if __name__ == "__main__":
    try:
        result = audit(read(Path(sys.argv[1]) if len(sys.argv) > 1 else HERE / "candidate.json"),
                       BUILD, ENDORSED)
    except (KeyError, TypeError, ValueError, AttributeError, OSError) as error:
        sys.exit(f"Invalid evidence: {error}")
    print(f"{result[0]}/{result[1]} gates evidenced. HOLD #255. Controller owns release.")
    sys.exit(2 if result[0] < result[1] else 0)
