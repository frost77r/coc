$ErrorActionPreference = "Stop"

$SdkDir = if ($env:ANDROID_SDK_ROOT) { $env:ANDROID_SDK_ROOT } else { "D:\Android\Sdk" }
$BuildTools = Join-Path $SdkDir "build-tools\34.0.0"
$AndroidJar = Join-Path $SdkDir "platforms\android-34\android.jar"

$Aapt2 = Join-Path $BuildTools "aapt2.exe"
$D8 = Join-Path $BuildTools "d8.bat"
$ZipAlign = Join-Path $BuildTools "zipalign.exe"
$ApkSigner = Join-Path $BuildTools "apksigner.bat"

$ApkRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$WarMonitorDir = Split-Path -Parent $ApkRoot
$BuildDir = Join-Path $ApkRoot "build"
$GenDir = Join-Path $BuildDir "gen"
$ObjDir = Join-Path $BuildDir "obj"
$ResFlat = Join-Path $BuildDir "res.zip"
$UnalignedApk = Join-Path $BuildDir "app-unaligned.apk"
$AlignedApk = Join-Path $BuildDir "app-aligned.apk"
$OutApk = Join-Path $WarMonitorDir "frost-war-monitor.apk"
$Keystore = Join-Path $ApkRoot "frost-release.jks"

if (Test-Path $BuildDir) { Remove-Item -Recurse -Force $BuildDir }
New-Item -ItemType Directory -Force -Path $GenDir, $ObjDir | Out-Null

Write-Host "[1/6] Compiling resources with aapt2..."
& $Aapt2 compile --dir (Join-Path $ApkRoot "res") -o $ResFlat
if ($LASTEXITCODE -ne 0) { throw "aapt2 compile failed" }

Write-Host "[2/6] Linking resources and generating R.java..."
& $Aapt2 link `
  -I $AndroidJar `
  --manifest (Join-Path $ApkRoot "AndroidManifest.xml") `
  --java $GenDir `
  -o $UnalignedApk `
  --min-sdk-version 24 `
  --target-sdk-version 28 `
  $ResFlat
if ($LASTEXITCODE -ne 0) { throw "aapt2 link failed" }

Write-Host "[3/6] Compiling Java sources..."
$JavaFiles = @(
  (Join-Path $WarMonitorDir "java\WarMemReader.java")
) + (Get-ChildItem (Join-Path $ApkRoot "src") -Recurse -Filter "*.java" | ForEach-Object { $_.FullName }) +
  (Get-ChildItem $GenDir -Recurse -Filter "*.java" | ForEach-Object { $_.FullName })

javac -source 8 -target 8 -encoding UTF-8 -classpath $AndroidJar -d $ObjDir @JavaFiles
if ($LASTEXITCODE -ne 0) { throw "javac failed" }

Write-Host "[4/6] Converting .class to classes.dex with d8..."
$ClassFiles = Get-ChildItem $ObjDir -Recurse -Filter "*.class" | ForEach-Object { $_.FullName }
& $D8 --min-api 24 --lib $AndroidJar --output $BuildDir @ClassFiles
if ($LASTEXITCODE -ne 0) { throw "d8 failed" }

Write-Host "[5/6] Packing classes.dex into APK and zipaligning..."
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$zip = [System.IO.Compression.ZipFile]::Open($UnalignedApk, [System.IO.Compression.ZipArchiveMode]::Update)
try {
  $existing = $zip.GetEntry("classes.dex")
  if ($existing) { $existing.Delete() }
  [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, (Join-Path $BuildDir "classes.dex"), "classes.dex", [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
} finally {
  $zip.Dispose()
}

& $ZipAlign -f 4 $UnalignedApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "zipalign failed" }

Write-Host "[6/6] Signing APK (v1 + v2)..."
if (-not (Test-Path $Keystore)) {
  $prevPref = $ErrorActionPreference
  $ErrorActionPreference = "Continue"
  & keytool -genkeypair `
    -keystore $Keystore `
    -storepass android -keypass android `
    -alias frostdebug `
    -keyalg RSA -keysize 2048 -validity 10000 `
    -dname "CN=FrostWarMonitor,O=Frost,C=CN" 2>&1 | Out-Null
  $ErrorActionPreference = $prevPref
  if ($LASTEXITCODE -ne 0) { throw "keytool failed" }
}

$prevPref2 = $ErrorActionPreference
$ErrorActionPreference = "Continue"
& $ApkSigner sign --ks $Keystore --ks-pass pass:android --key-pass pass:android --ks-key-alias frostdebug --out $OutApk $AlignedApk
if ($LASTEXITCODE -ne 0) { throw "apksigner sign failed" }

& $ApkSigner verify --print-certs $OutApk
$ErrorActionPreference = $prevPref2
if ($LASTEXITCODE -ne 0) { throw "apksigner verify failed" }

$item = Get-Item $OutApk
Write-Host ("SUCCESS: {0} ({1:N0} bytes / {2:N1} KB)" -f $item.FullName, $item.Length, ($item.Length / 1024))
