# PC の自動収集（tools/pc-collector.mjs）を、Windows のログオン時に自動で起動するよう登録する。
#   powershell -ExecutionPolicy Bypass -File tools\install-pc-collector.ps1            登録して、すぐに起動
#   powershell -ExecutionPolicy Bypass -File tools\install-pc-collector.ps1 -Uninstall 登録を外す
# PC のディスクには何も書かない（状態は https://sorazu.sorazu.workers.dev/api/health で確認）。
# 止まっても 1 分後に自動で再起動する。管理者権限は不要。
param([switch]$Uninstall)
$ErrorActionPreference = 'Stop'
$name = 'Sorazu Collector'
$root = Split-Path -Parent $PSScriptRoot

if ($Uninstall) {
  Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
  Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue
  Write-Output "「$name」の登録を外しました"
  exit 0
}

$node = (Get-Command node -ErrorAction Stop).Source
# conhost --headless で、黒い画面を出さずに動かす
$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument "--headless `"$node`" tools\pc-collector.mjs" -WorkingDirectory $root
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
$settings = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Settings $settings -RunLevel Limited -Force | Out-Null
Start-ScheduledTask -TaskName $name
Write-Output "「$name」を登録して起動しました（状態: https://sorazu.sorazu.workers.dev/api/health）"
