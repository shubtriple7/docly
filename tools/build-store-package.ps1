[CmdletBinding(DefaultParameterSetName = 'Store')]
param(
    [Parameter(Mandatory)][string]$UnpackedDirectory,
    [Parameter(Mandatory)][string]$OutputDirectory,
    [Parameter(Mandatory, ParameterSetName = 'Store')][string]$IdentityName,
    [Parameter(Mandatory, ParameterSetName = 'Store')][string]$Publisher,
    [Parameter(Mandatory, ParameterSetName = 'Store')][string]$PublisherDisplayName,
    [Parameter(Mandatory, ParameterSetName = 'Store')][string]$DisplayName,
    [Parameter(Mandatory, ParameterSetName = 'Local')][switch]$LocalTest
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$runtime = (Resolve-Path -LiteralPath $UnpackedDirectory).Path
$metadata = Get-Content -LiteralPath (Join-Path $repo 'package.json') -Raw | ConvertFrom-Json
$version = "$($metadata.version).0"
if ($version -notmatch '^\d+\.\d+\.\d+\.0$') { throw "Invalid Store package version $version" }
if ($LocalTest) {
    $IdentityName = 'Docly.DesktopEditors.LocalTest'
    $Publisher = 'CN=Docly Local Certification'
    $PublisherDisplayName = 'Docly Local Certification'
    $DisplayName = 'Docly Local Certification'
}
$suffix = if ($LocalTest) { '-local-test' } else { '' }
$exe = "$($metadata.build.productName).exe"
foreach ($file in @($exe, 'resources/app.asar')) {
    if (!(Test-Path -LiteralPath (Join-Path $runtime $file) -PathType Leaf)) { throw "Missing packaged runtime file $file" }
}
$kits = Join-Path ${env:ProgramFiles(x86)} 'Windows Kits/10/bin'
$makeAppx = Get-ChildItem -LiteralPath $kits -Directory |
    Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName 'x64/makeappx.exe') } |
    Sort-Object -Property { [version]$_.Name } -Descending | Select-Object -First 1
if (!$makeAppx) { throw 'Install the Windows SDK MakeAppx tool.' }
$makeAppx = Join-Path $makeAppx.FullName 'x64/makeappx.exe'
$output = (New-Item -Path $OutputDirectory -ItemType Directory -Force).FullName
$stage = Join-Path $output "stage$suffix-$version"
New-Item -Path $stage -ItemType Directory | Out-Null
$logos = (New-Item -Path (Join-Path $stage 'StoreAssets') -ItemType Directory).FullName

$framework = Join-Path $env:SystemRoot 'Microsoft.NET/Framework64/v4.0.30319'
$compiler = Join-Path $framework 'csc.exe'
$speechAssembly = Join-Path $env:SystemRoot 'Microsoft.NET/assembly/GAC_MSIL/System.Speech'
$speechReference = Get-ChildItem -LiteralPath $speechAssembly -Filter System.Speech.dll -Recurse -File | Select-Object -First 1
if (!(Test-Path -LiteralPath $compiler) -or !$speechReference) { throw 'Windows .NET Framework speech build tools are required.' }
$speechHelper = Join-Path $stage 'DoclySpeech.exe'
& $compiler /nologo /target:exe /platform:x64 /optimize+ "/reference:$($speechReference.FullName)" "/out:$speechHelper" (Join-Path $PSScriptRoot 'DoclySpeech.cs')
if ($LASTEXITCODE -ne 0) { throw 'Could not build the bundled Windows speech helper.' }
$storeMarker = Join-Path $stage 'docly-store-runtime.json'
Set-Content -LiteralPath $storeMarker -Value '{"channel":"microsoft-store"}' -Encoding utf8

