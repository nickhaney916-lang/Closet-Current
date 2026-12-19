"""Build the exact, atomic, explicitly disposable backup catalog input."""
import hashlib
from pathlib import Path

SQL_PINS = (
    ("cloud-backup.sql", "56d91feb372c202d01eca0f70aff8f9a20b0ae6ef4b4028711a497fa22039965"),
    ("cloud-backup-active-session.sql", "6641fff8166f88c663d2d242f2aef1ccc35b5ec0530b8fec6a7a91cd49f2ab3f"),
)

PRE = b"""
do $fixture$
begin
 if current_setting('server_version_num') <> '170012'
 or current_database() <> 'postgres' or current_user <> 'postgres'
 or inet_server_addr() is not null
 or to_regclass('auth.sessions') is null
 or to_regclass('storage.objects') is null
 or to_regclass('public.closet_backups') is not null
 or to_regnamespace('closet_authz') is not null
 or exists (select from storage.buckets where id = 'closet-private')
 then raise exception 'Disposable catalog precondition failed'; end if;
end $fixture$;
"""

POST = b"""
do $fixture$
begin
 if not exists (
    select from storage.buckets where id = 'closet-private' and public is false
    and file_size_limit = 8388608 and allowed_mime_types = array['image/jpeg']
 )
 or (select count(*) from pg_class where oid in
      ('public.closet_backups'::regclass, 'storage.objects'::regclass) and relrowsecurity) <> 2
 or (select count(*) from pg_policies where
      (schemaname, tablename, policyname, permissive) in (
       ('public', 'closet_backups', 'closet_backup_owner', 'PERMISSIVE'),
       ('public', 'closet_backups', 'closet_backup_active_session', 'RESTRICTIVE'),
       ('storage', 'objects', 'closet_photos_read', 'PERMISSIVE'),
       ('storage', 'objects', 'closet_photos_insert', 'PERMISSIVE'),
       ('storage', 'objects', 'closet_photos_update', 'PERMISSIVE'),
       ('storage', 'objects', 'closet_photos_delete', 'PERMISSIVE'),
       ('storage', 'objects', 'closet_photos_active_session', 'RESTRICTIVE')
      ) and roles = array['authenticated']::name[]) <> 7
 or has_table_privilege('anon', 'public.closet_backups', 'SELECT')
 or has_table_privilege('anon', 'public.closet_backups', 'INSERT')
 or has_function_privilege('anon', 'public.save_closet_backup(bigint,jsonb)', 'EXECUTE')
 or not has_function_privilege('authenticated', 'public.save_closet_backup(bigint,jsonb)', 'EXECUTE')
 or has_function_privilege('anon', 'closet_authz.active_session()', 'EXECUTE')
 or not has_function_privilege('authenticated', 'closet_authz.active_session()', 'EXECUTE')
 or (select prosecdef from pg_proc where oid = 'public.save_closet_backup(bigint,jsonb)'::regprocedure)
 or not (select prosecdef from pg_proc where oid = 'closet_authz.active_session()'::regprocedure)
 then raise exception 'Disposable catalog readback failed'; end if;
end $fixture$;
notify pgrst, 'reload schema';
"""

def compose(sql_directory):
    sql_directory = Path(sql_directory)
    found = []
    for file, digest in SQL_PINS:
        path = sql_directory / file
        if path.is_symlink() or not path.is_file():
            raise ValueError("Missing regular pinned SQL input")
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("SQL input hash mismatch")
        found.append(data)
    base, active = found
    start = b"begin;\n"
    end = b"\ncommit;\n"
    offset = active.find(start)
    if offset < 0 or not active.endswith(end):
        raise ValueError("Pinned transaction envelope differs")
    # Only peel the known inner BEGIN/COMMIT of the second input. The outer
    # transaction makes both SQL files and catalog assertions atomic together.
    return b"begin;\n" + PRE + base + b"\n" + active[:offset] + active[offset + len(start):-len(end)] + b"\n" + POST + b"commit;\n"
