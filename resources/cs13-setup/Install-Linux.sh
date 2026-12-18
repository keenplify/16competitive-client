#!/bin/sh
set -eu
src=$(dirname "$(realpath "$0")")/cstrike
if [ "$#" -gt 0 ]; then root=$1
elif command -v zenity >/dev/null; then root=$(zenity --file-selection --directory --title='Select your Half-Life (WON) folder, the one with hl.exe and valve')
elif command -v kdialog >/dev/null; then root=$(kdialog --getexistingdirectory "$HOME" --title 'Select your Half-Life (WON) folder, the one with hl.exe and valve')
else printf 'Half-Life (WON) folder with hl.exe and valve: '; IFS= read -r root; fi
[ -d "$root/valve" ] && [ -f "$root/hl.exe" ] || { echo 'Choose the Half-Life (WON) folder that contains hl.exe and valve.' >&2; exit 1; }
[ -f "$src/liblist.gam" ] || { echo 'Extract the full ZIP before installing.' >&2; exit 1; }
target="$root/cstrike"
[ ! -e "$target" ] && [ ! -L "$target" ] || { echo 'A cstrike folder already exists here. Nothing was changed.' >&2; exit 1; }
stage=$(mktemp -d -- "$root/.cs13-install.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
trap 'exit 1' HUP INT TERM
cp -R -- "$src" "$stage/cstrike"
mv -nT -- "$stage/cstrike" "$target"
[ ! -e "$stage/cstrike" ] || { echo 'A cstrike folder already exists here. Nothing was changed.' >&2; exit 1; }
echo "Installed CS 1.3 mod files in $target"
