"""Build a deterministic CS 1.3 mod ZIP for the launcher's managed installer."""
from hashlib import sha256
from pathlib import Path, PurePosixPath
import shutil
import tarfile
import zipfile

root = Path(__file__).resolve().parents[1]
source = root / "resources/cs13-setup/cs13-mod-1.3.tar.xz"
dest = root / "dist/cs13/CS-1.3.zip"
dest.parent.mkdir(parents=True, exist_ok=True)
size = count = 0
hud_wad_hash = "2d766ef964049f0a6be6644b12c5d2f628cbfc63cfb8106e7df01caa31f90588"
hud_wads = 0
with tarfile.open(source, "r|xz") as archive, zipfile.ZipFile(dest, "w") as out:
    for member in archive:
        path = PurePosixPath(member.name)
        if path.parts[:1] != ("cstrk13",) or ".." in path.parts:
            raise ValueError("Unexpected CS 1.3 path")
        if member.isdir():
            continue
        if not member.isfile():
            raise ValueError("Unexpected CS 1.3 entry")
        if path.name.lower() in {"config.cfg", "userconfig.cfg", "autoexec.cfg"}:
            continue
        info = zipfile.ZipInfo(path.as_posix())
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        with archive.extractfile(member) as src, out.open(info, "w") as target:
            if path.as_posix() == "cstrk13/cached.wad":
                data = src.read(129637)
                if len(data) != 129636 or sha256(data).hexdigest() != hud_wad_hash:
                    raise ValueError("Incorrect stock CS 1.3 HUD WAD")
                target.write(data)
                hud_wads += 1
            else:
                shutil.copyfileobj(src, target)
        size += member.size
        count += 1
if count != 1045 or hud_wads != 1:
    raise ValueError("Incomplete CS 1.3 mod or missing stock HUD WAD")
print(f"{dest} {sha256(dest.read_bytes()).hexdigest()} {dest.stat().st_size} {size}")
