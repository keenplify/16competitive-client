#!/bin/zsh
set -eu
fail() { print -u2 -r -- "$1"; exit 1; }
source_dir="${0:A:h}/cstrk13"
[[ -f "$source_dir/liblist.gam" && -f "$source_dir/cl_dlls/client.dll" ]] || fail 'Extract the entire ZIP before starting the installer.'
if (( $# )); then
  root=$1
else
  root=$(/usr/bin/osascript -e 'POSIX path of (choose folder with prompt "Select the Xash3D game data folder containing valve")') || exit 1
fi
[[ -d "$root/valve" ]] || fail 'Choose the game data folder that contains the valve folder.'
root=${root:A}
target="$root/cstrk13"
[[ ! -e "$target" && ! -L "$target" ]] || fail "A cstrk13 installation already exists at $target."
stage=$(/usr/bin/mktemp -d "$root/.cs13-install.XXXXXXXX")
trap '/bin/rm -rf -- "$stage"' EXIT
trap 'exit 1' HUP INT TERM
/usr/bin/ditto --norsrc --noextattr "$source_dir" "$stage/cstrk13"
/bin/mv -n "$stage/cstrk13" "$root/"
[[ ! -d "$stage/cstrk13" ]] || fail 'Another installation already exists. Installation stopped.'
print -r -- "CS 1.3 mod files installed in $target"
print -r -- 'Playing on Apple Silicon also requires a compatible native CS 1.3 client.'
