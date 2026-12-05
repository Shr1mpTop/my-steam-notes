# deploy.ps1 - deploy crawler-panel to M11P phone (Termux layer). ASCII-only on purpose
# (PS 5.1 reads no-BOM UTF-8 as GBK; Chinese here would corrupt parsing, see ops manual R/P list).
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File phone\crawler-panel\deploy.ps1
# Flow : crawlpanel.py + install-inner.sh -> mssh --put into Termux $PREFIX/tmp staging
#        (never /sdcard, per 2026-11-18 doctrine) -> run install-inner.sh (idempotent).
# Rollback on phone: rm ~/.crawlpanel-autostart (disable autostart); full remove =
#   ~/bin/crawlpanel.py, /data/data/com.termux/files/usr/bin/crawlpanel,
#   ~/.termux/boot/03-crawler-panel.sh, and the two managed blocks in .bashrc/.profile.

$ErrorActionPreference = 'Stop'
$mssh   = 'C:\Users\Gigg1ty\mi-ai\mssh.py'
$here   = $PSScriptRoot
$stage  = '/data/data/com.termux/files/usr/tmp/crawler-panel'
$innerR = '/data/data/com.termux/files/usr/tmp/crawler-panel/install-inner.sh'

Write-Host "[1/3] staging files to $stage ..."
python $mssh "mkdir -p $stage" | Out-Null
python $mssh --put (Join-Path $here 'crawlpanel.py')    "$stage/crawlpanel.py"
python $mssh --put (Join-Path $here 'install-inner.sh') $innerR

Write-Host "[2/3] installing on phone (Termux layer, idempotent)..."
python $mssh "bash $innerR 2>&1"

Write-Host "[3/3] done. Verify:"
Write-Host "  python $mssh 'crawlpanel --once | head -30'"
Write-Host "  open Termux on the phone -> panel should start; q quits; a toggles autostart."
