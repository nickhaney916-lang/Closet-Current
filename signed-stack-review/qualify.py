#!/usr/bin/env python3
"""Disposable Auth startup qualification; not an application acceptance test."""
import base64, hashlib, hmac, json, os, re, secrets, shutil, signal, shlex, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.parse import urlsplit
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
    'MIGRATION_SHAPE','MIGRATION_DB_SCOPE','MIGRATION_AUTH_SCOPE','MIGRATION_IMAGE','MIGRATION_ORDER',
})
TRACE_TAGS=GUARD_REASONS | {'PROXY_ENTERED','CACHE_INSPECT','CREATE_ENTERED','START_ENTERED','DOCKER_CHILD_FAILED','PROXY_INTERNAL','MIGRATION_STORAGE','MIGRATION_AUTH'}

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

MIGRATIONS = {
    'storage': ('node', 'dist/scripts/migrate-call.js'),
    'auth': ('gotrue', 'migrate'),
}
MIGRATION_ENV = {
    'storage': ('DB_INSTALL_ROLES','DB_MIGRATIONS_FREEZE_AT','ANON_KEY','SERVICE_KEY',
                'AUTH_JWT_SECRET','DATABASE_URL','UPLOAD_FILE_SIZE_LIMIT','STORAGE_BACKEND',
                'STORAGE_FILE_BACKEND_PATH','TENANT_ID','SERVER_REGION','STORAGE_S3_REGION','STORAGE_S3_BUCKET'),
    'auth': ('API_EXTERNAL_URL','GOTRUE_LOG_LEVEL','GOTRUE_DB_DRIVER',
             'GOTRUE_DB_DATABASE_URL','GOTRUE_SITE_URL','GOTRUE_JWT_SECRET'),
}

def migration_plan(args, project, network, network_id, env):
    # Parse the pinned CLI's *full* ordered argv; do not forward arbitrary Docker options.
    require(bool(re.fullmatch(r'closet-acceptance-[0-9a-f]{16}',project)), 'MIGRATION_SHAPE')
    require(args[:3]==['run','--rm','--network'] and len(args)>4 and args[3] in (network,network_id), 'MIGRATION_SHAPE')
    for role,cmd in MIGRATIONS.items():
        keys=MIGRATION_ENV[role]
        envflags=[v for key in keys for v in ('-e',key)]
        labels=['--label','com.supabase.cli.project='+project,'--label','com.docker.compose.project='+project]
        ref=IMAGES[role]['reference']
        expected=['run','--rm','--network',args[3],'--add-host','host.docker.internal:host-gateway',*envflags,*labels,ref,*cmd]
        if args!=expected:
            continue
        vals={key:env.get(key,'') for key in keys}
        d=urlsplit(vals['DATABASE_URL' if role=='storage' else 'GOTRUE_DB_DATABASE_URL'])
        require(d.scheme in ('postgres','postgresql') and d.hostname=='supabase_db_'+project and
                d.port==5432 and d.path=='/postgres' and d.username=='supabase_'+role+'_admin' and bool(d.password) and
                not d.query and not d.fragment,'MIGRATION_DB_SCOPE')
        if role=='storage':
            require(vals['STORAGE_BACKEND']=='file' and vals['STORAGE_FILE_BACKEND_PATH']=='/mnt' and
                    vals['DB_INSTALL_ROLES']=='false','MIGRATION_SHAPE')
        else:
            require(vals['API_EXTERNAL_URL'] in (HOST+'/auth/v1','http://localhost:54321/auth/v1') and
                    vals['GOTRUE_SITE_URL']=='http://127.0.0.1:3000' and vals['GOTRUE_DB_DRIVER']=='postgres','MIGRATION_AUTH_SCOPE')
        # Drop the host-gateway alias; jobs use only project network DNS. No host mounts or published ports.
        scoped=['run','--rm','--pull=never','--network',network,*envflags,*labels,ref,*cmd]
        return role,scoped,{**vals,'PATH':'/usr/bin:/bin','HOME':env['HOME']}
    raise RuntimeError('MIGRATION_SHAPE')

