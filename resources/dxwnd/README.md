# DxWnd

`dxwnd.exe` and `dxwnd.dll` are unmodified files of DxWnd v2.06.16, a compatibility tool for old Windows games by ghotik. DxWnd is free software under the GNU General Public License version 3 (`gpl-3.0.txt`); its source code is published at <https://sourceforge.net/projects/dxwnd/>.

The launcher runs it next to Counter-Strike 1.3 on Windows, where the game otherwise shows a black screen when its menu opens. `src/main/game/cs13-display-fix.ts` pins both files by SHA-256 and writes the one profile DxWnd is given.
