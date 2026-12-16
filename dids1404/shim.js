/* ============================================================================
   dids1404/shim.js — online auto-runner for the 14.04 host.

   What changed vs the earlier three-route XHR proxy
   -------------------------------------------------
   The previous shim synthesised XHR readyState/status/responseText via
   Object.defineProperty on native XMLHttpRequest instances to fake the
   server-side serve_1404.py routes (/cmd, /result, /t). That survives
   desktop Chrome but is a known fragile point on PS4 WebKit — the native
   XHR prototype's read-only properties don't always let userland shadow
   them with configurable:true, so the chain's `xhr()` helper would stall
   waiting for a readyState=4 that never fires.

   This build drops all of that. chain_afunix.js has been patched at the
   REPL for-loop (lines 18770-18778 upstream) so instead of
       xhr("GET", "/cmd", ...)
       xhr("POST", "/result", ...)
   it now pulls commands from an in-memory queue — `window.__cmdQ` —
   populated by __AUTO_START here, and resolves each command's promise
   directly. No XHR response synthesis, no event firing games.

   XHR is still touched for ONE thing: the chain's `post(tag, detail)`
   helper (core.js module-top + H4/D4 L() functions + a mark() path at
   line 3271) fires `POST /t` log lines. GitHub Pages answers those with
   405/404; left alone that produces several network errors per second
   and a slow sync-XHR stall in H4's L(). The slim wrapper below quietly
   swallows those posts and folds them into __CKLOG so the UI's live tail
   can read them. No readyState synthesis is needed — the chain's post()
   helpers are fire-and-forget and never read status.

   Credits
   -------
     14.04 HEN port + chain:  saudiD0s  (https://github.com/saudid0s/1404hen)
     Online host adapter:     Dids
     RMG Discord:             https://discord.gg/rawmoddersgroup
   ============================================================================ */
