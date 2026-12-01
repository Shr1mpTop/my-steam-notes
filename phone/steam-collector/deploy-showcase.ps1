#Requires -Version 5.1
# Build the PULSE mobile app (web/app.html entry, base=/app/) and deploy it to
# the phone as steam.zhili-he.top/app/ — the data-viz companion to the matrix
# terminal at /, reading the same steam.db via /api/ (api_server.py :8083).
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File deploy-showcase.ps1
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$mssh = 'C:\Users\Gigg1ty\mi-ai\mssh.py'
# python isn't on PATH in every shell; resolve it once (py launcher -> known install)
$python = (Get-Command python -ErrorAction SilentlyContinue).Source
if (-not $python) { $python = (Get-Command python3 -ErrorAction SilentlyContinue).Source }
if (-not $python) { $python = 'C:\Users\Gigg1ty\AppData\Local\Programs\Python\Python314\python.exe' }
if (-not ($python -like '*.exe') -or -not (Test-Path $python)) { $python = 'py' }

# 1) build the /app/ bundle (multi-entry vite build; only app.html + assets are shipped)
Push-Location (Join-Path $repoRoot 'web')
# cmd wrapper: PS 5.1 turns npm's stderr chatter into error records that trip $ErrorActionPreference
cmd /c "npm run build:app 2>&1" | Select-Object -Last 3
Pop-Location
if ($LASTEXITCODE -ne 0) { Write-Error 'vite build failed' }

# 2) also ship the matrix terminal page (kept in sync from web/terminal)
Copy-Item (Join-Path $repoRoot 'web\terminal\index.html') (Join-Path $repoRoot 'phone\steam-collector\terminal-index.html') -Force

# 3) tar + push
$tarLocal = Join-Path $env:TEMP 'steam-showcase.tgz'
if (Test-Path $tarLocal) { Remove-Item $tarLocal -Force }
tar -czf $tarLocal -C (Join-Path $repoRoot 'web') dist-app
tar -czf (Join-Path $env:TEMP 'steam-terminal.tgz') -C (Join-Path $repoRoot 'phone\steam-collector') terminal-index.html
Write-Host "packed dist-app $((Get-Item $tarLocal).Length) bytes"
& $python $mssh --put $tarLocal /data/data/com.termux/files/usr/tmp/steam-showcase.tgz
& $python $mssh --put (Join-Path $env:TEMP 'steam-terminal.tgz') /data/data/com.termux/files/usr/tmp/steam-terminal.tgz
& $python $mssh --put (Join-Path $repoRoot 'phone\steam-collector\terminal-index.html') /data/data/com.termux/files/usr/tmp/terminal-index.html

# 4) install inside proot (staging bound to /tmp via --shared-tmp).
#    dist-app also contains the Pages index.html entry — ship ONLY app.html
#    (as /app/index.html) + shared assets, so the shell never shadows the app.
$install = @'
rm -rf /root/steam-notes/www-app/app /tmp/dist-app && mkdir -p /root/steam-notes/www-app/app
tar -xzf /tmp/steam-showcase.tgz -C /tmp
cp /tmp/dist-app/app.html /root/steam-notes/www-app/app/index.html
cp -r /tmp/dist-app/assets /root/steam-notes/www-app/app/
for f in favicon.svg icons.svg; do cp -f /tmp/dist-app/$f /root/steam-notes/www-app/app/ 2>/dev/null; done
tar -xzf /tmp/steam-terminal.tgz -C /tmp && cp /tmp/terminal-index.html /root/steam-notes/www-app/index.html
ls /root/steam-notes/www-app/app | head -5
'@
$installLocal = Join-Path $env:TEMP 'steam-install-inner.sh'
# UTF-8 no BOM + LF endings — inner.sh is push-safe without a sed CRLF strip
[System.IO.File]::WriteAllText($installLocal, ($install -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding($false)))
& $python $mssh --put $installLocal /data/data/com.termux/files/usr/tmp/steam-install-inner.sh
& $python $mssh "proot-distro login debian --shared-tmp -- /bin/bash /tmp/steam-install-inner.sh"
& $python $mssh "proot-distro login debian --shared-tmp -- curl -s -o /dev/null -w 'local 8082 /app/ http=%{http_code}\n' http://127.0.0.1:8082/app/"
& $python $mssh "proot-distro login debian --shared-tmp -- curl -s -o /dev/null -w 'local 8082 /api/me http=%{http_code}\n' http://127.0.0.1:8082/api/me"
Write-Host "deploy-showcase done. Public URL: https://steam.zhili-he.top/app/"
