param(
    [Parameter(Mandatory)][ValidatePattern('^vhd-[a-f0-9]{32}$')][string]$Run,
    [Parameter(Mandatory)][ValidatePattern('^S-1-[0-9-]+$')][string]$OwnerSid
)
$ErrorActionPreference = 'Stop'
$root = Join-Path (Split-Path -Parent $PSScriptRoot) ('dist/overnight/' + $Run)
if (!(Test-Path -LiteralPath $root -PathType Container)) { throw 'Missing VHD run directory.' }
if ((Get-Item -LiteralPath $root).Attributes.HasFlag([IO.FileAttributes]::ReparsePoint)) { throw 'VHD run directory must be local.' }
$image = Join-Path $root 'save-test.vhdx'
if (Test-Path -LiteralPath $image) { throw 'Test image already exists.' }
$commands = Join-Path $root 'create.txt'
$log = Join-Path $root 'elevated.log'
$ready = Join-Path $root 'ready.json'
$completed = Join-Path $root 'done'
try {
    @(
        "create vdisk file=`"$image`" maximum=128 type=expandable"
        "select vdisk file=`"$image`""
        'attach vdisk'
    ) | Set-Content -LiteralPath $commands -Encoding ascii
    & diskpart.exe /s $commands *> $log
    if ($LASTEXITCODE -ne 0) { throw 'DiskPart failed to create or attach the disposable VHD.' }

    $attached = Get-DiskImage -ImagePath $image
    $disk = @($attached | Get-Disk)
    if (!$attached.Attached -or $disk.Count -ne 1 -or $disk[0].IsBoot -or $disk[0].IsSystem -or
        $disk[0].Size -ne 128MB -or $disk[0].PartitionStyle -ne 'RAW' -or $disk[0].BusType -ne 'File Backed Virtual') {
        throw 'The exact disposable image did not resolve to a single blank virtual disk.'
    }
    # Pipeline operations are scoped to the disk resolved from this newly created image.
    $disk[0] | Initialize-Disk -PartitionStyle MBR
    $partition = $disk[0] | New-Partition -UseMaximumSize -AssignDriveLetter
    if (!$partition.DriveLetter -or $partition.DiskNumber -ne $disk[0].Number) { throw 'Unexpected test partition.' }
    $partition | Format-Volume -FileSystem NTFS -NewFileSystemLabel 'DOCLY-VHD-TEST' -Confirm:$false | Out-Null
    $fixture = "$($partition.DriveLetter):\Docly-fixture"
    New-Item -ItemType Directory -Path $fixture | Out-Null
    & icacls.exe $fixture /grant "*${OwnerSid}:(OI)(CI)M" | Add-Content -LiteralPath $log
    if ($LASTEXITCODE -ne 0) { throw 'Could not grant access to the disposable fixture folder.' }
    @{ fixture = $fixture; drive = [string]$partition.DriveLetter } |
        ConvertTo-Json -Compress | Set-Content -LiteralPath "$ready.tmp" -Encoding ascii
    Move-Item -LiteralPath "$ready.tmp" -Destination $ready
    $deadline = (Get-Date).AddMinutes(12)
    while (!(Test-Path -LiteralPath $completed) -and (Get-Date) -lt $deadline) {
        Start-Sleep -Milliseconds 500
    }
} catch {
    $_ | Out-String | Add-Content -LiteralPath $log
    Set-Content -LiteralPath (Join-Path $root 'error') -Value $_.Exception.Message
    exit 1
} finally {
    if (Test-Path -LiteralPath $image) {
        $mounted = Get-DiskImage -ImagePath $image -ErrorAction SilentlyContinue
        if ($mounted.Attached) { Dismount-DiskImage -ImagePath $image -ErrorAction Stop }
        Remove-Item -LiteralPath $image -ErrorAction Stop
    }
    Set-Content -LiteralPath (Join-Path $root 'detached') -Value 'The disposable image was detached and removed.'
}
