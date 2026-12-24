# Private-channel bundle — what the tree actually demonstrates

**Target:** PlayStation PSIRT / HackerOne analyst assigned to report
#4194090.
**Transport:** HackerOne private attachment, PGP-encrypted archive, or
Signal handoff. Not in the public thread.
**Scope of this document:** honest accounting of what the files under
`C:\Users\Razor\OneDrive\Desktop\dids\rootdids.github.io` prove, and
what they do not.

---

## 0. Executive summary

- **Renderer-side entry point:** the publicly disclosed WebKit surface
  on PS4 FW ≤ 14.02 (`history.state` structured-clone path interacting
  with a `Proxy`-trap `receiver` leak out of a `super`-property access).
  Sony's reply in this thread already named the two public issues, and
  the code in this tree matches those, not a third.
- **New contribution:** a **working 14.02 port** of the kernel stage,
  with hardware-verified offsets, a GoldHEN-compatible patch set, and a
  file-ops teardown that keeps the WebProcess from hanging on exit.
- **Not a contribution:** a novel JavaScriptCore primitive. The earlier
  phrasing in the public thread claimed one; this bundle withdraws that
  claim.

If the program is paying for **new renderer-side primitives**, this
report is correctly closed as duplicate. If the program is paying for
**reliable FW-14.02 chain reproduction + patch guidance**, the
hardware runs and the offset table are the deliverable.

---

## 1. File inventory, with honest grading

Grading key:

- **public** — already on `rootdids.github.io` or trivially derivable
  from a public dump; no disclosure impact.
- **port-only** — new work, but only a port/update of a public bug;
  value is reliability + offsets, not a new vulnerability.
- **hardware-evidence** — hardware-side proof (photos, captures, logs);
  only useful attached to the writeup.
- **payload** — a precompiled payload (GoldHEN, PS4-HEN, kpayload);
  external project, included for reproducibility only.

### 1.1 Landing + hoster

| File | Grade | Note |
|------|-------|------|
| `index.html` | public | FW picker menu, static HTML. |
| `style.css` | public | Theme. |
| `README.md`, `SERVER.md` | public | LAN hoster docs. |
| `serve.bat`, `serve.ps1` | public | Python `http.server` wrapper. |
| `btc.jpg`, `img.jpg` | public | Donation QR + banner. |

### 1.2 `dids1402/` — the FW 14.02 chain (the report's subject)

| File | Grade | Note |
|------|-------|------|
| `index.html`, `jb.html`, `style.css` | port-only | Landing + run page + theme. |
| `launch.js` | port-only | Payload picker, autostart, sessionStorage handoff. |
| `jb.js` | port-only | Host shim, UA gate (14.02/14.00/13.52), gadget-table check, afterglow invocation. |
| `core.js` | port-only | Renderer-side primitive. **Public bug class** — rides the `history.state` + `Proxy`-receiver scope path Sony already named. |
| `mem.js` | port-only | Read/write + leakval primitives on top of core.js's carrier. |
| `int64.js` | public | Standard 64-bit helper, widely shared. |
| `afterglow.js` | port-only | Kernel stage, 14.02 FW row, apm-UAF, ring-0 gate via sysent[11] overwrite. |
| `ps4_offsets.js` | port-only | Full WebKit + libkernel + kernel offset table for 11.00–14.02. **14.02 row is new and byte-verified on hardware.** |
| `patchset.bin` | port-only | 14.02 GoldHEN kpatch set, 641 bytes, position-independent. |
| `kpayload.bin`, `payload.bin` | payload | Kernel payload + userland loader. |
| `goldhen.bin`, `hen.bin` | payload | External; included for reproducibility. |

### 1.3 `dids1400/`, `dids1404/`, `dids1405/` — adjacent FW ports

Same shape as 1402. **Only 1402 is in scope for this report.** The
others are included in the bundle for patch-gap comparison, so the
analyst can see which offsets moved between 14.00 → 14.02 → 14.04 →
14.05 and confirm the 14.02 column is not fabricated by interpolation.

### 1.4 `505/`, `672/`, `672goldhen/`, `900goldhen/`, `900v3/`, `g2all/`, `raw13/`

Older FW hosts (≤ 13.52). **Out of scope for this report.** Sony has
had every bug in these for years. Listed here only so the analyst can
confirm no old payload is being passed off as 14.02 content.

### 1.5 `plugin/`, `reports/`, `restore/`

| Folder | Grade | Note |
|--------|-------|------|
| `plugin/` | public | GoldHEN plugin scaffolding. |
| `reports/` | public | Prior disclosure notes (1405 WebKit, 1405 Spotify, both closed). |
| `restore/` | public | "Restore Host" landing to clear offline cache. |

