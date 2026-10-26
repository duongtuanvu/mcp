Option Explicit
Dim shell, fso, root, command, nodeExe, agent, home
Set shell = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(fso.GetParentFolderName(WScript.ScriptFullName))
agent = fso.BuildPath(root, "extensions\hybrid\gui-agent.mjs")
nodeExe = fso.BuildPath(root, "runtime\node\node.exe")
If Not fso.FileExists(nodeExe) Then nodeExe = "node"
If Not fso.FileExists(agent) Then WScript.Quit 1
command = Chr(34) & nodeExe & Chr(34) & " " & Chr(34) & agent & Chr(34)
shell.CurrentDirectory = root
shell.Run command, 0, False
