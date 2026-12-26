# PC Housekeeping updater. PC Housekeeping starts this when you click "Install update", then closes.
# It waits for the app to close, copies the new files in, and starts the app again.
param(
    [Parameter(Mandatory)] [string]$Zip,      # pc-housekeeping-update-vX.Y.Z.zip or PC-Housekeeping-X.Y.Z-win-x64.zip
    [Parameter(Mandatory)] [string]$AppDir,   # the app folder
    [int]$WaitPid = 0,
    [string]$Nonce = '',
    [string]$ExeName = 'PC Housekeeping.exe'  # 1.3.2: the .exe may have been renamed in App Icon Kit
)
$ErrorActionPreference = 'Stop'
$log = Join-Path $env:TEMP 'pc-housekeeping-update.log'
function Log($m) { Add-Content -Path $log -Value ("{0:u}  {1}" -f (Get-Date), $m) }
if (-not $ExeName) { $ExeName = 'PC Housekeeping.exe' }
$exe = Join-Path $AppDir $ExeName
Log "Started $Nonce"
try {
    Log "Update from $Zip into $AppDir"
    if ($WaitPid -gt 0) { try { Wait-Process -Id $WaitPid -Timeout 60 -ErrorAction SilentlyContinue } catch {} }
    Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe } | ForEach-Object { try { $_.Kill() } catch {} }
    Start-Sleep -Milliseconds 800

    $tmp = Join-Path $env:TEMP ('pchk-update-' + [guid]::NewGuid().ToString('N'))
    Expand-Archive -Path $Zip -DestinationPath $tmp -Force

    $full = Get-ChildItem -Path $tmp -Recurse -Filter 'PC Housekeeping.exe' -File | Select-Object -First 1
    if ($full) {
        # full package (new Electron too): copy the whole app folder over
        $src = $full.DirectoryName
        Log "Full package from $src"
        $r = Start-Process robocopy.exe -ArgumentList "`"$src`" `"$AppDir`" /E /R:3 /W:1 /NFL /NDL /NJH /NJS" -Wait -PassThru -WindowStyle Hidden
        if ($r.ExitCode -ge 8) { throw "robocopy failed ($($r.ExitCode))" }
        $pkgExe = Join-Path $AppDir 'PC Housekeeping.exe'
        if ($ExeName -ine 'PC Housekeeping.exe' -and (Test-Path -LiteralPath $pkgExe)) { Move-Item -LiteralPath $pkgExe -Destination $exe -Force; Log "Kept the name $ExeName" }
    } else {
        # app-only update: replace resources\app.asar
        $asar = Get-ChildItem -Path $tmp -Recurse -Filter 'app.asar' -File | Select-Object -First 1
        if (-not $asar) { throw 'The update zip has no app.asar in it.' }
        $dest = Join-Path $AppDir 'resources\app.asar'
        $ok = $false
        for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
            try { Copy-Item -LiteralPath $asar.FullName -Destination $dest -Force; $ok = $true } catch { Start-Sleep -Milliseconds 500 }
        }
        if (-not $ok) { throw 'Could not replace app.asar (the app may still be open).' }
        Log 'Replaced app.asar'
    }
    Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue
    Log 'Done, starting the app'
} catch {
    Log "FAILED: $($_.Exception.Message)"
    Add-Type -AssemblyName PresentationFramework
    [void][System.Windows.MessageBox]::Show("The update didn't install:`n$($_.Exception.Message)`n`nDetails: $log", 'PC Housekeeping update')
}
Start-Process -FilePath $exe
