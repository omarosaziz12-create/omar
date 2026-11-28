$ErrorActionPreference = 'Stop'
$projectPath = Split-Path -Parent $PSCommandPath
$healthUrl = 'http://127.0.0.1:4317/health'
$siteUrl = 'http://127.0.0.1:4317/'
$ollamaUrl = 'http://127.0.0.1:11434/api/tags'
$ollamaPath = Join-Path $projectPath 'work\ollama\ollama.exe'
$modelPath = Join-Path $env:USERPROFILE '.ollama\models'

$env:OLLAMA_HOST = '127.0.0.1:11434'
$env:OLLAMA_MODELS = $modelPath
$env:OLLAMA_NO_CLOUD = '1'

$ollamaReady = $false
try {
  $null = Invoke-WebRequest -Uri $ollamaUrl -TimeoutSec 1 -UseBasicParsing
  $ollamaReady = $true
} catch { }

if (-not $ollamaReady -and (Test-Path -LiteralPath $ollamaPath)) {
  Start-Process -FilePath $ollamaPath -ArgumentList 'serve' -WorkingDirectory (Split-Path -Parent $ollamaPath) -WindowStyle Hidden
}

try {
  $null = Invoke-WebRequest -Uri $healthUrl -TimeoutSec 1 -UseBasicParsing
} catch {
  $node = Get-Command node.exe -ErrorAction SilentlyContinue
  if (-not $node) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show('لم أجد Node.js على الجهاز. ثبّت Node.js LTS ثم أعد تشغيل Jarvis.', 'Jarvis Command Center') | Out-Null
    exit 1
  }

  $serverPath = Join-Path $projectPath 'server.js'
  Start-Process -FilePath $node.Source -ArgumentList ('"' + $serverPath + '"') -WorkingDirectory $projectPath -WindowStyle Hidden

  $serverReady = $false
  for ($attempt = 0; $attempt -lt 48; $attempt++) {
    Start-Sleep -Milliseconds 250
    try {
      $null = Invoke-WebRequest -Uri $healthUrl -TimeoutSec 1 -UseBasicParsing
      $serverReady = $true
      break
    } catch { }
  }

  if (-not $serverReady) {
    Add-Type -AssemblyName PresentationFramework
    [System.Windows.MessageBox]::Show('تعذّر تشغيل خادم Jarvis المحلي على المنفذ 4317. أغلق أي نسخة قديمة ثم حاول مرة أخرى.', 'Jarvis Command Center') | Out-Null
    exit 1
  }
}

$programFilesX86 = [Environment]::GetFolderPath('ProgramFilesX86')
$browserCandidates = @(
  (Join-Path $programFilesX86 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
  (Join-Path $programFilesX86 'Mozilla Firefox\firefox.exe'),
  (Join-Path $env:ProgramFiles 'Mozilla Firefox\firefox.exe')
)
$browserPath = $browserCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if ($browserPath) {
  Start-Process -FilePath $browserPath -ArgumentList $siteUrl
} else {
  Start-Process -FilePath $siteUrl
}

