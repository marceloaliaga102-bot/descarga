param(
    [int]$VersionCode = 1,
    [string]$VersionName = "1.0.0"
)

$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
$repoRoot = Split-Path $root -Parent

function Resolve-ToolRoot {
    param([string]$EnvValue, [string]$Fallback)

    if ($EnvValue -and (Test-Path $EnvValue)) {
        return (Resolve-Path $EnvValue).Path
    }
    return (Resolve-Path $Fallback).Path
}

$sdk = Resolve-ToolRoot $env:ANDROID_SDK_ROOT (Join-Path $repoRoot "..\tools\android-sdk")
if (-not (Test-Path (Join-Path $sdk "platforms\android-34\android.jar"))) {
    throw "Android SDK 34 no encontrado en $sdk"
}

$jdk = $env:JAVA_HOME
if (-not $jdk -or -not (Test-Path (Join-Path $jdk "bin\javac.exe"))) {
    $jdk = Get-ChildItem (Join-Path $repoRoot "..\tools\jdk") -Directory -ErrorAction SilentlyContinue |
        Where-Object { Test-Path (Join-Path $_.FullName "bin\javac.exe") } |
        Select-Object -First 1 -ExpandProperty FullName
}
if (-not $jdk) {
    throw "No se encontró un JDK. Define JAVA_HOME."
}

$buildTools = Join-Path $sdk "build-tools\34.0.0"
$androidJar = Join-Path $sdk "platforms\android-34\android.jar"

foreach ($tool in @("aapt2.exe", "d8.bat", "zipalign.exe", "apksigner.bat")) {
    if (-not (Test-Path (Join-Path $buildTools $tool))) {
        throw "Falta $tool en $buildTools"
    }
}

$env:JAVA_HOME = $jdk
$env:Path = "$jdk\bin;$buildTools;$sdk\platform-tools;" + $env:Path

$buildDir = Join-Path $root "build"
$distDir = Join-Path $root "dist"
$keystoreDir = Join-Path $root "keystore"
$keystoreProps = Join-Path $root "keystore.properties"
$keystoreFile = Join-Path $keystoreDir "descargav-release.jks"

New-Item -ItemType Directory -Force -Path $buildDir, $distDir, $keystoreDir | Out-Null

$storePassword = $null
$keyPassword = $null
$keyAlias = "descargav"

if (Test-Path $keystoreProps) {
    $props = @{}
    Get-Content $keystoreProps | ForEach-Object {
        $line = $_.Trim()
        if ($line -and -not $line.StartsWith("#")) {
            $parts = $line.Split("=", 2)
            if ($parts.Count -eq 2) {
                $props[$parts[0].Trim()] = $parts[1].Trim()
            }
        }
    }
    $storePassword = $props["storePassword"]
    $keyPassword = $props["keyPassword"]
    if ($props["keyAlias"]) { $keyAlias = $props["keyAlias"] }
}

if (-not $storePassword) {
    $storePassword = [guid]::NewGuid().ToString("N")
    $keyPassword = $storePassword
    @(
        "storePassword=$storePassword",
        "keyPassword=$keyPassword",
        "keyAlias=$keyAlias",
        "storeFile=keystore/descargav-release.jks"
    ) | Set-Content -Path $keystoreProps -Encoding ASCII
}

if (-not (Test-Path $keystoreFile)) {
    Write-Host "Generando keystore de firma..."
    & (Join-Path $jdk "bin\keytool.exe") -genkeypair `
        -keystore $keystoreFile `
        -storepass $storePassword `
        -keypass $keyPassword `
        -alias $keyAlias `
        -keyalg RSA `
        -keysize 2048 `
        -validity 10000 `
        -dname "CN=DescargAV, OU=Android, O=DescargAV, L=Lima, C=PE"
    if ($LASTEXITCODE -ne 0) { throw "No se pudo generar el keystore." }
}

Remove-Item -Recurse -Force $buildDir -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Force -Path `
    (Join-Path $buildDir "classes"), `
    (Join-Path $buildDir "dex"), `
    (Join-Path $buildDir "gen") | Out-Null

$sources = Get-ChildItem (Join-Path $root "src") -Recurse -Filter "*.java" | ForEach-Object FullName
if (-not $sources) { throw "No hay fuentes Java." }

Write-Host "Compilando Java..."
& (Join-Path $jdk "bin\javac.exe") `
    -source 8 -target 8 -encoding UTF-8 -Xlint:-options `
    -bootclasspath $androidJar `
    -d (Join-Path $buildDir "classes") `
    $sources
if ($LASTEXITCODE -ne 0) { throw "javac falló." }

Write-Host "Generando classes.dex..."
& (Join-Path $buildTools "d8.bat") `
    --release --min-api 24 --lib $androidJar `
    --output (Join-Path $buildDir "dex") `
    (Join-Path $buildDir "classes\com\descargav\app\MainActivity.class")
if ($LASTEXITCODE -ne 0) { throw "d8 falló." }

Write-Host "Compilando recursos..."
& (Join-Path $buildTools "aapt2.exe") compile `
    --dir (Join-Path $root "res") `
    -o (Join-Path $buildDir "res.zip")
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile falló." }

Write-Host "Enlazando APK..."
& (Join-Path $buildTools "aapt2.exe") link `
    -o (Join-Path $buildDir "base.apk") `
    -I $androidJar `
    --manifest (Join-Path $root "AndroidManifest.xml") `
    --min-sdk-version 24 `
    --target-sdk-version 34 `
    --version-code $VersionCode `
    --version-name $VersionName `
    (Join-Path $buildDir "res.zip")
if ($LASTEXITCODE -ne 0) { throw "aapt2 link falló." }

Push-Location (Join-Path $buildDir "dex")
try {
    & (Join-Path $jdk "bin\jar.exe") uf (Join-Path $buildDir "base.apk") classes.dex
    if ($LASTEXITCODE -ne 0) { throw "No se pudo añadir classes.dex." }
} finally {
    Pop-Location
}

Write-Host "Alineando..."
& (Join-Path $buildTools "zipalign.exe") -f 4 `
    (Join-Path $buildDir "base.apk") `
    (Join-Path $buildDir "aligned.apk")
if ($LASTEXITCODE -ne 0) { throw "zipalign falló." }

$output = Join-Path $distDir "DescargAV.apk"
Write-Host "Firmando..."
& (Join-Path $buildTools "apksigner.bat") sign `
    --ks $keystoreFile `
    --ks-key-alias $keyAlias `
    --ks-pass "pass:$storePassword" `
    --key-pass "pass:$keyPassword" `
    --out $output `
    (Join-Path $buildDir "aligned.apk")
if ($LASTEXITCODE -ne 0) { throw "La firma falló." }

Write-Host "Verificando..."
& (Join-Path $buildTools "apksigner.bat") verify --verbose $output
if ($LASTEXITCODE -ne 0) { throw "La verificación falló." }

$size = (Get-Item $output).Length
Write-Host ""
Write-Host "APK: $output"
Write-Host ("Tamaño: {0:N1} KB" -f ($size / 1KB))
Write-Host "Versión: $VersionName ($VersionCode)"
