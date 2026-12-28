/* SpaceScout data layer. Talks to Supabase over its REST and auth endpoints.
   The database enforces permissions (Row Level Security) and calculates prices and commission. */
window.SSApi = (function () {
  const BASE = window.SS_BACKEND.supabaseUrl;
  const KEY = window.SS_BACKEND.supabasePublishableKey;
  const SESSION_KEY = "spacescout_session";
  const storage = () => (typeof localStorage !== "undefined" ? localStorage : null);

  function loadSession() {
    try { const s = storage() && storage().getItem(SESSION_KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; }
  }
  let session = loadSession();

  function setSession(s) {
    session = s ? {
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_at: s.expires_at || Math.floor(Date.now() / 1000) + (s.expires_in || 3600),
      user: s.user
    } : null;
    try { if (storage()) { session ? storage().setItem(SESSION_KEY, JSON.stringify(session)) : storage().removeItem(SESSION_KEY); } } catch (e) {}
  }

  // Turns database and sign-in messages into plain language for people using the site.
  const FRIENDLY = [
    [/invalid login credentials/i, "Your email or password is not right."],
    [/email not confirmed/i, "Please confirm your email first. Check your inbox for the link."],
    [/already (registered|exists)/i, "An account with this email already exists. Try signing in instead."],
    [/password should be at least/i, "Use a password of at least 8 characters."],
    [/bookings_no_overlap|exclusion constraint/i, "That time was just taken. Please choose another time."],
    [/sign in to book/i, "Please sign in first."],
    [/guest count must be between/i, "The number of guests is more than this space allows."],
    [/choose a time in the future/i, "Please choose a time later than now."],
    [/space is not available/i, "This space is not available right now."],
    [/payment already confirmed/i, "This payment is already confirmed."],
    [/admins only|permission denied|row-level security|not allowed/i, "You do not have permission to do that."],
    [/jwt expired|invalid jwt|refresh_token/i, "Your session has ended. Please sign in again."]
  ];
  function friendly(message, status) {
    const hit = FRIENDLY.find(([re]) => re.test(message || ""));
    if (hit) return hit[1];
    if (status === 401 || status === 403) return "You do not have permission to do that.";
    if (status >= 500) return "The service is busy right now. Please try again in a moment.";
    return "Something went wrong. Please try again.";
  }

  async function raw(path, opts = {}) {
    const headers = { apikey: KEY, "Content-Type": "application/json", ...(opts.headers || {}) };
    if (opts.token) headers.Authorization = "Bearer " + opts.token;
    let res;
    try {
      res = await fetch(BASE + path, {
        method: opts.method || "GET",
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body)
      });
    } catch (e) {
      const err = new Error("No internet connection. Check your connection and try again.");
      err.status = 0;
      throw err;
    }
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (!res.ok) {
      const technical = (data && (data.message || data.msg || data.error_description || data.error)) || "";
      const err = new Error(friendly(String(technical), res.status));
      err.status = res.status;
      err.technical = technical;
      throw err;
    }
    return data;
  }

  async function refresh() {
    if (!session || !session.refresh_token) { setSession(null); throw new Error("Please sign in again."); }
    try {
      const s = await raw("/auth/v1/token?grant_type=refresh_token", { method: "POST", body: { refresh_token: session.refresh_token } });
      setSession(s);
    } catch (e) { setSession(null); throw new Error("Your session has ended. Please sign in again."); }
  }

  async function authed(path, opts = {}) {
    if (!session) throw new Error("Sign in to continue.");
    if (session.expires_at - 60 < Math.floor(Date.now() / 1000)) await refresh();
    try {
      return await raw(path, { ...opts, token: session.access_token });
    } catch (e) {
      if (e.status === 401) { await refresh(); return raw(path, { ...opts, token: session.access_token }); }
      throw e;
    }
  }

  const anon = (path, opts) => raw(path, opts);
  const uid = () => (session && session.user ? session.user.id : null);
  const parsePgTs = (x) => new Date(x.trim().replace(" ", "T").replace(/([+-]\d\d)$/, "$1:00"));
  function parsePgRange(r) {
    const parts = String(r).replace(/[\[\]()"]/g, "").split(",");
    return { start: parsePgTs(parts[0]), end: parsePgTs(parts[1]) };
  }

  // Accounts
  async function signUp(p) {
    const data = await raw("/auth/v1/signup", {
      method: "POST",
      body: {
        email: p.email, password: p.password,
        data: { role: p.role, full_name: p.fullName, phone: p.phone || null, business_name: p.businessName || null, location: p.location || null }
      }
    });
    if (data && data.access_token) setSession(data);
    return data;
  }
  async function signIn(email, password) {
    const s = await raw("/auth/v1/token?grant_type=password", { method: "POST", body: { email, password } });
    setSession(s);
    return s;
  }
  async function signOut() {
    if (session) { try { await raw("/auth/v1/logout", { method: "POST", token: session.access_token }); } catch (e) {} }
    setSession(null);
  }
  async function myProfile() {
    if (!uid()) return null;
    const rows = await authed(`/rest/v1/profiles?select=*&id=eq.${uid()}`);
    return rows[0] || null;
  }
  async function myOwner() {
    if (!uid()) return null;
    const rows = await authed(`/rest/v1/owners?select=*&id=eq.${uid()}`);
    return rows[0] || null;
  }

  // Catalogue (public)
  const SPACE_COLS = "id,name,description,location,capacity,approval,hourly_price,half_day_price,full_day_price,amenities,featured,created_at,category_id,rules,cancellation_policy,status,owners(business_name,verification)";
  const categories = () => anon("/rest/v1/categories?select=*&active=eq.true&order=sort_order");
  const approvedSpaces = () => anon(`/rest/v1/spaces?select=${SPACE_COLS}&status=eq.approved&order=created_at.desc`);
  async function space(id) {
    const rows = await anon(`/rest/v1/spaces?select=${SPACE_COLS}&id=eq.${id}&status=eq.approved`);
    return rows[0] || null;
  }
  const busy = (spaceId, fromIso, toIso) => anon("/rest/v1/rpc/space_busy", { method: "POST", body: { p_space: spaceId, p_from: fromIso, p_to: toIso } });
  const commissionPercent = async () => {
    const rows = await anon("/rest/v1/platform_settings?select=value&key=eq.commission_percent");
    return rows[0] ? Number(rows[0].value) : 10;
  };

  // Customer
  const BOOKING_COLS = "id,reference,space_id,during,guests,status,payment_status,gross_amount,commission_amount,owner_proceeds,hold_until,created_at,customer_id,spaces(name,location)";
  const requestBooking = (spaceId, unit, startIso, guests) =>
    authed("/rest/v1/rpc/request_booking", { method: "POST", body: { p_space: spaceId, p_unit: unit, p_start: startIso, p_guests: guests } });
  const myBookings = () => authed(`/rest/v1/bookings?select=${BOOKING_COLS}&order=created_at.desc`);
  async function booking(reference) {
    const rows = await authed(`/rest/v1/bookings?select=${BOOKING_COLS}&reference=eq.${encodeURIComponent(reference)}`);
    return rows[0] || null;
  }
  async function cancelBooking(id) {
    const rows = await authed(`/rest/v1/bookings?id=eq.${id}`, { method: "PATCH", body: { status: "cancelled" }, headers: { Prefer: "return=representation" } });
    return rows[0];
  }

  // Owner
  const ownerSpaces = () => authed(`/rest/v1/spaces?select=*&owner_id=eq.${uid()}&order=created_at.desc`);
  const ownerBookings = () => authed(`/rest/v1/bookings?select=${BOOKING_COLS}&order=created_at.desc`);
  async function submitListing(data) {
    const rows = await authed("/rest/v1/spaces", { method: "POST", body: { ...data, owner_id: uid() }, headers: { Prefer: "return=representation" } });
    return rows[0];
  }

  // Admin
  const adminSpaces = () => authed("/rest/v1/spaces?select=*,owners(business_name)&order=created_at.desc");
  const setSpaceStatus = (id, status) => authed(`/rest/v1/spaces?id=eq.${id}`, { method: "PATCH", body: { status }, headers: { Prefer: "return=representation" } });
  const adminBookings = () => authed(`/rest/v1/bookings?select=${BOOKING_COLS}&order=created_at.desc`);
  const confirmPayment = (bookingId, reference) => authed("/rest/v1/rpc/confirm_payment", { method: "POST", body: { p_booking: bookingId, p_reference: reference } });
  const adminOwners = () => authed("/rest/v1/owners?select=*,profiles(full_name)&order=created_at.desc");
  const setVerification = (ownerId, verification) => authed(`/rest/v1/owners?id=eq.${ownerId}`, { method: "PATCH", body: { verification }, headers: { Prefer: "return=representation" } });
  const ownerBlocks = (spaceId) => authed(`/rest/v1/availability_blocks?select=id,during,reason&space_id=eq.${spaceId}`);
  const addBlock = (spaceId, fromIso, toIso) => authed("/rest/v1/availability_blocks", { method: "POST", body: { space_id: spaceId, during: `[${fromIso},${toIso})`, reason: "Blocked by owner" }, headers: { Prefer: "return=representation" } });
  const removeBlock = (id) => authed(`/rest/v1/availability_blocks?id=eq.${id}`, { method: "DELETE" });
  const spaceBookings = (spaceId) => authed(`/rest/v1/bookings?select=${BOOKING_COLS}&space_id=eq.${spaceId}`);
  const decideBooking = (id, status) => authed(`/rest/v1/bookings?id=eq.${id}`, { method: "PATCH", body: { status }, headers: { Prefer: "return=representation" } });
  const bookingContact = (id) => authed("/rest/v1/rpc/booking_contact", { method: "POST", body: { p_booking: id } });
  const setCommissionPercent = (value) => authed("/rest/v1/platform_settings?key=eq.commission_percent", { method: "PATCH", body: { value }, headers: { Prefer: "return=representation" } });

  return {
    isSignedIn: () => !!session, uid, currentUser: () => (session ? session.user : null), parsePgRange,
    signUp, signIn, signOut, myProfile, myOwner,
    categories, approvedSpaces, space, busy, commissionPercent,
    requestBooking, myBookings, booking, cancelBooking,
    ownerSpaces, ownerBookings, submitListing,
    adminSpaces, setSpaceStatus, adminBookings, confirmPayment, adminOwners, setVerification, setCommissionPercent,
    decideBooking, bookingContact, ownerBlocks, addBlock, removeBlock, spaceBookings
  };
})();
if (typeof module !== "undefined") module.exports = window.SSApi;
