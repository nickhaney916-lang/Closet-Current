import json, sys
from pathlib import Path
WIDTHS = (320, 390, 430)
REQUIRED = dict.fromkeys(('v3-sync', 'v3-async', 'v5-sync', 'v5-async'), 'PASS')
REQUIRED['postcommit-reload-fence'] = 'NOT_TESTED'

def require(ok):
    if not ok:
        raise ValueError('Invalid partial rollback receipt')

def check(reports):
    require(type(reports) is list and len(reports) == len(WIDTHS))
    lanes = {}
    for report in reports:
        require(type(report) is dict)
        require(report.get('kind') == 'mission3-rollback-partial-diagnostic')
        require(report.get('familyAlpha') == 'HOLD' and report.get('errors') == [])
        require(all(report.get(k) is False for k in ('realChromiumWebKit', 'hostedCloud', 'physicalDevices', 'completeRollbackAcceptance', 'releaseAuthorized')))
        require(report.get('nativeIndexedDB') is True)
        cases = report.get('cases')
        require(type(cases) is list and len(cases) == 1 and type(cases[0]) is dict)
        row = cases[0]
        width = row.get('width')
        require(type(width) is int and width in WIDTHS and width not in lanes)
        require(row.get('engine') == 'chromium' and row.get('browserVersion') == '141.0.7390.37')
        require(all(row.get(k) is True for k in ('defaultV3NativeAtomic', 'syntheticStageRollback', 'nativeIndexedDB', 'syntheticOwners')))
        require(row.get('hostedSupabase') is False and row.get('physicalPhone') is False)
        require(row.get('rollbackDiagnostics') == REQUIRED)
        lanes[width] = {'engine': 'chromium', 'width': width}
    return {'scope':'partial-rollback-receipt-shape-only',
            'completeRollbackAcceptance':False, 'formalGateCredit':False,
            'postcommit-reload-fence':'NOT_TESTED', 'lanes':[lanes[w] for w in WIDTHS]}

if __name__ == '__main__':
    try:
        require(len(sys.argv) == 4)
        paths = [Path(x) for x in sys.argv[1:]]
        require(all(p.is_file() and not p.is_symlink() and 0 < p.stat().st_size < 100_000 for p in paths))
        print(json.dumps(check([json.loads(p.read_bytes()) for p in paths]),separators=(',',':')))
    except (ValueError, OSError, TypeError):
        print('Partial rollback receipt rejected; no summary emitted.',file=sys.stderr)
        raise SystemExit(2) from None
