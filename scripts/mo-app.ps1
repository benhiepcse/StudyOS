# Opens StudyOS on this computer: Docker, the database, a copy of the data once a day, the server, the browser.
# Started by "Mở StudyOS.cmd". Port 3300, only reachable from this computer.
$ErrorActionPreference = "Stop"
$app = Split-Path -Parent $PSScriptRoot
$url = "http://127.0.0.1:3300"
$copies = Join-Path $env:USERPROFILE "Documents\StudyOS - sao luu"
function Say($text) { Write-Host "  $text" }
function Test-Port($port) { $c = New-Object Net.Sockets.TcpClient; try { $c.Connect("127.0.0.1", $port); $true } catch { $false } finally { $c.Dispose() } }
function Wait-For($seconds, [scriptblock]$ready) { for ($i = 0; $i -lt $seconds; $i++) { if (& $ready) { return $true }; Start-Sleep 1 }; return $false }
function Stop-With($text) { Write-Host ""; Write-Host "  $text" -ForegroundColor Yellow; Read-Host "  Nhấn Enter để đóng"; exit 1 }
# In Windows PowerShell what a program writes to its error stream would stop the script.
function Test-Docker { $ErrorActionPreference = "SilentlyContinue"; docker info 2>&1 | Out-Null; return $LASTEXITCODE -eq 0 }
function Test-Database { $ErrorActionPreference = "SilentlyContinue"; docker exec supabase_db_studyos pg_isready -U postgres 2>&1 | Out-Null; return $LASTEXITCODE -eq 0 }

Write-Host ""; Write-Host "  StudyOS" -ForegroundColor Magenta
if (-not (Test-Docker)) {
  Say "Đang mở Docker, lần đầu trong ngày mất khoảng một phút..."
  $exe = @("$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe", "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
  if (-not $exe) { Stop-With "Không tìm thấy Docker Desktop. Hãy tự mở Docker rồi chạy lại." }
  Start-Process $exe
  if (-not (Wait-For 180 { Test-Docker })) { Stop-With "Docker chưa sẵn sàng sau 3 phút. Hãy đợi Docker mở xong rồi chạy lại." }
}
Say "Đang chờ dữ liệu..."
if (-not (Wait-For 90 { Test-Database })) { Stop-With "Cơ sở dữ liệu chưa chạy. Trong Docker Desktop, bấm Start ở nhóm studyos rồi chạy lại." }

# A copy of the data, once a day; the last 14 are kept.
$file = Join-Path $copies ("studyos-" + (Get-Date -Format "yyyy-MM-dd") + ".dump")
if (-not (Test-Path $file)) {
  New-Item -ItemType Directory -Force $copies | Out-Null
  $ErrorActionPreference = "Continue"
  docker exec supabase_db_studyos pg_dump -U postgres -Fc -f /tmp/studyos.dump postgres 2>&1 | Out-Null
  if ($LASTEXITCODE -eq 0) { docker cp supabase_db_studyos:/tmp/studyos.dump $file 2>&1 | Out-Null }
  if ((Test-Path $file) -and (Get-Item $file).Length -gt 10000) {
    Say "Đã sao lưu dữ liệu hôm nay vào Documents\StudyOS - sao luu."
    Get-ChildItem $copies -Filter "studyos-*.dump" | Sort-Object Name -Descending | Select-Object -Skip 14 | Remove-Item -Confirm:$false
  } else { Write-Host "  Chưa sao lưu được dữ liệu hôm nay. App vẫn mở bình thường." -ForegroundColor Yellow }
  $ErrorActionPreference = "Stop"
}

if (-not (Test-Port 3300)) {
  if (-not (Test-Path (Join-Path $app ".next\BUILD_ID"))) { Stop-With "Bản app này chưa được dựng." }
  Say "Đang mở app..."
  Start-Process node -ArgumentList "node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", "3300" -WorkingDirectory $app -WindowStyle Hidden
  if (-not (Wait-For 40 { Test-Port 3300 })) { Stop-With "App chưa chạy được. Hãy báo lại cho Claude." }
}
Start-Process $url
Say "Xong. App ở $url. Có thể đóng cửa sổ này."
Start-Sleep 3
