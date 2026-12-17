const { execFile } = require('node:child_process');

const SCRIPT = [
  "$roots = 'HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
  "'HKLM:\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*',",
  "'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*';",
  'Get-ItemProperty $roots -ErrorAction SilentlyContinue |',
  'Where-Object { $_.DisplayName } |',
  'Select-Object DisplayName, DisplayIcon, InstallLocation |',
  'ConvertTo-Json -Compress',
].join(' ');

// Lee los programas instalados de Windows (solo lectura). Si algo falla devuelve [].
function readUninstallEntries() {
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ${SCRIPT}`],
      { windowsHide: true, timeout: 15000, maxBuffer: 8 * 1024 * 1024 },
      (err, stdout) => {
        if (err) return resolve([]);
        try {
          const data = JSON.parse(stdout);
          resolve(Array.isArray(data) ? data : [data]);
        } catch {
          resolve([]);
        }
      },
    );
  });
}

module.exports = { readUninstallEntries };
