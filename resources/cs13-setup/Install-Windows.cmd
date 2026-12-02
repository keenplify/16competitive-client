@echo off
setlocal
set "CS13_SOURCE=%~dp0cstrk13"
powershell.exe -NoProfile -STA -Command "$ErrorActionPreference='Stop'; Add-Type -AssemblyName System.Windows.Forms; $picker=New-Object Windows.Forms.FolderBrowserDialog; $picker.Description='Select the Xash3D game data folder containing valve'; if($picker.ShowDialog() -ne 'OK'){exit}; $root=$picker.SelectedPath; if(!(Test-Path -LiteralPath (Join-Path $root 'valve') -PathType Container)){throw 'Choose the folder containing valve.'}; if(!(Test-Path -LiteralPath (Join-Path $env:CS13_SOURCE 'liblist.gam'))){throw 'Extract the entire ZIP first.'}; $dest=Join-Path $root 'cstrk13'; if(Test-Path -LiteralPath $dest){throw 'CS 1.3 folder already exists.'}; $stage=Join-Path $root ([guid]::NewGuid()); try{Copy-Item -LiteralPath $env:CS13_SOURCE -Destination $stage -Recurse; [IO.Directory]::Move($stage,$dest); Write-Host ('Installed to '+$dest)} finally{if(Test-Path -LiteralPath $stage){Remove-Item -LiteralPath $stage -Force -Recurse}}"
pause
