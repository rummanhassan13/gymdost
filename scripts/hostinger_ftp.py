#!/usr/bin/env python3
"""
Puts the finished server (.next/standalone) on Hostinger over FTP. Used by .github/workflows/hostinger.yml; needs only Python 3.

  python3 scripts/hostinger_ftp.py check           signs in and finds the app's folder; changes nothing
  python3 scripts/hostinger_ftp.py put             uploads what changed, asks for a restart, tidies up, waits for the new version

Settings (environment): FTP_SERVER, FTP_USERNAME, FTP_PASSWORD, APP_URL, and if needed HOSTINGER_APP_DIR.

How it stays safe:
- The connection is encrypted (FTP over TLS). The password is never sent to a server that can't do that.
- It only touches a folder where a Next.js server already runs (server.js and .next/BUILD_ID are there). Anything else stops it.
- Each file goes up under a temporary name first, so nobody is ever served half a file.
- It removes only files that an earlier run of this script put there (it keeps a list), never Hostinger's own files or settings.
"""
import ftplib, hashlib, io, json, os, posixpath, queue, re, socket, ssl, sys, threading, time, urllib.request
from pathlib import Path
from urllib.parse import urlparse

LOCAL = Path(os.environ.get("LOCAL_DIR", ".next/standalone"))
LIST = ".nafaro-files.json"
CONNECTIONS = int(os.environ.get("FTP_CONNECTIONS", "4"))
LAST = ("server.js", "package.json", ".next/BUILD_ID", ".next/required-server-files.json")


class Stop(Exception):
    """Something a person has to look at. The message says what."""


class FTP(ftplib.FTP_TLS):
    """Many servers want the file connection to continue the sign-in's encrypted session, which Python doesn't do by itself."""
    def ntransfercmd(self, cmd, rest=None):
        conn, size = ftplib.FTP.ntransfercmd(self, cmd, rest)
        if self._prot_p:
            conn = self.context.wrap_socket(conn, server_hostname=self.host, session=self.sock.session)
        return conn, size


def need(name):
    v = os.environ.get(name, "").strip()
    if not v:
        raise Stop(f"The secret {name} is empty.")
    return v


def server():
    """Accepts "ftp://1.2.3.4", "1.2.3.4" and "1.2.3.4:21"."""
    v = re.sub(r"^ftps?://", "", need("FTP_SERVER")).strip("/")
    host, _, port = v.partition(":")
    return host, int(port or os.environ.get("FTP_PORT") or 21)


_verified = {}


def connect():
    host, port = server()
    # First with a full check of the server's certificate. Hostinger's FTP address is often a bare number, which no certificate
    # names; then the connection is still encrypted, but nobody vouches for the server, just as in FileZilla's question.
    for strict in ([True, False] if _verified.get("ok") is None else [_verified["ok"]]):
        ctx = ssl.create_default_context()
        if not strict:
            ctx.check_hostname, ctx.verify_mode = False, ssl.CERT_NONE
        ftp = FTP(context=ctx, timeout=60)
        try:
            ftp.connect(host, port)
            ftp.auth()
        except ssl.SSLCertVerificationError:
            ftp.close()
            if strict:
                print("The server's certificate doesn't name this address, so the connection is encrypted but the server isn't checked.")
                continue
            raise
        except ftplib.error_perm:
            ftp.close()
            raise Stop("The FTP server doesn't offer an encrypted connection, so nothing was sent.")
        except (socket.gaierror, OSError) as e:
            ftp.close()
            raise Stop(f"Couldn't reach the FTP server. Check FTP_SERVER: it is the \"FTP IP\" or host name in hPanel, without a folder. ({type(e).__name__})")
        _verified["ok"] = strict
        try:
            ftp.login(need("FTP_USERNAME"), need("FTP_PASSWORD"))
        except ftplib.error_perm:
            ftp.close()
            raise Stop("The FTP server refused the user name or password. Check FTP_USERNAME and FTP_PASSWORD.")
        ftp.prot_p()
        ftp.voidcmd("TYPE I")
        return ftp
    raise Stop("Couldn't open an encrypted connection.")


def size(ftp, path):
    try:
        return ftp.size(path)
    except ftplib.error_perm:
        return None


def runs_next(ftp, folder):
    return size(ftp, posixpath.join(folder, "server.js")) and size(ftp, posixpath.join(folder, ".next/BUILD_ID"))


def find_folder(ftp):
    """The folder of the running app. Hostinger keeps it outside public_html; where the FTP account starts differs."""
    wanted = os.environ.get("HOSTINGER_APP_DIR", "").strip().rstrip("/")
    if wanted:
        tries = [wanted]
    else:
        name = urlparse(need("APP_URL")).hostname or ""
        homes = ["", f"domains/{name}", "..", f"../domains/{name}"]
        start = ftp.pwd()
        tries = [posixpath.normpath(posixpath.join(start, h, d)) for h in homes for d in ("hbuilds/current/nodejs", "nodejs")]
    for t in dict.fromkeys(tries):
        if runs_next(ftp, t):
            return t
    print("Looked in:", *dict.fromkeys(tries), sep="\n  ")
    raise Stop("Couldn't find the running app over FTP, so nothing was changed. Make the app once in hPanel first (docs/HOSTINGER.md, step 3). "
               "If it is there, the FTP account may be limited to public_html: use the main account shown under FTP Accounts, or set the variable HOSTINGER_APP_DIR to the folder that holds server.js.")


