# PS4 14.05 — WebKit lane closed

**Firmware**: PS4 14.05
**Browser**: Mozilla/5.0 (PlayStation; PlayStation 4/14.05) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15
**Date**: 2026-12-17
**Console IP under test**: 192.168.1.90
**Harness**: `rootdids.github.io/dids1405/probe/` (Dids 14.05 Webkit Probe v3c–v3e)

## Summary

Five public JSC UAF / type-confusion families were probed in isolation from the
PS4 browser against a locally-hosted probe page. Four came back SAFE, one came
back not-weaponizable from a web context. The 14.05 WebProcess.sprx is current
on every public Safari 17-era JSC bug class I can probe without touching ROP.
The WebKit lane is closed on 14.05 for practical exploitation purposes until a
research bug becomes available.

## Fingerprint — probe v1

- `Math` builtins in enumeration order: `E, LN2, LN10, LOG2E, LOG10E, PI,
  SQRT1_2, SQRT2, abs, acos, asin, atan, acosh, asinh, atanh, atan2, cbrt, ceil,
  clz32, cos, cosh, exp, expm1 (index 22), floor, fround, hypot, log, log10,
  log1p, log2, max, min, pow, random, round, sign, sin, sinh, sqrt, tan, tanh,
  trunc, imul`
- `ArrayBuffer.prototype`: `slice, byteLength, resize, resizable, maxByteLength,
  constructor` — resizable ArrayBuffer enabled.
- `WebAssembly`: disabled. `SharedArrayBuffer`: disabled. `BigInt`: enabled.
- `window` property count 731, FNV-1a hash `e7f8d17e`.
- `Error.stack` strips JIT addresses (source positions only).
- `expm1` JIT hot loop: 100k calls in 29 ms (JIT fires normally).

## Probe results

| id | family | verdict | evidence |
|---|---|---|---|
| P1 | Resizable AB + TypedArray OOB fast-path (CVE-2023-42917 class) | SAFE | After `.resize(16)` on a 1024 B RAB, TA auto-tracked to length 16; `u8[32]`, `u8[100]`, `u8[200]` all returned `undefined`. |
| P2 | DataView after `structuredClone` detach | SAFE | Detach succeeded (`ab_bl_now=0`), DV read threw `TypeError: Underlying ArrayBuffer has been detached from the view or out-of-bounds`. |
| P3 | RAB `.slice(0, 128)` past `.resize(64)` | SAFE | Slice clamped to 64 B (`sl2_bl=64`); baseline slice `sl1_bl=128 sl1_last=127` confirms sane math. |
| P4 | WeakRef deref UAF (after small-burst GC coax) | not-weaponizable | GC didn't run during heap-safe bursts, `secret=0x1337` still intact. Even with aggressive spray this family needs secondary primitives for RW. |
| P5 | FontFaceSet iterator UAF (Fire30 / sleirsgoevy class) | SAFE | `set.size` tracked 0→1→0, first `it.next()` returned the exact FontFace (`first_same=true`), post-delete `it.next()` returned `{done:true}`. |

## Run ids

- v1 (API surface): `r1797507442769`
- v2 (fallback primitive scan): `v2_mxrhu4ni`
- v3c (P1): `v3c_mxrk0nuu`
- v3d (P2+P3): `v3d_mxrk5l9u`
- v3e (P4+P5): `v3e_mxrkpz7d`

## PUP ciphertext bindiff — inconclusive

Scanned 14.00, 14.02, 14.04, 14.05 PUPs (4× 480 MB SLB2-wrapped PS4 PUP v2).
64 KB block hashing showed only 3.5 % shared blocks across any pair — the
format-signature floor (SLB2 magic, PS4 PUP magic, zero padding). Sony's
per-firmware package-level encryption masks module-level changes at the
ciphertext layer. The PUP files cannot tell us which modules Sony rebuilt
between firmwares without the per-FW decryption keys.

## Next lane

WebKit is closed. Pivot to kex-direct probes that do not go through the
browser — PPPwn-family (IPv6 RA / PPPoE LCP), USB descriptor fuzzing,
Bluetooth L2CAP. Staged in `rootdids.github.io/dids1405/kex/`.

---

Built by Dids — https://discord.gg/rawmoddersgroup
