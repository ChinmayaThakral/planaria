// What Windows does in another way: finding programs, ending them, and names that mean something else than they say.
// Commands run in the bash that comes with Git for Windows. That way a model meets the same shell on every system, and
// the rules that look for risky commands stay the same.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ARM, WINDOWS } from './system.js';

const { env } = process;
const SYSTEM_ROOT = env.SystemRoot || 'C:\\Windows';
const there = (file) => existsSync(/* turbopackIgnore: true */ file);

// ---------- programs ----------

// Always the full path of a program. Windows looks in the current folder first, and that is the project, which could
// bring a git.exe of its own.
const system = (...parts) => path.win32.join(SYSTEM_ROOT, 'System32', ...parts);
const onPath = () => (env.PATH || '').split(';').map((d) => d.replaceAll('"', '')).filter((d) => path.isAbsolute(d));
export const PLACES = () => [env.APPDATA && `${env.APPDATA}\\npm`, ...[env.ProgramFiles, env.ProgramW6432].map((d) => d && `${d}\\nodejs`), env.LOCALAPPDATA && `${env.LOCALAPPDATA}\\Microsoft\\WinGet\\Links`, `${os.homedir()}\\scoop\\shims`].filter(Boolean);
export const namesOf = (name) => (/\.(exe|cmd)$/i.test(name) ? [name] : [`${name}.exe`, `${name}.cmd`]);

// npm starts its programs through small .cmd files. Only cmd.exe runs those, with rules for quotes that are easy to get
// wrong. So what is behind the file is started directly: a program, or a script for Node.js.
export function argvOf(file) {
  if (!/\.cmd$/i.test(file)) return [file];
  let target = '';
  if (/^npm\.cmd$/i.test(path.basename(file))) target = 'node_modules\\npm\\bin\\npm-cli.js';
  else { try { target = /"%(?:~dp0|dp0%)\\?([^"%\r\n]+)"\s+%\*/.exec(readFileSync(/* turbopackIgnore: true */ file, 'utf8'))?.[1] || ''; } catch { /* it cannot be read */ } }
  const real = target && path.resolve(/* turbopackIgnore: true */ path.dirname(file), target);
  if (!real || !there(real)) return null;
  return /\.exe$/i.test(real) ? [real] : [node(file), real];
}
// In the desktop app this is the Node.js that npm was installed with, as in the .cmd file itself.
const node = (file) => (process.versions.electron && [path.dirname(file), ...onPath()].map((d) => `${d}\\node.exe`).find(there)) || process.execPath;

const KINDS = ARM ? ['clangarm64', 'mingw64'] : ['mingw64', 'mingw32'];
let shell;
export function gitBash() {
  if (shell && there(shell.file)) return shell;
  const found = [...(env.PLANARIA_BASH ? [path.dirname(env.PLANARIA_BASH)] : []), ...onPath().filter((d) => there(`${d}\\git.exe`))].flatMap((d) => [path.dirname(d), path.dirname(path.dirname(d))]);
  const usual = [env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)'], env.LOCALAPPDATA && `${env.LOCALAPPDATA}\\Programs`].filter(Boolean).map((d) => `${d}\\Git`);
  for (const root of [...found, ...usual, `${os.homedir()}\\scoop\\apps\\git\\current`]) {
    const kind = KINDS.find((d) => there(`${root}\\${d}`));
    if (kind && there(`${root}\\usr\\bin\\bash.exe`)) return (shell = { file: `${root}\\usr\\bin\\bash.exe`, kind: kind.toUpperCase(), git: [`${root}\\cmd\\git.exe`, `${root}\\${kind}\\bin\\git.exe`].find(there) });
  }
  return null;
}
export const NO_SHELL = 'Commands run in the bash of Git for Windows, and that was not found on this computer. Install it from https://git-scm.com/downloads/win, then try again.';
export const gitFile = () => onPath().map((d) => `${d}\\git.exe`).find(there) || gitBash()?.git;

// ---------- ending a program with everything it started ----------

