/* A small long-running PowerShell process that makes a few Windows calls for us (Electron cannot do them itself):
 *   bottom <hwnd>   put a window at the very bottom of the z-order (above the desktop, below every app)
 *   topmost <hwnd>  put a window above everything
 *   at <x> <y>      which top-level window is under this screen point? -> "<hwnd> <class name>"
 * It is started on first use and answers one line per command, in order. If PowerShell is unavailable every call resolves to null
 * and the caller falls back to its old behaviour. Nothing here touches files or the network.
 */
const { spawn } = require('child_process');

const SCRIPT = `
$ErrorActionPreference = 'SilentlyContinue'
Add-Type @'
using System; using System.Runtime.InteropServices; using System.Text;
public class W {
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
  [StructLayout(LayoutKind.Sequential)] public struct P { public int X, Y; }
  [DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(P p);
  [DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
}
'@
[Console]::Out.WriteLine('ready')
while (($line = [Console]::In.ReadLine()) -ne $null) {
  $p = $line.Split(' ')
  try {
    if ($p[0] -eq 'bottom') { [W]::SetWindowPos([IntPtr]::new([int64]$p[1]), [IntPtr]1, 0, 0, 0, 0, 0x13) | Out-Null; [Console]::Out.WriteLine('ok') }
    elseif ($p[0] -eq 'topmost') { [W]::SetWindowPos([IntPtr]::new([int64]$p[1]), [IntPtr](-1), 0, 0, 0, 0, 0x13) | Out-Null; [Console]::Out.WriteLine('ok') }
    elseif ($p[0] -eq 'at') { $pt = New-Object W+P; $pt.X = [int]$p[1]; $pt.Y = [int]$p[2]; $h = [W]::GetAncestor([W]::WindowFromPoint($pt), 2); $s = New-Object System.Text.StringBuilder 80; [W]::GetClassName($h, $s, 80) | Out-Null; [Console]::Out.WriteLine(([string]$h.ToInt64()) + ' ' + $s.ToString()) }
    else { [Console]::Out.WriteLine('?') }
  } catch { [Console]::Out.WriteLine('err') }
}
`;

function create(spawnFn = spawn) {
  let proc = null, ready = null, buf = '', waiting = [], dead = false;
  function fail() { dead = true; for (const w of waiting.splice(0)) w(null); }
  function start() {
    if (ready || dead) return ready;
    try {
      proc = spawnFn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(SCRIPT, 'utf16le').toString('base64')], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
    } catch (e) { dead = true; return null; }
    ready = new Promise(resolve => {
      const t = setTimeout(() => { fail(); resolve(false); }, 15000);
      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', d => {
        buf += d; let i;
        while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).replace(/\r$/, ''); buf = buf.slice(i + 1);
          if (line === 'ready' && t) { clearTimeout(t); resolve(true); continue; }
          const w = waiting.shift(); if (w) w(line);
        }
      });
      proc.on('error', () => { clearTimeout(t); fail(); resolve(false); });
      proc.on('exit', () => { clearTimeout(t); fail(); resolve(false); });
    });
    return ready;
  }
  async function send(cmd) {
    if (dead) return null;
    if (!(await start())) return null;
    return new Promise(res => { waiting.push(res); try { proc.stdin.write(cmd + '\n'); } catch (e) { fail(); } });
  }
  return {
    bottom: hwnd => send('bottom ' + String(hwnd)),
    topmost: hwnd => send('topmost ' + String(hwnd)),
    /** -> { hwnd: '123', cls: 'Progman' } or null */
    async at(x, y) { const r = await send(`at ${Math.round(x)} ${Math.round(y)}`); if (!r) return null; const i = r.indexOf(' '); return i < 0 ? null : { hwnd: r.slice(0, i), cls: r.slice(i + 1) }; },
    stop() { try { if (proc) proc.kill(); } catch (e) {} dead = true; },
    get available() { return !dead; },
  };
}

/* Window classes of the desktop itself (wallpaper and icons). A click that lands on one of these never reaches a window sitting below them. */
const DESKTOP_CLASSES = new Set(['Progman', 'WorkerW', 'SHELLDLL_DefView', 'SysListView32']);

module.exports = { create, DESKTOP_CLASSES, SCRIPT };
