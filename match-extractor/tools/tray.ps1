# Champions Match Extract's icon by the clock (the taskbar's notification area or its overflow).
# the owner, 2026-10-30: "have the app close to the background like in the taskbar overflow". server.js
# starts this hidden when it runs with --tray (the .vbs does) and the app keeps running after its
# tab closes. Open (or a double-click) opens the app in the default browser; Quit stops it. The
# icon goes away by itself when the app stops some other way (Settings -> Close the app, an update).
param(
  [int]$Port = 5178,
  [int]$NodePid = 0,
  [string]$Icon = '',
  [switch]$Intro
)
Add-Type -AssemblyName System.Windows.Forms, System.Drawing

$tray = New-Object System.Windows.Forms.NotifyIcon
if ($Icon -and (Test-Path -LiteralPath $Icon)) { $tray.Icon = New-Object System.Drawing.Icon($Icon) }
else { $tray.Icon = [System.Drawing.SystemIcons]::Application }
$tray.Text = 'Champions Match Extract'

$open = { Start-Process "http://localhost:$Port/" }
$quit = {
  try { (New-Object System.Net.WebClient).UploadString("http://127.0.0.1:$Port/api/quit", '') | Out-Null } catch {}
  $tray.Visible = $false
  [System.Windows.Forms.Application]::Exit()
}

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$itemOpen = $menu.Items.Add('Open Match Extract')
$itemOpen.Font = New-Object System.Drawing.Font($itemOpen.Font, [System.Drawing.FontStyle]::Bold)
$itemOpen.add_Click($open)
[void]$menu.Items.Add('-')
$menu.Items.Add('Quit Match Extract').add_Click($quit)
$tray.ContextMenuStrip = $menu
$tray.add_MouseClick({ param($s, $e) if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) { & $open } })
$tray.Visible = $true

# The first time: say where it went.
if ($Intro) { $tray.ShowBalloonTip(8000, 'Champions Match Extract', 'It keeps running here after you close its tab. Click to open it, right-click to quit.', [System.Windows.Forms.ToolTipIcon]::Info) }

# Leave when the app has stopped.
$timer = New-Object System.Windows.Forms.Timer
$timer.Interval = 1000
$timer.add_Tick({
  if ($NodePid -and -not (Get-Process -Id $NodePid -ErrorAction SilentlyContinue)) {
    $tray.Visible = $false
    [System.Windows.Forms.Application]::Exit()
  }
})
$timer.Start()

[System.Windows.Forms.Application]::Run()
$tray.Dispose()
