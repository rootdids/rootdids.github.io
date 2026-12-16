/* ============================================================================
   dids1404/shim.js — the online JB runner for rootdids.github.io.

   What this is for
   ----------------
   `chain_afunix.js` was written to be driven by `serve_1404.py` on your PC:
   it long-polls `GET /cmd` for the next command, eval's it with the kernel
   primitive in scope, and POSTs the answer to `/result`. Static GitHub Pages
   cannot serve those two routes, so the old build showed a red "LOCALHOST
   ONLY" warning and refused to arm.

   This shim replaces the server with an in-page command bus. Load it BEFORE
   `chain_afunix.js` and every XHR the chain thought was going to serve_1404
   is caught here instead:

      GET  /cmd      <-  our auto-runner pulls one command off the queue
      POST /result   ->  resolves the promise that pushed that command
      POST /t        ->  log line, folded into __CKLOG for the UI

   `window.__AUTO_START()` is the one-button press. It pushes the same seven
   staged commands the Python runner used, with the same gate substrings, in
   the same order. Each gate is compared against the chain's own answer; one
   failure stops the run.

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
    phase: "", err: null, started: null
  };
  window.__AUTO = AUTO;
  window.__CKLOG = [];

  function pushLog(line) {
    try {
      window.__CKLOG.push(line);
      if (window.__CKLOG.length > 160)
        window.__CKLOG.splice(0, window.__CKLOG.length - 160);
    } catch (e) { }
  }

  /* ------------------------------------------------------------------------
     Command bus.  Every __RUN() pushes one command onto CMDQ and returns a
     Promise. The chain's long-poll of GET /cmd pops the queue; the chain's
     POST /result resolves the promise with the body text.
     ------------------------------------------------------------------------ */
  var CMDQ = [];      // queued commands waiting for GET /cmd
  var INFLIGHT = null;        // {cmd, resolve, reject} currently with the chain
  var ARMED_ONCE = false;     // flipped by first GET /cmd long-poll

  window.__RUN = function (cmd) {
    return new Promise(function (resolve, reject) {
      CMDQ.push({ cmd: String(cmd), resolve: resolve, reject: reject });
    });
  };

  /* ------------------------------------------------------------------------
     XMLHttpRequest proxy.  Every real request still goes out via a shadow
     XMLHttpRequest, so anything the chain fetches for real (/patches/*.bin,
     relative module URLs, /goldhen.bin via fetch is a separate path) is
     unaffected. Only the three virtual routes are caught.
     ------------------------------------------------------------------------ */
  var origXHR = window.XMLHttpRequest;

  function routeOf(url) {
    if (!url) return "";
    var u = String(url).split("?", 1)[0];
    // normalise /t, /cmd, /result, t, cmd, result
    var last = u.replace(/^\/+/, "").replace(/\/+$/, "");
    return last;
  }

  function fireDone(xo, status, body) {
    // emulate async XHR completion: readystate flips 1 -> 2 -> 3 -> 4
    setTimeout(function () {
      try {
        Object.defineProperty(xo, "readyState", { value: 4, configurable: true });
        Object.defineProperty(xo, "status",     { value: status, configurable: true });
        Object.defineProperty(xo, "statusText", { value: status === 204 ? "No Content" : "OK", configurable: true });
        Object.defineProperty(xo, "responseText", { value: body == null ? "" : String(body), configurable: true });
        Object.defineProperty(xo, "response",     { value: body == null ? "" : String(body), configurable: true });
      } catch (e) { }
      try { if (typeof xo.onreadystatechange === "function") xo.onreadystatechange(); } catch (e) { }
      try { if (typeof xo.onload === "function") xo.onload(); } catch (e) { }
      try { xo.dispatchEvent && xo.dispatchEvent(new Event("readystatechange")); } catch (e) { }
      try { xo.dispatchEvent && xo.dispatchEvent(new Event("load")); } catch (e) { }
    }, 0);
  }

  function ShimXHR() {
    var real = new origXHR();
    var self = real;
    var method = "GET", url = "", intercepted = false;

    var origOpen = real.open.bind(real);
    var origSend = real.send.bind(real);
    var origSetRequestHeader = real.setRequestHeader.bind(real);
    var pendingHeaders = [];

    real.open = function (m, u, async_, user, pass) {
      method = String(m || "GET").toUpperCase();
      url = String(u || "");
      var r = routeOf(url);
      if ((r === "cmd" && method === "GET") ||
          (r === "result" && method === "POST") ||
          (r === "t" && method === "POST") ||
          (r === "jbstat" && method === "GET") ||
          (r === "jb" && method === "GET")) {
        intercepted = true;
        return;      // do not open a real socket
      }
      intercepted = false;
      pendingHeaders = [];
      return origOpen(m, u, async_ === false ? false : true, user, pass);
    };

    real.setRequestHeader = function (k, v) {
      if (intercepted) return;      // discarded
      return origSetRequestHeader(k, v);
    };

    real.send = function (body) {
      if (!intercepted) return origSend(body);
      var r = routeOf(url);

      /* ---------- POST /t  (log line) ---------- */
      if (r === "t" && method === "POST") {
        try {
          var s = String(body == null ? "" : body);
          // body is either "tag=...&detail=..." or
          //   "PS4-S4Q&tag=...&detail=..." (leading sentinel, legacy)
          s = s.replace(/^PS4-S4Q&?/, "");
          var qp = new URLSearchParams(s);
          var tag = qp.get("tag") || "";
          var det = qp.get("detail") || "";
          pushLog(tag + (det ? "  " + det : ""));
        } catch (e) { }
        fireDone(self, 200, "ok");
        return;
      }

      /* ---------- GET /cmd  (long-poll for the next command) ---------- */
      if (r === "cmd" && method === "GET") {
        // The first time the chain long-polls /cmd the primitive is up;
        // let the UI know. This mirrors serve_1404's /jbstat page_alive bit.
        if (!ARMED_ONCE) {
          ARMED_ONCE = true;
          AUTO.armed = true;
        }
        if (CMDQ.length > 0 && INFLIGHT === null) {
          var q = CMDQ.shift();
          INFLIGHT = q;
          fireDone(self, 200, q.cmd);
          return;
        }
        // idle long-poll: 204, like serve_1404.  Small delay keeps the chain
        // out of a tight busy loop on GitHub Pages.
        setTimeout(function () { fireDone(self, 204, ""); }, 30);
        return;
      }

      /* ---------- POST /result  (chain hands back the evaluated answer) ---- */
      if (r === "result" && method === "POST") {
        var inf = INFLIGHT;
        INFLIGHT = null;
        if (inf) {
          try { inf.resolve(String(body == null ? "" : body)); }
          catch (e) { }
        }
        fireDone(self, 200, "ok");
        return;
      }

      /* ---------- GET /jbstat, GET /jb  (legacy routes, never used) ------- */
      if (r === "jbstat" && method === "GET") {
        fireDone(self, 200, JSON.stringify({
          state: AUTO.state, step: AUTO.step, total: AUTO.total,
          phase: AUTO.phase, page_alive: AUTO.armed, tail: []
        }));
        return;
      }
      if (r === "jb" && method === "GET") {
        fireDone(self, 404, "{}");
        return;
      }

      fireDone(self, 404, "");
    };

    return real;
  }
  ShimXHR.UNSENT = 0; ShimXHR.OPENED = 1; ShimXHR.HEADERS_RECEIVED = 2;
  ShimXHR.LOADING = 3; ShimXHR.DONE = 4;
  window.XMLHttpRequest = ShimXHR;

  /* ------------------------------------------------------------------------
     jbCands — unwrap possible JSON-string layers.  The chain returns an
     object from a stage, the harness JSON-encodes that return value, the
     answer arrives as a JSON-string whose body is the object's JSON. One or
     two unwrap passes and the gate substring lands on the shape the stage
     actually produced.
     ------------------------------------------------------------------------ */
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

  /* ------------------------------------------------------------------------
     The seven staged commands.  Identical to serve_1404.JB_STAGES — same
     files, same literals, same gate substrings, same order.  A gate written
     as an array requires every entry to be present.
     ------------------------------------------------------------------------ */
  var STAGES = [
    { label: "kernel chain + .text patches",
      file: "stages/01_fire_bh.js",
      gate: ["\"JLE\":true", "\"bad\":0,\"sy_call\":true"],
      timeout: 600000 },
    { label: "safe-exit gate",
      lit: "(function(){return JSON.stringify({safe:window.__SR_SAFE===true," +
           "verdict:(window.__SR&&window.__SR.VERDICT)||null});})()",
      gate: "\"verdict\":\"SAFE-TO-DIE\"",
      timeout: 60000 },
    { label: "HEN loader",
      file: "stages/02_hen_def.js",
      gate: "H4 ready",
      timeout: 60000 },
    { label: "payload allowlist", lit: "H4.load()",
      gate: "\"passed\":true",     timeout: 60000 },
    { label: "map RWX + copy",    lit: "H4.mapit()",
      gate: "\"spotBad\":0",       timeout: 60000 },
    { label: "byte read-back",    lit: "H4.check()",
      gate: "\"ready\":true",      timeout: 60000 },
    { label: "launch GoldHEN",    lit: "H4.go('LAUNCH')",
      gate: "\"started\":true",    timeout: 60000 }
  ];
  AUTO.total = STAGES.length;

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

  window.__AUTO_START = function () {
    if (AUTO.state === "running" || AUTO.state === "done") return;
    AUTO.state = "running"; AUTO.step = 0; AUTO.phase = "starting";
    AUTO.err = null; AUTO.started = nowStr();

    (async function () {
      for (var i = 0; i < STAGES.length; i++) {
        var st = STAGES[i];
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
      AUTO.phase = "GoldHEN launched";
      pushLog("JB-DONE  all 7 gates passed; GoldHEN thread started");
    })();
  };
})();
