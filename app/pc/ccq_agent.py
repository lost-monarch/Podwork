#!/usr/bin/env python3
"""ccq_agent.py: runs on the PC (inside WSL). Receives jobs from the server and the Mac, and runs one at a time.

Each sender's SSH key is tied to this script, so that key can only send the commands below. The key's line
names the sender ("server" or "mac"), and a sender can only touch its own jobs: j... or m...
Every reply is one line of JSON, except "get", which streams the result archive.
"""
import ctypes, fcntl, glob, hashlib, io, json, os, re, secrets, shlex, shutil, signal, subprocess, sys, tarfile, time
from pathlib import Path

VERSION = 10                                  # goes up by one with every release; the Mac app reads this line

HOME = Path(os.environ.get("CCQ_AGENT_HOME", Path.home() / "ccq"))
JOBS = HOME / "jobs"
ID_RE = re.compile(r"^[jm][0-9]+-[0-9a-f]{6}$")
PREFIX = {"server": "j", "mac": "m"}
SENDER = None                                 # set in main from the key's line
ACTIVE = {"waiting", "running"}
FINAL = {"done", "failed", "cancelled", "interrupted"}
SKIP = re.compile(r"\.tmp(\.\d+)?$")          # program scratch files that aren't worth copying back


def config():
    cfg = {"orca": "/opt/orca/orca", "python": str(HOME / "venv/bin/python"), "nice": 10}
    f = HOME / "agent.json"
    if f.exists():
        cfg.update(json.loads(f.read_text()))
    return cfg


def write_json(path, data):
    tmp = path.with_name(f"{path.name}.{os.getpid()}.new")
    tmp.write_text(json.dumps(data))
    os.replace(tmp, path)