Add-Type -AssemblyName System.Drawing
$source = [Drawing.Image]::FromFile((Join-Path $repo 'assets/docly_icon.png'))
try {
    foreach ($size in @(44, 50, 150)) {
        $bitmap = [Drawing.Bitmap]::new($size, $size)
        try {
            $graphics = [Drawing.Graphics]::FromImage($bitmap)
            try {
                $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
                $graphics.DrawImage($source, 0, 0, $size, $size)
            } finally { $graphics.Dispose() }
            $bitmap.Save((Join-Path $logos "Logo$size.png"), [Drawing.Imaging.ImageFormat]::Png)
        } finally { $bitmap.Dispose() }
    }
} finally { $source.Dispose() }

[xml]$manifest = @'
<Package xmlns="http://schemas.microsoft.com/appx/manifest/foundation/windows10"
         xmlns:uap="http://schemas.microsoft.com/appx/manifest/uap/windows10"
         xmlns:rescap="http://schemas.microsoft.com/appx/manifest/foundation/windows10/restrictedcapabilities"
         IgnorableNamespaces="uap rescap">
  <Identity Name="" Publisher="" Version="" ProcessorArchitecture="x64" />
  <Properties>
    <DisplayName />
    <PublisherDisplayName />
    <Logo>StoreAssets\Logo50.png</Logo>
  </Properties>
  <Dependencies>
    <TargetDeviceFamily Name="Windows.Desktop" MinVersion="10.0.19045.0" MaxVersionTested="10.0.19045.0" />
  </Dependencies>
  <Resources><Resource Language="en-US" /></Resources>
  <Applications>
    <Application Id="Docly" Executable="" EntryPoint="Windows.FullTrustApplication">
      <uap:VisualElements DisplayName="" Description="Docly PDF workspace and document study tools"
          BackgroundColor="transparent" Square150x150Logo="StoreAssets\Logo150.png"
          Square44x44Logo="StoreAssets\Logo44.png" />
      <Extensions>
        <uap:Extension Category="windows.fileTypeAssociation">
          <uap:FileTypeAssociation Name="docly-pdf">
            <uap:SupportedFileTypes><uap:FileType>.pdf</uap:FileType></uap:SupportedFileTypes>
          </uap:FileTypeAssociation>
        </uap:Extension>
      </Extensions>
    </Application>
  </Applications>
  <Capabilities><rescap:Capability Name="runFullTrust" /></Capabilities>
</Package>
'@
$manifest.Package.Identity.Name = $IdentityName
$manifest.Package.Identity.Publisher = $Publisher
$manifest.Package.Identity.Version = $version
$manifest.Package.Properties.DisplayName = $DisplayName
$manifest.Package.Properties.PublisherDisplayName = $PublisherDisplayName
$manifest.Package.Applications.Application.Executable = $exe
$manifest.Package.Applications.Application.VisualElements.DisplayName = $DisplayName
$manifestPath = Join-Path $stage 'AppxManifest.xml'
$manifest.Save($manifestPath)

$mapping = Join-Path $stage 'mapping.txt'
$files = @('[Files]', ('"{0}" "AppxManifest.xml"' -f $manifestPath))
$files += ('"{0}" "resources\DoclySpeech.exe"' -f $speechHelper)
$files += ('"{0}" "resources\docly-store-runtime.json"' -f $storeMarker)
$files += Get-ChildItem -LiteralPath $logos -File | ForEach-Object {
    '"{0}" "StoreAssets\{1}"' -f $_.FullName, $_.Name
}
$files += Get-ChildItem -LiteralPath $runtime -Recurse -File | Where-Object {
    $_.FullName -ne (Join-Path $runtime 'resources/default_app.asar')
} | ForEach-Object {
    '"{0}" "{1}"' -f $_.FullName, $_.FullName.Substring($runtime.TrimEnd('\').Length + 1)
}
Set-Content -LiteralPath $mapping -Value $files -Encoding Unicode
$package = Join-Path $output "Docly-$version-x64$suffix.msix"
& $makeAppx pack /f $mapping /p $package
if ($LASTEXITCODE -ne 0) { throw "MakeAppx failed with exit code $LASTEXITCODE." }
Get-FileHash -LiteralPath $package -Algorithm SHA256
