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
with tarfile.open(source, "r|xz") as archive, zipfile.ZipFile(dest, "w") as out:
    for member in archive:
        path = PurePosixPath(member.name)
        if path.parts[:1] != ("cstrk13",) or ".." in path.parts:
            raise ValueError("Unexpected CS 1.3 path")
        if member.isdir():
            continue
        if not member.isfile():
            raise ValueError("Unexpected CS 1.3 entry")
        if path.name.lower() in {"config.cfg", "userconfig.cfg", "autoexec.cfg", "cached.wad"}:
            continue
        info = zipfile.ZipInfo(path.as_posix())
        info.create_system = 3
        info.external_attr = 0o100644 << 16
        info.compress_type = zipfile.ZIP_DEFLATED
        with archive.extractfile(member) as src, out.open(info, "w") as target:
            shutil.copyfileobj(src, target)
        size += member.size
        count += 1
if count != 1044:
    raise ValueError("Unexpected CS 1.3 file count")
print(f"{dest} {sha256(dest.read_bytes()).hexdigest()} {dest.stat().st_size} {size}")
