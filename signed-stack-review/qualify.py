#!/usr/bin/env python3
"""Disposable Auth startup qualification; not an application acceptance test."""
import base64, hashlib, hmac, json, os, re, secrets, shutil, signal, shlex, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener

LOCK=json.loads(Path(__file__).with_name('images.json').read_text())
SUFFIX={'db':'db','auth':'auth','rest':'rest','storage':'storage','gateway':'kong','mailpit':'inbucket'}
IMAGES={i['role']:i for i in LOCK['image_candidate']}
DOCKER_SOCKET='unix:///var/run/docker.sock'
HOST='http://127.0.0.1:54321'

def require(ok, stage):
    if not ok: raise RuntimeError(stage)

def names(project):
    return {f'supabase_{suffix}_{project}':role for role,suffix in SUFFIX.items()}

def validate(c, project, net_name, net_id, running):
    name=c['Name'].removeprefix('/')
    role=names(project).get(name)
    require(role is not None,'ROLE_UNKNOWN')
    require(c['Config']['Labels'].get('com.supabase.cli.project')==project,'PROJECT_LABEL')
    require(c['Image']==IMAGES[role]['config_digest'],'CONFIG_IMAGE')
    host=c['HostConfig']
    require(host.get('Privileged') is False and host['NetworkMode'] in (net_name,net_id),'CONTAINER_ISOLATION')
    require(not host.get('PublishAllPorts') and host.get('PidMode','')!='host','HOST_SCOPE')
    require(all(m['Source']!='/var/run/docker.sock' and m['Destination']!='/var/run/docker.sock' for m in c.get('Mounts',[])),'DOCKER_SOCKET_MOUNT')
    for row in (host.get('PortBindings') or {}).values():
        require(all(b['HostIp'] in ('','127.0.0.1','::1') for b in row),'PORT_INTENT')
    if running:
        require(c['State']['Running'] is True,'NOT_RUNNING')
        ns=c['NetworkSettings']
        require(len(ns['Networks'])==1 and next(iter(ns['Networks'].values()))['NetworkID']==net_id,'RUNTIME_NETWORK')
        require(all(b['HostIp'] in ('127.0.0.1','::1') for v in (ns.get('Ports') or {}).values() for b in v or []),'RUNTIME_PORT')
    return role

def command(argv, limit=20, env=None, cwd=None):
    return subprocess.run(argv,env=env,cwd=cwd,timeout=limit,check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True).stdout.strip()

def docker(*args, **kw):
    return command(['/usr/bin/docker','--host',DOCKER_SOCKET,*args],**kw)

GUARD_REASONS=frozenset({
    'UNAPPROVED_DOCKER_OPERATION','START_TARGET','ROLE_UNKNOWN','PROJECT_LABEL',
    'CONFIG_IMAGE','CONTAINER_ISOLATION','HOST_SCOPE','DOCKER_SOCKET_MOUNT',
    'PORT_INTENT','DOCKER_ENDPOINT_OVERRIDE','EMPTY_DOCKER_COMMAND',
})
TRACE_TAGS=GUARD_REASONS | {'PROXY_ENTERED','CACHE_INSPECT','CREATE_ENTERED','START_ENTERED','DOCKER_CHILD_FAILED','PROXY_INTERNAL'}

def trace(code):
    path=os.environ.get('QUAL_TRACE')
    if path and code in TRACE_TAGS:
        # No arguments, paths, environment values, images, credentials, or raw errors.
        with open(path,'a',encoding='ascii') as f: f.write(code+'\n')

def startup_reason(e):
    if isinstance(e,subprocess.TimeoutExpired): return 'START_TIMEOUT'
    if not isinstance(e,subprocess.CalledProcessError): return 'START_INVOCATION'
    buf=(e.stderr or '')[-8192:]
    if re.search(r'(?i)(?:no such image|image not known|failed to (?:pull|resolve)(?: docker)? image|image inspect)',buf):
        return 'IMAGE_LOOKUP_OR_PULL'
    if re.search(r'(?i)(?:unknown flag|invalid config|failed to (?:decode|parse) config)',buf):
        return 'CLI_FLAGS_OR_CONFIG'
    if re.search(r'(?i)(?:failed to create docker container|failed to start docker container|port is already allocated)',buf):
        return 'CONTAINER_CREATE_OR_START'
    if re.search(r'(?i)(?:not healthy|unhealthy|health check failed|failed to read.*health)',buf):
        return 'SERVICE_HEALTH'
    if re.search(r'(?i)(?:cannot connect to the docker daemon|docker daemon is not running)',buf):
        return 'DOCKER_DAEMON'
    return 'OTHER_START_ERROR'

