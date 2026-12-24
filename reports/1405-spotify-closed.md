# 14.05 Spotify Connect lane - CLOSED (hw-verified 2026-12-17)

## Target
- PS4 firmware: 14.05 (retail)
- Service: Spotify Connect receiver, port 41800/tcp, path /spConn
- libspotify version: 3.201.430-g2b32df1c
- Spotify Connect protocol version: 2.9.0 (post-install) / 2.7.1 (pre-install)
- Device deviceID: redacted (console-unique)

## Dispatch surface
Sony's dispatch table on 14.05 contains exactly TWO enabled actions:
- `getInfo` - public, unauthenticated, returns device/library metadata
- `addUser` - gated by URL+body action parameter match (dual-source dispatch check)

All other Spotify Connect spec actions (`playerHello`, `playSession`, `playResources`,
`playProgress`, `endTransfer`, `getPresets`, `transferPlayback`, `getAudio`,
`getAttributes`, `setAttributes`, `setExternalAccessory`, `updatePublishedMetadata`,
`getUsers`, `resetUsers`, `logout`, `connect`, `disconnect`, `goBack`, `getActiveUser`,
`setPreset`, `reset`) return `ERROR-INVALID-ACTION status 302` regardless of request shape.

## Finds that are real
1. **URL+body dispatcher-gate bypass** - sending action=X in both URL query AND body form
   causes the dispatcher to route to the real handler instead of returning INVALID-ACTION.
   Only observed to work for addUser. Same trick applied to all 22 other actions = no change.

2. **500-echo handler** - any non-standard HTTP method returns a 500 Server Error page
   with attacker-supplied method echoed verbatim inside `[...]` brackets, capped at ~83
   chars. Not a bounds overrun, just an echo. Underlying HTTP library's default handler.

3. **400-echo URL handler** - absolute-URI request form (RFC 7230 §5.3.2) with path like
   `http://ip:port/x` returns "Invalid URI: [echoed-URI]". Second echo surface.

4. **CL integer parser is loose** - accepts negative values (clamps to 0), hangs on
   values ≥ INT32_MAX, hangs on malformed strings ("  10", "010", "0xA").

5. **Null-byte in action parameter** - `action=getInfo%00addUser` → dispatcher sees
   `getInfo` after C-string truncation. Confirms parse-vs-use mismatch but truncation
   goes toward safer action, not escalation.

6. **HPP first-wins** - duplicate action parameter, first wins.

7. **Case-insensitive param NAME, case-sensitive param VALUE**.

## Why the lane is closed
With Spotify app installed and signed in, the addUser handler reaches real libspotify
code AND returns a real error (status 402 ERROR-SPOTIFY-ERROR, spotifyError=1). But the
response is IDENTICAL across:
- 8 clientKey size variants (4B through 192B base64)
- 9 blob size variants (16B through 64KB base64)
- 5 full-field variants (userName, blob, clientKey, tokenType, deviceName; loginId; email)
- 6 Content-Type variants (form, octet-stream, json, text/plain, text/xml, x-protobuf)

40 probes, identical 139-byte response every time. No code-path differentiation visible
from outside. Either an HMAC/signature check fires before any field parsing (most likely,
based on Spotify Connect protocol v2.9.0 which requires request signing), or libspotify
funnels every parse/auth failure through one canned error. Either reading, the fuzzable
surface is zero without source access to Sony's integration layer.

## Pivot
Spotify lane declared closed on 14.05 at this depth. Moving to kernel-direct via PPPwn.

## Probe artifact index
- kex/phase1_scan.ps1  - port sweep (found 9295, 41800 open; 5353 mDNS live)
- kex/phase2a_rp_mdns.ps1  - fingerprinted 9295 as Sony Remote Play, 41800 as Spotify
- kex/phase2b_spotify_http.ps1  - wrong target, misidentified 9295 as Spotify
- kex/phase2c_fast.ps1  - Spotify Connect 2.7.1 getInfo 200 OK unauthenticated
- kex/phase2d_spconn_enum.ps1  - 22-action dispatch map; only getInfo live
- kex/phase3a_post_parser.ps1  - HTTP parser edges; found 500-echo, CL weirdness
- kex/phase3b_crack_probe.ps1  - URL+body dispatch gate bypass CONFIRMED for addUser
- kex/phase3c_dispatch_bypass.ps1  - gate specific to addUser; rest INVALID-ACTION
- kex/phase3d_installed_parse.ps1  - install flipped availability; handler now real-dispatch
- kex/phase3e_shaped_blob.ps1  - 40 variants all identical 402 SPOTIFY-ERROR; wall confirmed

Date: 2026-12-17.
