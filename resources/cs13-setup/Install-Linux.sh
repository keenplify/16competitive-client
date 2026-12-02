#!/bin/sh
set -eu
src=$(dirname "$(realpath "$0")")/cstrk13
if [ "$#" -gt 0 ]; then root=$1
elif command -v zenity >/dev/null; then root=$(zenity --file-selection --directory --title='Select the Xash3D folder containing valve')
elif command -v kdialog >/dev/null; then root=$(kdialog --getexistingdirectory "$HOME" --title 'Select the Xash3D folder containing valve')
else printf 'Xash3D folder containing valve: '; IFS= read -r root; fi
[ -d "$root/valve" ] || { echo 'Select the game data folder containing valve.' >&2; exit 1; }
[ -f "$src/liblist.gam" ] || { echo 'Extract the full ZIP before installing.' >&2; exit 1; }
target="$root/cstrk13"
[ ! -e "$target" ] && [ ! -L "$target" ] || { echo 'CS 1.3 folder already exists.' >&2; exit 1; }
stage=$(mktemp -d -- "$root/.cs13-install.XXXXXXXX")
trap 'rm -rf -- "$stage"' EXIT
trap 'exit 1' HUP INT TERM
cp -R -- "$src" "$stage/cstrk13"
mv -nT -- "$stage/cstrk13" "$target"
[ ! -e "$stage/cstrk13" ] || { echo 'CS 1.3 folder already exists.' >&2; exit 1; }
echo "Installed CS 1.3 mod files in $target"
