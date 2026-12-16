# Galpao 3D: instala (se precisar) e executa
# Deixe este script e o .env na mesma pasta.

$ErrorActionPreference = "Stop"

$repo       = "https://github.com/Inexxa-Technology/galpao-3d.git"
$pasta      = Join-Path $PSScriptRoot "galpao-3d"
$pastaBack  = Join-Path $pasta "Backend"
$pastaFront = Join-Path $pasta "Front-end\frontend"
$envOrigem  = Join-Path $PSScriptRoot ".env"
$envBack    = Join-Path $pastaBack ".env"
$envFront   = Join-Path $pastaFront ".env"

function Existe($comando) {
    return [bool](Get-Command $comando -ErrorAction SilentlyContinue)
}

function AtualizarPath {
    $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
                [Environment]::GetEnvironmentVariable("Path", "User")
}

function Instalar($comando, $id) {
    if (Existe $comando) {
        Write-Host "[OK] $comando ja instalado, pulando."
        return
    }
    Write-Host "[INSTALANDO] $id"
    winget install -e --id $id
    AtualizarPath
    if (-not (Existe $comando)) {
        throw "$comando nao foi encontrado. Feche o PowerShell, abra de novo e rode o script."
    }
}

# O .env de origem so e necessario enquanto faltar a copia no projeto
$faltaEnv = -not ((Test-Path $envBack) -and (Test-Path $envFront))
if ($faltaEnv -and -not (Test-Path $envOrigem)) {
    throw "Falta o arquivo .env em $PSScriptRoot"
}

# 1. Programas
Instalar "node" "OpenJS.NodeJS.LTS"
Instalar "git"  "Git.Git"

$versao = [version]((node -v).TrimStart("v"))
if ($versao -lt [version]"20.9.0") {
    throw "Node $versao e antigo. Atualize com: winget upgrade -e --id OpenJS.NodeJS.LTS"
}

# 2. Projeto
if (Test-Path (Join-Path $pasta ".git")) {
    Write-Host "[OK] Projeto ja baixado, pulando."
} else {
    git clone $repo $pasta
    if ($LASTEXITCODE -ne 0) { throw "Falha ao baixar o projeto. Confira seu acesso ao GitHub." }
}

# 3. Dependencias (em cada pasta que tiver package.json)
$pacotes = Get-ChildItem $pasta -Recurse -Filter package.json |
    Where-Object { $_.FullName -notmatch "node_modules|\.next" }

foreach ($pacote in $pacotes) {
    $dir = $pacote.DirectoryName
    # O npm cria este arquivo ao terminar a instalacao
    if (Test-Path (Join-Path $dir "node_modules\.package-lock.json")) {
        Write-Host "[OK] Dependencias ja instaladas em $dir, pulando."
        continue
    }
    Write-Host "[INSTALANDO] Dependencias em $dir"
    Push-Location $dir
    npm.cmd install
    $codigo = $LASTEXITCODE
    Pop-Location
    if ($codigo -ne 0) { throw "npm install falhou em $dir" }
}

# 4. Copiar o .env para o projeto (uma unica vez)
foreach ($destino in @($envBack, $envFront)) {
    if (Test-Path $destino) {
        Write-Host "[OK] $destino ja existe, mantendo."
    } else {
        Copy-Item $envOrigem $destino
        Write-Host "[COPIADO] $destino"
    }
}

# 5. Executar: cada um abre na sua propria janela
Start-Process powershell -WorkingDirectory $pastaBack  -ArgumentList "-NoExit", "-Command", "npm.cmd start"
Start-Process powershell -WorkingDirectory $pastaFront -ArgumentList "-NoExit", "-Command", "npm.cmd run dev"

Start-Sleep -Seconds 8
Start-Process "http://localhost:3000"