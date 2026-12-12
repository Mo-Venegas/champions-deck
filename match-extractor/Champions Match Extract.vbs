' Double-click to open Champions Match Extract, with no black window (2026-10-18).
' Since 0.5.0 it keeps running after its tab closes, with an icon by the clock (or in the
' taskbar overflow) to open or quit it; Settings -> Close the app stops it too.
' start.cmd runs the same app with its window, which shows what the server is doing.
' 2026-10-26: an installed copy brings its own Node.js (node\node.exe), and the Extract button
' in Champions Deck and Champions Meta starts this through the champions-extract:// link. Either
' way the app opens its own tab: a website may not reach localhost any more, so the button
' can't open it (Match Extract 0.4.0).
Option Explicit
Dim sh, fs, dir, node
Set sh = CreateObject("WScript.Shell")
Set fs = CreateObject("Scripting.FileSystemObject")
dir = fs.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir

If fs.FileExists(dir & "\node\node.exe") Then
  node = """" & dir & "\node\node.exe"""
Else
  If sh.Run("cmd /c where node", 0, True) <> 0 Then
    MsgBox "Champions Match Extract needs Node.js. Install it from https://nodejs.org, then open this again.", vbExclamation, "Champions Match Extract"
    WScript.Quit 1
  End If
  node = "node"
End If

' First time in a copied folder (or after setup files went missing): run start.cmd with its
' window, so setup's downloads and any problem can be seen. It starts the app when setup is
' done. An installed copy always has these.
If Not fs.FolderExists(dir & "\node_modules\tesseract.js") Or Not fs.FileExists(dir & "\app\data\lexicon.json") Then
  sh.Run "cmd /c """ & dir & "\start.cmd""", 1, False
  WScript.Quit 0
End If

' Already running: the server sees its port is taken, opens the app in the browser and exits.
sh.Run node & " server.js --tray", 0, False
