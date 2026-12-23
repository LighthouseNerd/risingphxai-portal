/* Static demo adapter for Realtor Growth Box on GitHub Pages.
   The original app stores leads through server routes (/api/leads...). GitHub Pages
   cannot run a server, so this demo keeps leads in the visitor's own browser
   (localStorage) and answers the same requests with the same response shapes. */
(function () {
  "use strict";
  var KEY = "rgb-demo-leads-v1";
  var nativeFetch = window.fetch.bind(window);
  var samples = [
    { id: "sample-maya-chen", name: "[Sample] Maya Chen", email: "maya.sample@example.com", phone: null, kind: "buyer", area: "Scottsdale", timeline: null, priceRange: "$650,000 \u2013 $800,000", nextStep: "Send a weekend open house shortlist", source: "sample", notes: "Starter sample lead for the Morning Sheet. Not a real client.", tcpaConsent: false, isSample: true, done: false, createdAt: "2026-12-20T16:00:00.000Z" },
    { id: "sample-robert-hale", name: "[Sample] Robert Hale", email: null, phone: "(480) 555-0142", kind: "seller", area: "Gilbert", timeline: "1\u20133 months", priceRange: null, nextStep: "Follow up on a custom valuation request", source: "sample", notes: "Starter sample lead for the Morning Sheet. Not a real client.", tcpaConsent: false, isSample: true, done: false, createdAt: "2026-12-20T15:00:00.000Z" },
    { id: "sample-elena-vasquez", name: "[Sample] Elena Vasquez", email: "elena.sample@example.com", phone: null, kind: "buyer", area: "Chandler", timeline: null, priceRange: "Under $550,000", nextStep: "Check in after a price-drop alert", source: "sample", notes: "Starter sample lead for the Morning Sheet. Not a real client.", tcpaConsent: false, isSample: true, done: false, createdAt: "2026-12-20T14:00:00.000Z" }
  ];
  function load() {
    try { var raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw); } catch (e) {}
    var init = samples.map(function (s) { return Object.assign({}, s); });
    save(init);
    return init;
  }
  function save(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch (e) {} }
  function sorted(list) {
    return list.slice().sort(function (a, b) {
      if (a.done !== b.done) return a.done ? 1 : -1;
      return a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0;
    });
  }
  function json(body, status) {
    return new Response(JSON.stringify(body), { status: status || 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  var PHONE_RE = /^[+()\d.\-\s]{7,30}$/;
  function clean(v, max) { return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : ""; }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "lead-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }
  function parse(body, mode) {
    if (!body || typeof body !== "object") return { ok: false, error: "Please complete the form and try again." };
    var name = clean(body.name, 80), emailRaw = clean(body.email, 120).toLowerCase(), phoneRaw = clean(body.phone, 30);
    var area = clean(body.area, 80), timeline = clean(body.timeline, 80), priceRange = clean(body.priceRange, 80);
    var nextStep = clean(body.nextStep, 160), notes = clean(body.notes, 500), honeypot = clean(body.company, 80);
    var kind = body.kind, source = body.source, consent = body.tcpaConsent === true;
    if (honeypot) return { ok: false, error: "Please complete the form and try again." };
    if (name.length < 2) return { ok: false, error: "Please enter a name." };
    if (kind !== "buyer" && kind !== "seller") return { ok: false, error: "Please choose buyer or seller." };
    var email = emailRaw.length ? emailRaw : null, phone = phoneRaw.length ? phoneRaw : null;
    if (email && !EMAIL_RE.test(email)) return { ok: false, error: "Please enter a valid email address." };
    if (phone && !PHONE_RE.test(phone)) return { ok: false, error: "Please enter a valid phone number." };
    if (!email && !phone) return { ok: false, error: "Please enter an email address or a phone number." };
    if (mode === "public") {
      if (source !== "seller-cma" && source !== "buyer-list") return { ok: false, error: "Please complete the form and try again." };
      if (!consent) return { ok: false, error: "Please confirm consent before sending this request." };
      if (area.length < 2) return { ok: false, error: source === "seller-cma" ? "Please enter a property ZIP or neighborhood." : "Please enter a target area." };
      return { ok: true, data: { name: name, email: email, phone: phone, kind: kind, area: area, timeline: timeline || null, priceRange: priceRange || null,
        nextStep: source === "seller-cma" ? "Prepare a custom home valuation conversation" : "Send a custom Phoenix-area homes list",
        source: source, notes: notes || null, tcpaConsent: true } };
    }
    return { ok: true, data: { name: name, email: email, phone: phone, kind: kind, area: area || null, timeline: timeline || null, priceRange: priceRange || null,
      nextStep: nextStep || "Follow up", source: "manual", notes: notes || null, tcpaConsent: false } };
  }
  function insert(list, data) {
    var lead = Object.assign({ id: uuid() }, data, { isSample: false, done: false, createdAt: new Date().toISOString() });
    list.push(lead); save(list); return lead;
  }
  async function readBody(input, init) {
    try {
      if (init && typeof init.body === "string") return JSON.parse(init.body);
      if (input && typeof input.clone === "function") return await input.clone().json();
    } catch (e) {}
    return null;
  }
  window.fetch = async function (input, init) {
    var url = typeof input === "string" ? input : (input && input.url) || "";
    var path;
    try { path = new URL(url, window.location.href).pathname; } catch (e) { return nativeFetch(input, init); }
    if (path.indexOf("/api/leads") !== 0) return nativeFetch(input, init);
    var method = ((init && init.method) || (input && input.method) || "GET").toUpperCase();
    var list = load();
    if (path === "/api/leads" && method === "GET") return json({ leads: sorted(list) });
    if (path === "/api/leads" && method === "POST") {
      var p = parse(await readBody(input, init), "public");
      if (!p.ok) return json({ error: p.error }, 400);
      return json({ lead: insert(list, p.data) }, 201);
    }
    if (path === "/api/leads/manual" && method === "POST") {
      var m = parse(await readBody(input, init), "manual");
      if (!m.ok) return json({ error: m.error }, 400);
      return json({ lead: insert(list, m.data) }, 201);
    }
    if (path === "/api/leads/samples" && method === "DELETE") {
      var before = list.length;
      list = list.filter(function (l) { return !l.isSample; });
      save(list);
      return json({ removed: before - list.length });
    }
    var mm = path.match(/^\/api\/leads\/([^/]+)$/);
    if (mm && method === "PATCH") {
      var body = await readBody(input, init);
      var id = decodeURIComponent(mm[1]);
      var done = !!(body && body.done === true), open = !!(body && body.done === false);
      if (!done && !open) return json({ error: "That lead could not be updated." }, 400);
      var found = null;
      list.forEach(function (l) { if (l.id === id) { l.done = done; found = l; } });
      if (!found) return json({ error: "That lead was not found." }, 404);
      save(list);
      return json({ lead: found });
    }
    return json({ error: "Not found" }, 404);
  };
})();