// Windows has no process groups. A job is what comes closest: what a program in a job starts is in the job too, and all of
// it ends together. Only a program can hold a job, and Node.js has no way to, so one small helper does it. Its jobs close
// when it ends, and it ends with this server, so nothing is ever left behind. Without the helper, taskkill has to do.
const JOBS = `
using System; using System.Collections.Generic; using System.IO; using System.Runtime.InteropServices;
public static class Jobs {
  [StructLayout(LayoutKind.Sequential)] struct Limits { public long ProcessTime, JobTime; public uint Flags; public UIntPtr Least, Most; public uint Active; public UIntPtr Affinity; public uint Priority, Scheduling; }
  [StructLayout(LayoutKind.Sequential)] struct Counters { public ulong A, B, C, D, E, F; }
  [StructLayout(LayoutKind.Sequential)] struct Extended { public Limits Limits; public Counters Io; public UIntPtr A, B, C, D; }
  [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)] struct Entry { public uint Size, Usage, Id; public UIntPtr Heap; public uint Module, Threads, Parent; public int Priority; public uint Flags; [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 260)] public string Name; }
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObjectW(IntPtr security, string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int kind, ref Extended info, uint size);
  [DllImport("kernel32.dll")] static extern bool QueryInformationJobObject(IntPtr job, int kind, IntPtr info, uint size, IntPtr done);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  [DllImport("kernel32.dll")] static extern bool IsProcessInJob(IntPtr process, IntPtr job, out bool inside);
  [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job, uint code);
  [DllImport("kernel32.dll")] static extern IntPtr OpenProcess(uint access, bool inherit, uint id);
  [DllImport("kernel32.dll")] static extern bool GetProcessTimes(IntPtr process, out long born, out long ended, out long kernel, out long user);
  [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
  [DllImport("kernel32.dll")] static extern IntPtr CreateToolhelp32Snapshot(uint what, uint id);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32FirstW(IntPtr snapshot, ref Entry entry);
  [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern bool Process32NextW(IntPtr snapshot, ref Entry entry);

  static Dictionary<uint, List<IntPtr>> held = new Dictionary<uint, List<IntPtr>>();

  static List<Entry> Running() {
    var all = new List<Entry>();
    IntPtr snapshot = CreateToolhelp32Snapshot(2, 0);
    var e = new Entry(); e.Size = (uint)Marshal.SizeOf(typeof(Entry));
    for (bool ok = Process32FirstW(snapshot, ref e); ok; ok = Process32NextW(snapshot, ref e)) all.Add(e);
    CloseHandle(snapshot);
    return all;
  }
  static long Born(uint id) {
    IntPtr p = OpenProcess(0x1000, false, id);
    if (p == IntPtr.Zero) return 0;
    long born, a, b, c;
    bool ok = GetProcessTimes(p, out born, out a, out b, out c);
    CloseHandle(p);
    return ok ? born : 0;
  }
  static IntPtr NewJob() {
    IntPtr job = CreateJobObjectW(IntPtr.Zero, null);
    var info = new Extended(); info.Limits.Flags = 0x2000; // everything in it ends when it is closed
    if (job != IntPtr.Zero && SetInformationJobObject(job, 9, ref info, (uint)Marshal.SizeOf(typeof(Extended)))) return job;
    return IntPtr.Zero;
  }
  static bool Put(List<IntPtr> jobs, uint id) {
    IntPtr p = OpenProcess(0x1101, false, id);
    if (p == IntPtr.Zero) return false;
    bool done = false;
    foreach (IntPtr job in jobs) { bool inside; if ((IsProcessInJob(p, job, out inside) && inside) || AssignProcessToJobObject(job, p)) { done = true; break; } }
    if (!done) { IntPtr job = NewJob(); if (job != IntPtr.Zero) { if (AssignProcessToJobObject(job, p)) { jobs.Add(job); done = true; } else CloseHandle(job); } }
    CloseHandle(p);
    return done;
  }
  static uint[] Members(IntPtr job) {
    const int most = 2000;
    int size = 8 + most * IntPtr.Size;
    IntPtr room = Marshal.AllocHGlobal(size);
    uint[] ids = new uint[0];
    if (QueryInformationJobObject(job, 3, room, (uint)size, IntPtr.Zero)) {
      ids = new uint[Marshal.ReadInt32(room, 4)];
      for (int i = 0; i < ids.Length; i++) ids[i] = (uint)Marshal.ReadIntPtr(room, 8 + i * IntPtr.Size).ToInt64();
    }
    Marshal.FreeHGlobal(room);
    return ids;
  }

  // A program and all it has started so far. What it starts from now on is in the job by itself.
  static bool Hold(uint id) {
    foreach (uint old in new List<uint>(held.Keys)) { int n = 0; foreach (IntPtr job in held[old]) n += Members(job).Length; if (n == 0) End(old); }
    var jobs = new List<IntPtr>();
    if (!Put(jobs, id)) return false;
    held[id] = jobs;
    var born = new Dictionary<uint, long>(); born[id] = Born(id);
    for (bool more = true; more;) {
      more = false;
      foreach (Entry e in Running()) {
        if (born.ContainsKey(e.Id) || !born.ContainsKey(e.Parent)) continue;
        long when = Born(e.Id);
        if (when == 0 || when < born[e.Parent]) continue; // older than its parent: the number was used before
        if (Put(jobs, e.Id)) { born[e.Id] = when; more = true; }
      }
    }
    return true;
  }
  // Without the console that Windows adds by itself and closes a moment later.
  static int Left(uint id) {
    if (!held.ContainsKey(id)) return 0;
    var names = new Dictionary<uint, string>(); foreach (Entry e in Running()) names[e.Id] = e.Name.ToLowerInvariant();
    int n = 0;
    foreach (IntPtr job in held[id]) foreach (uint member in Members(job)) if (names.ContainsKey(member) && names[member] != "conhost.exe" && names[member] != "openconsole.exe") n++;
    return n;
  }
  static void End(uint id) {
    if (!held.ContainsKey(id)) return;
    foreach (IntPtr job in held[id]) { TerminateJobObject(job, 1); CloseHandle(job); }
    held.Remove(id);
  }

  public static void Serve() {
    var input = new StreamReader(Console.OpenStandardInput());
    var output = new StreamWriter(Console.OpenStandardOutput()); output.AutoFlush = true;
    for (string line = input.ReadLine(); line != null; line = input.ReadLine()) {
      string[] words = line.Trim().Split(' ');
      uint id;
      if (words.Length != 3 || !uint.TryParse(words[2], out id)) continue;
      string answer = "no";
      try { if (words[1] == "hold") { if (Hold(id)) answer = "ok"; } else if (words[1] == "left") answer = Left(id).ToString(); else if (words[1] == "end") { End(id); answer = "ok"; } } catch (Exception) { }
      output.WriteLine(words[0] + " " + answer);
    }
    foreach (uint one in new List<uint>(held.Keys)) End(one); // the server is gone, and leaving takes PowerShell two seconds
    Environment.Exit(0);
  }
}`;

