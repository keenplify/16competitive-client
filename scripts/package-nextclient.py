"""Build the Windows download from the stock 2.5.3 installer using innounp 2."""
import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import tempfile
import zipfile


INSTALLER_SHA256 = "54f06128edbe1b031585fc0e5f428f0d58efbf1cec202165f360ae39566dfe65"
GAME_DIRS = {"valve", "valve_hd", "cstrike", "cstrike_hd", "platform"}
ROOT_FILE = re.compile(r"cstrike\.exe|crashpad_handler\.exe|[\w-]+\.(?:asi|dll)|steam_appid\.txt|language\.inf|setting_guard\.ini|user_game_config,[123]\.ini", re.I)
EXCLUDED = {"config.cfg", "userconfig.cfg", "autoexec.cfg", "voice_ban.dt", "serverbrowser.vdf"}


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("installer", "innounp", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    installer, tool, output = (path.resolve() for path in (args.installer, args.innounp, args.output))
    if sha256(installer) != INSTALLER_SHA256:
        raise ValueError("Unexpected NextClient installer hash")
    listing = subprocess.check_output([tool, "-s", installer]).decode("utf-8-sig")
    files = {}
    for line in listing.splitlines():
        source = line.strip().replace("\\", "/")
        if not source.startswith("{app}/"):
            continue
        path = PurePosixPath(source[6:])
        if path.is_absolute() or ".." in path.parts or any(c in str(path) for c in ':*?"<>|'):
            raise ValueError(f"Unexpected archive path {path}")
        if path.name.lower() in EXCLUDED:
            continue
        if path.parts[0].lower() in GAME_DIRS or (len(path.parts) == 1 and ROOT_FILE.fullmatch(path.name)):
            if path in files:
                raise ValueError(f"Duplicate {path}")
            files[path] = source.replace("/", "\\")
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        selected = root / "files.txt"
        selected.write_text("\n".join(files.values()), encoding="utf-8")
        subprocess.run([tool, "-x", "-a", "-b", "-q", f"-d{root}", installer, f"@{selected}"],
                       stdout=subprocess.DEVNULL, check=True)
        game = root / "{app}"
        # Inno stores three platform choices under numbered names. Select English.
        variants = [p for p in files if p.name.startswith("user_game_config,")]
        english, = [p for p in variants if re.search(rb"(?im)^language english\s*$", (game / p).read_bytes())]
        for p in variants:
            del files[p]
        files[PurePosixPath("user_game_config.ini")] = "English installer preset"
        shutil.copyfile(game / english, game / "user_game_config.ini")
        required = ["cstrike.exe", "hw.dll", "nitro_api2.dll", "cstrike/cl_dlls/client_mini.dll"]
        if any(PurePosixPath(path) not in files for path in required):
            raise ValueError("Incomplete stock package")
        approved = json.loads((Path(__file__).resolve().parents[1] / "src/renderer/public/nextclient-compatibility.json").read_text())
        if sha256(game / required[-1]) not in {value for hashes in approved.values() for value in hashes}:
            raise ValueError("Unapproved client_mini.dll")
        unpacked = 0
        with zipfile.ZipFile(output, "x", compression=zipfile.ZIP_DEFLATED) as archive:
            for path in sorted(files):
                item = game / path
                entry = zipfile.ZipInfo(str(path))
                entry.compress_type = zipfile.ZIP_DEFLATED
                with item.open("rb") as src, archive.open(entry, "w") as dest:
                    shutil.copyfileobj(src, dest)
                unpacked += item.stat().st_size
        print(json.dumps(dict(sha256=sha256(output), sizeBytes=output.stat().st_size, unpackedBytes=unpacked)))


if __name__ == "__main__":
    main()
