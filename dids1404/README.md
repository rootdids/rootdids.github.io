# GoldHEN 14.04 — one-button host

14.04 HEN by saudiD0s (https://github.com/saudid0s/1404hen)
Online host adapter by Dids
RMG Discord: https://discord.gg/rawmoddersgroup

One-click host for PS4 FW 14.04, GoldHEN as the loaded payload.

## Public host (one click, nothing to install)

Open on the PS4 browser:

    https://rootdids.github.io/dids1404/

Wait for the button to say **JB**, press it once. `shim.js` in-page proxies
the three serve_1404 routes (`/cmd`, `/result`, `/t`), so no Python server is
needed and GitHub Pages is enough. The seven staged gates still run; the
chain is byte-for-byte the same as the local-serve build.

## Local dev (debugging the chain)

For stage-by-stage inspection with a live REPL, keep the Python server:

    python serve_1404.py

On the PS4 browser open `http://<this-pc>:1992/h.html` (NOT `index.html`,
which now runs the online shim). `--port N` moves it off 1992.

## Payload slot

`goldhen.bin` is the file the chain fetches at stage 10. Drop the GoldHEN
14.04 build of your choice in as `goldhen.bin` — the chain treats it as a
raw PIC payload: entry byte must be `0xE9` (jmp rel32) and layout matches
the GoldHEN loader stub.

The shipped `goldhen.bin` here is the original 1404hen test payload renamed,
kept as a smoke-test: it proves the kexec + mmap + jump chain works end to
end. Swap it for the real GoldHEN build when you are ready to ship.

## Chain stages

Same seven-gate chain as the 2026-12-05 session, each gate checked against
the console's own answer:

| # | step | sent | gate |
|---|------|------|------|
| 1 | kernel chain + .text patches | `stages/01_fire_bh.js` | `SAFE-TO-DIE` |
| 2 | safe-exit gate | read `window.__SR_SAFE` | `"safe":true` |
| 3 | HEN loader | `stages/02_hen_def.js` | `H4 ready` |
| 4 | payload allowlist | `H4.load()` | `"passed":true` |
| 5 | map RWX + copy | `H4.mapit()` | `"spotBad":0` |
| 6 | byte read-back | `H4.check()` | `"ready":true` |
| 7 | launch | `H4.go('LAUNCH')` | `"started":true` |

A failed gate stops the run. The `.text` patch table carries the two-byte
fix for `failed to free DMEM: 2` as entry 25 of the kexec patch set.

## Files

| file | role |
|------|------|
| `index.html` / `h.html` | the one-button landing |
| `chain_afunix.js`, `core.js`, `mem.js`, `int64.js`, `ps4_offsets.js`, `rpc_worker.js` | the bootstrap |
| `goldhen.bin` | the GoldHEN payload slot (replace with your build) |
| `patches/1404patch.bin`, `patches/hen_1404_v2.bin`, `hen.bin`, `kpayload.bin`, `fw14_patch_kexec_1404.js` | build outputs of the 14.04 HEN kexec port |
| `serve_1404.py` | the localhost driver + gate checker |
| `stages/01_fire_bh.js`, `stages/02_hen_def.js` | the two staged scripts |