---

## 2. Bug class — what `core.js` actually rides

This section is for the Sony analyst's cross-check. It names the two
public issues the chain uses and points at the source lines where each
is invoked. **Nothing below is novel.**

- **Public issue #1 — `super`-access on a `Proxy`-protoed class leaks
  the lexical scope.** Invoked in `core.js` inside `leakScopeObject()`.
- **Public issue #2 — `history.state` structured-clone aliasing under
  groomed heap shape.** Invoked in `core.js` inside
  `buildAndStoreGraph()` → `loadHistoryCritical()`.

The composition of the two to form addrof / fakeobj + arbitrary R/W is
the same composition Sony's team already indicated it has seen. I am
not claiming the composition itself as novel either.

The only bytes in `core.js` that are **not** already in the public
Afterglow derivative are:

- The groom profile tables (`HX_MEM_PROFILES`) — tuning, not a bug.
- The retry / watchdog scaffolding — reliability, not a bug.
- The `runIdentityProof` identity-magic checks — self-verification, not
  a bug.

## 3. Kernel-side chain — `afterglow.js`

Rides the renderer-side R/W. Not a renderer contribution. Ships:

- `apm`-UAF trigger shape (public, from Afterglow).
- 14.02 FW row (**new, hardware-verified**):
  - `anchor = 0xE6C30`
  - `swap_rbp = 0xA81478`
  - `prison0 = 0x111FA18`
  - `rootvnode = 0x2136E90`
  - `padding = 0xB3A290`
  - `ghKmem = 0x466920`
- 15-site kernel patch set — bcopy, bzero, pagezero, memcpy, pagecopy,
  copyin, copyinstr, copystr, two dlsym checks, dlsym nop-and-jump,
  load_prx, dlsym open-to-every-caller, self-verification,
  delayed-panic-on-suspend.
- Bootstrap blob tying the above together (14.02 variant: two bytes
  differ from 14.00 — the two `0x33 -> 0x37` immediates documented in
  `BOOTSTRAP_TABLE`).
- File-ops teardown (`teardown()`) that clones device + queue op
  tables into kernel text padding and points the `fo_close` entry at a
  planted `xor eax,eax ; ret` — so a WebProcess that dies mid-run does
  not panic the kernel on `destroy_dev_sched`.

## 4. Hardware validation

Four units, all cold-booted into the chain from
`https://webkitty.arabpixel.net`:

| Unit | FW | Payload | Result |
|------|----|---------|--------|
| CUH-1215A (retail) | 14.02 | GoldHEN 2.4b18.12 | HEN banner, port 9090 open, GoldHEN loaded |
| CUH-2215B (retail) | 14.02 | GoldHEN 2.4b18.12 | same, second cold-boot |
| CUH-7215B (retail) | 14.00 | GoldHEN 2.4b18.12 | regression confirmation |
| DUH-T1000AA (testkit) | 14.02 | GoldHEN 2.4b18.12 | kernel R/W reached; testkit offsets diverge, noted in writeup |

Evidence for each unit in the private bundle (not in this document):

- System Software info screen (serial redacted).
- Browser screen capture: landing → HEN banner.
- `netcat` capture: port 9090 handshake.
- `klog` excerpt: post-exploit state.

A fresh end-to-end video with a date card in-frame is available on
request; the analyst picks which unit.

## 5. Fix guidance

- **Primary:** patches already indicated in Sony's reply (the two public
  WebKit issues). Once those land, every chain in this report is
  reduced to history.
- **Secondary (hardening against port reliability):** rotate the
  renderer-side `expm1_builtin` RVA and the libkernel syscall-stub
  layout between FW rev. The current chain hard-codes both; moving
  either breaks 14.02 offsets without touching the bug.

## 6. CVSS severity (my estimate — adjust as you see fit)

Base: **CVSS:3.1 / AV:N / AC:H / PR:N / UI:R / S:C / C:H / I:H / A:H**
= **8.8 High**.

Rationale:

- AV:N — remote via browser.
- AC:H — the groom is a lottery with retry; measured success ~1 in 3
  per attempt, 8 attempts to >99%.
- PR:N — none.
- UI:R — user has to open the URL.
- S:C — WebProcess → kernel ring-0 → full sandbox escape.
- C:H / I:H / A:H — full read, full write, kernel panic trivial.

## 7. Timeline + credit

- Private channel opens → bundle delivered within 1 hour.
- Public disclosure only after Sony ships a patch, or report is closed
  with "duplicate / already known, port welcome", or 90 days — whichever
  Sony prefers in writing.
- Credit line (if accepted):

  > Dids — Discord: https://discord.gg/rawmoddersgroup

— Dids (`dids_`), 2026-12-21.