def report_start(e,w):
    tags=set()
    try:
        with (w/'startup-trace').open(encoding='ascii') as f: tags=set(f.read(65536).splitlines()) & TRACE_TAGS
    except (OSError,UnicodeError): pass
    t=','.join(sorted(tags)) or 'NONE'
    try:
        with (w/'validated-starts').open(encoding='ascii') as f: n=len(set(f.read(16384).splitlines()) & set(SUFFIX))
    except (OSError,UnicodeError): n=0
    print(f'STACK_START_DIAGNOSTIC reason={startup_reason(e)} proxy={t} guarded_starts={n}/6')

def container_wrapper(args):
    # Force local-only Docker. No implicit pulls, arbitrary run, or unverified start.
    project=os.environ['QUAL_PROJECT']; net=os.environ['QUAL_NETWORK']; netid=os.environ['QUAL_NETWORK_ID']
    trace('PROXY_ENTERED')
    require(bool(args),'EMPTY_DOCKER_COMMAND')
    if args[:2]==['image','inspect']: trace('CACHE_INSPECT')
    if args[0] in ('run','pull','build','compose','context','load','import','plugin','login') or args[:2] in (['image','pull'],['container','run'],['container','start'],['container','create']):
        raise RuntimeError('UNAPPROVED_DOCKER_OPERATION')
    if args[0]=='create':
        trace('CREATE_ENTERED')
        args=['create','--pull=never',*args[1:]]
    if args[0]=='start':
        trace('START_ENTERED')
        require(len(args)==2 and re.fullmatch(r'[0-9a-f]{12,64}',args[1]),'START_TARGET')
        c=json.loads(docker('inspect',args[1]))[0]
        role=validate(c,project,net,netid,False)
        result=docker(*args)
        with open(os.environ['QUAL_STARTS'],'a',encoding='ascii') as f: f.write(role+'\n')
        print(result)
        return
    require(not args[0].startswith('-') or args==['--version'],'DOCKER_ENDPOINT_OVERRIDE')
    os.execv('/usr/bin/docker',['docker','--host',DOCKER_SOCKET,*args])

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def auth_request(opener, path, key, body=None, token=None):
    require(path in ('/signup','/token?grant_type=password','/user'),'AUTH_ROUTE')
    headers={'apikey':key,'Accept':'application/json','Content-Type':'application/json'}
    if token: headers['Authorization']='Bearer '+token
    req=Request(HOST+'/auth/v1'+path,data=json.dumps(body).encode() if body is not None else None,headers=headers)
    with opener.open(req,timeout=10) as r:
        require(r.status==200 and r.url==req.full_url,'AUTH_RESPONSE')
        return json.loads(r.read(1048576))

def jwt(secret, role):
    def part(x):return base64.urlsafe_b64encode(x).rstrip(b'=')
    enc=lambda x:part(json.dumps(x,separators=(',',':')).encode())
    now=int(time.time())
    payload=enc({'alg':'HS256','typ':'JWT'})+b'.'+enc({'iss':'supabase','role':role,'iat':now,'exp':now+1800})
    return (payload+b'.'+part(hmac.digest(secret.encode(),payload,'sha256'))).decode()

