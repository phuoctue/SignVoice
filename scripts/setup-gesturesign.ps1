param([string]$Python = 'python')
$ErrorActionPreference = 'Stop'
$projectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$wordVenv = Join-Path $projectRoot 'ai_service\.venv-gesturesign'
& $Python -c "import sys; assert sys.version_info[:2] == (3, 11), 'GestureSign requires Python 3.11'"
if ($LASTEXITCODE) { throw 'Can Python 3.11 x64.' }
if (-not (Test-Path -LiteralPath (Join-Path $wordVenv 'Scripts\python.exe'))) {
  & $Python -m venv $wordVenv
  if ($LASTEXITCODE) { throw 'Khong tao duoc venv GestureSign.' }
}
& (Join-Path $wordVenv 'Scripts\python.exe') -m pip install --no-compile -r (Join-Path $projectRoot 'ai_service\gesturesign_runtime\requirements-lock.txt')
if ($LASTEXITCODE) { throw 'Khong cai duoc runtime GestureSign.' }
Push-Location $projectRoot
try {
  & (Join-Path $wordVenv 'Scripts\python.exe') -c "from ai_service.gesturesign_word import WordRecognizer; WordRecognizer('ai_service/models/gesturesign_208'); print('GestureSign 208 model/checksums OK')"
  if ($LASTEXITCODE) { throw 'Model GestureSign chua day du hoac checksum sai.' }
} finally { Pop-Location }
