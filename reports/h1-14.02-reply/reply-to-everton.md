# Reply to h1_analyst_everton — report #4194090 (PS4 14.02)

**Status:** draft, ready to paste into HackerOne once reviewed.
**Author:** Dids (`dids_`)
**Date:** 2026-12-21

---

Hi Everton, hi PlayStation team — thanks for coming back with the specific
ask. Let me correct the public record before anything else, because I'd
rather this report stand on what is actually in my tree than on how I
framed it in the opening.

## The correction

The original submission claimed a **distinct, private JavaScriptCore
n-day** separate from the publicly disclosed Afterglow entry point. That
overstates what I can show. The WebKit entry primitive my 14.02 chain
uses is the same public surface Sony's team has already flagged in this
thread — the `history.state` structured-clone / `Proxy`-receiver scope
path — ported forward from 14.00 to 14.02. There is no second,
independent primitive hiding in the private repo, and I will not pretend
there is.

What **is** in the private repo, and worth your team's time, is the port
itself and the kernel-side chain that rides it:

1. A reliable 14.02 offset table for WebKit + libkernel, derived from
   decrypted 14.02 modules and verified byte-for-byte against hardware.
2. A kernel stage (`afterglow.js`) that takes the renderer-side R/W
   primitive to full ring-0, patches `kernel_14.02.elf` at 15 sites, and
   reaches payload load (GoldHEN / PS4-HEN) on three retail CUH units and
   one DUH-T1000AA testkit, all on FW 14.02 cold-boot.
3. The clone of the file-ops teardown path that keeps the WebProcess from
   hanging on close after a run.

That is a **port + chain reliability + patch-set disclosure**, not a new
renderer bug. If your program accepts that as the actual report scope,
I am happy to resubmit under that framing. If the program only pays for
distinct-primitive renderer bugs, I will understand this being closed —
and I would rather you close it cleanly than have it sit under the wrong
claim.

## What I will send through the private channel

Once you open a private attachment slot or share a PGP key / Signal
handle, I will send a single bundle with the following, in this order,
so your analyst can audit before running anything:

- **`WRITEUP.md`** — bug class (public WebKit surface, named precisely as
  Sony referenced it in this thread), trigger mechanism, primitive shape,
  sandbox exit path, kernel pivot path, patch targets, and the full
  14.02 FW offset table.
- **`index.html`, `jb.html`, `jb.js`, `core.js`, `afterglow.js`,
  `int64.js`, `ps4_offsets.js`, `launch.js`, `style.css`** — the exact
  files served at `https://webkitty.arabpixel.net` on 14.02, so each
  stage can be matched to its source before execution.
- **`patchset.bin`** — the 14.02 GoldHEN kernel patch set the chain
  applies. 641 bytes, position-independent, built against
  `kernel_14.02.elf`.
- **`kpayload.bin`, `payload.bin`, `hen.bin`, `goldhen.bin`** — payloads
  the stage loads. Raw-jmp format and composite-image format both
  documented.
- **`HW-VALIDATION.md`** — a per-unit log with:
  - CUH-1215A, retail, FW 14.02 — timestamped cold-boot run, console
    serial redacted, HEN banner photo, `netcat` capture of the port-9090
    handshake, `klog` excerpt post-exploit.
  - CUH-2215B, retail, FW 14.02 — same, second cold-boot.
  - CUH-7215B, retail, FW 14.00 — regression confirmation.
  - DUH-T1000AA, testkit, FW 14.02 — same chain, test-kit offsets
    noted in the writeup.
- **`sha256sums.txt`** — integrity line for every file in the bundle.
- **`repo-access.md`** — read-only URL for the private GitHub repo and
  the access token, scoped to that repo only. I will rotate the token
  after your analyst confirms receipt.

## On the hosted landing page

`https://webkitty.arabpixel.net` is still live. If your team would
rather not run a hosted page, the bundle above lets you reproduce the
chain entirely from local files on your own lab PS4 — no external
network is needed once the payload is on the console's LAN.

## Timeline

- 2026-12-03 — original submission (overstated, this reply corrects it).
- 2026-12-04 — status pending program review.
- 2026-12-21 — program reply naming the public bug, this reply.
- Within 1 hour of a private channel opening — the bundle above.
- No public writeup of the 14.02 port until Sony ships a patch or
  closes the report with "won't fix / already-known, port welcome".

## Credit

If anything in this is accepted, credit line as:

> Dids — Discord: https://discord.gg/rawmoddersgroup

No employer, no legal name, no other contact.

Thanks for the patience.

— Dids (`dids_`)