def main():
    require(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('RUNNER_ENVIRONMENT')=='github-hosted','DISPOSABLE_RUNNER_REQUIRED')
    require(os.geteuid()!=0,'NONROOT_EXECUTOR_REQUIRED')
    cli=Path(sys.argv[1]).resolve()
    require(hashlib.sha256(cli.read_bytes()).hexdigest()==LOCK['cli_binary_sha256'],'CLI_DIGEST')
    require(set(IMAGES)==set(SUFFIX) and len(LOCK['image_candidate'])==6,'IMAGE_PLAN')
    ver=docker('version','--format','{{.Server.Version}} {{.Server.Os}}/{{.Server.Arch}}').split()
    require(len(ver)==2 and ver[1]=='linux/amd64' and int(ver[0].split('.')[0])>=28,'DOCKER_VERSION')
    project='closet-acceptance-'+secrets.token_hex(8);label='com.supabase.cli.project='+project
    network=project+'-loopback';bridge='cl'+secrets.token_hex(5)
    fw=['/usr/bin/sudo','-n','iptables','-w','5']
    rules=[('DOCKER-USER',['-i',bridge,'!','-o',bridge,'-m','comment','--comment',project,'-j','DROP']),
           ('INPUT',['-i',bridge,'-m','conntrack','--ctstate','NEW','-m','comment','--comment',project,'-j','DROP'])]
    stage='FIREWALL_READY';created=False; started=False; applied=[]; success=False
    with tempfile.TemporaryDirectory(prefix='closet-signed-qualification-',dir=os.environ['RUNNER_TEMP']) as tmp:
        w=Path(tmp);(w/'home').mkdir();(w/'bin').mkdir();(w/'supabase').mkdir()
        command([*fw,'-C','FORWARD','-j','DOCKER-USER'])
        try:
            stage='PINNED_IMAGES'
            for entry in IMAGES.values():
                ref=entry['reference']
                require(bool(re.fullmatch(r'(docker.io/library|ghcr.io/supabase/cli)/[a-z]+:[a-z0-9.\-]+@sha256:[a-f0-9]{64}',ref)) and ref.endswith('@'+entry['index_digest']),'IMAGE_REFERENCE')
                docker('pull','--platform','linux/amd64',ref,limit=100)
                require(docker('image','inspect','--format','{{.Id}} {{.Os}}/{{.Architecture}}',ref)==entry['config_digest']+' linux/amd64','IMAGE_ID')
            # The pinned CLI's legacy source refers to Kong by name; seed only this temp daemon's cache.
            docker('tag',IMAGES['gateway']['reference'],'library/kong:2.8.1')
            stage='ISOLATED_NETWORK'
            created=True
            nid=docker('network','create','--driver','bridge','--label',label,'--ipv6=false',
                       '--opt','com.docker.network.bridge.name='+bridge,
                       '--opt','com.docker.network.bridge.host_binding_ipv4=127.0.0.1',network)
            require(bool(re.fullmatch(r'[a-f0-9]{64}',nid)),'NETWORK_ID')
            def read_guard():
                require(docker('network','inspect','--format','{{.Id}} {{.EnableIPv6}} {{index .Options "com.docker.network.bridge.name"}} {{index .Options "com.docker.network.bridge.host_binding_ipv4"}}',network)==f'{nid} false {bridge} 127.0.0.1','BRIDGE_READBACK')
                for chain,rule in rules: command([*fw,'-C',chain,*rule])
            for chain,rule in rules:
                command([*fw,'-I',chain,'1',*rule]);applied.append((chain,rule))
            read_guard()
            secret=secrets.token_hex(48);anon=jwt(secret,'anon')
            cfg=f'''project_id = "{project}"
[api]
enabled = true
port = 54321
schemas = ["public", "graphql_public"]
[db]
port = 54322
shadow_port = 54320
major_version = 17
[realtime]
enabled = false
[studio]
enabled = false
[storage]
enabled = true
[auth]
enabled = true
site_url = "http://127.0.0.1:3000"
enable_signup = true
jwt_expiry = 120
jwt_secret = "{secret}"
anon_key = "{anon}"
service_role_key = "{jwt(secret,'service_role')}"
[auth.email]
enabled = true
enable_confirmations = false
[edge_runtime]
enabled = false
[analytics]
enabled = false
'''
            (w/'supabase/config.toml').write_text(cfg)
            wrapper=w/'bin/docker'
            wrapper.write_text('#!/bin/sh\nexec /usr/bin/python3 '+shlex.quote(str(Path(__file__).resolve()))+' --docker-proxy "$@"\n')
            wrapper.chmod(0o700)
            starts=w/'validated-starts'
            env=dict(PATH=str(w/'bin')+':/usr/bin:/bin',HOME=str(w/'home'),CI='true',LANG='C.UTF-8',
                     DOCKER_HOST=DOCKER_SOCKET,SUPABASE_TELEMETRY_DISABLED='true',SUPABASE_USE_SLIM_IMAGES='true',
                     QUAL_PROJECT=project,QUAL_NETWORK=network,QUAL_NETWORK_ID=nid,QUAL_STARTS=str(starts),
                     QUAL_TRACE=str(w/'startup-trace'))
            stage='SIGNED_STACK_START';started=True
            try:
                command([str(cli),'--network-id',network,'start'],limit=420,env=env,cwd=w)
            except (subprocess.SubprocessError,OSError) as e:
                report_start(e,w)
                raise
            stage='LIVE_ISOLATION'
            def live():
                read_guard()
                ids=docker('ps','-aq','--filter','label='+label).splitlines()
                require(len(ids)==6,'ROLE_COUNT')
                cs=json.loads(docker('inspect',*ids))
                require({validate(c,project,network,nid,True) for c in cs}==set(SUFFIX),'ROLE_INVENTORY')
                require(set(starts.read_text().splitlines())==set(SUFFIX),'GUARDED_STARTS')
                require(docker('port','supabase_kong_'+project,'8000/tcp')=='127.0.0.1:54321','GATEWAY_BIND')
            live()
            stage='DISPOSABLE_SIGN_IN'
            opener=build_opener(ProxyHandler({}),NoRedirect())
            body={'email':f'closet-{secrets.token_hex(12)}@example.test','password':secrets.token_urlsafe(36)}
            account=auth_request(opener,'/signup',anon,body)
            login=auth_request(opener,'/token?grant_type=password',anon,body)
            user=auth_request(opener,'/user',anon,token=login['access_token'])
            require(bool(re.fullmatch(r'[a-f0-9-]{36}',user['id'])) and user['id']==login['user']['id']==account['user']['id'],'AUTH_PRINCIPAL_MATCH')
            live()
            success=True
        except (RuntimeError,KeyError,ValueError,OSError,subprocess.SubprocessError):
            print('HOLD '+stage)
        finally:
            clean=True
            if started:
                try: command([str(cli),'stop','--project-id',project,'--no-backup'],limit=90,env=env,cwd=w)
                except Exception: clean=False
            if created:
                try:
                    containers=docker('ps','-aq','--filter','label='+label)
                    volumes=docker('volume','ls','-q','--filter','label='+label)
                    scoped_net=docker('network','ls','-q','--filter','label='+label)
                    require(not containers and not volumes,'RESIDUAL_RESOURCES')
                    if scoped_net:
                        require(scoped_net==nid,'FOREIGN_NETWORK')
                        docker('network','rm',nid)
                    require(not docker('network','ls','-q','--filter','label='+label),'RESIDUAL_NETWORK')
                    for chain,rule in reversed(applied): command([*fw,'-D',chain,*rule])
                except Exception: clean=False
            if not clean: print('HOLD CLEANUP_NOT_VERIFIED')
            if success and clean:
                print('DISPOSABLE_SIGN_IN_OK roles=6 loopback=true')
                print('SCOPED_CLEANUP_OK CHROMIUM=NOT_RUN FIFTH_ROLLBACK=NOT_RUN')
                return 0
    return 78

def interrupted(sig, frame): raise RuntimeError('INTERRUPTED')
if __name__=='__main__':
    os.umask(0o077)
    try:
        if sys.argv[1:2]==['--docker-proxy']:container_wrapper(sys.argv[2:])
        else:
            signal.signal(signal.SIGTERM,interrupted)
            signal.signal(signal.SIGINT,interrupted)
            sys.exit(main())
    except Exception as e:
        if sys.argv[1:2]==['--docker-proxy']:
            if isinstance(e,RuntimeError) and str(e) in GUARD_REASONS: trace(str(e))
            elif isinstance(e,subprocess.SubprocessError): trace('DOCKER_CHILD_FAILED')
            else: trace('PROXY_INTERNAL')
        print('HOLD BOUNDED_RUNNER_GUARD',file=sys.stderr)
        sys.exit(78)
