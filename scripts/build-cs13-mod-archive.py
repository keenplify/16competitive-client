"""Build the Web Play CS 1.3 data ZIP from the pinned mod and folder pickers."""
from pathlib import Path, PurePosixPath
import shutil
import tarfile
import zipfile

root = Path(__file__).resolve().parents[1]
sources = root / "resources/cs13-setup"
output = root / "dist/cs13/CS-1.3-Mod-Files.zip"
output.parent.mkdir(parents=True, exist_ok=True)
prefix = "CS 1.3 Mod Files/"
with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as result:
    with tarfile.open(sources / "cs13-mod-1.3.tar.xz", "r|xz") as archive:
        count = 0
        for member in archive:
            parts = PurePosixPath(member.name).parts
            if parts[:1] != ("cstrk13",) or ".." in parts:
                raise ValueError("Unexpected mod path")
            if member.isdir():
                continue
            if not member.isfile():
                raise ValueError("Unexpected mod entry")
            # CS 1.3 runs from the stock cstrike folder; the pinned mod archive names it cstrk13.
            name = "/".join(("cstrike",) + parts[1:])
            with archive.extractfile(member) as source, result.open(prefix + name, "w") as dest:
                shutil.copyfileobj(source, dest)
            count += 1
        if count != 1046:
            raise ValueError("Incomplete CS 1.3 mod")
    for source in sorted(sources.glob("Install-*")):
        entry = zipfile.ZipInfo(prefix + source.name)
        entry.create_system = 3
        entry.external_attr = 0o100755 << 16
        data = source.read_bytes()
        if source.suffix == ".cmd":
            data = data.replace(b"\r\n", b"\n").replace(b"\n", b"\r\n")
        result.writestr(entry, data)
    result.write(sources / "Read me.txt", prefix + "Read me.txt")