def file_sha(path):
    with open(path, "rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def job_dir(jid):
    if not ID_RE.match(jid):
        raise ValueError("bad job id")
    if SENDER and jid[0] != PREFIX[SENDER]:
        raise ValueError("that job belongs to another sender")
    return JOBS / jid


def proc_start(pid):
    """Start time of a process, so that a reused pid isn't mistaken for our job."""
    try:
        fields = Path(f"/proc/{pid}/stat").read_text().rsplit(")", 1)[1].split()
        return None if fields[0] == "Z" else fields[19]      # Z: it has ended
    except (OSError, IndexError):
        return None


def read_status(d):
    f = d / "status.json"
    if not f.exists():
        return {"state": "received"} if d.exists() else {"state": "unknown"}
    st = json.loads(f.read_text())
    if st["state"] not in FINAL and proc_start(st["pid"]) != st["pid_start"]:
        st = json.loads(f.read_text())        # it may have finished between the two checks
        if st["state"] not in FINAL:
            st.update(state="interrupted", error="The PC restarted or the job's process was killed.")
            write_json(f, st)
    if st["state"] in ACTIVE:
        st["paused"] = (d / "paused").exists()
    return st


def all_status():
    """Every job on this PC, whoever sent it."""
    found = {}
    for d in JOBS.iterdir():
        if ID_RE.match(d.name):
            try:
                found[d.name] = read_status(d)
            except (OSError, ValueError, KeyError):
                pass                          # it was being deleted
    return found


# ---------- commands a sender can use ----------

def cmd_ping():
    cfg, states = config(), [s["state"] for s in all_status().values()]
    seen = HOME / "orca_version"
    return {"ok": True, "version": VERSION, "busy": "running" in states, "waiting": states.count("waiting"),
            "orca_version": seen.read_text() if seen.exists() else None,
            "cores": os.cpu_count(), "free_gb": shutil.disk_usage(HOME).free // 10**9,
            "orca": os.access(cfg["orca"], os.X_OK), "python": os.access(cfg["python"], os.X_OK)}


def cmd_put(jid, sha):
    """Store a job. Only confirms once the checksum matches and it is safely in place."""
    d = job_dir(jid)
    if (d / "sha").exists() and (d / "sha").read_text() == sha:
        while sys.stdin.buffer.read(1 << 20):
            pass
        return {"received": jid, "sha256": sha}
    tmp = JOBS / f".{jid}.{os.getpid()}"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir(parents=True)
    try:
        h = hashlib.sha256()
        with open(tmp / "in.tar", "wb") as f:
            while chunk := sys.stdin.buffer.read(1 << 20):
                h.update(chunk)
                f.write(chunk)
        if h.hexdigest() != sha:
            return {"error": "checksum mismatch, the upload was damaged or cut short"}
        with tarfile.open(tmp / "in.tar") as t:
            t.extractall(tmp / "work", filter="data")
        (tmp / "in.tar").unlink()
        os.replace(tmp / "work/.ccq-job.json", tmp / "job.json")
        (tmp / "sha").write_text(sha)
        os.replace(tmp, d)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return {"received": jid, "sha256": h.hexdigest()}


def cmd_start(jid):
    d = job_dir(jid)
    if not (d / "sha").exists():
        return {"error": "job not on this PC"}
    with open(HOME / "update.lock", "a") as updating, open(d / "lock", "w") as lock:
        fcntl.flock(updating, fcntl.LOCK_SH)  # no job starts in the middle of an update
        fcntl.flock(lock, fcntl.LOCK_EX)      # asking twice never starts a job twice
        if not (d / "status.json").exists():
            with open(d / "runner.log", "ab") as log:
                p = subprocess.Popen([sys.executable, os.path.abspath(__file__), "_run", jid],
                                     stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                     start_new_session=True, close_fds=True)
            write_json(d / "status.json", {"state": "waiting", "pid": p.pid, "pid_start": proc_start(p.pid),
                                           "since": time.time(), "updated": time.time(), "progress": {}})
    for _ in range(15):                       # usually it starts at once, so say so
        if read_status(d)["state"] != "waiting":
            break
        time.sleep(0.1)
    return read_status(d)


def cmd_status(jid):
    return read_status(job_dir(jid))


def cmd_tail(jid):
    d = job_dir(jid)
    main = json.loads((d / "job.json").read_text())["main"]
    out = d / "work" / (Path(main).stem + ".out")
    if not out.exists():
        return {"text": ""}
    with open(out, "rb") as f:
        f.seek(max(0, out.stat().st_size - 4000))
        return {"text": f.read().decode(errors="replace")}


def cmd_cancel(jid):
    d = job_dir(jid)
    if read_status(d)["state"] in ACTIVE:
        (d / "cancel").touch()                # the runner sees this and stops the program
    return read_status(d)


def cmd_pause(jid):
    (job_dir(jid) / "paused").touch()         # the runner freezes the program within a second
    return read_status(job_dir(jid))


def cmd_resume(jid):
    (job_dir(jid) / "paused").unlink(missing_ok=True)
    return read_status(job_dir(jid))


# ---------- sleep: a small helper in Windows (ccq_sleep.ps1) does the actual work ----------

HELPER = "/mnt/c/Users/*/ccq/helper.json"


def helper():
    """The helper's latest report, once it has proved it's running. None if it isn't.
    Counts its rounds instead of comparing clocks, because WSL's clock can be wrong after sleep."""
    files = glob.glob(os.environ.get("CCQ_HELPER", HELPER))
    if not files:
        return None, None
    f, first = Path(max(files, key=os.path.getmtime)), None
    for _ in range(80):
        try:
            h = json.loads(f.read_text())
            first = h["tick"] if first is None or h["tick"] < first else first
            if h["tick"] >= first + 2:
                return h, f.parent
        except (OSError, ValueError):
            pass                              # it was being replaced
        time.sleep(0.5)
    return None, None


def cmd_power():
    h, _ = helper()
    return {"resumed": h["resumed"], "awake_for": h["awake_for"]} if h else {"error": "the sleep helper isn't running in Windows"}


def cmd_load():
    """How busy the whole PC is, Windows programs included. Takes 2 to 8 seconds."""
    files = glob.glob(os.environ.get("CCQ_HELPER", HELPER))
    if not files:
        return {"error": "the helper isn't running in Windows"}
    where, ask = Path(max(files, key=os.path.getmtime)).parent, secrets.token_hex(4)
    tmp = where / f"load.request.{ask}"
    tmp.write_text(json.dumps({"id": ask}))
    os.replace(tmp, where / "load.request")
    end = time.monotonic() + 9
    while time.monotonic() < end:
        time.sleep(0.2)
        try:
            r = json.loads((where / "load.result").read_text())
        except (OSError, ValueError):
            continue
        if r.get("id") == ask:
            if "error" in r:
                return {"error": r["error"]}
            return {"cpu": r["cpu"], "top": [list(p) for p in zip(r["names"], r["shares"])]}
    (where / "load.request").unlink(missing_ok=True)
    return {"error": "the helper in Windows didn't answer"}


def cmd_sleep(resumed, idle):
    """Ask Windows to sleep. If it works, the server sees this connection drop."""
    ask = {"id": secrets.token_hex(4), "resumed": int(resumed), "idle": int(idle)}
    if any(s["state"] in ACTIVE for s in all_status().values()):
        return {"in_use": "a job is running"}
    h, where = helper()
    if not h:
        return {"error": "the sleep helper isn't running in Windows"}
    tmp = where / "sleep.request.new"
    tmp.write_text(json.dumps(ask))
    os.replace(tmp, where / "sleep.request")
    for _ in range(90):
        time.sleep(0.5)
        try:
            r = json.loads((where / "sleep.result").read_text())
        except (OSError, ValueError):
            continue
        if r.pop("id") == ask["id"]:
            return r
    (where / "sleep.request").unlink(missing_ok=True)
    return {"error": "the sleep helper didn't answer"}


def cmd_pack(jid):
    d = job_dir(jid)
    if read_status(d)["state"] not in FINAL:
        return {"error": "job hasn't finished"}
    with tarfile.open(d / "out.tar.new", "w") as t:
        for f in sorted((d / "work").rglob("*")):
            if f.is_file() and not f.is_symlink() and not SKIP.search(f.name):
                t.add(f, f.relative_to(d / "work"))
        if (d / "runner.log").stat().st_size:
            t.add(d / "runner.log", "ccq-runner.log")
    os.replace(d / "out.tar.new", d / "out.tar")
    return {"sha256": file_sha(d / "out.tar"), "size": (d / "out.tar").stat().st_size}


def cmd_get(jid):
    with open(job_dir(jid) / "out.tar", "rb") as f:
        shutil.copyfileobj(f, sys.stdout.buffer, 1 << 20)


def cmd_forget(jid):
    d = job_dir(jid)
    if d.exists() and read_status(d)["state"] in ACTIVE:
        return {"error": "job is still running or waiting"}
    shutil.rmtree(d, ignore_errors=True)
    return {"forgotten": jid}


# ---------- updating this script ----------

UPDATE_FILES = {"ccq_agent.py", "ccq_sleep.ps1"}


def ask_agent(path, *args):
    """Run a copy of this script the way SSH does and return its reply."""
    env = dict(os.environ, SSH_ORIGINAL_COMMAND=" ".join(args), CCQ_AGENT_HOME=str(HOME))
    try:
        p = subprocess.run([sys.executable, str(path), "mac"], env=env, stdin=subprocess.DEVNULL,
                           capture_output=True, timeout=20)
        reply = json.loads(p.stdout)
        return reply if isinstance(reply, dict) else {}
    except (OSError, ValueError, subprocess.TimeoutExpired):
        return {}


def answers(path, version):
    """It must answer, and still be able to take the next update."""
    ping = ask_agent(path, "ping")
    return (ping.get("ok") is True and ping.get("version") == version
            and str(ask_agent(path, "update", "0").get("error")).startswith("checksum mismatch"))


def write_synced(path, data):
    with open(path, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())


def helper_matches(new):
    """Whether the helper installed in Windows is this one. This script never changes files in Windows."""
    files = glob.glob(os.environ.get("CCQ_HELPER", HELPER))
    try:
        have = (Path(max(files, key=os.path.getmtime)).parent / "files/ccq_sleep.ps1").read_bytes()
    except (OSError, ValueError):
        return False
    return have.replace(b"\r", b"") == new.replace(b"\r", b"")


def cmd_update(sha):
    """Replace this script with a newer one, sent as a tar of UPDATE_FILES. Keeps the old one beside it."""
    if SENDER == "server":
        return {"error": "only the Mac can send updates"}
    data = sys.stdin.buffer.read(5_000_001)
    if len(data) > 5_000_000:
        return {"error": "too large for an update"}
    if hashlib.sha256(data).hexdigest() != sha:
        return {"error": "checksum mismatch, the upload was damaged or cut short"}
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        members = t.getmembers()
        if sorted(m.name for m in members) != sorted(UPDATE_FILES) or not all(m.isreg() for m in members):
            return {"error": "an update must hold exactly these files: " + ", ".join(sorted(UPDATE_FILES))}
        new = {m.name: t.extractfile(m).read() for m in members}
    found = re.search(rb"^VERSION = (\d+)\b", new["ccq_agent.py"], re.M)
    if not found:
        return {"error": "the new version has no version number"}
    version = int(found[1])
    if version < VERSION:
        return {"error": f"the PC already has version {VERSION}, which is newer than {version}"}
    me = Path(__file__).resolve()
    trial, old = me.with_name("ccq_agent.new.py"), me.with_name("ccq_agent.old.py")
    with open(HOME / "update.lock", "a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {"error": "busy: a job is starting or another update is running"}
        if any(s["state"] in ACTIVE for s in all_status().values()):
            return {"error": "busy: a job is running or waiting"}
        try:
            write_synced(trial, new["ccq_agent.py"])
            if not answers(trial, version):
                return {"error": "the new version didn't work here, so nothing was changed"}
            before = me.read_bytes()
            write_synced(old, before)
            os.replace(trial, me)
            if not answers(me, version):
                write_synced(trial, before)
                os.replace(trial, me)
                return {"error": "the new version stopped working once installed, so the old one was put back"}
        finally:
            trial.unlink(missing_ok=True)
    return {"updated": version, "helper": "ok" if helper_matches(new["ccq_sleep.ps1"]) else "needs setup"}


# ---------- progress ----------

class Progress:
    """Reads new output as it appears and keeps a short summary."""
    CCQ = re.compile(r"^CCQ_PROGRESS\s+(\d+)\s*/\s*(\d+)\s*(.*)")
    VERSION = re.compile(r"\s*Program Version\s+(\S+)")
    CYCLE = re.compile(r"GEOMETRY OPTIMIZATION CYCLE\s+(\d+)")
    MAXIT = re.compile(r"Max\. no of cycles\s+MaxIter\s*\.+\s*(\d+)")
    SCF = re.compile(r"SCF CONVERGED AFTER\s+(\d+)\s+CYCLES")
    ENERGY = re.compile(r"FINAL SINGLE POINT ENERGY\s+(-?\d+\.\d+)")
    DISP = re.compile(r"displaced geometry\s+(\d+)\s+\(of\s+(\d+)\)")
    TARGET = re.compile(r"^\s*(Energy change|RMS gradient|MAX gradient|RMS step|MAX step)\s.*\b(YES|NO)\s*$")

    def __init__(self, path, engine):
        self.path, self.engine, self.pos, self.rest = path, engine, 0, ""
        self.data, self.targets, self.normal_end = {}, {}, False

    def update(self):
        try:
            with open(self.path, "rb") as f:
                f.seek(self.pos)
                while chunk := f.read(1 << 22):
                    self.pos += len(chunk)
                    lines = (self.rest + chunk.decode(errors="replace")).split("\n")
                    self.rest = lines.pop()
                    for line in lines:
                        self.line(line)
        except FileNotFoundError:
            pass
        return self.data

    def line(self, s):
        d = self.data
        if m := self.CCQ.match(s):
            d.update(done=int(m[1]), total=int(m[2]), stage=m[3].strip()[:60])
        if self.engine != "orca":
            return
        if m := self.CYCLE.search(s):
            self.targets = {}
            d["step"] = int(m[1])
            d["stage"] = "Optimizing geometry"
        elif m := self.MAXIT.search(s):
            d["step_limit"] = int(m[1])
        elif m := self.SCF.search(s):
            d["scf"] = int(m[1])
        elif m := self.ENERGY.search(s):
            d["energy"] = float(m[1])
        elif m := self.TARGET.match(s):
            self.targets[m[1]] = m[2] == "YES"
            d["met"], d["targets"] = sum(self.targets.values()), len(self.targets)
        elif m := self.VERSION.match(s):
            d["version"] = m[1]
        elif m := self.DISP.search(s):
            d.update(done=int(m[1]), total=int(m[2]), stage="Calculating frequencies")
        elif "THE OPTIMIZATION HAS CONVERGED" in s:
            for k in ("step", "step_limit", "met", "targets"):
                d.pop(k, None)
            d["stage"] = "Geometry converged, working on the rest"
        elif "ORCA SCF RESPONSE CALCULATION" in s and "step" not in d:
            d["stage"] = "Response calculation, for frequencies or properties"
        elif "did not converge but reached the maximum number" in s:
            d["warning"] = "The geometry optimization hit its step limit before converging."
        elif "ORCA TERMINATED NORMALLY" in s:
            self.normal_end = True


def signal_all(sid, sig):
    """Signal every process of the job. MPI helpers leave the process group but keep the session."""
    hit = 0
    for p in Path("/proc").iterdir():
        if p.name.isdigit():
            try:
                if int((p / "stat").read_text().rsplit(")", 1)[1].split()[3]) == sid:
                    os.kill(int(p.name), sig)
                    hit += 1
            except (OSError, IndexError):
                pass
    return hit


def wait_for_turn(d, st):
    """One job at a time on this PC, oldest first. Returns the lock, or None if cancelled while waiting."""
    lock = open(HOME / "run.lock", "w")
    while not (d / "cancel").exists():
        def ahead(name, s):
            return s["state"] == "waiting" and (s["since"], name) < (st["since"], d.name) and not s["paused"]
        if not (d / "paused").exists() and not any(ahead(*x) for x in all_status().items()):
            try:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                return lock                   # held until this process ends, however it ends
            except BlockingIOError:
                pass
        time.sleep(0.5)
    lock.close()


def run(jid):
    """Detached from SSH: runs the program and keeps status.json up to date."""
    d = job_dir(jid)
    with open(d / "lock", "w") as lock:       # wait until cmd_start has written the first status
        fcntl.flock(lock, fcntl.LOCK_EX)
    st, job, cfg = json.loads((d / "status.json").read_text()), json.loads((d / "job.json").read_text()), config()
    work, main, engine = d / "work", job["main"], job["engine"]
    out = work / (Path(main).stem + ".out")
    # In WSL, mpirun can hang while it looks for graphics hardware, so tell it not to look.
    env = dict(os.environ, PYTHONUNBUFFERED="1", HWLOC_COMPONENTS="-gl,-opencl")
    env.pop("DISPLAY", None)
    env.pop("WAYLAND_DISPLAY", None)
    if engine == "orca":                      # ORCA needs its full path to run in parallel
        cmd = [cfg["orca"], main]
        env.update(OMP_NUM_THREADS="1")
        orca_dir = str(Path(cfg["orca"]).parent)
        env["PATH"] = orca_dir + ":" + env["PATH"]
        env["LD_LIBRARY_PATH"] = orca_dir + ":" + env.get("LD_LIBRARY_PATH", "")
    else:
        cmd = [cfg["python"], main]
        n = str(job.get("cores") or os.cpu_count())
        env.update(OMP_NUM_THREADS=n, MKL_NUM_THREADS=n, OPENBLAS_NUM_THREADS=n)
    prog = Progress(out, engine)
    turn = wait_for_turn(d, st)
    if turn is None:
        st.update(state="cancelled", updated=time.time(), finished=time.time())
        return write_json(d / "status.json", st)
    st.update(state="running", started=time.time(), updated=time.time())
    write_json(d / "status.json", st)
    libc = ctypes.CDLL(None)
    def child():
        libc.prctl(1, signal.SIGKILL)         # if this runner is killed, the program goes too
        os.nice(int(cfg["nice"]))
    try:
        with open(out, "wb") as f:
            p = subprocess.Popen(cmd, cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=f,
                                 stderr=subprocess.STDOUT, start_new_session=True,
                                 preexec_fn=child)
        cancelled = paused = False
        while p.poll() is None:
            if (d / "cancel").exists() and not cancelled:
                cancelled = True
                signal_all(p.pid, signal.SIGTERM)
                signal_all(p.pid, signal.SIGCONT)
                paused = False
                kill_at = time.time() + 10
            if cancelled and time.time() > kill_at:
                signal_all(p.pid, signal.SIGKILL)
            if not cancelled and (d / "paused").exists() != paused:
                paused = not paused
                signal_all(p.pid, signal.SIGSTOP if paused else signal.SIGCONT)
            st.update(updated=time.time(), progress=prog.update(), paused=paused)
            write_json(d / "status.json", st)
            for _ in range(10):               # check often for the end, write only every 5 s
                if (p.poll() is not None or ((d / "cancel").exists() and not cancelled)
                        or (not cancelled and (d / "paused").exists() != paused)):
                    break
                time.sleep(0.5)
        signal_all(p.pid, signal.SIGKILL)     # leftover parallel helpers
        st["progress"], st["exit_code"] = prog.update(), p.returncode
        if prog.rest:
            prog.line(prog.rest)
        if v := st["progress"].get("version"):
            (HOME / "orca_version").write_text(v)
        if cancelled:
            st["state"] = "cancelled"
        elif p.returncode != 0:
            st.update(state="failed", error=f"{engine} stopped with exit code {p.returncode}")
        elif engine == "orca" and not prog.normal_end:   # ORCA can exit 0 after an error
            st.update(state="failed", error="ORCA ended without 'ORCA TERMINATED NORMALLY'")
        else:
            st["state"] = "done"
    except OSError as e:
        st.update(state="failed", error=f"Couldn't run {cmd[0]}: {e.strerror}")
    st.update(updated=time.time(), finished=time.time())
    write_json(d / "status.json", st)


COMMANDS = {"ping": (cmd_ping, 0), "put": (cmd_put, 2), "start": (cmd_start, 1), "status": (cmd_status, 1),
            "tail": (cmd_tail, 1), "cancel": (cmd_cancel, 1), "pack": (cmd_pack, 1), "get": (cmd_get, 1),
            "forget": (cmd_forget, 1),
            "pause": (cmd_pause, 1), "resume": (cmd_resume, 1),
            "power": (cmd_power, 0), "load": (cmd_load, 0), "update": (cmd_update, 1), "sleep": (cmd_sleep, 2)}


def main():
    global SENDER
    JOBS.mkdir(parents=True, exist_ok=True)
    if sys.argv[1:2] == ["_run"]:
        return run(sys.argv[2])
    if "SSH_ORIGINAL_COMMAND" in os.environ and sys.argv[1:2]:
        SENDER = sys.argv[1]
        if SENDER not in PREFIX:
            sys.exit("unknown sender")
    args = shlex.split(os.environ.get("SSH_ORIGINAL_COMMAND", "")) or sys.argv[1:]
    try:
        fn, n = COMMANDS.get(args[0] if args else "", (None, 0))
        if fn is None or len(args) != n + 1:
            raise ValueError("unknown command")
        reply = fn(*args[1:])
    except Exception as e:
        reply = {"error": f"{type(e).__name__}: {e}"}
    if reply is not None:
        print(json.dumps(reply))


if __name__ == "__main__":
    main()
