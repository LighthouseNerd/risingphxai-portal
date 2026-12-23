/* Static demo adapter for the 25th Street Automotive auto-shop workflow demo.
   The original app saves shop settings, visits, inspections, customer approvals, and
   declined-item follow-ups through server routes (/api/...). A static host cannot run
   a server, so this demo keeps those records in the visitor's own browser
   (localStorage) and answers the same requests with the same response shapes. */
(function () {
  "use strict";
  var KEY = "25thstreet-demo-shop-v1";
  var BASE = "/25thstreet";
  var TAX_RATE = 0.086;
  var DEFAULTS = {
    shopName: "25th Street Automotive",
    shopPhone: "(602) 955-2637",
    laborRate: 165,
    partsMarkup: 60,
    showDemoData: true
  };
  var nativeFetch = window.fetch.bind(window);

  function fresh() {
    return { settings: Object.assign({}, DEFAULTS), visits: [], inspections: [], declined: [] };
  }
  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var db = JSON.parse(raw);
        db.settings = Object.assign({}, DEFAULTS, db.settings || {});
        db.visits = db.visits || [];
        db.inspections = db.inspections || [];
        db.declined = db.declined || [];
        return db;
      }
    } catch (e) {}
    return fresh();
  }
  function save(db) { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }
  function json(body, status) {
    return new Response(JSON.stringify(body), { status: status || 200, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }
  function uuid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return "id-" + Date.now() + "-" + Math.random().toString(16).slice(2);
  }
  function token() {
    var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    var out = "";
    var bytes = new Uint8Array(32);
    if (window.crypto && crypto.getRandomValues) crypto.getRandomValues(bytes);
    else for (var i = 0; i < 32; i++) bytes[i] = Math.floor(Math.random() * 256);
    for (var j = 0; j < 32; j++) out += chars[bytes[j] % 64];
    return out;
  }
  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function str(v) { return v == null ? "" : String(v); }
  function priceOf(item, laborRate, markup) {
    if (item.fixedTotal != null) return { partsSell: item.fixedTotal, total: item.fixedTotal };
    var partsSell = (Number(item.parts) || 0) * (1 + markup / 100);
    var labor = (Number(item.hours) || 0) * laborRate;
    return { partsSell: partsSell, total: partsSell + labor };
  }
  function summary(db, insp) {
    var subtotal = 0, partsSellTotal = 0;
    var items = insp.items.map(function (item) {
      var p = priceOf(item, insp.laborRate, insp.partsMarkup);
      var selected = insp.selections[item.id] !== false;
      if (selected) { subtotal += p.total; partsSellTotal += p.partsSell; }
      return { id: item.id, sev: item.sev, title: item.title, price: p.total, partsSell: p.partsSell, selected: selected };
    });
    return {
      shopName: db.settings.shopName,
      customerName: insp.customerName,
      vehicleName: insp.vehicleName,
      items: items,
      taxRate: TAX_RATE,
      status: insp.status,
      total: subtotal + partsSellTotal * TAX_RATE
    };
  }
  function findByToken(db, t) {
    if (!/^[A-Za-z0-9_-]{20,64}$/.test(t)) return null;
    for (var i = 0; i < db.inspections.length; i++) if (db.inspections[i].token === t) return db.inspections[i];
    return null;
  }
  function bodyOf(input, init) {
    var b = init && init.body;
    if (typeof b === "string") { try { return Promise.resolve(JSON.parse(b)); } catch (e) { return Promise.resolve(null); } }
    if (input && typeof input !== "string" && typeof input.clone === "function") {
      return input.clone().json().catch(function () { return null; });
    }
    return Promise.resolve(null);
  }
  function methodOf(input, init) {
    return String((init && init.method) || (input && typeof input !== "string" && input.method) || "GET").toUpperCase();
  }

  function handle(path, url, method, input, init) {
    var db = load();
    if (path === "/api/settings" && method === "GET") return Promise.resolve(json(db.settings));
    if (path === "/api/settings" && method === "PUT") {
      return bodyOf(input, init).then(function (body) {
        if (!body) return json({ error: "Shop settings are missing." }, 400);
        db.settings = {
          shopName: str(body.shopName).trim() || DEFAULTS.shopName,
          shopPhone: str(body.shopPhone).trim(),
          laborRate: clamp(Math.round(Number(body.laborRate)) || 0, 90, 250),
          partsMarkup: clamp(Math.round(Number(body.partsMarkup)) || 0, 20, 120),
          showDemoData: body.showDemoData !== false
        };
        save(db);
        return json(db.settings);
      });
    }
    if (path === "/api/customers" && method === "GET") {
      var q = url.searchParams.get("q") || "";
      if (q.length > 80) return Promise.resolve(json({ error: "Search is too long." }, 400));
      var text = q.trim().toLowerCase();
      if (!text) return Promise.resolve(json({ customers: [] }));
      var phone = q.replace(/\D/g, "");
      var plate = text.replace(/[^a-z0-9]/g, "");
      var hits = db.visits.slice().reverse().filter(function (v) {
        var byName = v.name.toLowerCase().indexOf(text) !== -1;
        var byPhone = phone !== "" && v.phone.replace(/\D/g, "").indexOf(phone) !== -1;
        var byPlate = plate !== "" && v.plate.toLowerCase().replace(/-/g, "").indexOf(plate) !== -1;
        return byName || byPhone || byPlate;
      }).slice(0, 8);
      return Promise.resolve(json({ customers: hits.map(function (v) {
        var declined = db.declined.filter(function (d) { return d.customer_name === v.name; }).reverse();
        var veh = v.vehicle || {};
        return {
          id: v.customerId, name: v.name, phone: v.phone, plate: v.plate, source: "saved",
          vehicle: { id: v.vehicleId, year: str(veh.year), make: str(veh.make), model: str(veh.model), trim: str(veh.trim), engine: str(veh.engine), miles: str(veh.miles), vin: str(veh.vin) },
          declinedHistory: declined.map(function (d, i) {
            return { id: "saved-" + v.customerId + "-" + i, title: d.title, when: "Saved declined item", detail: "This item was declined on a previous visit.", parts: 0, hours: 0, fixedTotal: Number(d.amount) };
          })
        };
      }) }));
    }
    if (path === "/api/customers" && method === "POST") {
      return bodyOf(input, init).then(function (body) {
        if (!body || !body.vehicle) return json({ error: "Vehicle details are missing." }, 400);
        var rec = { customerId: uuid(), vehicleId: uuid(), name: str(body.name).trim() || "Walk-in customer", phone: str(body.phone).trim(), plate: str(body.plate).trim(), vehicle: body.vehicle };
        db.visits.push(rec);
        save(db);
        return json({ customerId: rec.customerId, vehicleId: rec.vehicleId }, 201);
      });
    }
    if (path === "/api/inspections" && method === "POST") {
      return bodyOf(input, init).then(function (body) {
        if (!body || !body.customerName || !body.vehicleName || !Array.isArray(body.items)) return json({ error: "Inspection details are missing." }, 400);
        if (body.items.length > 20) return json({ error: "Too many inspection items." }, 400);
        var photos = Array.isArray(body.photos) ? body.photos.slice(0, 6) : [];
        for (var i = 0; i < photos.length; i++) {
          var p = photos[i];
          if (!p || typeof p.dataUrl !== "string" || p.dataUrl.indexOf("data:image/") !== 0 || p.dataUrl.length > 400000) return json({ error: "A photo could not be saved." }, 400);
        }
        var insp = {
          id: uuid(), token: token(), customerName: str(body.customerName).slice(0, 80), vehicleName: str(body.vehicleName).slice(0, 80),
          status: "sent", note: str(body.note).slice(0, 4000), photos: photos, items: body.items, selections: {},
          laborRate: Number(body.laborRate) || 165, partsMarkup: Number(body.partsMarkup) || 60, createdAt: new Date().toISOString()
        };
        db.inspections.push(insp);
        if (db.inspections.length > 40) db.inspections = db.inspections.slice(-40);
        try { save(db); } catch (e) {}
        return json({ id: insp.id, token: insp.token, status: insp.status }, 201);
      });
    }
    var im = path.match(/^\/api\/inspections\/([^/]+)$/);
    if (im && method === "GET") {
      var id = decodeURIComponent(im[1]);
      for (var k = 0; k < db.inspections.length; k++) {
        var it = db.inspections[k];
        if (it.id === id) return Promise.resolve(json({ id: it.id, token: it.token, status: it.status, selections: it.selections }));
      }
      return Promise.resolve(json({ error: "Inspection not found." }, 404));
    }
    if (path === "/api/followups" && method === "GET") {
      var items = db.declined.slice().reverse().slice(0, 20).map(function (d) {
        return { id: d.id, customer_name: d.customer_name, vehicle_name: d.vehicle_name, title: d.title, amount: String(d.amount) };
      });
      return Promise.resolve(json({ items: items }));
    }
    var am = path.match(/^\/api\/approve\/([^/]+)$/);
    if (am) {
      var t = decodeURIComponent(am[1]);
      var insp2 = findByToken(db, t);
      if (!insp2) return Promise.resolve(json({ error: "This approval link is not available." }, 404));
      if (method === "GET") return Promise.resolve(json(summary(db, insp2)));
      if (method === "POST") {
        return bodyOf(input, init).then(function (body) {
          var sel = (body && body.selections) || {};
          var cleaned = {};
          insp2.items.forEach(function (item) { cleaned[item.id] = sel[item.id] !== false; });
          insp2.selections = cleaned;
          insp2.status = "approved";
          db.declined = db.declined.filter(function (d) { return d.inspection_id !== insp2.id; });
          insp2.items.forEach(function (item) {
            if (cleaned[item.id] === false && item.sev === "yellow") {
              db.declined.push({ id: uuid(), inspection_id: insp2.id, customer_name: insp2.customerName, vehicle_name: insp2.vehicleName, title: item.title, sev: item.sev, amount: priceOf(item, insp2.laborRate, insp2.partsMarkup).total });
            }
          });
          save(db);
          return json(summary(db, insp2));
        });
      }
    }
    return Promise.resolve(json({ error: "Not found." }, 404));
  }

  window.fetch = function (input, init) {
    var raw = typeof input === "string" ? input : (input && input.url) || "";
    var url;
    try { url = new URL(raw, window.location.href); } catch (e) { return nativeFetch(input, init); }
    if (url.origin !== window.location.origin) return nativeFetch(input, init);
    var path = url.pathname;
    if (path.indexOf(BASE + "/api/") === 0) path = path.slice(BASE.length);
    if (path.indexOf("/api/") !== 0) return nativeFetch(input, init);
    return handle(path, url, methodOf(input, init), input, init);
  };
})();