def guarded_migration(args,project,net,netid):
    role,scoped,vals=migration_plan(args,project,net,netid,os.environ)
    marks=Path(os.environ['QUAL_STARTS']).with_name('migration-receipts')
    seen=marks.read_text().splitlines() if marks.exists() else []
    require(seen==([] if role=='storage' else ['storage:attempt','storage:ok']),'MIGRATION_ORDER')
    require(docker('image','inspect','--format','{{.Id}} {{.Os}}/{{.Architecture}}',IMAGES[role]['reference'])==
            IMAGES[role]['config_digest']+' linux/amd64','MIGRATION_IMAGE')
    with marks.open('a',encoding='ascii') as f:f.write(role+':attempt'+chr(10))
    trace('MIGRATION_'+role.upper())
    docker(*scoped,limit=80,env=vals)
    with marks.open('a',encoding='ascii') as f:f.write(role+':ok'+chr(10))

def container_wrapper(args):
    # Force local-only Docker. No implicit pulls, arbitrary run, or unverified start.
    project=os.environ['QUAL_PROJECT']; net=os.environ['QUAL_NETWORK']; netid=os.environ['QUAL_NETWORK_ID']
    trace('PROXY_ENTERED')
    require(bool(args),'EMPTY_DOCKER_COMMAND')
    if args[:2]==['image','inspect']: trace('CACHE_INSPECT')
    if args[0]=='run':
        guarded_migration(args,project,net,netid)
        return
    if args[0] in ('pull','build','compose','context','load','import','plugin','login') or args[:2] in (['image','pull'],['container','run'],['container','start'],['container','create']):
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
            require(starts.with_name('migration-receipts').read_text().splitlines()==
                    ['storage:attempt','storage:ok','auth:attempt','auth:ok'],'MIGRATION_RECEIPTS')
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
            stage='STORAGE_DB_INSPECT'
            # Scope the one catalog input to the already validated disposable DB.
            db_name='supabase_db_'+project
            db=json.loads(docker('inspect',db_name))
            stage='STORAGE_DB_SCOPE'
            require(len(db)==1 and validate(db[0],project,network,nid,True)=='db','STORAGE_DB_IDENTITY')
            stage='STORAGE_MODULE_LOAD'
            sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'signed-storage-review'))
            from storage_lane import supervise
            stage='DISPOSABLE_SIGNED_STORAGE'
            browser_root=Path(sys.argv[3]).resolve()
            roster=[]
            for width in (320,390,430):
                b={'email':f'closet-{secrets.token_hex(12)}@example.test','password':secrets.token_urlsafe(36)}
                enrolled=auth_request(opener,'/signup',anon,b)
                identity=enrolled['user']['id']
                require(bool(re.fullmatch(r'[a-f0-9-]{36}',identity)) and identity!=user['id']
                        and all(row['owner']!=identity for row in roster),'BROWSER_FIXTURE_OWNER')
                roster.append({'width':width,'owner':identity,'credentials':b})
            supervise(owner=user['id'],body=body,anon=anon,db_id=db[0]['Id'],
                      sql_directory=Path(sys.argv[2])/'supabase',browser_root=browser_root,roster=roster)
            live()
            success=True
        except (RuntimeError,KeyError,ValueError,OSError,ImportError,subprocess.SubprocessError):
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
                    for chain,rule in reversed(applied):
                        command([*fw,'-D',chain,*rule])
                        checked=subprocess.run([*fw,'-C',chain,*rule],timeout=10,capture_output=True)
                        require(checked.returncode==1,'FIREWALL_CLEANUP_READBACK')
                except Exception: clean=False
            if not clean: print('HOLD CLEANUP_NOT_VERIFIED')
            elif created and started: print('STACK_CLEANUP_VERIFIED containers=0 volumes=0 networks=0 scoped_rules=0')
            if success and clean:
                print('DISPOSABLE_SIGN_IN_OK roles=6 ordered_migrations=2 loopback=true')
                print('SCOPED_CLEANUP_OK CHROMIUM=THREE_WIDTHS JPEG_REJECTIONS=PASS FIFTH_ROLLBACK=NOT_RERUN')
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