// The compiler is called directly. Add-Type does the same, but it is a command that PowerShell has to look for first, and
// that alone took 20 seconds on a computer with an ARM processor.
const START = `$c = [Microsoft.CSharp.CSharpCodeProvider]::new(); $p = [System.CodeDom.Compiler.CompilerParameters]::new(); $p.GenerateInMemory = $true; [void]$p.ReferencedAssemblies.Add('System.dll'); $r = $c.CompileAssemblyFromSource($p, @'${JOBS}\n'@)\n[void]$r.CompiledAssembly.GetType('Jobs').GetMethod('Serve').Invoke($null, $null)`;

const H = (globalThis.__planariaJobs ??= { child: null, waiting: new Map(), next: 1, failed: false, held: new Set(), stopped: new Set() });

function helper() {
  if (H.child || H.failed) return H.child;
  const child = spawn(/* turbopackIgnore: true */ system('WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-InputFormat', 'None', '-Command', START], { cwd: SYSTEM_ROOT, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true });
  let worked = false;
  let rest = '';
  child.stdout.setEncoding('utf8').on('data', (text) => {
    worked = true;
    const lines = (rest + text).split(/\r?\n/);
    rest = lines.pop();
    for (const [id, answer] of lines.map((l) => l.split(' '))) H.waiting.get(id)?.(answer);
  });
  const over = () => {
    if (H.child !== child) return;
    H.child = null;
    H.failed = !worked; // it is not allowed here, so there is no use in trying again
    H.held.clear();
    for (const done of [...H.waiting.values()]) done('');
  };
  child.on('error', over).on('exit', over);
  child.stdin.on('error', () => {});
  return (H.child = child);
}
const tell = (what, pid) => new Promise((resolve) => {
  const child = helper();
  if (!child) { resolve(''); return; }
  const id = String(H.next++);
  const late = setTimeout(() => child.kill(), 20_000);
  H.waiting.set(id, (answer) => { clearTimeout(late); H.waiting.delete(id); resolve(answer || ''); });
  child.stdin.write(`${id} ${what} ${pid}\n`);
});
const taskkill = (pid, run = spawn) => run(system('taskkill.exe'), ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 5000 });

// The helper needs a second to start, so it starts when a folder is opened and not with the first command.
export const warmUp = () => { if (WINDOWS) helper(); };

// Bash waits for one line before it begins, and gets it when the job holds it. The command comes in a variable, because
// passing it as an argument would send it through two different sets of rules for quotes.
const WHEN_HELD = 'read -r _go; _run=$PLANARIA_RUN; unset PLANARIA_RUN _go; eval "$_run" < /dev/null';

