# GoldHEN 14.04 — one-button host

14.04 HEN by saudiD0s (https://github.com/saudid0s/1404hen)
Online host adapter by Dids
RMG Discord: https://discord.gg/rawmoddersgroup

One-click host for PS4 FW 14.04. Two payload options, side by side:
**GoldHEN** (the full 14.04 HEN port) and **14.04 Debugger** (dids
port of ps4debug-ng v1.3.4, network debugger listening on TCP :744,
on-screen notif rebranded to `14.04 Debugger by dids ❤️`). Shared
kernel chain and safe-exit gate; only the last five stages swap
between the two loaders.

> **14.04 Debugger — firmware-support note.** The upstream ps4debug-ng
> v1.3.4 (2026-11-05) has explicit kernel patch branches for 14.00 and
> 14.02 only. On 14.04 the listener on TCP :744 boots and the branded
> notification is shown, but the kernel patch branch falls through to
> `[ps4debug-ng] unsupported firmware -- kernel not patched`. Full
> 14.04 kernel hook port is a follow-up (requires extending the FW
> switch to recognise 0x57C and bindiffing the patch sites against
> `kernel-14.04.elf`).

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
the console's own answer. Stages 1 and 2 are shared; stages 3–7 swap H4
(GoldHEN) for D4 (ps4debug-ng) depending on which button was pressed.

| # | step | GoldHEN | ps4debug-ng |
|---|------|---------|-------------|
| 1 | kernel chain + .text patches | `stages/01_fire_bh.js` | `stages/01_fire_bh.js` |
| 2 | safe-exit gate | read `window.__SR_SAFE` | read `window.__SR_SAFE` |
| 3 | loader module | `stages/02_hen_def.js` → `H4 ready` (retargeted at `goldhen.bin`, not `hen_1404_v2.bin`) | `stages/03_dbg_def.js` → `D4 ready` |
| 4 | payload allowlist | `H4.load()` | `D4.load()` |
| 5 | map RWX + copy | `H4.mapit()` | `D4.mapit()` |
| 6 | byte read-back | `H4.check()` | `D4.check()` |
| 7 | launch | `H4.go('LAUNCH')` | `D4.go('LAUNCH')` |

A failed gate stops the run. The `.text` patch table carries the two-byte
fix for `failed to free DMEM: 2` as entry 25 of the kexec patch set.

## Files

| file | role |
|------|------|
| `index.html` | the public one-click landing (online, shim-driven) |
| `h.html` | the local-dev landing (serve_1404.py mode) |
| `shim.js` | in-page XHR proxy + 7-stage auto-runner (online mode) |
| `chain_afunix.js`, `core.js`, `mem.js`, `int64.js`, `ps4_offsets.js`, `rpc_worker.js` | the bootstrap |
| `goldhen.bin` | the real GoldHEN build launched by H4 (298,776 B, sha256 `c5480587d99efc2e3cc132352d9b7cf052dd3068280f1686e7fbb37d57e9ba8b`) |
| `dids1404debugport.bin` | 14.04 Debugger (dids rebrand of ps4debug-ng v1.3.4), 3,178,344 B, sha256 `0f82dd8a099adce9086f1af8b2b3c6c3fcc03be825dd765cd7aead90747b5ccf` |
| `patches/1404patch.bin`, `patches/hen_1404_v2.bin`, `hen.bin`, `kpayload.bin`, `fw14_patch_kexec_1404.js` | build outputs of the 14.04 HEN kexec port |
| `serve_1404.py` | the localhost driver + gate checker (local dev only) |
| `stages/01_fire_bh.js`, `stages/02_hen_def.js`, `stages/03_dbg_def.js` | staged scripts: shared fire + HEN + ps4debug loaders |

