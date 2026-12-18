#!/bin/zsh
set -eu
fail() { print -u2 -r -- "$1"; exit 1; }
source_dir="${0:A:h}/cstrike"
[[ -f "$source_dir/liblist.gam" && -f "$source_dir/cl_dlls/client.dll" ]] || fail 'Extract the entire ZIP before starting the installer.'
if (( $# )); then
  root=$1
else
  root=$(/usr/bin/osascript -e 'POSIX path of (choose folder with prompt "Select your Half-Life (WON) folder, the one with hl.exe and valve")') || exit 1
fi
[[ -d "$root/valve" && -f "$root/hl.exe" ]] || fail 'Choose the Half-Life (WON) folder that contains hl.exe and valve.'
root=${root:A}
target="$root/cstrike"
[[ ! -e "$target" && ! -L "$target" ]] || fail "A cstrike folder already exists at $target. Nothing was changed."
stage=$(/usr/bin/mktemp -d "$root/.cs13-install.XXXXXXXX")
trap '/bin/rm -rf -- "$stage"' EXIT
trap 'exit 1' HUP INT TERM
/usr/bin/ditto --norsrc --noextattr "$source_dir" "$stage/cstrike"
/bin/mv -n "$stage/cstrike" "$root/"
[[ ! -d "$stage/cstrike" ]] || fail 'Another installation already exists. Installation stopped.'
print -r -- "CS 1.3 mod files installed in $target"
print -r -- 'Playing on Apple Silicon also requires a compatible native CS 1.3 client.'
