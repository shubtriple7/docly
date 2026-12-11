# Run from any directory. This opt-in integration check requires Microsoft Office.
$ErrorActionPreference = 'Stop'
$active = Get-Process WINWORD, EXCEL, POWERPNT -ErrorAction SilentlyContinue
if ($active) { throw 'Close Microsoft Office before running this isolated integration check.' }

$repo = Split-Path -Parent $PSScriptRoot
$root = Join-Path $repo ('dist/overnight/office-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $root -Force | Out-Null
$title = 'External Office round trip'
$previousFixtureDir = $env:DOCLY_EXTERNAL_OFFICE_DIR

$word = New-Object -ComObject Word.Application
try {
    $word.DisplayAlerts = 0
    $doc = $word.Documents.Add()
    try {
        $doc.Content.Text = $title
        $doc.SaveAs2((Join-Path $root 'source.docx'), 16)
    } finally { $doc.Close(0) }
} finally { $word.Quit(0) }

$excel = New-Object -ComObject Excel.Application
try {
    $excel.DisplayAlerts = $false
    $book = $excel.Workbooks.Add()
    try {
        $sheet = $book.Worksheets.Item(1)
        $sheet.Name = 'External Office'
        $sheet.Cells.Item(1, 1).Formula = '=6*7'
        $book.SaveAs((Join-Path $root 'source.xlsx'), 51)
    } finally { $book.Close($false) }
} finally { $excel.Quit() }

$powerPoint = New-Object -ComObject PowerPoint.Application
try {
    $deck = $powerPoint.Presentations.Add(0)
    try {
        $slide = $deck.Slides.Add(1, 1)
        $slide.Shapes.Title.TextFrame.TextRange.Text = $title
        $deck.SaveAs((Join-Path $root 'source.pptx'), 24)
    } finally { $deck.Close() }
} finally { $powerPoint.Quit() }

Push-Location $repo
try {
    $env:DOCLY_EXTERNAL_OFFICE_DIR = $root
    npm test -- regression-native-office-roundtrip.js
    if ($LASTEXITCODE -ne 0) { throw 'The Docly native round-trip test failed.' }
} finally {
    $env:DOCLY_EXTERNAL_OFFICE_DIR = $previousFixtureDir
    Pop-Location
}

$word = New-Object -ComObject Word.Application
try {
    $word.DisplayAlerts = 0
    $doc = $word.Documents.Open((Join-Path $root 'copy.docx'), $false, $true)
    try {
        if ($doc.Content.Text.Trim() -ne $title) { throw 'Word text did not round-trip.' }
        Write-Output 'PASS Microsoft Word reopened its text.'
    } finally { $doc.Close(0) }
} finally { $word.Quit(0) }

$excel = New-Object -ComObject Excel.Application
try {
    $excel.DisplayAlerts = $false
    $book = $excel.Workbooks.Open((Join-Path $root 'copy.xlsx'), 0, $true)
    try {
        $sheet = $book.Worksheets.Item(1)
        if ($sheet.Name -ne 'External Office' -or $sheet.Cells.Item(1, 1).Formula -ne '=6*7' -or
            $sheet.Cells.Item(1, 1).Value2 -ne 42) { throw 'Excel formula or result did not round-trip.' }
        Write-Output 'PASS Microsoft Excel reopened its formula and result.'
    } finally { $book.Close($false) }
} finally { $excel.Quit() }

$powerPoint = New-Object -ComObject PowerPoint.Application
try {
    $deck = $powerPoint.Presentations.Open((Join-Path $root 'copy.pptx'), -1, 0, 0)
    try {
        if ($deck.Slides.Count -ne 1 -or $deck.Slides.Item(1).Shapes.Title.TextFrame.TextRange.Text -ne $title) {
            throw 'PowerPoint slide content did not round-trip.'
        }
        Write-Output 'PASS Microsoft PowerPoint reopened its slide title.'
    } finally { $deck.Close() }
} finally { $powerPoint.Quit() }
Write-Output "Fixtures: $root"
