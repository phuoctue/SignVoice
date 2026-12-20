param(
  [string]$ListenHost = '127.0.0.1',
  [int]$Port = 8001,
  [string]$SslCert = '',
  [string]$SslKey = ''
)
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$aiPython = Join-Path $projectRoot 'ai_service\.venv\Scripts\python.exe'
$wordPython = $env:AI_GESTURESIGN_PYTHON
if (-not $wordPython) {
  $wordPython = Join-Path $projectRoot 'ai_service\.venv-gesturesign\Scripts\python.exe'
  if (-not (Test-Path -LiteralPath $wordPython -PathType Leaf) -and $env:LOCALAPPDATA) {
    $wordPython = Join-Path $env:LOCALAPPDATA 'signvoice\venv-gesturesign\Scripts\python.exe'
  }
}
if (-not (Test-Path -LiteralPath $wordPython -PathType Leaf)) {
  throw 'Thiếu Python riêng cho GestureSign 208. Từ thư mục gốc, chạy: py -3.11 -m venv ai_service/.venv-gesturesign; .\ai_service\.venv-gesturesign\Scripts\python.exe -m pip install -r ai_service/gesturesign_runtime/requirements-lock.txt. Nếu đã đặt AI_GESTURESIGN_PYTHON, hãy kiểm tra lại đường dẫn.'
}
if (-not (Test-Path -LiteralPath $aiPython -PathType Leaf)) {
  throw 'Chạy scripts\setup-ai-service.ps1 trước.'
}
$glyphs = Get-Content -LiteralPath (Join-Path $projectRoot 'ai_service\model_bundle.json') -Raw | ConvertFrom-Json
if ($ListenHost -eq '127.0.0.1') {
  $running = $null
  try { $running = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/health" -TimeoutSec 2 } catch { }
  if ($running -and $running.ready) {
    if ($running.model_manifest_sha256 -eq $glyphs.manifest_sha256 -and
        $running.word_engine -eq 'gesturesign_208' -and $running.word_classes -eq 208 -and
        $running.segment_control -eq $true) {
      $adapterHash = (Get-FileHash -LiteralPath (Join-Path $projectRoot 'ai_service\engine.py') -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($running.camera_adapter_sha256 -ne $adapterHash) {
        throw "Service AI dang giu adapter cu trong RAM. Dung service cu roi chay lai de nap thay doi camera."
      }
      $runtimeHash = (Get-FileHash -LiteralPath (Join-Path $projectRoot 'ai_service\model_runtime.py') -Algorithm SHA256).Hash.ToLowerInvariant()
      if ($running.runtime_sha256 -ne $runtimeHash) {
        throw "Service AI tren cong $Port van giu code cu trong RAM. Dung cua so service cu roi chay lai de nap ban sua camera."
      }
      Write-Host "Service AI da san sang: http://127.0.0.1:$Port ($($running.word_classes) tu)."
      return
    }
    throw "Cong $Port dang chay model khac ($($running.word_classes) tu). Dung rieng service AI cu roi chay lai; model da chon chua duoc nap."
  }
}
$env:AI_GESTURESIGN_PYTHON = (Resolve-Path -LiteralPath $wordPython).Path
Write-Host 'Khởi động GestureSign 208 và nhận diện chữ/số.'
$arguments = @('-m','uvicorn','ai_service.server:app','--host',$ListenHost,'--port',"$Port",'--ws-max-size','4194304','--ws-max-queue','1','--no-access-log')
if ($SslCert -and $SslKey) { $arguments += @('--ssl-certfile',$SslCert,'--ssl-keyfile',$SslKey) }
Push-Location $projectRoot
try { & $aiPython @arguments; if ($LASTEXITCODE) { throw "Service AI thoat voi ma $LASTEXITCODE" } }
finally { Pop-Location }
