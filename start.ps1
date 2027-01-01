# One-command run:  powershell -ExecutionPolicy Bypass -File .\start.ps1
# First run installs packages, downloads the models (~2 GB) and builds the web app.
param([int]$Port = 8000, [switch]$Rebuild)

$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

foreach ($tool in 'ffmpeg', 'npm') {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) { throw "$tool is not on PATH. Install it first." }
}

function Assert-Ok($step) { if ($LASTEXITCODE -ne 0) { throw "$step failed" } }

$python = Join-Path $PSScriptRoot '.venv\Scripts\python.exe'
if (-not (Test-Path $python)) { python -m venv .venv; Assert-Ok 'Creating .venv' }

& $python -c "import importlib.util as u, sys; sys.exit(any(u.find_spec(m) is None for m in ['torch','transformers','faster_whisper','onnxruntime','kaldi_native_fbank','fastapi','uvicorn','jwt','multipart','websockets']))"
if ($LASTEXITCODE -ne 0) {
    & $python -m ensurepip; Assert-Ok 'Setting up pip'
    if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
        & $python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cu128; Assert-Ok 'Installing GPU torch'
    }
    & $python -m pip install -r requirements.txt; Assert-Ok 'Installing requirements'
}

if (Test-Path .env) {
    Get-Content .env | Where-Object { $_ -match '^\s*[A-Za-z_]+\s*=\s*\S' } | ForEach-Object {
        $name, $value = $_ -split '=', 2
        Set-Item "env:$($name.Trim())" $value.Trim()
    }
}

if (-not (Test-Path 'models\mms300\model.safetensors') -or -not (Test-Path 'models\wespeaker\voxceleb_resnet34_LM.onnx')) {
    & $python -m ai_engine.download_models; Assert-Ok 'Downloading models'
}

if ($Rebuild -or -not (Test-Path 'frontend\dist\index.html')) {
    npm --prefix frontend install; Assert-Ok 'npm install'
    npm --prefix frontend run build; Assert-Ok 'Frontend build'
}

Write-Host "VoiceGuard: http://localhost:$Port   (Ctrl+C to stop)"
& $python -m uvicorn --factory backend.app.main:create_app --host 127.0.0.1 --port $Port