def local_files():
    if not (LOCAL / "server.js").exists():
        raise Stop(f"{LOCAL}/server.js isn't there. Run npm run build:server first.")
    out = {}
    # Next.js leaves a few links to other folders in there. FTP can't make links, so what they point to is uploaded in their place.
    for p in sorted(Path(d) / n for d, _, names in os.walk(LOCAL, followlinks=True) for n in names):
        rel = p.relative_to(LOCAL).as_posix()
        if not p.is_file() or rel.split("/")[0].startswith(".env"):  # settings live in hPanel, never in the upload
            continue
        out[rel] = hashlib.sha256(p.read_bytes()).hexdigest()
    return out


def read_list(ftp, folder):
    buf = io.BytesIO()
    try:
        ftp.retrbinary(f"RETR {folder}/{LIST}", buf.write)
        return json.loads(buf.getvalue())
    except (ftplib.error_perm, ValueError):
        return {}


def store(ftp, folder, rel, data):
    path = f"{folder}/{rel}"
    ftp.storbinary(f"STOR {path}.new", io.BytesIO(data))
    try:
        ftp.rename(f"{path}.new", path)
    except ftplib.error_perm:  # some servers don't rename over a file that exists
        ftp.delete(path)
        ftp.rename(f"{path}.new", path)


def make_folders(ftp, folder, files):
    for d in sorted({posixpath.dirname(f[:i] + "x") for f in files for i in [j + 1 for j, c in enumerate(f) if c == "/"]}):
        try:
            ftp.mkd(f"{folder}/{d}")
        except ftplib.error_perm:
            pass  # there already


def upload(folder, files, finished):
    todo, failed, lock = queue.Queue(), [], threading.Lock()
    for f in files:
        todo.put((f, 0))

    def work():
        ftp = None
        while not failed:
            try:
                f, tries = todo.get_nowait()
            except queue.Empty:
                break
            try:
                ftp = ftp or connect()
                store(ftp, folder, f, (LOCAL / f).read_bytes())
                with lock:
                    finished.append(f)
                    if len(finished) % 200 == 0:
                        print(f"  {len(finished)} of {len(files)}", flush=True)
            except (ftplib.Error, OSError, EOFError, Stop) as e:
                if ftp:
                    ftp.close()
                ftp = None
                if tries >= 4:
                    failed.append(f"{f}: {e}")
                else:
                    todo.put((f, tries + 1))
                    time.sleep(2 * (tries + 1))
        if ftp:
            try:
                ftp.quit()
            except (ftplib.Error, OSError, EOFError):
                ftp.close()

    threads = [threading.Thread(target=work) for _ in range(min(CONNECTIONS, len(files)))]
    [t.start() for t in threads]
    [t.join() for t in threads]
    if len(finished) < len(files):
        raise Stop(f"The upload stopped at {failed[0] if failed else 'an unknown file'}. The new version hasn't been started. Run the workflow again: it goes on where it stopped.")


def answer():
    try:
        req = urllib.request.Request(need("APP_URL").rstrip("/") + f"/api/health?{time.time():.0f}", headers={"cache-control": "no-cache", "user-agent": "nafaro-deploy"})
        with urllib.request.urlopen(req, timeout=20) as r:
            return json.loads(r.read())
    except (OSError, ValueError):
        return {}


def put():
    files = local_files()
    ftp = connect()
    folder = find_folder(ftp)
    old = read_list(ftp, folder)
    changed = [f for f in files if old.get(f) != files[f]]
    gone = [f for f in old if f not in files]
    print(f"{len(files)} files in this version: {len(changed)} to upload, {len(gone)} to remove.", flush=True)
    if changed:
        make_folders(ftp, folder, changed)
        ftp.close()  # it would time out while the others work
        first = [f for f in changed if f not in LAST]
        if first:
            finished = []
            try:
                upload(folder, first, finished)
            except Stop:
                ftp = connect()
                store(ftp, folder, LIST, json.dumps({**old, **{f: files[f] for f in finished}}).encode())
                raise
        ftp = connect()
        for f in LAST:
            if f in changed:
                store(ftp, folder, f, (LOCAL / f).read_bytes())
    # Until the old files are removed the list names both, so a run that stops here forgets nothing.
    store(ftp, folder, LIST, json.dumps({**{f: old[f] for f in gone}, **files}).encode())
    make_folders(ftp, folder, ["tmp/restart.txt"])
    store(ftp, folder, "tmp/restart.txt", f"{time.time()}\n".encode())
    print("Uploaded. Asked for a restart; waiting for the new version to answer.", flush=True)

    want, last, up = os.environ.get("BUILD_VERSION", ""), {}, False
    for _ in range(int(os.environ.get("WAIT_ROUNDS", "24"))):
        last = answer()
        up = last.get("ok") is True and (not want or last.get("version") == want)
        if up:
            break
        time.sleep(5)
    if not up:
        if last.get("ok"):
            raise Stop("The files are up, but the old version still answers. In hPanel open the app's menu next to Redeploy and press Restart (not Redeploy, which would bring the old upload back).")
        raise Stop("The files are up, but the site doesn't answer at /api/health. Look at the app's runtime log in hPanel. To go back, press Redeploy there: it builds the version you uploaded by hand.")
    print("The new version is online.")

    ftp.close()
    ftp = connect()
    for f in gone:
        try:
            ftp.delete(f"{folder}/{f}")
        except ftplib.error_perm:
            pass
    store(ftp, folder, LIST, json.dumps(files).encode())
    ftp.quit()


def check():
    ftp = connect()
    print("Signed in. The app is in", find_folder(ftp))
    ftp.quit()


if __name__ == "__main__":
    try:
        {"check": check, "put": put}[sys.argv[1] if len(sys.argv) > 1 else ""]()
    except KeyError:
        sys.exit(__doc__)
    except Stop as e:
        print(f"::error::{e}")
        sys.exit(1)
