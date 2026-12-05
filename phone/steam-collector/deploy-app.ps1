#Requires -Version 5.1
# Build the dashboard with base=/ and deploy to the phone (steam.zhili-he.top).
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File deploy-app.ps1
$ErrorActionPreference = 'Stop'
$repoRoot = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$mssh = 'C:\Users\Gigg1ty\mi-ai\mssh.py'

# 1) build with root-relative base into a separate out dir
#    cmd wrapper: PS 5.1 turns vite's stderr chatter (chunk-size warning) into
#    error records that trip $ErrorActionPreference and abort mid-deploy
Push-Location (Join-Path $repoRoot 'web')
cmd /c "npx vite build --base=/ --outDir dist-phone --emptyOutDir 2>&1" | Select-Object -Last 4
Pop-Location
if ($LASTEXITCODE -ne 0) { Write-Error 'vite build failed' }

# 2) tar + push + extract into /root/steam-notes/www-app
$tarLocal = Join-Path $env:TEMP 'steam-app-dist.tgz'
if (Test-Path $tarLocal) { Remove-Item $tarLocal -Force }
tar -czf $tarLocal -C (Join-Path $repoRoot 'web') dist-phone
Write-Host "packed dist ($((Get-Item $tarLocal).Length) bytes)"
python $mssh --put $tarLocal /data/data/com.termux/files/usr/tmp/steam-app-dist.tgz

# 2b) inner install script (UTF-8 no BOM + LF = push-safe without sed CRLF strip)
$install = @'
rm -rf /tmp/dist-phone
tar -xzf /tmp/steam-app-dist.tgz -C /tmp
mkdir -p /root/steam-notes/www-app
cd /root/steam-notes/www-app
rm -rf assets data favicon.svg icons.svg index.html app.html
cp -r /tmp/dist-phone/* .
ls | head -5
'@
$installLocal = Join-Path $env:TEMP 'steam-app-install.sh'
[System.IO.File]::WriteAllText($installLocal, ($install -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding($false)))
python $mssh --put $installLocal /data/data/com.termux/files/usr/tmp/steam-app-install.sh

# 3) install inside proot (staging = Termux $PREFIX/tmp, bound to /tmp via --shared-tmp)
#    Only replace the ROOT surface (deck dist-phone) — keep /root/steam-notes/www-app/app
#    (the /app/ deck built by deploy-showcase) intact; a bare rm -rf www-app would 404 it.
python $mssh "proot-distro login debian --shared-tmp -- /bin/bash /tmp/steam-app-install.sh"
python $mssh "proot-distro login debian --shared-tmp -- curl -s -o /dev/null -w 'local 8082 / http=%{http_code}\n' http://127.0.0.1:8082/"
python $mssh "proot-distro login debian --shared-tmp -- curl -s -o /dev/null -w 'local 8082 /app/ http=%{http_code}\n' http://127.0.0.1:8082/app/"
Write-Host "deploy-app done. If public 502/404: restart Cloudflared service (admin) so the new ingress rule loads."
