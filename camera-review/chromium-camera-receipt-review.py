import json, pathlib, sys

EXPECTED = {(engine, width) for engine in ('chromium', 'webkit')
                           for width in (320, 390, 430)}
FIXTURE = 'fef606d6ed7354a2238f1bcc2584942747ca6fa4a2b16b2e9eec21f639d10667'

def emit(report, mode='dual'):
    if mode not in ('dual', 'chromium-only'):
        raise ValueError()
    expected = EXPECTED if mode == 'dual' else {pair for pair in EXPECTED if pair[0] == 'chromium'}
    if type(report) is not dict or report.get('verdict') != 'PASS':
        raise ValueError()
    if report.get('errors') != [] or report.get('outbound') != []:
        raise ValueError()
    if any(report.get(k) is not False for k in (
        'productionDeployed', 'physicalAndroidTested', 'physicalIphoneTested',
        'freshNeuralInference',
    )) or report.get('familyAlpha') != 'HOLD':
        raise ValueError()
    if report.get('sourcePhoto', {}).get('sha256') != FIXTURE:
        raise ValueError()
    rows = report.get('results')
    if type(rows) is not list or len(rows) != len(expected):
        raise ValueError()
    seen = set()
    for row in rows:
        if type(row) is not dict or type(row.get('width')) is not int:
            raise ValueError()
        pair = (row.get('engine'), row['width'])
        if pair not in expected or pair in seen:
            raise ValueError()
        if any(row.get(k) is not True for k in (
            'realPage','realCanvasJPEG','genuineWebCrypto','realIndexedDB',
            'simulatedCamera','mockedWorkers',
        )) or row.get('actualPhysicalPhone') is not False:
            raise ValueError()
        if row.get('nativeCameraFixtureSHA') != FIXTURE:
            raise ValueError()
        seen.add(pair)
    return {'scope':'synthetic-camera-only', 'nativeReleaseCredit':False,
            'report_shape':'verified', 'lanes':[{'engine':engine, 'width':width}
             for engine,width in sorted(seen)]}

if __name__ == '__main__':
    try:
        flags = sys.argv[2:]
        if flags not in ([], ['--chromium-only']):
            raise ValueError()
        mode = 'chromium-only' if flags else 'dual'
        p = pathlib.Path(sys.argv[1])
        if not p.is_file() or p.stat().st_size > 1048576:
            raise ValueError()
        print(json.dumps(emit(json.loads(p.read_bytes()), mode), separators=(',', ':')))
    except Exception:
        print('Camera receipt rejected; no public result emitted.', file=sys.stderr)
        raise SystemExit(2) from None
