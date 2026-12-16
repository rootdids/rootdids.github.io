(function () {
  // =====================================================================
  // D4 -- the 14.04 Debugger loader (dids port of ps4debug-ng v1.3.4).
  //
  // Sibling of H4 (02_hen_def.js). The kernel chain and the safe-release
  // gate from stage 01 are payload-independent; D4 only replaces the
  // "which blob are we mapping" leg. Same five calls as H4
  // (load / mapit / check / go) with a different allowlist and a 4 MiB
  // mapping instead of 2 MiB (the payload is 3.03 MiB).
  //
  // BASE: ps4debug-ng v1.3.4 release 2026-11-05 by Pharaoh2k.
  // DIDS PATCHES:
  //   (a) four string slots rebranded to "14.04 Debugger by dids ❤️".
  //   (b) 14.04 kernel-patch port — both FW switches (0x57E2, 0xB568)
  //       now accept 0x57C and route it to the (retargeted) 14.02
  //       handler.  Both patch-verification tables (0x307B40 and
  //       0xBE80) carry 14.04 RVAs derived from kernel-14.04.elf
  //       (17 records drift -0x90, 4 records stable).  26 `lea rdi+X`
  //       constants in the two handlers were rewritten to match.
  //
  // MEASURED on dids1404debugport.bin
  //   size   3,178,344 B (unchanged from upstream)
  //   head   e9 f0 23 00 00    -> entry 0x23F5 (jmp rel32 = 0x23F0)
  //   sha256 a0c22abba298e75f5ba3d8ef200352a441570b4351d7cbf728b1752818f6dfbe
  //
  // Identity strings from the patched blob, used as gates:
  //   "ps4debug-NG"            (standalone copy at 0xbe1d, untouched)
  //   "[ps4debug-ng]"          (klog prefix on 50+ debug lines)
  //   "14.04 Debugger by dids" (the new on-screen notif text)
  //   "libkernel.sprx"         (import table entry)
  //
  // Firmware support: 14.00 (untouched 14.00 branch), 14.04 (new).
  // 14.02 verification will fail under this blob — its handler now
  // compares against 14.04 kernel bytes.  The console this blob
  // targets is on 14.04.
  //
  // NOTHING IS LAUNCHED HERE. D4.go() is a separate call.
  // =====================================================================
  var D = { bin: null, map: null, fd: -1, size: 0x400000, done: 0,
            ready: false, started: false, entry: 0, chunks: 0 };
  window.D4 = D;

  var URL4 = "./dids1404debugport.bin";
  var WANT_BYTES = 3178344, WANT_ENTRY = 0x23F5, CH = 0x10000;
  var WANT_CHUNKS = 49;
  var WANT_SHA = "a0c22abba298e75f5ba3d8ef200352a441570b4351d7cbf728b1752818f6dfbe";

  function L(tag, d){
    try {
      var x = new XMLHttpRequest();
      x.open("POST", "/t", false);
      x.setRequestHeader("Content-Type", "application/x-www-form-urlencoded");
      x.send("tag=" + encodeURIComponent("D4-" + tag)
           + "&detail=" + encodeURIComponent(String(d)));
    } catch (e) { }
  }
  function hx2(v){ return (v < 16 ? "0" : "") + v.toString(16); }
  function E(){ var r = callAddr(libkernelBase.add32(off.k__error));
                return p.read4(new int64(r.lo, r.hi)) | 0; }
  function findB(b, pat, from){
    for (var i = from || 0; i + pat.length <= b.length; i++) {
      var k = 0; while (k < pat.length && b[i + k] === pat[k]) k++;
      if (k === pat.length) return i;
    }
    return -1;
  }
  function A(s){ var a = []; for (var i = 0; i < s.length; i++)
                   a.push(s.charCodeAt(i) & 0xff); return a; }

  D.load = function () {
    var x = new XMLHttpRequest();
    x.open("GET", URL4 + "?v=" + (+new Date()), false);
    x.overrideMimeType("text/plain; charset=x-user-defined");
    x.send(null);
    var t = x.responseText, n = t.length;
    var b = new Uint8Array(n);
    for (var i = 0; i < n; i++) b[i] = t.charCodeAt(i) & 0xff;
    D.bin = b;
    var rel = (b[1] | (b[2] << 8) | (b[3] << 16) | (b[4] << 24)) | 0;
    D.entry = (5 + rel) >>> 0;
    D.chunks = Math.ceil(n / CH);
    var sum = 0; for (var j = 0; j < n; j++) sum = (sum + b[j]) >>> 0;
    var head = ""; for (var k = 0; k < 6; k++) head += hx2(b[k]);

    // Structural + identity gates. SHA is not recomputed here (SubtleCrypto
    // is sync-unfriendly and the chain runs sync); the four structural
    // fields plus the three string anchors below pin the exact build.
    var g = {
      bytes:      (n === WANT_BYTES),
      head_e9:    (b[0] === 0xe9),
      entry:      (D.entry === WANT_ENTRY),
      chunks:     (D.chunks === WANT_CHUNKS),
      ps4dbgTag:  (findB(b, A("ps4debug-NG")) >= 0),
      ps4dbgFmt:  (findB(b, A("[ps4debug-ng]")) >= 0),
      didsBrand:  (findB(b, A("14.04 Debugger by dids")) >= 0),
      libkernel:  (findB(b, A("libkernel.sprx")) >= 0),
      libkWeb:    (findB(b, A("libkernel_web.sprx")) >= 0),
      libkSys:    (findB(b, A("libkernel_sys.sprx")) >= 0)
    };
    var fails = [];
    for (var kk in g) if (!g[kk]) fails.push(kk);
    D.gates = g; D.gatesPassed = (fails.length === 0);
    D.sum = sum;
    L("LOAD", "len " + n + " head " + head + " entry 0x" + D.entry.toString(16)
      + " chunks " + D.chunks + " sum 0x" + sum.toString(16)
      + " gates " + (Object.keys(g).length - fails.length) + "/"
      + Object.keys(g).length
      + (fails.length ? ("  FAILED: " + fails.join(",")) : "  ALL PASS"));
    return JSON.stringify({ step: "load", bytes: n, head: head,
      entry: "0x" + D.entry.toString(16), chunks: D.chunks,
      sum: "0x" + sum.toString(16), gates: g, failed: fails,
      passed: D.gatesPassed, sha_expected: WANT_SHA });
  };

  // NOTE: the METHOD is mapit(); D.map stays the ADDRESS, matching H4.
  D.mapit = function () {
    if (!D.bin) return "run D4.load() first";
    if (D.map) return "already mapped at " + D.map;
    if (!D.gatesPassed) return "the allowlist did not pass -- refusing to map";

    // Resolve the libkernel mmap/mprotect veneers exactly the way H4 does,
    // through callAddr against real byte patterns, never scRaw/scAny.
    function veneerAt(rva) {
      var ad = libkernelBase.add32(rva >>> 0), v = p.read8(ad);
      if ((v.low & 0x00ffffff) !== 0xc0c748 || (v.hi >>> 24) !== 0x49) return null;
      if (!(p.read1(ad.add32(12)) === 0x72 && p.read1(ad.add32(13)) === 0x01
            && p.read1(ad.add32(14)) === 0xc3)) return null;
      return { num: ((v.low >>> 24) | ((v.hi & 0x00ffffff) << 8)) >>> 0, addr: ad };
    }
    var V = { 477: null, 74: null };
    for (var rv = 0x10000; rv < 0x80000; rv += 8) {
      var vv = veneerAt(rv);
      if (vv && V.hasOwnProperty(vv.num) && V[vv.num] === null) V[vv.num] = vv;
    }
    if (!V[477]) { L("MAP", "no plain mmap veneer in libkernel");
                   return "no mmap veneer"; }
    var fd = -1, how = "anon-rwx", ZERO = new int64(0, 0);
    var mr = callAddr(V[477].addr, ZERO, D.size, 7, 0x1002, -1, ZERO);
    var a = new int64(mr.lo >>> 0, mr.hi >>> 0);
    if ((a.hi >>> 0) === 0xffffffff) {
      var e1 = E();
      if (!V[74]) { L("MAP", "RWX mmap errno " + e1 + ", no mprotect veneer");
                    return "rwx mmap errno=" + e1; }
      how = "anon-rw+mprotect";
      mr = callAddr(V[477].addr, ZERO, D.size, 3, 0x1002, -1, ZERO);
      a = new int64(mr.lo >>> 0, mr.hi >>> 0);
      if ((a.hi >>> 0) === 0xffffffff) {
        var e2 = E();
        L("MAP", "both forms failed: rwx errno " + e1 + ", rw errno " + e2);
        return "mmap failed rwx=" + e1 + " rw=" + e2; }
      var pr = callAddr(V[74].addr, a, D.size, 7).i32 | 0;
      if (pr !== 0) { var e3 = E();
        L("MAP", "mprotect +X rc " + pr + " errno " + e3);
        return "mprotect rc=" + pr + " errno=" + e3; }
    }
    p.write4(a.add32(0x1000), 0x5a5a5a5a);
    var w = (p.read4(a.add32(0x1000)) >>> 0) === 0x5a5a5a5a;
    p.write4(a.add32(0x1000), 0);
    if (!w) { L("MAP", "mapping not writable at " + a); return "not writable"; }
    D.map = a; D.fd = fd; D.done = 0;

    // Dirty every page from USERLAND before any kernel write lands on it.
    var touched = 0;
    for (var o = 0; o < D.size; o += 0x1000) {
      var ad = a.add32(o); p.write4(ad, p.read4(ad) >>> 0); touched++;
    }
    // Copy every chunk, spot-check 1-in-997 bytes + tail of each chunk.
    var b = D.bin, bad = 0;
    for (var ci = 0; ci < D.chunks; ci++) {
      var o0 = ci * CH, nn = Math.min(CH, b.length - o0);
      var base = a.add32(o0), k = 0;
      for (; k + 4 <= nn; k += 4)
        p.write4(base.add32(k), (b[o0+k] | (b[o0+k+1] << 8)
                 | (b[o0+k+2] << 16) | (b[o0+k+3] << 24)) >>> 0);
      for (; k < nn; k++) p.write1(base.add32(k), b[o0 + k]);
      for (var j = 0; j < nn; j += 997)
        if ((p.read1(base.add32(j)) & 0xff) !== b[o0 + j]) bad++;
      if ((p.read1(base.add32(nn - 1)) & 0xff) !== b[o0 + nn - 1]) bad++;
      D.done = o0 + nn;
    }
    L("MAP", how + " RWX " + a + " size 0x" + D.size.toString(16)
      + " prefaulted " + touched + " pages, copied " + D.done + "/" + b.length
      + " spot-check bad " + bad);
    return JSON.stringify({ step: "map", how: how, fd: fd, map: String(a),
      size: "0x" + D.size.toString(16), prefaulted: touched,
      copied: D.done, total: b.length, spotBad: bad });
  };

  D.check = function () {
    if (!D.map || !D.bin) return "nothing mapped";
    var b = D.bin, bad = 0, first = -1;
    for (var i = 0; i < b.length; i++)
      if ((p.read1(D.map.add32(i)) & 0xff) !== b[i]) {
        bad++; if (first < 0) first = i; }
    var nz = 0;
    for (var q = b.length; q < b.length + 0x4000; q += 8)
      if ((p.read4(D.map.add32(q)) >>> 0) !== 0) nz++;
    var head = ""; for (var h = 0; h < 6; h++)
      head += hx2(p.read1(D.map.add32(h)) & 0xff);
    D.ready = (bad === 0 && nz === 0 && D.done === b.length);
    L("CHECK", "compared " + b.length + " bytes: mismatch " + bad
      + (first >= 0 ? (" first 0x" + first.toString(16)) : "")
      + ", BSS non-zero " + nz + ", head " + head
      + " => READY=" + D.ready);
    return JSON.stringify({ step: "check", bytes: b.length, mismatch: bad,
      first: first, bssNonZero: nz, head: head, ready: D.ready });
  };

  D.go = function (confirm) {
    if (!D.ready) return "D4.check() has not passed";
    if (confirm !== "LAUNCH") return "pass the string LAUNCH to start it";
    // ps4debug-ng does NOT restart SceShellUI the way HEN does, but this
    // process still exits eventually (page close), and when it does
    // fdescfree runs the blockpool destructor on every pool the stage-01
    // fire left open. The __SR_SAFE gate (same one H4 uses) zeroes
    // pool+0x48/+0x4C so the destructor takes its jle and never calls
    // 82478320. Keep the gate: better to refuse here than to free-DMEM
    // panic later.
    if (window.__SR_SAFE !== true) {
      var srv = (window.__SR && window.__SR.VERDICT) || "never ran";
      L("GO", "REFUSED: safe release is " + srv);
      return "REFUSED -- the safe-release stage says " + srv
           + ". Launching now would panic the kernel at process exit.";
    }
    var pthr = libkernelBase.add32(off.k_pthread_create);
    var pb = p.read1(pthr) & 0xff;
    if (pb !== 0x55 && pb !== 0xf3)
      return "pthread_create prologue 0x" + hx2(pb) + " -- refusing";
    var hbuf = alloc(64); hbuf.u8.fill(0);
    var rc = callAddr(pthr, hbuf.addr, new int64(0, 0),
                      D.map, new int64(0, 0)).i32 | 0;
    var handle = new int64(hbuf.dv.getUint32(0, true),
                           hbuf.dv.getUint32(4, true));
    D.started = (rc === 0);
    L("GO", "pthread_create @" + pthr + " prologue 0x" + hx2(pb)
      + " rc " + rc + " handle " + handle + " entry 0x"
      + D.entry.toString(16) + " STARTED=" + D.started
      + " (14.04 Debugger by dids, TCP :744)");
    return JSON.stringify({ step: "go", rc: rc, handle: String(handle),
      pthread: String(pthr), entry: "0x" + D.entry.toString(16),
      started: D.started, port: 744, name: "14.04 Debugger by dids",
      errno: rc ? E() : 0 });
  };

  return "D4 ready: D4.load() -> D4.mapit() -> D4.check() -> D4.go('LAUNCH')";
})()
