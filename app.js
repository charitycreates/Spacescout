/* SpaceScout MVP (static, Netlify-ready).
   Data lives in localStorage. Commission is calculated here for demo purposes; a real
   deployment must calculate it on the server (see README). Payments are never marked
   paid unless an admin confirms them manually. */
(function () {
  const C = window.SS_CONFIG;
  const app = document.getElementById("app");
  const KEY = "spacescout_v1";

  // ---------- Storage ----------
  function load() {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) return JSON.parse(raw);
    } catch (e) {}
    return { bookings: [], favourites: [], commissionPercent: C.commissionPercent, owners: [], listings: [], user: null, adminAuth: false, notifications: [] };
  }
  let state = load();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }

  // ---------- Helpers ----------
  const fmt = (n) => `${C.currency} ${Number(n).toLocaleString("en-US")}`;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const catName = (id) => (window.SS_CATEGORIES.find((c) => c.id === id) || {}).name || id;
  const catIcon = (id) => (window.SS_CATEGORIES.find((c) => c.id === id) || {}).icon || window.SS_ICONS.pin;
  const uid = (p) => p + "-" + Math.random().toString(36).slice(2, 8).toUpperCase();
  const isDemoSpace = (s) => !s.ownerId;
  let remoteSpaces = null; // null = demonstration data; an array = live catalogue from Supabase
  const allSpaces = () => remoteSpaces || window.SS_SPACES.concat(state.listings.filter((l) => l.status === "approved" && !l.suspended));
  const kla = (d) => new Date(d.getTime() + 3 * 3600000); // Kampala is UTC+3 with no daylight saving
  const startIso = (date, h) => `${date}T${pad2(h)}:00:00+03:00`;
  const commission = (gross) => Math.round(gross * (state.commissionPercent / 100));

  function toast(msg) {
    const t = document.getElementById("toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2800);
  }
  function setTitle(t) { document.title = t + " · SpaceScout"; }
  function statusBadge(s) { return `<span class="status status--${esc(s)}">${esc(s.replace(/_/g, " "))}</span>`; }
  function imgFor(space) {
    return window.SS_CATEGORY_IMAGE(space.images, catName(space.category));
  }

  // ---------- Availability (demo) ----------
  const SLOT_HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  function isSlotTaken(spaceId, date, hour) {
    if (!isOpen(spaceId, date, hour) || isBlocked(spaceId, date, hour)) return true;
    return state.bookings.some((b) =>
      b.spaceId === spaceId && b.date === date && b.startHour <= hour && hour < b.startHour + b.hours &&
      (b.status === "confirmed" || b.status === "awaiting_payment" || (b.status === "pending" && holdActive(b)))
    );
  }
  function holdActive(b) { return b.holdUntil && Date.now() < b.holdUntil; }
  function isRangeFree(spaceId, date, startHour, hours) {
    for (let h = startHour; h < startHour + hours; h++) if (isSlotTaken(spaceId, date, h)) return false;
    return startHour + hours <= 21;
  }

  // ---------- Views ----------
  function card(s) {
    const fav = state.favourites.includes(s.id);
    return `
      <article class="card">
        <a href="#/space/${esc(s.id)}" class="card__img" aria-label="${esc(s.name)}">
          <img src="${imgFor(s)}" alt="${esc(s.name)} placeholder image" loading="lazy" />
          <span class="badge ${s.featured ? "badge--gold" : ""}">${s.featured ? "Featured" : esc(catName(s.category))}</span>
        </a>
        <div class="card__body">
          <div class="card__meta"><span>${catIcon(s.category)} ${esc(catName(s.category))}</span><span>${window.SS_ICONS.pin} ${esc(s.location)}</span></div>
          <h3><a href="#/space/${esc(s.id)}">${esc(s.name)}</a></h3>
          <p class="card__desc">${esc(s.description).slice(0, 110)}…</p>
          <div class="card__meta"><span>Up to ${s.capacity} guests</span><span>${s.approval === "instant" ? "Instant booking" : "Owner approval"}</span></div>
          <div class="card__foot">
            <div class="card__price">${fmt(s.pricing.hourly)} <span>/ hour</span></div>
            <button class="link-btn" data-fav="${esc(s.id)}" aria-pressed="${fav}">${fav ? `${window.SS_ICONS.heartFill} Saved` : `${window.SS_ICONS.heart} Save`}</button>
          </div>
          ${s.rating ? `<div class="card__meta"><span class="rating">${window.SS_ICONS.star} ${s.rating}</span></div>` : ""}
        </div>
      </article>`;
  }

  function viewHome() {
    setTitle("Find a space");
    const cats = window.SS_CATEGORIES.map((c) => `
      <button class="cat-tile" data-go-category="${c.id}"><div class="cat-tile__icon">${c.icon}</div><h4>${esc(c.name)}</h4><p>${esc(c.desc)}</p></button>`).join("");
    const featured = allSpaces().filter((s) => s.featured).slice(0, 3);
    app.innerHTML = `
      <section class="hero container">
        <div class="hero__grid">
          <div>
            <h1>Find the perfect space for what you have planned.</h1>
            <p class="lead">Discover and book meeting rooms, creative studios, event venues and unique spaces across Kampala.</p>
          </div>
          <form class="search-card" id="homeSearch" role="search" aria-label="Search spaces">
            <div class="field"><label for="hs-loc">Location</label>
              <select id="hs-loc"><option value="">Anywhere in Kampala</option>${C.locations.map((l) => `<option>${l}</option>`).join("")}</select></div>
            <div class="field"><label for="hs-cat">Category</label>
              <select id="hs-cat"><option value="">All categories</option>${window.SS_CATEGORIES.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>
            <div class="field"><label for="hs-date">Date</label><input id="hs-date" type="date" value="${today()}" min="${today()}" /></div>
            <div class="field"><label for="hs-guests">Guests</label><input id="hs-guests" type="number" min="1" value="4" /></div>
            <button class="btn btn--primary" type="submit">Search</button>
          </form>
        </div>
      </section>

      <section class="section container">
        <div class="section__head"><div><h2>Browse by category</h2><p class="muted">Pick what you want to do, not just the venue type.</p></div>
          <a href="#/search">View all spaces →</a></div>
        <div class="cat-grid">${cats}</div>
      </section>

      <section class="section container">
        <div class="section__head"><div><h2>Featured spaces</h2><p class="muted">Sample listings for demonstration.</p></div></div>
        <div class="grid">${featured.map(card).join("")}</div>
      </section>

      <section class="section container">
        <h2>Who SpaceScout is for</h2>
        <div class="steps">
          <div class="step"><h3>Celebrations</h3><p class="muted">Birthdays, engagements and small weddings in gardens, rooftops and event halls.</p></div>
          <div class="step"><h3>Creators</h3><p class="muted">Photo, video and podcast studios with equipment ready for your shoot.</p></div>
          <div class="step"><h3>Teams and organisations</h3><p class="muted">Meeting rooms, boardrooms and training rooms for a day or a week.</p></div>
        </div>
      </section>

      <section class="section container">
        <h2>How SpaceScout works</h2>
        <div class="steps">
          <div class="step"><div class="step__n">1</div><h3>Search by need</h3><p class="muted">Choose a location, category, date and guest count.</p></div>
          <div class="step"><div class="step__n">2</div><h3>Compare clearly</h3><p class="muted">See hourly, half-day and full-day prices, capacity and amenities.</p></div>
          <div class="step"><div class="step__n">3</div><h3>Book with confidence</h3><p class="muted">Instant booking or owner approval, with a reference you can track.</p></div>
        </div>
      </section>

      <section class="section container">
        <div class="cta">
          <div><h2>Own a space in Kampala?</h2><p>List it once and reach customers who are searching right now. Listings are reviewed before they go live.</p></div>
          <a class="btn btn--primary" href="#/owners">List your space</a>
        </div>
      </section>`;
    document.getElementById("homeSearch").addEventListener("submit", (e) => {
      e.preventDefault();
      const q = new URLSearchParams({
        loc: document.getElementById("hs-loc").value,
        cat: document.getElementById("hs-cat").value,
        date: document.getElementById("hs-date").value,
        guests: document.getElementById("hs-guests").value
      });
      location.hash = "#/search?" + q.toString();
    });
    app.querySelectorAll("[data-go-category]").forEach((b) =>
      b.addEventListener("click", () => (location.hash = "#/search?cat=" + b.dataset.goCategory)));
  }

  function today() { const d = new Date(); return d.toISOString().slice(0, 10); }

  function viewSearch(params) {
    setTitle("Search spaces");
    const cat = params.get("cat") || "";
    const loc = params.get("loc") || "";
    const guests = Number(params.get("guests") || 0);
    const sort = params.get("sort") || "recommended";
    const maxPrice = Number(params.get("max") || 0);
    const amen = params.getAll("amen");

    let list = allSpaces().filter((s) =>
      (!cat || s.category === cat) &&
      (!loc || s.location === loc) &&
      (!guests || s.capacity >= guests) &&
      (!maxPrice || s.pricing.hourly <= maxPrice) &&
      amen.every((a) => s.amenities.includes(a))
    );
    const sorters = {
      recommended: (a, b) => (b.featured - a.featured) || (b.verified - a.verified),
      low: (a, b) => a.pricing.hourly - b.pricing.hourly,
      high: (a, b) => b.pricing.hourly - a.pricing.hourly,
      rated: (a, b) => (b.rating || 0) - (a.rating || 0),
      newest: (a, b) => String(b.addedAt).localeCompare(String(a.addedAt))
    };
    list = list.slice().sort(sorters[sort] || sorters.recommended);

    const chips = `<button class="chip" aria-pressed="${!cat}" data-cat="">All</button>` +
      window.SS_CATEGORIES.map((c) => `<button class="chip" aria-pressed="${cat === c.id}" data-cat="${c.id}">${c.icon} ${esc(c.name)}</button>`).join("");

    app.innerHTML = `
      <section class="container section" style="padding-top:2rem">
        <div class="section__head">
          <div><h1 style="font-size:2rem">${cat ? esc(catName(cat)) : "All spaces"}</h1>
            <p class="muted">${list.length} space${list.length === 1 ? "" : "s"}${loc ? " in " + esc(loc) : " in Kampala"}</p></div>
        </div>
        <div class="chips" style="margin-bottom:1rem">${chips}</div>
        <form id="filters" class="panel" style="display:grid;gap:.75rem;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));align-items:end">
          <div class="field"><label for="f-loc">Location</label>
            <select id="f-loc" name="loc"><option value="">Any</option>${C.locations.map((l) => `<option ${l === loc ? "selected" : ""}>${l}</option>`).join("")}</select></div>
          <div class="field"><label for="f-guests">Guests</label><input id="f-guests" name="guests" type="number" min="1" value="${guests || ""}" placeholder="Any" /></div>
          <div class="field"><label for="f-max">Max hourly price (UGX)</label><input id="f-max" name="max" type="number" min="0" step="5000" value="${maxPrice || ""}" placeholder="Any" /></div>
          <div class="field"><label for="f-sort">Sort by</label>
            <select id="f-sort" name="sort">
              ${[["recommended", "Recommended"], ["low", "Lowest price"], ["high", "Highest price"], ["rated", "Highest rated"], ["newest", "Most recently added"]]
                .map(([v, l]) => `<option value="${v}" ${v === sort ? "selected" : ""}>${l}</option>`).join("")}
            </select></div>
          <fieldset class="field" style="border:none;padding:0"><legend class="small muted" style="font-weight:600;margin-bottom:.3rem">Amenities</legend>
            <div style="display:flex;flex-wrap:wrap;gap:.4rem">${["Wi-Fi", "Parking", "Projector", "Kitchen"].map((a) =>
              `<label class="small"><input type="checkbox" name="amen" value="${a}" ${amen.includes(a) ? "checked" : ""}/> ${a}</label>`).join(" ")}</div></fieldset>
          <button class="btn btn--navy" type="submit">Apply filters</button>
        </form>
        <div class="grid" style="margin-top:1.25rem">${list.length ? list.map(card).join("") :
          `<div class="empty" style="grid-column:1/-1"><h3>No spaces match these filters</h3><p>Try a different category, location or guest count.</p>
           <a class="btn btn--ghost" href="#/search">Clear filters</a></div>`}</div>
      </section>`;

    app.querySelectorAll("[data-cat]").forEach((b) => b.addEventListener("click", () => {
      const p = new URLSearchParams(params); p.set("cat", b.dataset.cat); if (!b.dataset.cat) p.delete("cat");
      location.hash = "#/search?" + p.toString();
    }));
    document.getElementById("filters").addEventListener("submit", (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      const p = new URLSearchParams();
      if (cat) p.set("cat", cat);
      if (f.get("loc")) p.set("loc", f.get("loc"));
      if (f.get("guests")) p.set("guests", f.get("guests"));
      if (f.get("max")) p.set("max", f.get("max"));
      p.set("sort", f.get("sort"));
      f.getAll("amen").forEach((a) => p.append("amen", a));
      location.hash = "#/search?" + p.toString();
    });
  }

  function viewSpace(id) {
    const s = allSpaces().find((x) => x.id === id);
    if (!s) return viewNotFound();
    setTitle(s.name);
    const dateDefault = today();
    const fav = state.favourites.includes(s.id);
    const similar = allSpaces().filter((x) => x.id !== s.id && x.category === s.category).slice(0, 3);
    const priceOptions = [["hourly", "Hourly", s.pricing.hourly, "/ hour"], ["halfDay", "Half-day", s.pricing.halfDay, "4 hours"], ["fullDay", "Full-day", s.pricing.fullDay, "8 hours"]];
    app.innerHTML = `
      <div class="container">
        <div class="crumbs"><a href="#/search">Spaces</a> / <a href="#/search?cat=${s.category}">${esc(catName(s.category))}</a> / ${esc(s.name)}</div>
        <div class="gallery">
          <img src="${imgFor(s)}" alt="${esc(s.name)} placeholder image" />
          <div class="gallery__side">
            <img src="${window.SS_CATEGORY_IMAGE([s.images[1], s.images[0]], "Interior")}" alt="" />
            <img src="${window.SS_CATEGORY_IMAGE([s.images[0], s.images[1]], "Detail")}" alt="" />
          </div>
        </div>
        <div class="detail__layout" style="margin-top:1.5rem">
          <div>
            <div class="card__meta"><span>${catIcon(s.category)} ${esc(catName(s.category))}</span><span>${window.SS_ICONS.pin} ${esc(s.location)}, Kampala</span>
              ${s.verified ? `<span>${window.SS_ICONS.check} Verified listing</span>` : ""}</div>
            <h1 style="font-size:2rem;margin-top:.4rem">${esc(s.name)}</h1>
            <p class="muted">${esc(s.description)}</p>
            <div class="panel"><h3>Capacity</h3><p class="muted" style="margin:0">Up to ${s.capacity} guests.</p></div>
            <div class="panel"><h3>Amenities</h3><ul class="amenities">${s.amenities.map((a) => `<li>${esc(a)}</li>`).join("")}</ul></div>
            <div class="panel"><h3>Pricing</h3>
              <p class="muted" style="margin:0">Hourly ${fmt(s.pricing.hourly)} · Half-day ${fmt(s.pricing.halfDay)} · Full-day ${fmt(s.pricing.fullDay)}</p></div>
            <div class="panel"><h3>Space rules</h3><p class="muted" style="margin:0">${esc(s.rules)}</p></div>
            <div class="panel"><h3>Cancellation policy</h3><p class="muted" style="margin:0">${esc(s.cancellation)}</p></div>
            <div class="panel"><h3>Reviews</h3><p class="muted" style="margin:0">${s.reviews ? "" : "No reviews yet. Reviews appear only after a completed booking."}</p></div>
            <div class="panel"><h3>Owner</h3><p class="muted" style="margin:0">${s.verified ? "Verified owner" : "Owner verification pending"} · Location: ${esc(s.location)}</p></div>
            <button class="btn btn--ghost" data-fav="${esc(s.id)}" aria-pressed="${fav}">${fav ? `${window.SS_ICONS.heartFill} Saved` : `${window.SS_ICONS.heart} Save to favourites`}</button>
          </div>
          <aside class="booking" aria-label="Booking panel">
            <div class="booking__price">${fmt(s.pricing.hourly)} <span>/ hour</span></div>
            <div class="seg" role="group" aria-label="Duration">${priceOptions.map(([k, l], i) =>
              `<button type="button" data-unit="${k}" aria-pressed="${i === 0}">${l}</button>`).join("")}</div>
            <form id="bookForm" class="form" novalidate>
              <div class="field"><label for="b-date">Date</label><input id="b-date" type="date" min="${dateDefault}" value="${dateDefault}" required /></div>
              <div class="field"><label>Start time</label><div class="slots" id="slots"></div></div>
              <div class="field"><label for="b-guests">Guests (max ${s.capacity})</label><input id="b-guests" type="number" min="1" max="${s.capacity}" value="2" required /></div>
              <div class="field"><label for="b-name">Full name</label><input id="b-name" autocomplete="name" required /></div>
              <div class="field"><label for="b-phone">Phone</label><input id="b-phone" type="tel" autocomplete="tel" required /></div>
              <div class="field"><label for="b-email">Email</label><input id="b-email" type="email" autocomplete="email" required /></div>
              <div class="summary" id="summary"></div>
              <button class="btn btn--primary btn--block" type="submit" id="bookBtn">${s.approval === "instant" ? "Book instantly" : "Request booking"}</button>
              <p class="instant">${s.approval === "instant" ? "Instant booking. Payment is confirmed manually by SpaceScout." : "The owner must approve this request before it is confirmed."}</p>
              <p class="instant">Demonstration only. No payment is taken in this version.</p>
            </form>
          </aside>
        </div>
        ${similar.length ? `<section class="section"><h2>Similar spaces</h2><div class="grid">${similar.map(card).join("")}</div></section>` : ""}
      </div>`;

    let unit = "hourly", startHour = null;
    const hoursFor = { hourly: 1, halfDay: 4, fullDay: 8 };
    const priceFor = { hourly: s.pricing.hourly, halfDay: s.pricing.halfDay, fullDay: s.pricing.fullDay };

    const unitCode = { hourly: "hourly", halfDay: "half_day", fullDay: "full_day" };
    let busyRanges = [], busyDate = null;
    async function loadBusy(date) {
      try {
        const rows = await SSApi.busy(s.id, startIso(date, 0), startIso(date, 21));
        busyRanges = rows.map((r) => ({ start: new Date(r.starts_at), end: new Date(r.ends_at) }));
      } catch (e) { busyRanges = []; }
      busyDate = date;
    }
    const slotOk = (date, h, need) => {
      if (!s.remote) return isRangeFree(s.id, date, h, need);
      if (h + need > 21) return false;
      const a = new Date(startIso(date, h)), b = new Date(startIso(date, h + need));
      return busyRanges.every((r) => !(r.start < b && r.end > a));
    };
    async function renderSlots() {
      const date = document.getElementById("b-date").value;
      if (s.remote && busyDate !== date) await loadBusy(date);
      const need = hoursFor[unit];
      const box = document.getElementById("slots");
      box.innerHTML = SLOT_HOURS.map((h) => {
        const ok = slotOk(date, h, need);
        return `<button type="button" class="slot" data-h="${h}" aria-pressed="${startHour === h}" ${ok ? "" : "disabled"}>${String(h).padStart(2, "0")}:00</button>`;
      }).join("");
      if (startHour !== null && !slotOk(date, startHour, need)) startHour = null;
      box.querySelectorAll(".slot").forEach((b) => b.addEventListener("click", () => {
        startHour = Number(b.dataset.h); renderSlots(); renderSummary();
      }));
      renderSummary();
    }
    function renderSummary() {
      const need = hoursFor[unit];
      const sum = document.getElementById("summary");
      const price = priceFor[unit];
      const comm = commission(price);
      sum.innerHTML = startHour === null
        ? `<p class="muted" style="margin:0">Select a start time to see the price.</p>`
        : `<div class="summary__row"><span>${esc(unit === "hourly" ? "1 hour" : unit === "halfDay" ? "Half-day" : "Full-day")}</span><span>${fmt(price)}</span></div>
           <div class="summary__row muted"><span>SpaceScout service fee (${state.commissionPercent}%, included)</span><span>${fmt(comm)}</span></div>
           <div class="summary__row total"><span>Total</span><span>${fmt(price)}</span></div>
           <p class="muted small" style="margin:.4rem 0 0">${String(startHour).padStart(2, "0")}:00 to ${String(startHour + need).padStart(2, "0")}:00</p>`;
    }
    app.querySelectorAll("[data-unit]").forEach((b) => b.addEventListener("click", () => {
      unit = b.dataset.unit; startHour = null;
      app.querySelectorAll("[data-unit]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      renderSlots();
    }));
    document.getElementById("b-date").addEventListener("change", () => { startHour = null; renderSlots(); });
    renderSlots();

    document.getElementById("bookForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!SSApi.isSignedIn()) {
        toast("Create an account or sign in to book.");
        location.hash = "#/account?next=" + encodeURIComponent("#/space/" + s.id);
        return;
      }
      const date = document.getElementById("b-date").value;
      const guests = Number(document.getElementById("b-guests").value);
      const name = document.getElementById("b-name").value.trim();
      const phone = document.getElementById("b-phone").value.trim();
      const email = document.getElementById("b-email").value.trim();
      if (startHour === null) return toast("Please choose a start time.");
      if (!guests || guests < 1 || guests > s.capacity) return toast(`Guests must be between 1 and ${s.capacity}.`);
      if (!name || !phone || !email) return toast("Please complete your contact details.");
      if (s.remote) {
        const btn = document.getElementById("bookBtn");
        btn.disabled = true;
        try {
          const row = await SSApi.requestBooking(s.id, unitCode[unit], startIso(date, startHour), guests);
          location.hash = "#/booking/" + row.reference;
        } catch (err) {
          toast(err.message);
          btn.disabled = false;
          renderSlots();
        }
        return;
      }
      if (!isRangeFree(s.id, date, startHour, hoursFor[unit])) { toast("That time was just taken. Please choose another."); return renderSlots(); }

      const gross = priceFor[unit];
      const booking = {
        ref: uid("SS"), spaceId: s.id, spaceName: s.name, category: s.category,
        date, startHour, hours: hoursFor[unit], unit, guests,
        gross, currency: C.currency, commissionPercent: state.commissionPercent,
        commission: commission(gross), ownerProceeds: gross - commission(gross),
        customer: { name, phone, email },
        status: s.approval === "instant" ? "awaiting_payment" : "pending",
        paymentStatus: "unpaid", // only an admin can change this to "confirmed"
        holdUntil: s.approval === "instant" ? Date.now() + C.holdMinutes * 60000 : Date.now() + 48 * 3600000,
        createdAt: new Date().toISOString(),
        payment: null
      };
      state.bookings.push(booking);
      state.user = state.user || { name, email, phone };
      save();
      location.hash = "#/booking/" + booking.ref;
    });

    // Save buttons on cards and detail pages are handled by one listener on the page (see boot).
  }

  function toggleFav(id) {
    const i = state.favourites.indexOf(id);
    if (i >= 0) state.favourites.splice(i, 1); else state.favourites.push(id);
    save(); toast(i >= 0 ? "Removed from favourites" : "Saved to favourites");
    route();
  }

  async function viewBooking(ref) {
    let b = state.bookings.find((x) => x.ref === ref);
    if (!b && SSApi.isSignedIn()) {
      try { const r = await SSApi.booking(ref); if (r) b = normRemote(r); } catch (e) {}
    }
    if (!b) return viewNotFound();
    setTitle("Booking " + ref);
    const labels = {
      pending: "Waiting for owner approval",
      awaiting_payment: "Reserved. Awaiting payment confirmation",
      confirmed: "Confirmed",
      completed: "Completed",
      cancelled: "Cancelled",
      rejected: "Rejected",
      refunded: "Refunded"
    };
    app.innerHTML = `
      <section class="container section" style="max-width:720px">
        <h1 style="font-size:2rem">Booking request</h1>
        <div class="panel">
          <p class="muted" style="margin:0">Booking reference</p>
          <h2 style="font-family:var(--font-head);letter-spacing:.04em">${esc(b.ref)}</h2>
          <p>${statusBadge(b.status)} ${esc(labels[b.status] || "")}</p>
        </div>
        <div class="panel">
          <h3>${esc(b.spaceName)}</h3>
          <p class="muted" style="margin:0">${esc(b.date)} · ${String(b.startHour).padStart(2, "0")}:00 to ${String(b.startHour + b.hours).padStart(2, "0")}:00 · ${b.guests} guests</p>
          <div class="summary" style="margin-top:.75rem">
            <div class="summary__row"><span>Booking value</span><span>${fmt(b.gross)}</span></div>
            <div class="summary__row"><span>Payment status</span><span>${b.paymentStatus === "confirmed" ? "Payment confirmed" : "Not yet confirmed"}</span></div>
          </div>
          ${b.status === "awaiting_payment" ? `<div class="notice">Your slot is held until ${new Date(b.holdUntil).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}. SpaceScout will confirm your payment manually. Payment is not marked as successful until it is confirmed.</div>` : ""}
          ${b.status === "pending" ? `<div class="notice">The owner has 48 hours to respond. You will be notified by email once they do.</div>` : ""}
        </div>
        <div class="actions">
          ${["pending", "awaiting_payment", "confirmed"].includes(b.status) ? `<button class="btn btn--ghost" data-cancel="${esc(b.ref)}">Cancel booking</button>` : ""}
          <a class="btn btn--primary" href="#/dashboard">View all bookings</a>
        </div>
      </section>`;
    app.querySelectorAll("[data-cancel]").forEach((x) => x.addEventListener("click", async () => {
      if (b.remote) {
        try { await SSApi.cancelBooking(b.id); toast("Booking cancelled"); route(); } catch (err) { toast(err.message); }
        return;
      }
      b.status = "cancelled"; save(); toast("Booking cancelled"); route();
    }));
  }

  async function viewDashboard() {
    setTitle("My bookings");
    if (!SSApi.isSignedIn()) {
      app.innerHTML = `<section class="container section"><div class="empty"><h3>Sign in to see your bookings</h3><p>Your bookings are linked to your account.</p><a class="btn btn--primary" href="#/account?next=${encodeURIComponent("#/dashboard")}">Sign in</a></div></section>`;
      return;
    }
    let mine = [];
    try { mine = (await SSApi.myBookings()).map(normRemote); } catch (err) { toast(err.message); }
    const upcoming = mine.filter((b) => ["pending", "awaiting_payment", "confirmed"].includes(b.status));
    const past = mine.filter((b) => !["pending", "awaiting_payment", "confirmed"].includes(b.status));
    const favs = allSpaces().filter((s) => state.favourites.includes(s.id));
    app.innerHTML = `
      <section class="container dash">
        <aside class="side" aria-label="Customer dashboard">
          <button aria-current="true">Bookings</button>
          <button data-tab="favs">Favourites</button>
          <button data-tab="profile">Profile</button>
        </aside>
        <div>
          <div id="tab-bookings">
            <h1 style="font-size:1.8rem">Your bookings</h1>
            ${mine.length ? `<div class="table-wrap"><table>
              <thead><tr><th>Reference</th><th>Space</th><th>Date</th><th>Status</th><th>Payment</th><th></th></tr></thead>
              <tbody>${mine.map((b) => `<tr>
                <td>${esc(b.ref)}</td><td>${esc(b.spaceName)}</td><td>${esc(b.date)}</td>
                <td>${statusBadge(b.status)}</td><td>${b.paymentStatus === "confirmed" ? "Confirmed" : "Not confirmed"}</td>
                <td><a href="#/booking/${esc(b.ref)}">View</a></td></tr>`).join("")}</tbody></table></div>
              <p class="muted small" style="margin-top:.75rem">${upcoming.length} upcoming · ${past.length} previous</p>`
              : `<div class="empty"><h3>No bookings yet</h3><p>Find a space and make your first booking.</p><a class="btn btn--primary" href="#/search">Explore spaces</a></div>`}
          </div>
          <div id="tab-favs" hidden>
            <h1 style="font-size:1.8rem">Saved spaces</h1>
            ${favs.length ? `<div class="grid">${favs.map(card).join("")}</div>` : `<div class="empty"><h3>No saved spaces</h3><p>Tap ${window.SS_ICONS.heart} on a space to save it here.</p></div>`}
          </div>
          <div id="tab-profile" hidden>
            <h1 style="font-size:1.8rem">Profile</h1>
            <div class="panel" id="profileBox"><p class="muted" style="margin:0">Loading your details…</p></div>
          </div>
        </div>
      </section>`;
    const tabs = { bookings: "tab-bookings", favs: "tab-favs", profile: "tab-profile" };
    app.querySelectorAll(".side button[data-tab]").forEach((btn) => btn.addEventListener("click", () => {
      app.querySelectorAll(".side button").forEach((x) => x.removeAttribute("aria-current"));
      btn.setAttribute("aria-current", "true");
      Object.values(tabs).forEach((id) => (document.getElementById(id).hidden = true));
      document.getElementById(tabs[btn.dataset.tab]).hidden = false;
    }));
    app.querySelector(".side button:not([data-tab])").addEventListener("click", () => {
      app.querySelectorAll(".side button").forEach((x) => x.removeAttribute("aria-current"));
      app.querySelector(".side button:not([data-tab])").setAttribute("aria-current", "true");
      Object.values(tabs).forEach((id) => (document.getElementById(id).hidden = true));
      document.getElementById("tab-bookings").hidden = false;
    });
    // Fill the Profile tab from the signed-in account.
    Promise.all([SSApi.myProfile().catch(() => null)]).then(([p]) => {
      const box = document.getElementById("profileBox");
      if (!box) return;
      const u = SSApi.currentUser() || {};
      const role = p && p.role === "owner" ? "Space owner" : p && p.role === "admin" ? "Admin" : "Customer";
      box.innerHTML = `<p class="muted" style="margin:0">Name: ${esc((p && p.full_name) || "Not set")}<br/>Email: ${esc(u.email || "Not set")}<br/>Phone: ${esc((p && p.phone) || "Not set")}<br/>Account type: ${esc(role)}</p>`;
    });
  }

  function viewOwners() {
    setTitle("List your space");
    app.innerHTML = `
      <section class="container section">
        <h1>List your space on SpaceScout</h1>
        <p class="lead muted" style="max-width:60ch">Reach customers who are searching for meeting rooms, studios, venues and unique spaces across Kampala. Listings are reviewed before they go live.</p>
        <div class="steps" style="margin:1.5rem 0">
          <div class="step"><div class="step__n">1</div><h3>Register</h3><p class="muted">Create an owner account with your business details.</p></div>
          <div class="step"><div class="step__n">2</div><h3>Get verified</h3><p class="muted">Submit verification details. Only verified owners can publish.</p></div>
          <div class="step"><div class="step__n">3</div><h3>Go live</h3><p class="muted">Set prices and availability. Accept instant bookings or approve requests.</p></div>
        </div>
        <a class="btn btn--primary" href="#/owner-dashboard">Register as owner</a>
      </section>`;
  }

  let avWeek = null, avListing = null;
  const pad2 = (n) => String(n).padStart(2, "0");
  const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + n); return d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate()); };
  function isBlocked(spaceId, date, h) { const a = (state.availability || {})[spaceId]; return !!(a && a.blocked && a.blocked.includes(date + "|" + h)); }
  function isOpen(spaceId, date, h) { const a = (state.availability || {})[spaceId]; if (!a) return true; const d = new Date(date + "T00:00:00").getDay(); return a.days.includes(d) && h >= a.start && h < a.end; }
  function bookingAt(spaceId, date, h) { return state.bookings.find((b) => b.spaceId === spaceId && b.date === date && b.startHour <= h && h < b.startHour + b.hours && !["cancelled", "rejected", "refunded"].includes(b.status)); }

  function renderAvailability() {
    const box = document.getElementById("availability");
    if (!box) return;
    const mine = state.listings.filter((l) => l.ownerId === state.owner.id);
    if (!mine.length) { box.innerHTML = ""; return; }
    const listing = mine.find((l) => l.id === avListing) || mine[0];
    avListing = listing.id;
    if (!avWeek) avWeek = today();
    const cur = (state.availability || {})[listing.id] || { start: 8, end: 21, days: [0, 1, 2, 3, 4, 5, 6], blocked: [] };
    const dates = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(avWeek, i));
    const hours = []; for (let h = 8; h < 21; h++) hours.push(h);
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const hourOpts = (sel, from, to) => { let o = ""; for (let h = from; h <= to; h++) o += `<option value="${h}" ${h === sel ? "selected" : ""}>${pad2(h)}:00</option>`; return o; };

    box.innerHTML = `
      <h2 style="margin-top:2rem;font-size:1.3rem">Availability</h2>
      <div class="panel" style="display:grid;gap:.75rem;">
        <div class="field"><label for="av-listing">Listing</label>
          <select id="av-listing">${mine.map((l) => `<option value="${esc(l.id)}" ${l.id === listing.id ? "selected" : ""}>${esc(l.name)}</option>`).join("")}</select></div>
        <div style="display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;">
          <button class="btn btn--ghost btn--sm" id="av-prev" type="button">Previous week</button>
          <span class="small" style="font-weight:500;">${esc(dates[0])} to ${esc(dates[6])}</span>
          <button class="btn btn--ghost btn--sm" id="av-next" type="button">Next week</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:.5rem;">
          <div class="field"><label for="av-start">Opens</label><select id="av-start">${hourOpts(cur.start, 6, 20)}</select></div>
          <div class="field"><label for="av-end">Closes</label><select id="av-end">${hourOpts(cur.end, 9, 22)}</select></div>
        </div>
        <fieldset style="border:none;padding:0;margin:0;"><legend class="small muted" style="font-weight:600;margin-bottom:.3rem;">Open on</legend>
          <div style="display:flex;flex-wrap:wrap;gap:.4rem;">${dayNames.map((n, i) => `<label class="small"><input type="checkbox" name="av-day" value="${i}" ${cur.days.includes(i) ? "checked" : ""}/> ${n}</label>`).join(" ")}</div>
        </fieldset>
        <div><button class="btn btn--navy btn--sm" id="av-save" type="button">Save opening hours</button></div>
        <p class="small muted" style="margin:0;">Tap a free hour to block it, and a blocked hour to open it again. Booked hours cannot be changed here.</p>
      </div>
      <div class="table-wrap"><table class="av-table">
        <thead><tr><th>Time</th>${dates.map((d) => `<th>${dayNames[new Date(d + "T00:00:00").getDay()]}<br/><span class="muted small">${esc(d.slice(5))}</span></th>`).join("")}</tr></thead>
        <tbody>${hours.map((h) => `<tr><th class="muted small" style="font-weight:500;">${pad2(h)}:00</th>${dates.map((d) => {
          const b = bookingAt(listing.id, d, h);
          let cls = "av-free", label = "Free", title = "Block this hour";
          if (b) { cls = "av-booked"; label = b.customer.name.split(" ")[0]; title = "Booked by " + b.customer.name; }
          else if (!isOpen(listing.id, d, h)) { cls = "av-closed"; label = "Closed"; title = "Outside opening hours"; }
          else if (isBlocked(listing.id, d, h)) { cls = "av-blocked"; label = "Blocked"; title = "Open this hour"; }
          return `<td><button type="button" class="av-cell ${cls}" data-d="${d}" data-h="${h}" aria-label="${pad2(h)}:00 on ${d}: ${esc(label)}" title="${esc(title)}">${esc(label)}</button></td>`;
        }).join("")}</tr>`).join("")}</tbody>
      </table></div>`;

    box.querySelector("#av-listing").addEventListener("change", (e) => { avListing = e.target.value; renderAvailability(); });
    box.querySelector("#av-prev").addEventListener("click", () => { avWeek = addDays(avWeek, -7); renderAvailability(); });
    box.querySelector("#av-next").addEventListener("click", () => { avWeek = addDays(avWeek, 7); renderAvailability(); });
    box.querySelector("#av-save").addEventListener("click", () => {
      const start = Number(box.querySelector("#av-start").value), end = Number(box.querySelector("#av-end").value);
      const days = [...box.querySelectorAll("input[name=av-day]:checked")].map((i) => Number(i.value));
      if (end <= start) return toast("Closing time must be after opening time.");
      if (!days.length) return toast("Choose at least one open day.");
      state.availability = state.availability || {};
      const prev = state.availability[listing.id];
      state.availability[listing.id] = { start, end, days, blocked: prev ? prev.blocked : [] };
      save(); toast("Opening hours saved"); renderAvailability();
    });
    box.querySelectorAll(".av-cell").forEach((btn) => btn.addEventListener("click", () => {
      const d = btn.dataset.d, h = Number(btn.dataset.h);
      const b = bookingAt(listing.id, d, h);
      if (b) return toast(`Booked by ${b.customer.name} (${b.ref})`);
      if (!isOpen(listing.id, d, h)) return toast("Outside opening hours. Change the hours above.");
      state.availability = state.availability || {};
      const a = state.availability[listing.id] || { start: 8, end: 21, days: [0, 1, 2, 3, 4, 5, 6], blocked: [] };
      a.blocked = a.blocked || [];
      const key = d + "|" + h, i = a.blocked.indexOf(key);
      if (i >= 0) a.blocked.splice(i, 1); else a.blocked.push(key);
      state.availability[listing.id] = a;
      save(); renderAvailability();
    }));
  }

  function viewOwnerDashboard() {
    setTitle("Owner dashboard");
    if (!state.owner) return viewOwnerAuth();
    const o = state.owner;
    const mine = state.listings.filter((l) => l.ownerId === o.id);
    const bookings = state.bookings.filter((b) => mine.some((l) => l.id === b.spaceId));
    const gross = bookings.filter((b) => b.paymentStatus === "confirmed").reduce((a, b) => a + b.gross, 0);
    const comm = bookings.filter((b) => b.paymentStatus === "confirmed").reduce((a, b) => a + b.commission, 0);
    app.innerHTML = `
      <section class="container dash">
        <aside class="side"><button aria-current="true">Overview</button>
          <button id="signOutOwner">Sign out</button></aside>
        <div>
          <h1 style="font-size:1.8rem">${esc(o.business)}</h1>
          <p class="muted">Verification: ${statusBadge(o.verification)}</p>
          ${o.verification !== "verified" ? `<div class="notice">Your listings can be published only after SpaceScout verifies your account. Verification is reviewed by an administrator.</div>` : ""}
          <div class="stats" style="margin:1rem 0">
            <div class="stat"><div class="stat__label">Listings</div><div class="stat__value">${mine.length}</div></div>
            <div class="stat"><div class="stat__label">Bookings</div><div class="stat__value">${bookings.length}</div></div>
            <div class="stat"><div class="stat__label">Gross (confirmed)</div><div class="stat__value">${fmt(gross)}</div></div>
            <div class="stat"><div class="stat__label">Owner earnings</div><div class="stat__value">${fmt(gross - comm)}</div></div>
          </div>
          <div class="actions" style="margin-bottom:1rem"><button class="btn btn--primary" id="newListing">Add a space</button></div>
          ${mine.length ? `<div class="table-wrap"><table><thead><tr><th>Space</th><th>Status</th><th>Hourly</th><th>Booking</th></tr></thead><tbody>
            ${mine.map((l) => `<tr><td>${esc(l.name)}</td><td>${statusBadge(l.status)}</td><td>${fmt(l.pricing.hourly)}</td><td>${l.approval === "instant" ? "Instant" : "Approval"}</td></tr>`).join("")}
          </tbody></table></div>` : `<div class="empty"><h3>No listings yet</h3><p>Add your first space. It will be reviewed before it goes live.</p></div>`}
          <div id="availability"></div>
          <h2 style="margin-top:2rem;font-size:1.3rem">Bookings</h2>
          ${bookings.length ? `<div class="table-wrap"><table><thead><tr><th>Ref</th><th>Space</th><th>Date</th><th>Status</th><th>Payment</th><th>Your earnings</th></tr></thead><tbody>
            ${bookings.map((b) => `<tr><td>${esc(b.ref)}</td><td>${esc(b.spaceName)}</td><td>${esc(b.date)}</td><td>${statusBadge(b.status)}</td>
            <td>${b.paymentStatus === "confirmed" ? "Confirmed" : "Not confirmed"}</td><td>${fmt(b.ownerProceeds)}</td></tr>`).join("")}
          </tbody></table></div>` : `<p class="muted">No booking requests yet.</p>`}
        </div>
      </section>`;
    document.getElementById("signOutOwner").addEventListener("click", () => { delete state.owner; save(); route(); });
    document.getElementById("newListing").addEventListener("click", () => (location.hash = "#/owner/new"));
    renderAvailability();
  }

  function viewOwnerAuth() {
    app.innerHTML = `
      <section class="auth-wrap"><div class="auth-card">
        <div class="tabs" role="tablist">
          <button role="tab" aria-selected="true" data-m="in">Sign in</button>
          <button role="tab" aria-selected="false" data-m="up">Register</button>
        </div>
        <form id="ownerForm" class="form" novalidate>
          <div class="field" data-up hidden><label for="o-name">Full name</label><input id="o-name" required /></div>
          <div class="field" data-up hidden><label for="o-biz">Business or venue name</label><input id="o-biz" required /></div>
          <div class="field" data-up hidden><label for="o-loc">Location</label>
            <select id="o-loc">${C.locations.map((l) => `<option>${l}</option>`).join("")}</select></div>
          <div class="field" data-up hidden><label for="o-phone">Phone</label><input id="o-phone" type="tel" /></div>
          <div class="field"><label for="o-email">Email</label><input id="o-email" type="email" required autocomplete="email" /></div>
          <div class="field"><label for="o-pass">Password (8+ characters)</label><input id="o-pass" type="password" required autocomplete="current-password" /></div>
          <p class="form-error" id="ownerErr" role="alert"></p>
          <button class="btn btn--navy btn--block" type="submit" id="ownerSubmit">Sign in</button>
          <p class="small muted">Demo accounts are stored only in this browser. Production authentication uses Supabase Auth (see README).</p>
        </form>
      </div></section>`;
    let mode = "in";
    app.querySelectorAll("[role=tab]").forEach((t) => t.addEventListener("click", () => {
      mode = t.dataset.m;
      app.querySelectorAll("[role=tab]").forEach((x) => x.setAttribute("aria-selected", String(x === t)));
      app.querySelectorAll("[data-up]").forEach((el) => (el.hidden = mode !== "up"));
      document.getElementById("ownerSubmit").textContent = mode === "in" ? "Sign in" : "Create owner account";
    }));
    document.getElementById("ownerForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const email = document.getElementById("o-email").value.trim().toLowerCase();
      const pass = document.getElementById("o-pass").value;
      const err = document.getElementById("ownerErr");
      if (pass.length < 8) { err.textContent = "Password must be at least 8 characters."; return; }
      if (mode === "up") {
        const o = {
          id: uid("OWN"), name: document.getElementById("o-name").value.trim(),
          business: document.getElementById("o-biz").value.trim(),
          location: document.getElementById("o-loc").value,
          phone: document.getElementById("o-phone").value.trim(),
          email, pass, verification: "pending_verification"
        };
        if (!o.name || !o.business) { err.textContent = "Please complete all fields."; return; }
        state.owners.push(o); state.owner = o; save(); toast("Account created. Verification is pending."); route();
      } else {
        const o = state.owners.find((x) => x.email === email && x.pass === pass);
        if (!o) { err.textContent = "No owner account matches those details."; return; }
        state.owner = o; save(); route();
      }
    });
  }

  function viewNewListing() {
    setTitle("New listing");
    if (!state.owner) return (location.hash = "#/owner-dashboard");
    app.innerHTML = `
      <section class="container section" style="max-width:760px">
        <h1>Add a space</h1>
        <p class="muted">Submitted listings are reviewed by SpaceScout before they go live.</p>
        <form id="listingForm" class="panel form" style="max-width:none">
          <div class="field"><label for="l-name">Title</label><input id="l-name" required /></div>
          <div class="field"><label for="l-cat">Category</label><select id="l-cat">${window.SS_CATEGORIES.map((c) => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}</select></div>
          <div class="field"><label for="l-desc">Description</label><textarea id="l-desc" required></textarea></div>
          <div class="field"><label for="l-loc">Neighbourhood</label><select id="l-loc">${C.locations.map((l) => `<option>${l}</option>`).join("")}</select></div>
          <div class="field"><label for="l-cap">Capacity (guests)</label><input id="l-cap" type="number" min="1" required /></div>
          <div class="field"><label for="l-h">Hourly price (UGX)</label><input id="l-h" type="number" min="0" step="1000" /></div>
          <div class="field"><label for="l-hd">Half-day price (UGX), optional</label><input id="l-hd" type="number" min="0" step="1000" /></div>
          <div class="field"><label for="l-fd">Full-day price (UGX), optional</label><input id="l-fd" type="number" min="0" step="1000" /></div>
          <div class="field"><label for="l-book">Booking method</label><select id="l-book"><option value="approval">Owner approval required</option><option value="instant">Instant booking</option></select></div>
          <div class="field"><label for="l-rules">Space rules</label><textarea id="l-rules"></textarea></div>
          <div class="field"><label for="l-cancel">Cancellation policy</label><input id="l-cancel" placeholder="e.g. Free cancellation up to 48 hours before start" /></div>
          <p class="form-error" id="listErr" role="alert"></p>
          <button class="btn btn--primary" type="submit">Submit for review</button>
        </form>
      </section>`;
    document.getElementById("listingForm").addEventListener("submit", (e) => {
      e.preventDefault();
      const v = (id) => document.getElementById(id).value.trim();
      const err = document.getElementById("listErr");
      const hourly = Number(v("l-h") || 0);
      if (!v("l-name") || !v("l-desc") || !Number(v("l-cap"))) { err.textContent = "Please complete the required fields."; return; }
      if (!hourly && !Number(v("l-hd")) && !Number(v("l-fd"))) { err.textContent = "Set at least one price."; return; }
      if (state.owner.verification !== "verified") { /* allowed as a draft; cannot publish */ }
      const listing = {
        id: uid("LST"), ownerId: state.owner.id, name: v("l-name"), category: v("l-cat"), description: v("l-desc"),
        location: v("l-loc"), capacity: Number(v("l-cap")), approval: v("l-book"), rules: v("l-rules"), cancellation: v("l-cancel") || "Free cancellation up to 48 hours before start.",
        amenities: [], verified: false, featured: false, addedAt: today(), rating: null, reviews: 0,
        images: ["#6B5E78", "#A78BCA"],
        pricing: { hourly, halfDay: Number(v("l-hd") || 0), fullDay: Number(v("l-fd") || 0) },
        status: "pending_review"
      };
      state.listings.push(listing); save();
      toast("Listing submitted for review"); location.hash = "#/owner-dashboard";
    });
  }

  function viewAdmin() {
    setTitle("Admin");
    if (!state.adminAuth) {
      app.innerHTML = `
        <section class="auth-wrap"><div class="auth-card">
          <h2>Admin sign in</h2>
          <form id="adminForm" class="form">
            <div class="field"><label for="a-pass">Admin password</label><input id="a-pass" type="password" required /></div>
            <p class="form-error" id="adminErr" role="alert"></p>
            <button class="btn btn--navy btn--block" type="submit">Sign in</button>
            <p class="small muted">Demo only. Set a real admin account in Supabase Auth before launch.</p>
          </form>
        </div></section>`;
      document.getElementById("adminForm").addEventListener("submit", (e) => {
        e.preventDefault();
        if (document.getElementById("a-pass").value !== "demo-admin") { document.getElementById("adminErr").textContent = "Incorrect password (demo password: demo-admin)."; return; }
        state.adminAuth = true; save(); route();
      });
      return;
    }
    const all = state.bookings;
    const gross = all.filter((b) => b.paymentStatus === "confirmed").reduce((a, b) => a + b.gross, 0);
    const comm = all.filter((b) => b.paymentStatus === "confirmed").reduce((a, b) => a + b.commission, 0);
    app.innerHTML = `
      <section class="container dash">
        <aside class="side"><button aria-current="true">Overview</button><button id="signOutAdmin">Sign out</button></aside>
        <div>
          <h1 style="font-size:1.8rem">Admin dashboard</h1>
          <div class="stats" style="margin:1rem 0">
            <div class="stat"><div class="stat__label">Owners</div><div class="stat__value">${state.owners.length}</div></div>
            <div class="stat"><div class="stat__label">Pending listings</div><div class="stat__value">${state.listings.filter((l) => l.status === "pending_review").length}</div></div>
            <div class="stat"><div class="stat__label">Bookings</div><div class="stat__value">${all.length}</div></div>
            <div class="stat"><div class="stat__label">Commission (confirmed)</div><div class="stat__value">${fmt(comm)}</div></div>
          </div>
          <div class="panel">
            <h3>Commission</h3>
            <div class="field" style="max-width:260px"><label for="comm">Default commission (%)</label>
              <input id="comm" type="number" min="0" max="50" step="0.5" value="${state.commissionPercent}" /></div>
            <button class="btn btn--navy btn--sm" id="saveComm" style="margin-top:.6rem">Save commission</button>
          </div>
          <h2 style="font-size:1.3rem;margin-top:1.5rem">Listings</h2>
          ${state.listings.length ? `<div class="table-wrap"><table><thead><tr><th>Space</th><th>Status</th><th>Actions</th></tr></thead><tbody>
            ${state.listings.map((l) => `<tr><td>${esc(l.name)}</td><td>${statusBadge(l.status)}</td><td class="actions">
              ${l.status !== "approved" ? `<button class="btn btn--primary btn--sm" data-approve="${l.id}">Approve</button>` : ""}
              ${l.status !== "rejected" ? `<button class="btn btn--ghost btn--sm" data-reject="${l.id}">Reject</button>` : ""}</td></tr>`).join("")}
          </tbody></table></div>` : `<p class="muted">No owner listings submitted yet. Demonstration listings are always visible.</p>`}
          <h2 style="font-size:1.3rem;margin-top:1.5rem">Bookings and payments</h2>
          ${all.length ? `<div class="table-wrap"><table><thead><tr><th>Ref</th><th>Space</th><th>Customer</th><th>Gross</th><th>Commission</th><th>Status</th><th>Payment</th></tr></thead><tbody>
            ${all.slice().reverse().map((b) => `<tr><td>${esc(b.ref)}</td><td>${esc(b.spaceName)}</td><td>${esc(b.customer.name)}</td>
              <td>${fmt(b.gross)}</td><td>${fmt(b.commission)}</td><td>${statusBadge(b.status)}</td>
              <td class="actions">${b.paymentStatus === "confirmed" ? "Confirmed" :
                `<button class="btn btn--primary btn--sm" data-pay="${b.ref}">Confirm payment</button>
                 <button class="btn btn--ghost btn--sm" data-approve-b="${b.ref}" ${b.status === "pending" ? "" : "hidden"}>Approve</button>`}</td></tr>`).join("")}
          </tbody></table></div>` : `<p class="muted">No bookings yet.</p>`}
        </div>
      </section>`;
    document.getElementById("signOutAdmin").addEventListener("click", () => { state.adminAuth = false; save(); route(); });
    document.getElementById("saveComm").addEventListener("click", () => {
      const v = Number(document.getElementById("comm").value);
      if (!(v >= 0 && v <= 50)) return toast("Enter a commission between 0 and 50.");
      state.commissionPercent = v; save(); toast("Commission updated. New bookings use the new rate."); route();
    });
    app.querySelectorAll("[data-approve]").forEach((b) => b.addEventListener("click", () => { const l = state.listings.find((x) => x.id === b.dataset.approve); l.status = "approved"; l.verified = true; save(); toast("Listing approved"); route(); }));
    app.querySelectorAll("[data-reject]").forEach((b) => b.addEventListener("click", () => { const l = state.listings.find((x) => x.id === b.dataset.reject); l.status = "rejected"; save(); toast("Listing rejected"); route(); }));
    app.querySelectorAll("[data-approve-b]").forEach((b) => b.addEventListener("click", () => { const x = state.bookings.find((y) => y.ref === b.dataset.approveB); x.status = "awaiting_payment"; x.holdUntil = Date.now() + C.holdMinutes * 60000; save(); toast("Booking approved. Awaiting payment."); route(); }));
    app.querySelectorAll("[data-pay]").forEach((b) => b.addEventListener("click", () => {
      const x = state.bookings.find((y) => y.ref === b.dataset.pay);
      if (!confirm(`Confirm payment received for ${x.ref}? Only do this after the money has actually arrived.`)) return;
      x.paymentStatus = "confirmed"; x.status = "confirmed"; x.payment = { method: "manual", confirmedAt: new Date().toISOString(), currency: C.currency, amount: x.gross };
      save(); toast("Payment confirmed manually"); route();
    }));
  }

  function viewStatic(title, html) { setTitle(title); app.innerHTML = `<section class="container section"><h1>${title}</h1>${html}</section>`; }
  function viewNotFound() { setTitle("Not found"); app.innerHTML = `<section class="container section"><div class="empty"><h3>Page not found</h3><a class="btn btn--primary" href="#/">Go home</a></div></section>`; }

  // ---------- Router ----------
  // ---------- Live catalogue and accounts ----------
  function mapSpace(r) {
    return {
      id: r.id, remote: true, name: r.name, category: r.category_id, location: r.location,
      capacity: r.capacity, approval: r.approval,
      verified: !!(r.owners && r.owners.verification === "verified"),
      featured: !!r.featured, description: r.description || "", amenities: r.amenities || [],
      pricing: { hourly: Number(r.hourly_price), halfDay: Number(r.half_day_price), fullDay: Number(r.full_day_price) },
      images: ["#30213D", "#A78BCA"], rules: r.rules || "", cancellation: r.cancellation_policy || "",
      reviews: 0, rating: null, addedAt: (r.created_at || "").slice(0, 10)
    };
  }
  function normRemote(r) {
    const p = SSApi.parsePgRange(r.during);
    const k = kla(p.start);
    return {
      id: r.id, ref: r.reference, remote: true,
      spaceName: r.spaces ? r.spaces.name : "Space",
      date: k.toISOString().slice(0, 10), startHour: k.getUTCHours(),
      hours: Math.round((p.end - p.start) / 3600000), guests: r.guests,
      gross: Number(r.gross_amount), status: r.status,
      paymentStatus: r.payment_status, holdUntil: r.hold_until ? Date.parse(r.hold_until) : null
    };
  }
  async function loadCatalogue() {
    try {
      remoteSpaces = (await SSApi.approvedSpaces()).map(mapSpace);
    } catch (e) {
      remoteSpaces = null;
      toast("Live listings are unavailable. Showing demonstration spaces.");
    }
  }
  function updateAuthLink() {
    const a = document.getElementById("authLink");
    if (!a) return;
    a.textContent = SSApi.isSignedIn() ? "My account" : "Sign in";
    a.setAttribute("href", "#/account");
  }

  async function viewAccount(params) {
    const next = params.get("next") || "#/dashboard";
    setTitle("Account");
    if (SSApi.isSignedIn()) {
      let profile = null;
      try { profile = await SSApi.myProfile(); } catch (e) {}
      const u = SSApi.currentUser() || {};
      const isOwner = profile && profile.role === "owner";
      app.innerHTML = `
        <section class="container section" style="max-width:620px">
          <h1>Your account</h1>
          <div class="panel">
            <p class="muted" style="margin:0">Signed in as</p>
            <h3 style="margin:.25rem 0 0">${esc(u.email || "")}</h3>
            <p class="muted small" style="margin:.4rem 0 0">Account type: ${isOwner ? "Space owner" : "Customer"}</p>
          </div>
          <div class="actions">
            <a class="btn btn--primary" href="#/dashboard">My bookings</a>
            <button class="btn btn--ghost" id="signOutBtn" type="button">Sign out</button>
          </div>
        </section>`;
      document.getElementById("signOutBtn").addEventListener("click", async () => {
        await SSApi.signOut(); updateAuthLink(); toast("Signed out"); location.hash = "#/";
      });
      return;
    }
    let mode = "in";
    const draw = () => {
      const up = mode === "up";
      app.innerHTML = `
        <section class="container section" style="max-width:520px">
          <h1>${up ? "Create your account" : "Sign in"}</h1>
          <p class="muted">An account is needed to book a space and to see your bookings.</p>
          <div class="seg" role="group" aria-label="Choose">
            <button type="button" data-mode="in" aria-pressed="${!up}">Sign in</button>
            <button type="button" data-mode="up" aria-pressed="${up}">Create account</button>
          </div>
          <form id="authForm" class="form" novalidate style="margin-top:1rem">
            ${up ? `
            <div class="field"><label for="a-role">I want to</label>
              <select id="a-role"><option value="customer">Book spaces</option><option value="owner">List my space</option></select></div>
            <div class="field"><label for="a-name">Full name</label><input id="a-name" autocomplete="name" maxlength="80" required /></div>
            <div class="field"><label for="a-phone">Phone</label><input id="a-phone" type="tel" autocomplete="tel" maxlength="20" required /></div>
            <div class="field" id="biz-field" hidden><label for="a-biz">Business name</label><input id="a-biz" autocomplete="organization" maxlength="80" /></div>` : ""}
            <div class="field"><label for="a-email">Email</label><input id="a-email" type="email" autocomplete="email" maxlength="120" required /></div>
            <div class="field"><label for="a-pass">Password${up ? " (at least 8 characters)" : ""}</label>
              <input id="a-pass" type="password" autocomplete="${up ? "new-password" : "current-password"}" required /></div>
            <button class="btn btn--primary btn--block" type="submit" id="authBtn">${up ? "Create account" : "Sign in"}</button>
          </form>
          <p id="authMsg" class="notice" hidden></p>
        </section>`;
      app.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.mode; draw(); }));
      const role = document.getElementById("a-role");
      if (role) role.addEventListener("change", () => { document.getElementById("biz-field").hidden = role.value !== "owner"; });
      document.getElementById("authForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const emailBox = document.getElementById("a-email");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailBox.value.trim())) {
          const msg0 = document.getElementById("authMsg");
          msg0.textContent = "Enter a valid email address, such as name@example.com.";
          msg0.hidden = false;
          return;
        }
        const msg = document.getElementById("authMsg");
        const show = (t) => { msg.textContent = t; msg.hidden = false; };
        msg.hidden = true;
        const btn = document.getElementById("authBtn");
        btn.disabled = true;
        const email = document.getElementById("a-email").value.trim();
        const pass = document.getElementById("a-pass").value;
        try {
          if (mode === "in") {
            await SSApi.signIn(email, pass);
            updateAuthLink(); toast("Signed in"); location.hash = next;
          } else {
            const roleVal = document.getElementById("a-role").value;
            const name = document.getElementById("a-name").value.trim();
            const phone = document.getElementById("a-phone").value.trim();
            const biz = document.getElementById("a-biz").value.trim();
            if (pass.length < 8) throw new Error("Use a password of at least 8 characters.");
            if (!name) throw new Error("Please enter your full name.");
            if (roleVal === "owner" && !biz) throw new Error("Please enter your business name.");
            await SSApi.signUp({ email, password: pass, role: roleVal, fullName: name, phone, businessName: biz });
            if (SSApi.isSignedIn()) { updateAuthLink(); toast("Account created"); location.hash = next; }
            else show("Account created. Check your email to confirm it, then sign in.");
          }
        } catch (err) {
          show(err.message);
        }
        btn.disabled = false;
      });
    };
    draw();
  }

  // ---------- Terms and privacy (draft: items in [brackets] must be completed before launch) ----------
  function viewPolicies() {
    setTitle("Terms and privacy");
    const h = (id, t) => `<h2 id="${id}">${t}</h2>`;
    const p = (t) => `<p>${t}</p>`;
    const li = (items) => `<ul>${items.map((x) => `<li>${x}</li>`).join("")}</ul>`;
    app.innerHTML = `
      <section class="container section legal">
        <h1>Terms and privacy</h1>
        <p class="muted">Last updated: [date]. These terms apply to everyone who uses SpaceScout.</p>
        <nav class="legal__toc" aria-label="On this page">
          <a href="#terms">Terms of use</a><a href="#cancel">Bookings, fees and cancellations</a><a href="#privacy">Privacy notice</a>
        </nav>

        ${h("terms", "Terms of use")}
        ${p("SpaceScout is an online marketplace run by [company legal name], Kampala, Uganda. We connect people who want to book spaces with the people who own them. We do not own the spaces listed on SpaceScout.")}
        ${li([
          "<strong>Accounts.</strong> Give accurate details and keep your password private. You are responsible for activity on your account.",
          "<strong>Owners.</strong> Listings must describe the space accurately and you must be allowed to rent it. SpaceScout reviews listings and may verify owners before a listing goes live. We may pause or remove a listing that breaks these terms.",
          "<strong>Customers.</strong> Follow the owner's rules for the space. You are responsible for the space and any damage during your booking.",
          "<strong>Acceptable use.</strong> Do not post false listings, make fake bookings, write fake reviews, harass anyone, or use SpaceScout for anything illegal."
        ])}
        ${p("<strong>Changes.</strong> We may update these terms. We will post the new version on this page and change the date above.")}
        ${p("<strong>Liability.</strong> SpaceScout is provided as it is. As far as the law allows, we are not responsible for losses that come from a space's condition, or from the conduct of an owner or customer. Nothing in these terms limits a right that the law does not allow us to limit.")}
        ${p("<strong>Governing law.</strong> These terms are governed by the laws of the Republic of Uganda. [Dispute process to be confirmed.]")}

        ${h("cancel", "Bookings, fees and cancellations")}
        ${li([
          "<strong>Booking status.</strong> Instant listings reserve the slot for 30 minutes while payment is confirmed. For listings that need owner approval, the owner has 48 hours to respond. A booking is confirmed only after SpaceScout confirms payment.",
          "<strong>Prices and fees.</strong> Prices are in Ugandan shillings (UGX). Each booking includes SpaceScout's service fee of 10% of the booking value. The owner receives the rest.",
          "<strong>Payment.</strong> [Payment methods and instructions to be confirmed.] We do not store card details on SpaceScout.",
          "<strong>Cancellations.</strong> Each listing states its own cancellation policy, shown before you book. [Refund process and timing to be confirmed.]"
        ])}

        ${h("privacy", "Privacy notice")}
        ${p("This notice explains what personal data SpaceScout collects, why, and what you can do about it. It follows Uganda's Data Protection and Privacy Act, 2019. Contact us at [privacy email] with any questions.")}
        ${li([
          "<strong>What we collect.</strong> Your name, email, phone number and account type. For owners, your business name. For bookings, the space, date, time, number of guests, booking reference and payment status.",
          "<strong>Why we use it.</strong> To create and run your account, handle bookings and payment confirmation, let owners and customers contact each other about a booking, send booking updates, prevent fraud, and meet legal duties.",
          "<strong>Who sees it.</strong> Owners see the name and phone number of a customer only for bookings on their own spaces. SpaceScout staff can see booking details to run the platform. We do not sell your data.",
          "<strong>Who we share it with.</strong> Service providers that host our database and website, under confidentiality terms. We may also share data when the law requires it.",
          "<strong>Where it is stored.</strong> Our database is hosted by Supabase in the Asia-Pacific region [confirm region]. Our website is hosted by Vercel.",
          "<strong>How long we keep it.</strong> [Retention period to be confirmed.] After that, we delete or anonymise it.",
          "<strong>Your rights.</strong> You can ask for a copy of your data, ask us to correct or delete it, and object to or limit how we use it. Write to [privacy email].",
          "<strong>Security.</strong> Access to personal data is restricted. Passwords are handled by our sign-in provider and are not stored in readable form. No online system is completely secure, so please keep your password private.",
          "<strong>Your browser.</strong> We store your sign-in session and your saved spaces in your browser. Clearing your browser data will sign you out and remove saved spaces."
        ])}
        <p class="muted small">Questions? Contact [company name] at [contact email] or [phone].</p>
      </section>`;
  }

  function route() {
    const hash = location.hash.replace(/^#/, "") || "/";
    const [path, qs] = hash.split("?");
    const params = new URLSearchParams(qs || "");
    window.scrollTo({ top: 0, behavior: "auto" });
    updateAuthLink();
    if (window.SSOwnerAdmin && window.SSOwnerAdmin.handle(path, params)) return;
    if (path === "/" || path === "") return viewHome();
    if (path === "/search") return viewSearch(params);
    if (path.startsWith("/space/")) return viewSpace(decodeURIComponent(path.slice(7)));
    if (path.startsWith("/booking/")) return viewBooking(decodeURIComponent(path.slice(9)));
    if (path === "/account") return viewAccount(params);
    if (path === "/dashboard") return viewDashboard();
    if (path === "/owners") return viewOwners();
    if (path === "/owner-dashboard") return viewOwnerDashboard();
    if (path === "/owner/new") return viewNewListing();
    if (path === "/admin") return viewAdmin();
    if (path === "/faq") return viewStatic("FAQ", `<div class="panel"><h3>Is payment taken online?</h3><p class="muted">Not yet. Payments are confirmed manually by SpaceScout in this version.</p></div>
      <div class="panel"><h3>Are reviews real?</h3><p class="muted">Demonstration listings show no ratings. Reviews appear only after completed bookings.</p></div>`);
    if (path === "/policies") return viewPolicies();
    return viewNotFound();
  }

  // One listener for every Save button, on any page, including cards on Explore and search.
  app.addEventListener("click", (e) => {
    const b = e.target.closest && e.target.closest("[data-fav]");
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    toggleFav(b.dataset.fav);
  });
  // Storage notice: the site stores your sign-in and saved spaces in this browser only.
  try {
    if (!localStorage.getItem("spacescout_notice_ok")) {
      const bar = document.createElement("div");
      bar.className = "notice-bar";
      bar.setAttribute("role", "region");
      bar.setAttribute("aria-label", "Storage notice");
      bar.innerHTML = `<span>SpaceScout keeps you signed in and remembers your saved spaces in this browser. See our <a href="#/policies">policies</a>.</span><button type="button">OK</button>`;
      bar.querySelector("button").addEventListener("click", () => {
        try { localStorage.setItem("spacescout_notice_ok", "1"); } catch (e) {}
        bar.remove();
      });
      document.body.appendChild(bar);
    }
  } catch (e) {}
  window.addEventListener("hashchange", route);
  app.innerHTML = `<section class="container section"><p class="muted">Loading spaces…</p></section>`;
  loadCatalogue().then(route);
})();