export function launch(cwd, command, { env: vars, input }) {
  const bash = typeof command === 'string' && gitBash();
  if (bash === null) throw new Error(NO_SHELL);
  const child = bash
    ? spawn(/* turbopackIgnore: true */ bash.file, ['-lc', WHEN_HELD], { cwd, env: { ...vars, PLANARIA_RUN: command, MSYSTEM: bash.kind, MSYS2_PATH_TYPE: 'inherit', CHERE_INVOKING: '1' }, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    : spawn(/* turbopackIgnore: true */ command[0], command.slice(1), { cwd, env: vars, stdio: [input, 'pipe', 'pipe'], windowsHide: true });
  if (!child.pid) return child;
  H.stopped.delete(child.pid); // Windows gives out the same numbers again
  H.held.delete(child.pid);
  const held = tell('hold', child.pid).then((answer) => { if (answer === 'ok') H.held.add(child.pid); });
  if (bash) { child.stdin.on('error', () => {}); held.finally(() => child.stdin.end('\n')); }
  return child;
}
export function stopTree(pid) {
  H.stopped.add(pid);
  if (H.held.delete(pid)) tell('end', pid); else taskkill(pid).on('error', () => {});
}
export async function endRest(pid) {
  if (!H.held.delete(pid)) return false;
  const left = Number(await tell('left', pid)) > 0;
  tell('end', pid);
  return left;
}
// A program that was stopped ends with a number on Windows. The page is told what happened, as on other systems.
export const outcome = (pid, code, signal) => (H.stopped.delete(pid) ? { code: null, signal: 'SIGTERM' } : { code, signal });
// When the server ends, the helper ends, and with it everything it holds.
export const endAllNow = (pids) => { for (const pid of pids) if (!H.held.has(pid)) taskkill(pid, spawnSync); };

// ---------- names and folders ----------

// C:/work and /c/work (the way bash writes it) are C:\work.
export const drivePath = (p) => p.replace(/^(?:\/([a-z]):?|([a-z]):)(?=[\\/]|$)/i, (_, a, b) => `${(a || b).toUpperCase()}:`).replace(/^[A-Z]:$/, '$&\\').replaceAll('/', '\\');

// Names that Windows takes for something else: another part of a file (.env::$DATA), a device (NUL), or the same name once
// more (.git and a dot). None of them may get past a rule that only looks at the name.
const ODD = /[<>:"|?*\u0000-\u001f]|[. ]$|^(con|prn|aux|nul|conin\$|conout\$|(com|lpt)[\d\u00b9\u00b2\u00b3])\s*(\.|$)/i;
export const oddName = (p) => p.replace(/^[a-z]:(?=[\\/])/i, '').split(/[\\/]/).find((part) => part && part !== '.' && part !== '..' && ODD.test(part));

// Every name also has a short form: GIT~1 is .git. This tells whether one was used for a file that is called otherwise.
const shortParts = (p) => p.split(/[\\/]/).filter((part) => /~\d/.test(part)).map((part) => part.toLowerCase());
export const shortName = (given, real) => { const names = real.toLowerCase().split('\\'); return shortParts(given).find((part) => !names.includes(part)); };

// A folder on a connected drive is answered with the name its server has for it. Programs cannot start in such a place, so
// it is turned back into the drive.
export async function realPath(p) {
  const real = await fs.realpath(/* turbopackIgnore: true */ p);
  if (!WINDOWS || !real.startsWith('\\\\')) return real;
  const { root } = path.parse(path.resolve(/* turbopackIgnore: true */ p));
  const there = root.startsWith('\\\\') ? '' : await fs.realpath(/* turbopackIgnore: true */ root);
  return there.startsWith('\\\\') && real.toLowerCase().startsWith(there.toLowerCase()) ? path.join(root, real.slice(there.length)) : real;
}

const drive = SYSTEM_ROOT.slice(0, 2);
export const SYSTEM_FOLDERS = [SYSTEM_ROOT, env.ProgramFiles, env.ProgramW6432, env['ProgramFiles(x86)'], env.ProgramData, ...['Boot', 'EFI', 'PerfLogs', 'Recovery', 'Windows.old'].map((d) => `${drive}\\${d}`)].filter(Boolean);
export const isSystemFolder = (real) => /^[a-z]:\\(\$recycle\.bin|system volume information)(\\|$)/i.test(real);

// There is no folder above C:\, so the page gets a list of the drives. One that sleeps must not hold up the rest.
export async function drives() {
  const letters = [...'CDEFGHIJKLMNOPQRSTUVWXYZAB'];
  const there = await Promise.all(letters.map((l) => Promise.race([fs.stat(`${l}:\\`).then(() => true, () => false), new Promise((r) => { setTimeout(r, 1500, false); })])));
  return letters.filter((_, i) => there[i]).map((l) => `${l}:`);
}

// A virus scanner can hold a new file for a moment, and Windows does not replace it until then.
export async function moveOver(from, to) {
  for (let wait = 20; ; wait *= 2) {
    try { await fs.rename(/* turbopackIgnore: true */ from, /* turbopackIgnore: true */ to); return; } catch (e) { if (!WINDOWS || wait > 2000 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; }
    await new Promise((r) => { setTimeout(r, wait); });
  }
}