(function () {
  "use strict";

  /* ------------------------------------------------------------------------
     Shared state the index.html polls.
     ------------------------------------------------------------------------ */
  var AUTO = {
    armed: false, state: "idle", step: 0, total: 7,
    phase: "", err: null, started: null, mode: null
  };
  window.__AUTO = AUTO;
  window.__CKLOG = [];
  window.__cmdQ = [];

  function pushLog(line) {
    try {
      window.__CKLOG.push(line);
      if (window.__CKLOG.length > 160)
        window.__CKLOG.splice(0, window.__CKLOG.length - 160);
    } catch (e) { }
  }

  /* ------------------------------------------------------------------------
     __RUN(cmd) — push onto the queue the chain's REPL drains.
     The chain pops, eval's with the primitive in scope, and resolves this
     promise with the stringified return value (via ser() upstream).
     ------------------------------------------------------------------------ */
  window.__RUN = function (cmd) {
    return new Promise(function (resolve, reject) {
      window.__cmdQ.push({ cmd: String(cmd), resolve: resolve, reject: reject });
    });
  };

  /* ------------------------------------------------------------------------
     Slim XMLHttpRequest wrapper: intercepts POST /t only.
     - Not touched: every other XHR flows through the native implementation,
       so the chain's real network fetches (there are essentially none left
       in the online path) behave exactly as PS4 WebKit expects.
     - POST /t: the log body is parsed for tag=/detail=, appended to
       __CKLOG, and the send() returns without firing a real request. The
       chain's post() helpers do not read x.status, so no event synthesis
       is needed; this works the same way in sync mode (H4.L()) and async
       mode (core.js post()).
     ------------------------------------------------------------------------ */
  var origXHR = window.XMLHttpRequest;

  function ShimXHR() {
    var real = new origXHR();
    var intercepted = false;
    var origOpen = real.open.bind(real);
    var origSend = real.send.bind(real);
    var origSetRequestHeader = real.setRequestHeader.bind(real);

    real.open = function (m, u, async_, user, pass) {
      var method = String(m || "").toUpperCase();
      var route = String(u || "").split("?")[0]
        .replace(/^\/+/, "").replace(/\/+$/, "")
        .split("/").pop();          // last path segment
      if (method === "POST" && route === "t") {
        intercepted = true;
        return;
      }
      intercepted = false;
      return origOpen(m, u, async_ === false ? false : true, user, pass);
    };
    real.setRequestHeader = function (k, v) {
      if (intercepted) return;
      return origSetRequestHeader(k, v);
    };
    real.send = function (body) {
      if (!intercepted) return origSend(body);
      try {
        var s = String(body == null ? "" : body);
        s = s.replace(/^PS4-S4Q&?/, "");
        var qp = new URLSearchParams(s);
        var tag = qp.get("tag") || "";
        var det = qp.get("detail") || "";
        pushLog(tag + (det ? "  " + det : ""));
      } catch (e) { }
      return;        // fire-and-forget; caller never reads status
    };

    return real;
  }
  window.XMLHttpRequest = ShimXHR;

  /* ------------------------------------------------------------------------
     Staged commands.  The first two gates (kernel chain + safe-exit) are
     payload-independent and shared between both payloads. The last five
     swap depending on which blob is being mapped: HEN+GoldHEN or the
     14.04 Debugger (dids rebrand of ps4debug-ng v1.3.4).
     ------------------------------------------------------------------------ */
  var SHARED_HEAD = [
    { label: "kernel chain + .text patches",
      file: "stages/01_fire_bh.js",
      gate: ["\"JLE\":true", "\"bad\":0,\"sy_call\":true"],
      timeout: 600000 },
    { label: "safe-exit gate",
      // Stage 1's safe-release lands on any of five VERDICT labels; three
      // of them leave sr.SAFE=true and therefore window.__SR_SAFE=true:
      //   "SAFE-TO-DIE"   — vulnerable pool released cleanly
      //   "NOTHING-OPEN"  — no pool was open; destructor never runs
      //   "NOT-RUN"       — SR path was skipped (early return, still SAFE if __SR_SAFE got set)
      // H4.go() / D4.go() gate on __SR_SAFE === true, not on VERDICT text,
      // so the pipeline mirrors that: substring "safe":true is the real
      // signal. Exclusive match — "safe":false never contains it.
      lit: "(function(){return JSON.stringify({safe:window.__SR_SAFE===true," +
           "verdict:(window.__SR&&window.__SR.VERDICT)||null});})()",
      gate: "\"safe\":true",
      timeout: 60000 }
  ];
  var STAGES_GH = SHARED_HEAD.concat([
    { label: "GoldHEN loader",    file: "stages/02_hen_def.js",
      gate: "H4 ready",           timeout: 60000 },
    { label: "payload allowlist", lit:  "H4.load()",
      gate: "\"passed\":true",    timeout: 60000 },
    { label: "map RWX + copy",    lit:  "H4.mapit()",
      gate: "\"spotBad\":0",      timeout: 60000 },
    { label: "byte read-back",    lit:  "H4.check()",
      gate: "\"ready\":true",     timeout: 60000 },
    { label: "launch GoldHEN",    lit:  "H4.go('LAUNCH')",
      gate: "\"started\":true",   timeout: 60000 }
  ]);
  var STAGES_DBG = SHARED_HEAD.concat([
    { label: "14.04 Debugger loader", file: "stages/03_dbg_def.js",
      gate: "D4 ready",               timeout: 60000 },
    { label: "payload allowlist",     lit:  "D4.load()",
      gate: "\"passed\":true",        timeout: 60000 },
    { label: "map RWX + copy",        lit:  "D4.mapit()",
      gate: "\"spotBad\":0",          timeout: 60000 },
    { label: "byte read-back",        lit:  "D4.check()",
      gate: "\"ready\":true",         timeout: 60000 },
    { label: "launch 14.04 Debugger", lit:  "D4.go('LAUNCH')",
      gate: "\"started\":true",       timeout: 60000 }
  ]);
  var MODES = {
    goldhen:  { stages: STAGES_GH,  doneLabel: "GoldHEN launched" },
    ps4debug: { stages: STAGES_DBG, doneLabel: "14.04 Debugger by dids ❤️ · TCP :744" }
  };
  AUTO.total = STAGES_GH.length;

  function jbCands(raw) {
    var out = [raw], s = raw;
    for (var i = 0; i < 4; i++) {
      var t = s == null ? "" : String(s).trim();
      if (t.length < 2 || t.charAt(0) !== "\"" ||
          t.charAt(t.length - 1) !== "\"") break;
      try { s = JSON.parse(t); }
      catch (e) { break; }
      if (typeof s !== "string") break;
      out.push(s);
    }
    return out;
  }

  function nowStr() {
    var d = new Date();
    var pad = function (n) { return (n < 10 ? "0" : "") + n; };
    return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds());
  }

  function waitRun(cmd, timeoutMs) {
    return new Promise(function (resolve, reject) {
      var t = setTimeout(function () { reject(new Error("timeout")); },
                         timeoutMs || 180000);
      window.__RUN(cmd).then(function (v) { clearTimeout(t); resolve(v); },
                             function (e) { clearTimeout(t); reject(e); });
    });
  }

  window.__AUTO_START = function (mode) {
    if (AUTO.state === "running" || AUTO.state === "done") return;
    var sel = MODES[mode] ? mode : "goldhen";
    var m = MODES[sel];
    AUTO.state = "running"; AUTO.step = 0; AUTO.phase = "starting";
    AUTO.err = null; AUTO.started = nowStr();
    AUTO.mode = sel; AUTO.total = m.stages.length;

    (async function () {
      for (var i = 0; i < m.stages.length; i++) {
        var st = m.stages[i];
        AUTO.step = i + 1; AUTO.phase = st.label;
        pushLog("JB" + (i + 1) + "-SEND  " + st.label);

        var cmd;
        if (st.file) {
          try {
            var rsp = await fetch(st.file + "?v=" + (+new Date()));
            if (!rsp.ok) throw new Error("fetch " + st.file + " " + rsp.status);
            cmd = await rsp.text();
          } catch (e) {
            AUTO.state = "failed";
            AUTO.err = "cannot read " + st.file + ": " + (e && e.message || e);
            pushLog("JB" + (i + 1) + "-READ-FAIL  " + AUTO.err);
            return;
          }
        } else {
          cmd = st.lit;
        }

        var res;
        try { res = await waitRun(cmd, st.timeout); }
        catch (e) {
          AUTO.state = "failed";
          AUTO.err = "step " + (i + 1) + " (" + st.label + "): " +
                     ((e && e.message) || "no answer");
          pushLog("JB" + (i + 1) + "-TIMEOUT  " + st.label);
          return;
        }

        var gates = Array.isArray(st.gate) ? st.gate : [st.gate];
        var cands = jbCands(res);
        var good = gates.every(function (g) {
          return cands.some(function (c) {
            return String(c).indexOf(g) >= 0;
          });
        });
        if (!good) {
          AUTO.state = "failed";
          AUTO.err = "step " + (i + 1) + " (" + st.label + "): gate " +
                     JSON.stringify(gates) + " absent";
          pushLog("JB" + (i + 1) + "-GATE-FAILED  " + st.label +
                  "  gate " + JSON.stringify(gates));
          return;
        }
        pushLog("JB" + (i + 1) + "-OK  " + st.label);
      }
      AUTO.state = "done";
      AUTO.phase = m.doneLabel;
      pushLog("JB-DONE  all " + m.stages.length + " gates passed; "
              + m.doneLabel);
    })();
  };
})();
