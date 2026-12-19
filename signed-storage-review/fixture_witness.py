"""One normal signed-owner fixture round trip, separate from browser acceptance."""
import hashlib
import json
import re

from adapter import UUID

def verify(call, owner, photo):
    """call must use the strictly verified namespace-local HTTPS adapter.

    No service role, custom JWT, synthetic responses, or routes to any hosted backend.
    Use a fresh disposable owner. HTTP classification/retry belongs to the outer runner.
    """
    if not re.fullmatch(UUID, owner) or not (photo.startswith(b"\xff\xd8") and photo.endswith(b"\xff\xd9")):
        raise ValueError("fixture input")
    def require(ok, stage):
        if not ok:
            raise ValueError(stage)
    def get_json(path):
        code, data = call("GET", path, None, None)
        require(code == 200, "signed read failed")
        return json.loads(data)
    principal = get_json("/auth/v1/user")
    require(principal["id"] == owner, "wrong signed owner")
    read = "/rest/v1/closet_backups?select=revision,document&owner_id=eq." + owner
    require(get_json(read) == [], "fixture owner not fresh")
    digest = hashlib.sha256(photo).hexdigest()
    storage = "/storage/v1/object/closet-private/" + owner + "/" + digest + ".jpg"
    code, _ = call("POST", storage, photo, "image/jpeg")
    require(code in (200,201), "private fixture photo not saved")
    code, retrieved = call("GET", storage, None, None)
    require(code == 200 and retrieved == photo, "original JPEG differs")
    doc = {"schemaVersion":1,"items":[],"state":{}}
    code, reply = call("POST", "/rest/v1/rpc/save_closet_backup",
                       json.dumps({"p_expected_revision":0,"p_document":doc}).encode(), "application/json")
    require(code == 200 and json.loads(reply) == 1, "backup revision not saved")
    require(get_json(read) == [{"revision":1,"document":doc}], "backup document differs")
    return {"signedIdentityMatches":True,"privateJPEGBytesMatch":True,"durableBackupRevision":1}
