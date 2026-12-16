param(
    [string]$IdentityFile
)

$envFile = Join-Path $PSScriptRoot "..\.env"
if (-not (Test-Path -LiteralPath $envFile -PathType Leaf)) {
    throw "Local .env file not found. Create it from .env.example and set VPS_IP and VPS_USER."
}

function Get-LocalEnvValue {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Name
    )

    $namePattern = '^\s*' + [regex]::Escape($Name) + '\s*='
    $matchingLines = @(Get-Content -LiteralPath $envFile | Where-Object { $_ -match $namePattern })
    if ($matchingLines.Count -ne 1) {
        throw "Expected exactly one $Name setting in the local .env file."
    }

    $valuePattern = '^\s*' + [regex]::Escape($Name) + '\s*=\s*'
    $value = ($matchingLines[0] -replace $valuePattern, '').Trim()
    if (
        $value.Length -ge 2 -and
        (($value[0] -eq '"' -and $value[$value.Length - 1] -eq '"') -or
            ($value[0] -eq "'" -and $value[$value.Length - 1] -eq "'"))
    ) {
        $value = $value.Substring(1, $value.Length - 2)
    }

    if ([string]::IsNullOrWhiteSpace($value)) {
        throw "$Name is empty in the local .env file."
    }

    return $value
}

$vpsIp = Get-LocalEnvValue -Name "VPS_IP"
$parsedIp = $null
if (-not [System.Net.IPAddress]::TryParse($vpsIp, [ref]$parsedIp)) {
    throw "VPS_IP in .env must contain a valid IP address."
}

$user = Get-LocalEnvValue -Name "VPS_USER"
if ($user -notmatch '^[A-Za-z_][A-Za-z0-9_.-]*$') {
    throw "VPS_USER in .env must be a valid SSH username."
}

if (-not (Get-Command ssh -ErrorAction SilentlyContinue)) {
    throw "OpenSSH Client was not found. Install the Windows OpenSSH Client feature."
}

$sshArguments = @()
if (-not [string]::IsNullOrWhiteSpace($IdentityFile)) {
    if (-not (Test-Path -LiteralPath $IdentityFile -PathType Leaf)) {
        throw "SSH private key not found at '$IdentityFile'."
    }
    $sshArguments += @("-i", $IdentityFile, "-o", "IdentitiesOnly=yes")
}

$sshArguments += "$user@$vpsIp"
& ssh @sshArguments
if ($LASTEXITCODE -ne 0) {
    throw "OpenSSH exited with status $LASTEXITCODE."
}
