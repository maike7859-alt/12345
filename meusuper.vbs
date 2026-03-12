Set WshShell = CreateObject("WScript.Shell")
Set FSO = CreateObject("Scripting.FileSystemObject")

caminho = FSO.GetParentFolderName(WScript.ScriptFullName)

WshShell.Run """" & caminho & "\meusuper.bat""", 0, False