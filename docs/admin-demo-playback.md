# Admin demo playback

The admin review page provides **Watch in client** for ready recordings. It opens:

```
competitive16://play-demo?recordingId=<recording UUID>
```

URI schemes must start with a letter, so `16competitive://` is not used. The
client registers `competitive16` on startup. Linux writes a per-user desktop
handler and sets its MIME association, using the stable APPIMAGE path when
available. Restart an already running client after changing protocol handlers.

The client also provides an admin-only Demos navigation entry. Access is checked
by authenticated backend endpoints, not by a renderer-provided role. Cold-start
links wait for sign-in. Sign in with the administrator account in the desktop
client; browser credentials are never placed in the link.

Playback requires leaving the queue and finishing any active match. Close CS
first, since an already running Steam game may ignore new launch arguments.
Downloads use the existing authenticated regional recording endpoint, disallow
redirects, and validate destination origins against configured matchmaking nodes.
The download is bounded to 512 MB / three minutes and written to a unique temporary
file in the validated installation's mod folder. A GoldSrc demo header check
precedes the atomic rename. It is a format check, not a cryptographic authenticity
check. Valid files are retained as `16c_review_<id>_<suffix>.dem` for replay.

Match history and admin review use the GoldSrc network protocol in the demo
header. Protocol 45 opens the saved CS 1.3 installation with its validated
cstrike or cstrk13 directory and +playdemo. Windows uses the usual optional
menu fix. Linux uses the installation's native or Wine launch plan. Protocols
47 and 48 use CS 1.6 with +viewdemo. Unknown protocols are rejected.
The launcher generates the demo name and ignores paths in the header.

No raw URLs, paths, tokens, or game commands are
accepted from the deep link. A successful launch request does not guarantee the
engine accepted or played the demo.

Deploy backend and admin changes and distribute a client update before using
this feature. No database migration is required for demo playback.
