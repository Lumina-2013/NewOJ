param([switch]$Initialize)
# Use PowerShell 7. The encrypted signing key never travels with the application.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$publicFile = Join-Path $root 'electron/update-public.json'
$secrets = Join-Path $env:LOCALAPPDATA 'NewOJ-Publisher'
$privateFile = Join-Path $secrets 'update-rsa-v1.dpapi'
$rsa = [Security.Cryptography.RSA]::Create()
try {
    if ($Initialize) {
        if ((Test-Path -LiteralPath $publicFile) -or (Test-Path -LiteralPath $privateFile)) { throw 'Signing identity already exists.' }
        $rsa.KeySize = 3072
        New-Item -ItemType Directory -Force -Path $secrets | Out-Null
        $protected = ConvertTo-SecureString -String ([Convert]::ToBase64String($rsa.ExportPkcs8PrivateKey())) -AsPlainText -Force
        ConvertFrom-SecureString -SecureString $protected | Set-Content -LiteralPath $privateFile -Encoding ascii
        @{key=[Convert]::ToBase64String($rsa.ExportSubjectPublicKeyInfo())} | ConvertTo-Json | Set-Content -LiteralPath $publicFile -Encoding utf8NoBOM
        Write-Output 'Update identity created. Only the public key is in the application directory.'
        return
    }
    if (!(Test-Path -LiteralPath $privateFile)) { throw 'Missing publisher key. Use the original Windows publishing account.' }
    $protected = Get-Content -LiteralPath $privateFile -Raw | ForEach-Object { ConvertTo-SecureString -String $_.Trim() }
    $rsa.ImportPkcs8PrivateKey([Convert]::FromBase64String((ConvertFrom-SecureString -SecureString $protected -AsPlainText)),[ref]$null)
    $pinned = (Get-Content -LiteralPath $publicFile -Raw | ConvertFrom-Json).key
    if ($pinned -cne [Convert]::ToBase64String($rsa.ExportSubjectPublicKeyInfo())) { throw 'Incorrect publisher key.' }
    $version = (Get-Content -LiteralPath (Join-Path $root 'package.json') -Raw | ConvertFrom-Json).version
    $release = Join-Path $root 'release'
    $exe = Get-Item -LiteralPath (Join-Path $release "NewOJ-Setup-$version-x64.exe")
    if ($exe.VersionInfo.ProductVersion -ne $version) { throw 'Installer version mismatch.' }
    $sha512 = [Convert]::ToBase64String([Convert]::FromHexString((Get-FileHash $exe.FullName -Algorithm SHA512).Hash))
    $latest = Get-Content -LiteralPath (Join-Path $release 'latest.yml') -Raw
    if (!$latest.Contains($sha512) -or !$latest.Contains("version: $version") -or !$latest.Contains($exe.Name)) { throw 'Invalid latest.yml' }
    $manifest = [ordered]@{product='NewOJ-win-x64'; version=$version; file=$exe.Name; size=$exe.Length; sha512=$sha512}
    $payload = [Text.Encoding]::UTF8.GetBytes(($manifest | ConvertTo-Json -Compress))
    $signature = $rsa.SignData($payload,[Security.Cryptography.HashAlgorithmName]::SHA256,[Security.Cryptography.RSASignaturePadding]::Pkcs1)
    $envelope = [ordered]@{ payload=[Convert]::ToBase64String($payload);signature=[Convert]::ToBase64String($signature) }
    $envelope | ConvertTo-Json -Compress | Set-Content -LiteralPath (Join-Path $release 'newoj.json') -Encoding utf8NoBOM
    $hash = (Get-FileHash -LiteralPath $exe.FullName -Algorithm SHA256).Hash.ToLowerInvariant()
    "$hash  $($exe.Name)" | Set-Content -LiteralPath ($exe.FullName+'.sha256') -Encoding ascii
    Write-Output "Signed NewOJ $version manifest"
} finally {
    $rsa.Dispose()
}
