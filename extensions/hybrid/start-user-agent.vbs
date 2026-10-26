Option Explicit
' Per-user startup. Core Gateway/Tunnel stay in the separate Windows service.
Dim fs,sh,root,node,launcher
Set fs=CreateObject("Scripting.FileSystemObject")
Set sh=CreateObject("WScript.Shell")
root=fs.GetParentFolderName(fs.GetParentFolderName(fs.GetParentFolderName(WScript.ScriptFullName)))
node=fs.BuildPath(root,"runtime\node\node.exe")
If Not fs.FileExists(node) Then node="node.exe"
launcher=fs.BuildPath(root,"extensions\hybrid\user-startup.mjs")
If Not fs.FileExists(launcher) Then WScript.Quit 2
If WScript.Arguments.Count>0 Then
 If WScript.Arguments(0)="--validate-only" Then WScript.Quit 0
End If
sh.CurrentDirectory=root
sh.Run Chr(34)&node&Chr(34)&" "&Chr(34)&launcher&Chr(34),0,False
