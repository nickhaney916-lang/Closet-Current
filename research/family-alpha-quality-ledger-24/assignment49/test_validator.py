import copy
import unittest
from validate import HERE, TREE, SHA, audit, digest, read


class ReleaseEvidence(unittest.TestCase):
    def setUp(self):
        self.m = read(HERE / "candidate.json")
        self.build = "7" * 64
        self.m["candidate"]["artifact"] = self.build
        self.pins = {}
        self.rules = read(HERE / "policy.json")
        self.rows = {g["id"]: g for g in self.m["gates"]}
        for key, g in self.rows.items():
            cases = self.rules[key]["cases"]
            n = 42 if key == "physical-phones" else max(50, len(cases))
            g.update(status="PASS", environment="synthetic positive control",
                     observations=[], acceptanceCounts=dict(passed=n, failed=0, skipped=0))
            r = {f: copy.deepcopy(g[f]) for f in ("id", "sha", "tree", "owner", "method",
                                                    "scope", "source", "environment", "acceptanceCounts")}
            r.update(artifact=self.build, cases=cases, evidenceDigest="c"*64, originalSHA256="1"*64,
                     hardware=["Android Chrome", "iPhone Safari"], decision="controller-authorized protected pilot")
            r.update(uniqueLabeledPhotos=50, distinctOwners=4,
                     devices=[dict(platform=name, physical=True, model="fixture", osVersion="1",
                                   browserVersion="1", passed=n//2) for name in r["hardware"]])
            g["receipt"] = r
            self.pins[key] = digest(r)

    def reject(self):
        with self.assertRaises(ValueError):
            audit(self.m, self.build, self.pins)

    def edit_receipt(self, key, **changes):
        r = self.rows[key]["receipt"]
        r.update(changes)
        self.pins[key] = digest(r)

    def test_synthetic_positive(self):
        self.assertEqual(audit(self.m, self.build, self.pins), (15, 15))

    def test_current_hold(self):
        self.assertEqual(audit(read(HERE / "candidate.json"), None, {}), (0, 15))

    def test_stale(self):
        self.m["candidate"]["sha"] = "0"*40
        self.reject()

    def test_tree(self):
        self.m["candidate"]["tree"] = SHA
        self.reject()

    def test_mixed(self):
        self.rows["safe-feedback"]["sha"] = TREE
        self.reject()

    def test_build(self):
        self.m["candidate"]["artifact"] = None
        self.reject()

    def test_false_hardware(self):
        devices = copy.deepcopy(self.rows["physical-phones"]["receipt"]["devices"])
        devices[0]["physical"] = False
        self.edit_receipt("physical-phones", devices=devices)
        self.reject()

    def test_small_recognition_set(self):
        self.edit_receipt("recognition-category-color", uniqueLabeledPhotos=1)
        self.reject()

    def test_missing_browser(self):
        self.edit_receipt("integrated-ci", cases=self.rules["integrated-ci"]["cases"][:-1])
        self.reject()

    def test_emulator(self):
        self.edit_receipt("physical-phones", hardware=["Chromium", "WebKit"])
        self.reject()

    def test_simulated_auth(self):
        self.rows["signed-account-rls"]["method"] = "synthetic"
        self.edit_receipt("signed-account-rls", method="synthetic")
        self.reject()

    def test_false_3d(self):
        self.edit_receipt("photorealistic-source-3d", cases=["2D fallback"])
        self.reject()

    def test_original(self):
        self.edit_receipt("original-cutout", originalSHA256=None)
        self.reject()

    def test_skipped(self):
        counts = dict(passed=50, failed=0, skipped=1)
        self.rows["integrated-ci"]["acceptanceCounts"] = counts
        self.edit_receipt("integrated-ci", acceptanceCounts=counts)
        self.reject()

    def test_unauthorized(self):
        del self.pins["independent-release-signoff"]
        self.reject()

    def test_missing_approval(self):
        self.edit_receipt("independent-release-signoff", decision="HOLD")
        self.reject()

    def test_missing_evidence(self):
        self.edit_receipt("safe-feedback", evidenceDigest=None)
        self.reject()

    def test_tamper(self):
        self.rows["safe-feedback"]["receipt"]["source"] = "fabricated"
        self.reject()

    def test_conflict(self):
        self.rows["owner-backup"]["observations"] = read(HERE / "candidate.json")["gates"][10]["observations"]
        self.reject()

    def test_duplicate(self):
        self.m["gates"][-1] = self.m["gates"][0]
        self.reject()
