/* Owner and admin screens, connected to Supabase. Used only when signed in.
   The database decides what each account may see and change (Row Level Security). */
(function () {
  const app = document.getElementById("app");
  const C = window.SS_CONFIG;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => `${C.currency} ${Number(n || 0).toLocaleString("en-US")}`;
  const pad2 = (n) => String(n).padStart(2, "0");
  const kla = (d) => new Date(d.getTime() + 3 * 3600000);
  const catName = (id) => (window.SS_CATEGORIES.find((c) => c.id === id) || {}).name || id;
  const startIso = (date, h) => `${date}T${pad2(h)}:00:00+03:00`;
  const label = (s) => String(s).replace(/_/g, " ");
  const badge = (s) => `<span class="status status--${esc(s)}">${esc(label(s))}</span>`;
  const setTitle = (t) => { document.title = t + " · SpaceScout"; };
  const toast = (m) => {
    const t = document.getElementById("toast");
    t.textContent = m; t.classList.add("show");
    clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2800);
  };
  const show = (el, msg) => { el.textContent = msg; el.hidden = false; };

  function message(title, body, linkHref, linkText) {
    app.innerHTML = `<section class="container section"><div class="empty"><h3>${esc(title)}</h3><p>${esc(body)}</p>
      ${linkHref ? `<a class="btn btn--primary" href="${esc(linkHref)}">${esc(linkText)}</a>` : ""}</div></section>`;
  }
  function needSignIn(next) {
    message("Sign in to continue", "This page is for signed-in accounts.", "#/account?next=" + encodeURIComponent(next), "Sign in");
  }
  async function roleOf() {
    const p = await SSApi.myProfile();
    return p ? p.role : null;
  }
  function tabs(names, active) {
    return `<div class="seg" role="group" aria-label="Sections">${names.map(([k, l]) =>
      `<button type="button" data-tab="${k}" aria-pressed="${k === active}">${esc(l)}</button>`).join("")}</div>`;
  }
  function bindTabs(onPick) {
    app.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => onPick(b.dataset.tab)));
  }
  function bookingWhen(r) {
    const p = SSApi.parsePgRange(r.during);
    const k = kla(p.start);
    const hours = Math.round((p.end - p.start) / 3600000);
    return { date: k.toISOString().slice(0, 10), from: pad2(k.getUTCHours()), to: pad2(k.getUTCHours() + hours), hours };
  }

  // ---------- Owner: create a listing ----------
  async function newListing() {
    if (!SSApi.isSignedIn()) return needSignIn("#/owner/new");
    setTitle("List a space");
    if ((await roleOf()) !== "owner") {
      return message("Owner account needed", "Create an owner account to list a space. Customer accounts cannot list spaces.", "#/account", "Account");
    }
    const amen = window.SS_AMENITIES.map((a, i) => `<label class="check"><input type="checkbox" name="amen" value="${esc(a)}" /> ${esc(a)}</label>`).join("");
    app.innerHTML = `
      <section class="container section" style="max-width:720px">
        <h1>List a space</h1>
        <p class="muted">New listings are reviewed by SpaceScout before they go live.</p>
        <form id="listForm" class="form" novalidate>
          <div class="field"><label for="l-name">Space name</label><input id="l-name" maxlength="80" required /></div>
          <div class="field"><label for="l-cat">Category</label><select id="l-cat">${window.SS_CATEGORIES.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("")}</select></div>
          <div class="field"><label for="l-loc">Area in Kampala</label><select id="l-loc">${C.locations.map((l) => `<option>${esc(l)}</option>`).join("")}</select></div>
          <div class="field"><label for="l-desc">Description</label><textarea id="l-desc" rows="4" maxlength="1000" required></textarea></div>
          <div class="field"><label for="l-cap">Capacity (guests)</label><input id="l-cap" type="number" min="1" required /></div>
          <div class="field"><label for="l-appr">Booking type</label><select id="l-appr"><option value="instant">Instant (customers can book without your approval)</option><option value="approval">Owner approval (you accept each request)</option></select></div>
          <div class="field"><label for="l-h">Hourly price (UGX)</label><input id="l-h" type="number" min="0" required /></div>
          <div class="field"><label for="l-hd">Half-day price (UGX)</label><input id="l-hd" type="number" min="0" /></div>
          <div class="field"><label for="l-fd">Full-day price (UGX)</label><input id="l-fd" type="number" min="0" /></div>
          <fieldset class="field"><legend>Amenities</legend><div class="checks">${amen}</div></fieldset>
          <div class="field"><label for="l-rules">Space rules</label><textarea id="l-rules" rows="3" maxlength="500"></textarea></div>
          <div class="field"><label for="l-cancel">Cancellation policy</label><textarea id="l-cancel" rows="2" maxlength="300"></textarea></div>
          <p id="listMsg" class="notice" hidden></p>
          <button class="btn btn--primary btn--block" type="submit" id="listBtn">Submit for review</button>
        </form>
      </section>`;
    document.getElementById("listForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = document.getElementById("listMsg");
      msg.hidden = true;
      const val = (id) => document.getElementById(id).value.trim();
      const num = (id) => (val(id) === "" ? null : Number(val(id)));
      const name = val("l-name"), desc = val("l-desc"), cap = num("l-cap"), hourly = num("l-h");
      if (!name || !desc) return show(msg, "Enter a name and description.");
      if (!cap || cap < 1) return show(msg, "Enter the capacity in guests.");
      if (hourly === null || hourly < 0) return show(msg, "Enter an hourly price.");
      const amenities = Array.from(document.querySelectorAll("input[name=amen]:checked")).map((i) => i.value);
      const btn = document.getElementById("listBtn");
      btn.disabled = true;
      try {
        await SSApi.submitListing({
          name, description: desc, category_id: val("l-cat"), location: val("l-loc"), capacity: cap,
          approval: val("l-appr"), hourly_price: hourly, half_day_price: num("l-hd"), full_day_price: num("l-fd"),
          currency: C.currency, amenities, image_colors: ["#30213D", "#A78BCA"],
          rules: val("l-rules") || null, cancellation_policy: val("l-cancel") || null
        });
        toast("Listing submitted for review");
        location.hash = "#/owner-dashboard";
      } catch (err) {
        show(msg, err.message);
        btn.disabled = false;
      }
    });
  }

  // ---------- Owner dashboard ----------
  async function ownerDashboard(tab) {
    if (!SSApi.isSignedIn()) return needSignIn("#/owner-dashboard");
    setTitle("Owner dashboard");
    if ((await roleOf()) !== "owner") {
      return message("Owner account needed", "This dashboard is for space owners.", "#/account", "Account");
    }
    app.innerHTML = `<section class="container section"><h1>Owner dashboard</h1>
      ${tabs([["listings", "My listings"], ["requests", "Booking requests"], ["calendar", "Calendar"]], tab)}
      <div id="ownerBody" style="margin-top:1rem"><p class="muted">Loading…</p></div>
      <p style="margin-top:1rem"><a class="btn btn--ghost" href="#/owner/new">Add a new space</a></p></section>`;
    bindTabs((t) => ownerDashboard(t));
    const body = document.getElementById("ownerBody");
    try {
      if (tab === "calendar") { await renderCalendar(body); return; }
      if (tab === "requests") {
        const rows = await SSApi.ownerBookings();
        if (!rows.length) { body.innerHTML = `<div class="empty"><h3>No booking requests yet</h3><p>Requests for your spaces appear here.</p></div>`; return; }
        const contacts = await Promise.all(rows.map((r) => SSApi.bookingContact(r.id).then((c) => c[0] || null).catch(() => null)));
        body.innerHTML = `<div class="table-wrap"><table>
          <thead><tr><th>Reference</th><th>Space</th><th>When</th><th>Guests</th><th>Customer</th><th>Status</th><th>Your earnings</th><th></th></tr></thead>
          <tbody>${rows.map((r, i) => {
            const w = bookingWhen(r);
            const c = contacts[i];
            const actions = r.status === "pending"
              ? `<button class="btn btn--primary btn--sm" data-accept="${esc(r.id)}">Accept</button>
                 <button class="btn btn--ghost btn--sm" data-decline="${esc(r.id)}">Decline</button>` : "";
            return `<tr>
              <td>${esc(r.reference)}</td><td>${esc(r.spaces ? r.spaces.name : "")}</td>
              <td>${esc(w.date)} ${w.from}:00 to ${w.to}:00</td><td>${r.guests}</td>
              <td>${c ? `${esc(c.full_name || "")}<br/><span class="muted small">${esc(c.phone || "")}</span>` : "<span class=\"muted small\">Not shared</span>"}</td>
              <td>${badge(r.status)}</td>
              <td>${fmt(Number(r.owner_proceeds))}</td>
              <td>${actions}</td></tr>`;
          }).join("")}</tbody></table></div>
          <p class="muted small" style="margin-top:.75rem">Accepting a request holds the slot until SpaceScout confirms payment. Earnings are shown after the platform fee.</p>`;
        body.querySelectorAll("[data-accept]").forEach((b) => b.addEventListener("click", async () => {
          try { await SSApi.decideBooking(b.dataset.accept, "awaiting_payment"); toast("Request accepted"); ownerDashboard("requests"); } catch (e) { toast(e.message); }
        }));
        body.querySelectorAll("[data-decline]").forEach((b) => b.addEventListener("click", async () => {
          try { await SSApi.decideBooking(b.dataset.decline, "rejected"); toast("Request declined"); ownerDashboard("requests"); } catch (e) { toast(e.message); }
        }));
      } else {
        const rows = await SSApi.ownerSpaces();
        if (!rows.length) { body.innerHTML = `<div class="empty"><h3>No listings yet</h3><p>Add your first space to start receiving bookings.</p></div>`; return; }
        body.innerHTML = `<div class="table-wrap"><table>
          <thead><tr><th>Space</th><th>Category</th><th>Hourly</th><th>Status</th></tr></thead>
          <tbody>${rows.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(catName(s.category_id))}</td><td>${fmt(s.hourly_price)}</td><td>${badge(s.status)}</td></tr>`).join("")}</tbody>
          </table></div>`;
      }
    } catch (err) {
      body.innerHTML = `<p class="notice">${esc(err.message)}</p>`;
    }
  }

  // ---------- Owner calendar: one day at a time, hours down the side ----------
  // Tap a day to open it. Tap a free hour to block it. Tap a blocked hour to open it.
  // Booked hours are locked. All times are Kampala time.
  async function renderCalendar(body, spaceId, state = {}) {
    const spaces = await SSApi.ownerSpaces();
    if (!spaces.length) { body.innerHTML = `<div class="empty"><h3>No listings yet</h3><p>Add a space first, then manage its calendar here.</p></div>`; return; }
    const space = spaces.find((s) => s.id === spaceId) || spaces[0];
    const HOUR = 3600000;
    const todayKla = kla(new Date()).toISOString().slice(0, 10);
    const addDays = (date, n) => { const d = new Date(date + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
    const day = state.day || todayKla;
    const chipStart = state.chipStart || todayKla;
    const chips = Array.from({ length: 7 }, (_, i) => addDays(chipStart, i));
    const dayName = (date) => new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
    const dayLong = (date) => new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

    const [blocks, bookings] = await Promise.all([SSApi.ownerBlocks(space.id), SSApi.spaceBookings(space.id)]);
    const blockList = blocks.map((r) => ({ id: r.id, ...SSApi.parsePgRange(r.during) }));
    const bookList = bookings
      .filter((b) => ["pending", "awaiting_payment", "confirmed"].includes(b.status))
      .map((b) => ({ id: b.id, ref: b.reference, guests: b.guests, status: b.status, ...SSApi.parsePgRange(b.during) }));

    const m = new Date(day + "T00:00:00+03:00").getTime();
    // Ranges that touch this day, as whole hours 0-24 of the day.
    const onDay = (list) => list
      .filter((r) => r.end.getTime() > m && r.start.getTime() < m + 24 * HOUR)
      .map((r) => ({
        ...r,
        from: Math.max(0, Math.round((r.start.getTime() - m) / HOUR)),
        to: Math.min(24, Math.round((r.end.getTime() - m) / HOUR))
      }));
    const bks = onDay(bookList);
    const blks = onDay(blockList);

    const rows = Array.from({ length: 24 }, (_, h) => {
      const time = `${pad2(h)}:00`;
      const bk = bks.find((b) => h >= b.from && h < b.to);
      if (bk) {
        const startsBefore = bk.start.getTime() < m;
        const text = h === bk.from
          ? `<span class="dl__bk">${esc(bk.ref)} · ${bk.guests} guests · ${esc(bk.status.replace(/_/g, " "))}${startsBefore ? " · from the day before" : ""}</span>`
          : `<span class="dl__cont">continues</span>`;
        return `<div class="dl__row dl__row--booked"><span class="dl__time">${time}</span><span class="dl__cell">${text}</span></div>`;
      }
      const bl = blks.find((b) => h >= b.from && h < b.to);
      if (bl) return `<button type="button" class="dl__row dl__row--blocked" data-unblock="${esc(bl.id)}" aria-label="${time} blocked. Tap to open"><span class="dl__time">${time}</span><span class="dl__cell">Blocked · tap to open</span></button>`;
      const from = new Date(m + h * HOUR).toISOString();
      const to = new Date(m + (h + 1) * HOUR).toISOString();
      return `<button type="button" class="dl__row dl__row--free" data-from="${from}" data-to="${to}" aria-label="${time} free. Tap to block"><span class="dl__time">${time}</span><span class="dl__cell">Free · tap to block</span></button>`;
    }).join("");

    body.innerHTML = `
      <div class="cal-top">
        <div class="field cal-space"><label for="calSpace">Space</label>
          <select id="calSpace">${spaces.map((s) => `<option value="${esc(s.id)}" ${s.id === space.id ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div>
        <div class="cal-nav">
          <button type="button" class="btn btn--ghost btn--sm" data-nav="earlier">Earlier</button>
          <button type="button" class="btn btn--ghost btn--sm" data-nav="today">Today</button>
          <button type="button" class="btn btn--ghost btn--sm" data-nav="later">Later</button>
        </div>
      </div>
      <div class="dl__chips" role="group" aria-label="Choose a day">
        ${chips.map((d) => `<button type="button" class="dl__chip${d === day ? " on" : ""}${d === todayKla ? " today" : ""}" data-day="${d}" aria-pressed="${d === day}">${esc(dayName(d))}</button>`).join("")}
      </div>
      <h2 class="dl__title">${esc(dayLong(day))}${day === todayKla ? ' <span class="tl__tag">Today</span>' : ""}</h2>
      <div class="cal-legend">
        <span><i class="sw sw--free"></i>Free: tap to block</span>
        <span><i class="sw sw--blocked"></i>Blocked: tap to open</span>
        <span><i class="sw sw--booked"></i>Booked</span>
        <span class="muted">Kampala time, 24 hours</span>
      </div>
      <div class="dl">${rows}</div>`;

    const again = (patch) => renderCalendar(body, space.id, { day, chipStart, ...patch });
    document.getElementById("calSpace").addEventListener("change", (e) => renderCalendar(body, e.target.value, { day, chipStart }));
    body.querySelectorAll("[data-day]").forEach((b) => b.addEventListener("click", () => again({ day: b.dataset.day })));
    body.querySelectorAll("[data-nav]").forEach((b) => b.addEventListener("click", () => {
      if (b.dataset.nav === "today") return renderCalendar(body, space.id, { day: todayKla, chipStart: todayKla });
      const shift = b.dataset.nav === "later" ? 7 : -7;
      again({ chipStart: addDays(chipStart, shift) });
    }));
    body.querySelectorAll("[data-from]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      try { await SSApi.addBlock(space.id, b.dataset.from, b.dataset.to); toast("Hour blocked"); again({}); }
      catch (e) { toast(e.message); b.disabled = false; }
    }));
    body.querySelectorAll("[data-unblock]").forEach((b) => b.addEventListener("click", async () => {
      b.disabled = true;
      try { await SSApi.removeBlock(b.dataset.unblock); toast("Hour opened"); again({}); }
      catch (e) { toast(e.message); b.disabled = false; }
    }));
  }

  // ---------- Admin ----------
  async function admin(tab) {
    if (!SSApi.isSignedIn()) return needSignIn("#/admin");
    setTitle("Admin");
    if ((await roleOf()) !== "admin") {
      return message("Admin access only", "This account does not have admin access.", "#/", "Back to SpaceScout");
    }
    app.innerHTML = `<section class="container section"><h1>Admin</h1>
      ${tabs([["listings", "Listings"], ["owners", "Owners"], ["bookings", "Bookings"], ["settings", "Settings"]], tab)}
      <div id="adminBody" style="margin-top:1rem"><p class="muted">Loading…</p></div></section>`;
    bindTabs((t) => admin(t));
    const body = document.getElementById("adminBody");
    try {
      if (tab === "owners") {
        const rows = await SSApi.adminOwners();
        body.innerHTML = rows.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Business</th><th>Verification</th><th></th></tr></thead>
          <tbody>${rows.map((o) => `<tr><td>${esc(o.business_name)}</td><td>${badge(o.verification)}</td>
            <td><button class="btn btn--primary btn--sm" data-verify="${esc(o.id)}" data-v="verified">Verify</button>
            <button class="btn btn--ghost btn--sm" data-verify="${esc(o.id)}" data-v="rejected">Reject</button></td></tr>`).join("")}</tbody></table></div>`
          : `<div class="empty"><h3>No owners yet</h3></div>`;
        body.querySelectorAll("[data-verify]").forEach((b) => b.addEventListener("click", async () => {
          try { await SSApi.setVerification(b.dataset.verify, b.dataset.v); toast("Owner updated"); admin("owners"); } catch (e) { toast(e.message); }
        }));
      } else if (tab === "bookings") {
        const rows = await SSApi.adminBookings();
        body.innerHTML = rows.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Reference</th><th>Space</th><th>When</th><th>Amount</th><th>Status</th><th>Payment</th><th></th></tr></thead>
          <tbody>${rows.map((r) => {
            const w = bookingWhen(r);
            const can = r.status === "awaiting_payment" || r.status === "pending";
            return `<tr><td>${esc(r.reference)}</td><td>${esc(r.spaces ? r.spaces.name : "")}</td>
              <td>${esc(w.date)} ${w.from}:00</td><td>${fmt(r.gross_amount)}</td><td>${badge(r.status)}</td>
              <td>${esc(r.payment_status)}</td>
              <td>${can ? `<input class="ref-input" id="ref-${esc(r.id)}" placeholder="Payment reference" aria-label="Payment reference" />
                <button class="btn btn--primary btn--sm" data-pay="${esc(r.id)}">Confirm payment</button>` : ""}</td></tr>`;
          }).join("")}</tbody></table></div>`
          : `<div class="empty"><h3>No bookings yet</h3></div>`;
        body.querySelectorAll("[data-pay]").forEach((b) => b.addEventListener("click", async () => {
          const ref = document.getElementById("ref-" + b.dataset.pay).value.trim();
          if (!ref) return toast("Enter the payment reference first.");
          try { await SSApi.confirmPayment(b.dataset.pay, ref); toast("Payment confirmed"); admin("bookings"); } catch (e) { toast(e.message); }
        }));
      } else if (tab === "settings") {
        const pct = await SSApi.commissionPercent();
        body.innerHTML = `<div class="panel"><h3>Commission</h3>
          <p class="muted">Applies to new bookings only. Existing bookings keep the rate they were made at.</p>
          <div class="field"><label for="pct">Commission (%)</label><input id="pct" type="number" min="0" max="50" value="${esc(pct)}" /></div>
          <button class="btn btn--primary" id="savePct" type="button">Save</button></div>`;
        document.getElementById("savePct").addEventListener("click", async () => {
          const v = Number(document.getElementById("pct").value);
          if (!(v >= 0 && v <= 50)) return toast("Enter a value between 0 and 50.");
          try { await SSApi.setCommissionPercent(v); toast("Commission updated"); } catch (e) { toast(e.message); }
        });
      } else {
        const rows = await SSApi.adminSpaces();
        body.innerHTML = rows.length ? `<div class="table-wrap"><table>
          <thead><tr><th>Space</th><th>Owner</th><th>Category</th><th>Status</th><th></th></tr></thead>
          <tbody>${rows.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.owners ? s.owners.business_name : "")}</td>
            <td>${esc(catName(s.category_id))}</td><td>${badge(s.status)}</td>
            <td>${s.status === "pending_review" ? `<button class="btn btn--primary btn--sm" data-ap="${esc(s.id)}" data-st="approved">Approve</button>
              <button class="btn btn--ghost btn--sm" data-ap="${esc(s.id)}" data-st="rejected">Reject</button>` : ""}</td></tr>`).join("")}</tbody></table></div>`
          : `<div class="empty"><h3>No listings yet</h3></div>`;
        body.querySelectorAll("[data-ap]").forEach((b) => b.addEventListener("click", async () => {
          try { await SSApi.setSpaceStatus(b.dataset.ap, b.dataset.st); toast("Listing " + b.dataset.st); admin("listings"); } catch (e) { toast(e.message); }
        }));
      }
    } catch (err) {
      body.innerHTML = `<p class="notice">${esc(err.message)}</p>`;
    }
  }

  window.SSOwnerAdmin = {
    handle(path) {
      if (path === "/owner/new") { newListing(); return true; }
      if (path === "/owner-dashboard") { ownerDashboard("listings"); return true; }
      if (path === "/admin") { admin("listings"); return true; }
      return false;
    }
  };
})();
