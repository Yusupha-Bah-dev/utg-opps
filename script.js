/* ══════════════════════════════════════════════════════════════
   UTG OPPORTUNITY BOARD — script.js
   Shared across every page (except login.html which is standalone).

   SECTIONS
   ─────────────────────────────────────────────────────────────
   1. AUTH          login/signup/logout, UTG-email enforcement
   2. DATA          built-in opportunities + localStorage custom ones
   3. UTILS         date helpers, bookmark storage, toast
   4. CARD          makeCard() — builds one opportunity card element
   5. MODALS        details modal + apply modal
   6. ROUTING       goto() now uses window.location.href per page
   7. NAV           shared nav wiring (highlight active link, burger)
   8. HOME          renderHome()
   9. OPPORTUNITIES renderOpps(), search, filter chips, sidebar
  10. BOOKMARKS     renderBookmarks(), clearAllBookmarks()
  11. POST          submitNewOpp(), renderMyOpps(), removeMyOpp()
  12. CONTACT       submitForm()
  13. INIT          DOMContentLoaded → detect page → run correct setup
══════════════════════════════════════════════════════════════ */

/* ══════════════════════════════════════════════════════════════
   1. AUTH
   All accounts live in localStorage. The only server-side rule
   we enforce client-side is: email must end with @utg.edu.gm.
   In a real production system, this check would live on a server.
══════════════════════════════════════════════════════════════ */
const ALLOWED_DOMAIN = "@utg.edu.gm"; // the only accepted email domain
const USERS_KEY = "utg_users"; // localStorage key → array of user objects
const SESSION_KEY = "utg_session"; // localStorage key → email of logged-in user
const THEME_KEY = "utg_theme"; // localStorage key for dark mode
const FILTERS_KEY = "utg_filters"; // localStorage key for opportunities filters
let lastRemovedBookmark = null;
let lastRemovedBookmarkTimer = null;

// Return the full list of registered accounts from localStorage.
function getUsers() {
  try {
    return JSON.parse(localStorage.getItem(USERS_KEY) || "[]");
  } catch {
    return [];
  }
}

// Save the updated user list back to localStorage.
function saveUsers(arr) {
  localStorage.setItem(USERS_KEY, JSON.stringify(arr));
}

// Return the currently logged-in user object, or null if nobody is logged in.
function currentUser() {
  const email = localStorage.getItem(SESSION_KEY);
  if (!email) return null;
  return getUsers().find((u) => u.email === email) || null;
}

// True only if the email has the right shape AND the @utg.edu.gm domain.
function isUtgEmail(email) {
  email = email.trim().toLowerCase();
  return (
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.endsWith(ALLOWED_DOMAIN)
  );
}

// Guard used at the top of every protected page.
// If there is no active session, redirect to login.html immediately.
function requireAuth() {
  if (!currentUser()) {
    window.location.href = "login.html";
  }
}

// SIGN UP — validate, store account, start session, go to home.
function doSignup() {
  const name = document.getElementById("su-name").value.trim();
  const email = document.getElementById("su-email").value.trim().toLowerCase();
  const sid = document.getElementById("su-id").value.trim();
  const pass = document.getElementById("su-pass").value;

  authError("su-err", "");
  if (!name) {
    authError("su-err", "Please enter your full name.");
    return;
  }
  if (!isUtgEmail(email)) {
    authError(
      "su-err",
      `Access restricted — use your UTG email ending in ${ALLOWED_DOMAIN}.`,
    );
    return;
  }
  if (pass.length < 4) {
    authError("su-err", "Password must be at least 4 characters.");
    return;
  }

  const users = getUsers();
  if (users.some((u) => u.email === email)) {
    authError(
      "su-err",
      "An account with this email already exists. Please sign in.",
    );
    return;
  }

  // Everything valid — create the account and start a session.
  users.push({ name, email, studentId: sid, password: pass });
  saveUsers(users);
  localStorage.setItem(SESSION_KEY, email);
  // Redirect to the home page. The nav and app are on that separate file.
  window.location.href = "index.html";
}

// SIGN IN — validate, check credentials, start session, go to home.
function doLogin() {
  const email = document.getElementById("li-email").value.trim().toLowerCase();
  const pass = document.getElementById("li-pass").value;

  authError("li-err", "");
  if (!isUtgEmail(email)) {
    authError(
      "li-err",
      `Access restricted — use your UTG email ending in ${ALLOWED_DOMAIN}.`,
    );
    return;
  }
  const user = getUsers().find((u) => u.email === email);
  if (!user || user.password !== pass) {
    authError("li-err", "Incorrect email or password.");
    return;
  }

  localStorage.setItem(SESSION_KEY, email);
  window.location.href = "index.html"; // send to home after successful login
}

// LOG OUT — end the session and go back to the login page.
function doLogout() {
  localStorage.removeItem(SESSION_KEY);
  window.location.href = "login.html";
}

// Toggle between the "Sign in" and "Create account" tabs on the login page.
function setAuthTab(tab) {
  const loginTab = document.getElementById("tabLogin");
  const signupTab = document.getElementById("tabSignup");
  const formLogin = document.getElementById("formLogin");
  const formSignup = document.getElementById("formSignup");

  loginTab.classList.toggle("on", tab === "login");
  signupTab.classList.toggle("on", tab === "signup");
  loginTab.setAttribute("aria-selected", tab === "login");
  signupTab.setAttribute("aria-selected", tab === "signup");

  if (formLogin && formSignup) {
    formLogin.hidden = tab !== "login";
    formSignup.hidden = tab !== "signup";
  }

  if (tab === "signup") {
    document.getElementById("su-name")?.focus();
  } else {
    document.getElementById("li-email")?.focus();
  }
}

// Show or clear an inline error message on the login/signup form.
function authError(id, msg) {
  const el = document.getElementById(id);
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle("show", !!msg);
}

// Support pressing Enter on login/signup inputs to submit the form.
function bindAuthEnter(inputId, handler) {
  const el = document.getElementById(inputId);
  if (el)
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") handler();
    });
}

/* ══════════════════════════════════════════════════════════════
   2. DATA
   BASE_OPPS are the demo listings baked into the code.
   User-submitted listings are stored separately in localStorage
   so we never mutate BASE_OPPS. getAllOpps() merges both every
   time it is called, so every page always sees fresh data.
══════════════════════════════════════════════════════════════ */
const NOW = Date.now(); // timestamp when the page loaded, used to compute deadlines
const DAY = 86400000; // milliseconds in one day

const BASE_OPPS = [
  {
    id: 1,
    title: "Software Development Intern",
    org: "Gamtel",
    loc: "Banjul",
    locTag: "banjul",
    type: "internship",
    field: "Technology",
    deadline: new Date(NOW + 4 * DAY),
    remote: false,
    paid: true,
    desc: "Join Gamtel's IT department for a 3-month internship working on real telecom infrastructure projects and web applications. Open to CS and IT students.",
  },
  {
    id: 2,
    title: "Commonwealth Masters Scholarship",
    org: "Commonwealth Secretariat",
    loc: "United Kingdom",
    locTag: "international",
    type: "scholarship",
    field: "All Fields",
    deadline: new Date(NOW + 18 * DAY),
    remote: false,
    paid: true,
    desc: "Fully funded masters scholarships for Commonwealth students. Covers full tuition, accommodation, flights, and a monthly stipend. UTG graduates are eligible.",
  },
  {
    id: 3,
    title: "Data Science Bootcamp",
    org: "AfricanDev Initiative",
    loc: "Remote",
    locTag: "remote",
    type: "workshop",
    field: "Technology",
    deadline: new Date(NOW + 7 * DAY),
    remote: true,
    paid: false,
    desc: "6-week intensive bootcamp covering Python, data analysis, and machine learning. Certificate awarded on completion. Fully online — open to all UTG students.",
  },
  {
    id: 4,
    title: "YALI Mandela Washington Fellowship",
    org: "U.S. Embassy Banjul",
    loc: "USA",
    locTag: "international",
    type: "scholarship",
    field: "Leadership",
    deadline: new Date(NOW + 22 * DAY),
    remote: false,
    paid: true,
    desc: "Young African Leaders Initiative — fully funded fellowship for emerging African leaders in business, civic, and public management. Hosted across U.S. universities.",
  },
  {
    id: 5,
    title: "ECOWAS Graphic Design Competition",
    org: "ECOWAS Youth Hub",
    loc: "Remote",
    locTag: "remote",
    type: "competition",
    field: "Arts & Design",
    deadline: new Date(NOW + 12 * DAY),
    remote: true,
    paid: false,
    desc: "Design the official ECOWAS 2025 Youth Summit poster. Prize: $500 + regional recognition. Open to all West African students including UTG.",
  },
  {
    id: 6,
    title: "UTG Business Plan Competition",
    org: "UTG Entrepreneurship Club",
    loc: "UTG Campus",
    locTag: "banjul",
    type: "competition",
    field: "Business",
    deadline: new Date(NOW + 9 * DAY),
    remote: false,
    paid: false,
    desc: "Pitch your business idea to a panel of investors and UTG faculty. Top 3 teams receive seed funding up to D50,000. Form teams of 2–4 UTG students.",
  },
  {
    id: 7,
    title: "Healthcare Administration Intern",
    org: "Ministry of Health Gambia",
    loc: "Banjul",
    locTag: "banjul",
    type: "internship",
    field: "Healthcare",
    deadline: new Date(NOW + 14 * DAY),
    remote: false,
    paid: false,
    desc: "Support the Ministry's health admin team on policy research, data collection, and community health outreach projects. 3-month placement, open to UTG health science students.",
  },
  {
    id: 8,
    title: "Climate Action Student Grant",
    org: "Green Climate Fund",
    loc: "Remote",
    locTag: "remote",
    type: "grant",
    field: "Environment",
    deadline: new Date(NOW + 30 * DAY),
    remote: true,
    paid: true,
    desc: "Funding for student-led environmental projects in West Africa. Grants from $1,000 to $10,000. Apply with a project proposal. Open to all UTG faculties.",
  },
  {
    id: 9,
    title: "Community Literacy Volunteer",
    org: "Gambia Reads NGO",
    loc: "Greater Banjul Area",
    locTag: "banjul",
    type: "volunteer",
    field: "Education",
    deadline: new Date(NOW + 5 * DAY),
    remote: false,
    paid: false,
    desc: "Teach reading and writing to adults and children in underserved communities on weekend mornings. Training provided. UTG Education students are especially encouraged.",
  },
  {
    id: 10,
    title: "Public Health Research Fellowship",
    org: "MRC The Gambia",
    loc: "Fajara",
    locTag: "banjul",
    type: "internship",
    field: "Healthcare",
    deadline: new Date(NOW + 25 * DAY),
    remote: false,
    paid: true,
    desc: "Join MRC's infectious disease research team in Fajara. Open to final-year biology and public health students at UTG. Stipend and mentorship included.",
  },
  {
    id: 11,
    title: "Mobile App Hackathon",
    org: "GamCode",
    loc: "Serrekunda",
    locTag: "banjul",
    type: "competition",
    field: "Technology",
    deadline: new Date(NOW + 3 * DAY),
    remote: false,
    paid: false,
    desc: "48-hour hackathon to build mobile apps solving local Gambian challenges. Teams up to 4. Cash prizes and 3-month mentorship for top teams.",
  },
  {
    id: 12,
    title: "Digital Journalism Workshop",
    org: "Gambia Press Union",
    loc: "Banjul",
    locTag: "banjul",
    type: "workshop",
    field: "Media",
    deadline: new Date(NOW + 16 * DAY),
    remote: false,
    paid: false,
    desc: "2-day workshop on digital journalism, fact-checking, and investigative reporting at GPU headquarters. Certificate issued. Open to all UTG students.",
  },
];

const OPPS_KEY = "utg_custom_opps"; // localStorage key for user-posted opportunities

// Read user-posted opportunities. Returns an empty array on any parse error.
function getCustomOpps() {
  try {
    return JSON.parse(localStorage.getItem(OPPS_KEY) || "[]");
  } catch {
    return [];
  }
}

// Save the updated list of user-posted opportunities.
function saveCustomOpps(arr) {
  localStorage.setItem(OPPS_KEY, JSON.stringify(arr));
}

// Merge user-posted + built-in listings into one sorted array.
// Custom deadlines are stored as ISO strings, so we convert them to Date objects here.
function getAllOpps() {
  const custom = getCustomOpps().map((o) => ({
    ...o,
    deadline: new Date(o.deadline),
  }));
  return [...custom, ...BASE_OPPS]; // custom items appear first (newest postings up top)
}

// Save a new opportunity posted by the logged-in student.
function addOpportunity(opp) {
  const list = getCustomOpps();
  const id = "c" + Date.now(); // prefix 'c' ensures no clash with numeric BASE_OPPS ids
  list.unshift({
    id,
    ...opp,
    postedBy: currentUser()?.email || "unknown", // track who posted it
    createdAt: Date.now(),
  });
  saveCustomOpps(list);
  return id;
}

// Delete one of the current user's own postings.
function deleteMyOpportunity(id) {
  const list = getCustomOpps().filter((o) => o.id !== id);
  saveCustomOpps(list);
}

// Find any opportunity by id, searching both BASE_OPPS and custom ones.
// Compares as strings because BASE_OPPS ids are numbers, custom ids are strings like 'c172…'
function findOpp(id) {
  return getAllOpps().find((o) => String(o.id) === String(id));
}

/* ══════════════════════════════════════════════════════════════
   3. UTILS
   Small helpers used throughout all pages.
══════════════════════════════════════════════════════════════ */

// How many full days remain until a deadline Date object.
function daysLeft(d) {
  return Math.ceil((new Date(d) - new Date()) / DAY);
}

// Format a date as "1 Aug 2026" for display.
function fmtDate(d) {
  return new Date(d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

// Return a CSS class name based on urgency of the deadline.
function dlClass(n) {
  if (n <= 5) return "urgent";
  if (n <= 10) return "soon";
  return "";
}

// Capitalize the first letter of a string (used for type labels like "internship" → "Internship").
function cap(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// ── BOOKMARKS (stored in localStorage as an array of id strings) ──

function getBookmarks() {
  try {
    return JSON.parse(localStorage.getItem("utg_bm") || "[]");
  } catch {
    return [];
  }
}

function saveBookmarks(arr) {
  localStorage.setItem("utg_bm", JSON.stringify(arr));
}

// Add or remove an opportunity from bookmarks. Returns true if it was just added.
function toggleBm(id) {
  id = String(id);
  let arr = getBookmarks().map(String);
  const had = arr.includes(id);
  arr = had ? arr.filter((x) => x !== id) : [...arr, id];
  saveBookmarks(arr);
  updateBmCount();

  if (had) {
    lastRemovedBookmark = { id };
    clearTimeout(lastRemovedBookmarkTimer);
    lastRemovedBookmarkTimer = setTimeout(() => {
      lastRemovedBookmark = null;
    }, 10000);
  } else {
    lastRemovedBookmark = null;
  }

  return !had; // true = now bookmarked, false = now removed
}

function isBm(id) {
  return getBookmarks().map(String).includes(String(id));
}

// Refresh the red badge number on the Bookmarks nav link.
function updateBmCount() {
  const n = getBookmarks().length;
  const el = document.getElementById("bmCount");
  if (el) {
    el.textContent = n;
    el.style.display = n ? "inline-flex" : "none";
  }
}

// ── TOAST ──

let toastTimer; // holds the auto-hide timeout id
let toastActionTimer;

// Display a brief notification at the bottom-right of the screen.
// type is 'ok' (green) or 'info' (blue).
function showToast(msg, type = "ok", actionLabel, actionHandler) {
  const el = document.getElementById("toast");
  if (!el) return;
  el.innerHTML = `<span>${msg}</span>`;
  if (actionLabel && actionHandler) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "toast-action";
    button.textContent = actionLabel;
    button.addEventListener("click", () => {
      actionHandler();
      el.classList.remove("show");
    });
    el.appendChild(button);
  }
  el.className = "toast " + type + " show";
  clearTimeout(toastTimer);
  clearTimeout(toastActionTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 4000);
  if (actionLabel) {
    toastActionTimer = setTimeout(() => el.classList.remove("show"), 7000);
  }
}

function setLoadingButton(btn, loading, text) {
  if (!btn) return;
  btn.disabled = loading;
  btn.classList.toggle("loading", loading);
  if (loading) {
    btn.dataset.origText = btn.textContent;
    btn.textContent = text;
  } else if (btn.dataset.origText) {
    btn.textContent = btn.dataset.origText;
    delete btn.dataset.origText;
  }
}

function localSave(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* ignore */
  }
}

function localLoad(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function togglePassword(inputId, buttonId) {
  const input = document.getElementById(inputId);
  const button = document.getElementById(buttonId);
  if (!input || !button) return;
  const isPassword = input.type === "password";
  input.type = isPassword ? "text" : "password";
  button.textContent = isPassword ? "Hide" : "Show";
}

function updatePasswordStrength(value, meterId) {
  const meter = document.getElementById(meterId);
  if (!meter) return;
  const score = [/.{8,}/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].reduce(
    (sum, re) => sum + (re.test(value) ? 1 : 0),
    0,
  );
  const labels = [
    "Strength: very weak",
    "Strength: weak",
    "Strength: fair",
    "Strength: good",
    "Strength: strong",
  ];
  meter.textContent = labels[score];
  meter.className = `pw-meter strength-${score}`;
}

function undoBookmark() {
  if (!lastRemovedBookmark) return;
  const { id } = lastRemovedBookmark;
  const bookmarks = getBookmarks();
  if (!bookmarks.includes(id)) {
    bookmarks.push(id);
    saveBookmarks(bookmarks);
    updateBmCount();
    showToast("Bookmark restored", "ok");
    lastRemovedBookmark = null;
  }
}

function saveOppFilters() {
  localSave(FILTERS_KEY, {
    query: searchQuery,
    type: activeType,
    loc: getChecked("loc"),
    pay: getChecked("pay"),
    dl: document.querySelector('input[name="dl"]:checked')?.value || "all",
    sort: document.getElementById("sortSel")?.value || "deadline",
  });
}

function loadOppFilters() {
  const saved = localLoad(FILTERS_KEY, null);
  if (!saved) return;
  searchQuery = saved.query || "";
  activeType = saved.type || "all";
  document.querySelectorAll('input[name="loc"]').forEach((input) => {
    input.checked = (saved.loc || []).includes(input.value);
  });
  document.querySelectorAll('input[name="pay"]').forEach((input) => {
    input.checked = (saved.pay || []).includes(input.value);
  });
  const dl = saved.dl || "all";
  const dlInput = document.querySelector(`input[name="dl"][value="${dl}"]`);
  if (dlInput) dlInput.checked = true;
  const sort = document.getElementById("sortSel");
  if (sort) sort.value = saved.sort || "deadline";
  const input = document.getElementById("searchInput");
  if (input) input.value = searchQuery;
}

function initTheme() {
  const saved = localLoad(THEME_KEY, null);
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const theme = saved || (prefersDark ? "dark" : "light");
  applyTheme(theme);
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem(THEME_KEY, theme);
  const toggle = document.querySelector(".theme-toggle");
  if (toggle) {
    toggle.textContent = theme === "dark" ? "☀️ Light" : "🌙 Dark";
    toggle.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
  }
}

function toggleTheme() {
  const current =
    document.documentElement.dataset.theme === "dark" ? "dark" : "light";
  applyTheme(current === "dark" ? "light" : "dark");
}

function buildGlobalUI() {
  // Inject skip link and theme toggle if not already present.
  if (!document.getElementById("skipNav")) {
    const skip = document.createElement("a");
    skip.id = "skipNav";
    skip.href = "#mainContent";
    skip.className = "skip-link";
    skip.textContent = "Skip to main content";
    document.body.prepend(skip);
  }

  const nav = document.getElementById("nav");
  if (nav && !nav.querySelector(".theme-toggle")) {
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "theme-toggle";
    toggle.setAttribute("aria-label", "Toggle dark mode");
    toggle.addEventListener("click", toggleTheme);
    const container = document.createElement("div");
    container.className = "theme-toggle-wrap";
    container.appendChild(toggle);
    const inner = nav.querySelector(".nav__inner");
    if (inner) inner.appendChild(container);
  }
}

function renderSearchSuggestions(query) {
  const list = document.getElementById("searchSuggestions");
  if (!list) return;
  const cleaned = query.trim().toLowerCase();
  const items = cleaned
    ? getAllOpps()
        .filter((o) =>
          [o.title, o.org, o.field, o.desc]
            .join(" ")
            .toLowerCase()
            .includes(cleaned),
        )
        .slice(0, 6)
    : [];

  list.innerHTML = items
    .map(
      (o) =>
        `<button type="button" class="suggestion-item" data-id="${o.id}">${o.title} <span>${o.org}</span></button>`,
    )
    .join("");
  list.style.display = items.length ? "block" : "none";
}

function initSearchAutocomplete() {
  const input = document.getElementById("searchInput");
  const list = document.getElementById("searchSuggestions");
  if (!input || !list) return;

  input.addEventListener("input", () => {
    renderSearchSuggestions(input.value);
    input.setAttribute(
      "aria-expanded",
      list.style.display === "block" ? "true" : "false",
    );
  });

  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const items = Array.from(list.querySelectorAll(".suggestion-item"));
      if (!items.length) return;
      const current = document.activeElement;
      const index = items.indexOf(current);
      const nextIndex = e.key === "ArrowDown" ? index + 1 : index - 1;
      const target = items[(nextIndex + items.length) % items.length];
      if (target) {
        target.focus();
        e.preventDefault();
      }
    }
    if (e.key === "Escape") {
      list.style.display = "none";
      input.setAttribute("aria-expanded", "false");
    }
  });

  list.addEventListener("click", (event) => {
    const btn = event.target.closest(".suggestion-item");
    if (!btn) return;
    const id = btn.dataset.id;
    const opp = findOpp(id);
    if (!opp) return;
    document.getElementById("searchInput").value = opp.title;
    searchQuery = opp.title.toLowerCase();
    renderOpps();
    list.style.display = "none";
    input.setAttribute("aria-expanded", "false");
  });

  document.addEventListener("click", (event) => {
    if (!event.target.closest(".searchbar")) {
      list.style.display = "none";
      input.setAttribute("aria-expanded", "false");
    }
  });
}

// ── USER PILL ──

// Write the logged-in student's name + sign-out button into the nav pill element.
function paintUserPill() {
  const u = currentUser();
  const pill = document.getElementById("navUserPill");
  if (!u || !pill) return;
  const initial = u.name.charAt(0).toUpperCase(); // first letter for the avatar circle
  const firstName = u.name.split(" ")[0]; // first name for display
  pill.innerHTML = `<span class="av">${initial}</span>${firstName}<button onclick="doLogout()">Sign out</button>`;
}

/* ══════════════════════════════════════════════════════════════
   4. CARD RENDERER
   Builds a single opportunity card <article> element.
   Called by renderHome(), renderOpps(), and renderBookmarks().
══════════════════════════════════════════════════════════════ */
function makeCard(opp) {
  const days = daysLeft(opp.deadline); // how many days until this deadline
  const saved = isBm(opp.id); // is this opportunity bookmarked?
  const dc = dlClass(days); // 'urgent' | 'soon' | ''

  const card = document.createElement("article");
  card.className = "ocard";
  card.setAttribute("aria-label", `${opp.title} at ${opp.org}`);

  card.innerHTML = `
    <div class="ocard__top">
      <span class="tag tag-${opp.type}">${cap(opp.type)}</span>
      <button class="bm-btn" data-id="${opp.id}"
        aria-label="${saved ? "Remove bookmark" : "Bookmark"}: ${opp.title}"
        title="${saved ? "Remove bookmark" : "Save for later"}">
        ${saved ? "🔖" : "🏷️"}
      </button>
    </div>
    <div class="ocard__title">${opp.title}</div>
    <div class="ocard__org">${opp.org}</div>
    <div class="ocard__meta">
      <span>📍 ${opp.loc}</span>
      <span>📚 ${opp.field}</span>
      ${opp.remote ? "<span>🌐 Remote</span>" : ""}
      ${opp.paid ? "<span>💵 Paid</span>" : "<span>🆓 Free</span>"}
    </div>
    <div class="dl-bar ${dc}">
      <span style="color:var(--ink-3);font-size:.79rem">📅 ${fmtDate(opp.deadline)}</span>
      <span class="dl-days ${dc}">${days > 0 ? days + " days left" : "Closed"}</span>
    </div>
    <div class="ocard__foot">
      <button class="btn btn-primary btn-sm"
        onclick="openApplyModal('${opp.id}')"
        aria-label="Apply for ${opp.title}">Apply Now</button>
      <button class="btn btn-outline btn-sm"
        onclick="openDetailsModal('${opp.id}')"
        aria-label="View details for ${opp.title}">Details</button>
    </div>`;

  // Bookmark button — wired up after innerHTML so we can use addEventListener.
  card.querySelector(".bm-btn").addEventListener("click", function (e) {
    e.stopPropagation(); // prevent card click from firing too
    const id = this.dataset.id;
    const now = toggleBm(id); // true = just bookmarked
    this.textContent = now ? "🔖" : "🏷️";
    this.setAttribute(
      "aria-label",
      `${now ? "Remove bookmark" : "Bookmark"}: ${opp.title}`,
    );
    showToast(
      now ? "🔖 Saved to bookmarks!" : "Removed from bookmarks",
      now ? "ok" : "info",
      now ? null : "Undo",
      now ? null : undoBookmark,
    );
    // If we are currently on the bookmarks page, refresh the list so the card disappears.
    if (document.getElementById("bmGrid")) renderBookmarks();
  });

  return card;
}

/* ══════════════════════════════════════════════════════════════
   5. MODALS  (Details + Apply)
   Both modals are defined in HTML on every app page (home,
   opportunities, bookmarks). They are hidden by default and
   shown/hidden with the 'show' class.
══════════════════════════════════════════════════════════════ */
const APPLICATIONS_KEY = "utg_applications"; // localStorage key for submitted applications

// Open the Details modal, populate it with full opportunity info.
function openDetailsModal(id) {
  const o = findOpp(id);
  if (!o) return;
  const days = daysLeft(o.deadline);

  document.getElementById("detailsTitle").textContent = o.title;
  document.getElementById("detailsBody").innerHTML = `
    <div class="modal-meta-row">
      <span class="tag tag-${o.type}">${cap(o.type)}</span>
      ${
        o.paid
          ? '<span class="tag" style="background:#DCFCE7;color:#166534">Paid</span>'
          : '<span class="tag" style="background:#F1F5F9;color:#475569">Unpaid</span>'
      }
      ${o.remote ? '<span class="tag" style="background:#DBEAFE;color:#1E40AF">Remote</span>' : ""}
    </div>
    <p><strong>${o.org}</strong> &middot; 📍 ${o.loc} &middot; 📚 ${o.field}</p>
    <p>${o.desc}</p>
    <p style="color:var(--ink-2);font-weight:600">
      📅 Deadline: ${fmtDate(o.deadline)}
      (${days > 0 ? days + " days left" : "CLOSED"})
    </p>
    ${
      o.link
        ? `<p><a href="${o.link}" target="_blank" rel="noopener"
      style="color:var(--forest-l);font-weight:600">External link ↗</a></p>`
        : ""
    }`;

  // Wire the modal's own "Apply Now" button to close this and open the apply modal.
  document
    .getElementById("detailsApplyBtn")
    .setAttribute(
      "onclick",
      `closeModal('detailsModal');openApplyModal('${o.id}')`,
    );

  document.getElementById("detailsModal").classList.add("show");
}

// Open the Apply modal, pre-fill the student's own details from their account.
function openApplyModal(id) {
  const o = findOpp(id);
  if (!o) return;

  document.getElementById("applyOppId").value = o.id;
  document.getElementById("applyTitle").textContent = `Apply — ${o.title}`;
  document.getElementById("applySub").textContent =
    `${o.org} · Deadline ${fmtDate(o.deadline)}`;

  // Show the form, hide any previous success message.
  document.getElementById("applyForm").style.display = "block";
  document.getElementById("applySuccess").style.display = "none";

  // Pre-fill name, email, student ID from the logged-in account so the student
  // does not have to retype information we already know.
  const u = currentUser();
  if (u) {
    document.getElementById("ap-name").value = u.name || "";
    document.getElementById("ap-email").value = u.email || "";
    document.getElementById("ap-id").value = u.studentId || "";
  }

  document.getElementById("applyModal").classList.add("show");
}

// Hide any modal by removing the 'show' class.
function closeModal(modalId) {
  document.getElementById(modalId).classList.remove("show");
}

// Validate inputs and save an application to localStorage.
function submitApplication() {
  const oppId = document.getElementById("applyOppId").value;
  const name = document.getElementById("ap-name").value.trim();
  const email = document.getElementById("ap-email").value.trim();
  const sid = document.getElementById("ap-id").value.trim();
  const phone = document.getElementById("ap-phone").value.trim();
  const note = document.getElementById("ap-note").value.trim();

  // All three core fields are required; email must be a UTG address.
  if (!name || !isUtgEmail(email) || !sid) {
    showToast("Please fill in your name, UTG email, and student ID.", "info");
    return;
  }

  // Persist the application. In a real system this would be an API call.
  const apps = JSON.parse(localStorage.getItem(APPLICATIONS_KEY) || "[]");
  apps.push({
    oppId,
    name,
    email,
    studentId: sid,
    phone,
    note,
    appliedAt: Date.now(),
  });
  localStorage.setItem(APPLICATIONS_KEY, JSON.stringify(apps));

  // Hide the form and show the success message inside the same modal.
  document.getElementById("applyForm").style.display = "none";
  document.getElementById("applySuccess").style.display = "block";
  showToast("✅ Application submitted!", "ok");
}

/* ══════════════════════════════════════════════════════════════
   6. ROUTING
   goto() is called from buttons and links throughout the HTML.
   Instead of toggling CSS classes like in a SPA, it now simply
   navigates to a different .html file.
══════════════════════════════════════════════════════════════ */
// Map of page keys → actual file names.
const PAGE_MAP = {
  home: "index.html",
  opps: "opportunities.html",
  post: "post.html",
  about: "about.html",
  bookmarks: "bookmarks.html",
  contact: "contact.html",
};

function goto(pg) {
  const file = PAGE_MAP[pg];
  if (file) window.location.href = file;
}

// Navigate to the Opportunities page AND pre-select a category chip.
// We pass the type as a URL query parameter: opportunities.html?type=internship
function gotoFilter(type) {
  window.location.href = "opportunities.html?type=" + encodeURIComponent(type);
}

/* ══════════════════════════════════════════════════════════════
   7. NAV INIT
   Call initNav('home') (or 'opps', 'post', etc.) at the bottom
   of each page to highlight the correct nav link and wire events.
══════════════════════════════════════════════════════════════ */
function initNav(activePage) {
  buildGlobalUI();
  initTheme();

  const burger = document.getElementById("burger");
  const mobileMenu = document.getElementById("mobileMenu");

  function toggleMobileMenu(open) {
    if (!burger || !mobileMenu) return;
    const isOpen =
      open === undefined ? !mobileMenu.classList.contains("open") : open;
    mobileMenu.classList.toggle("open", isOpen);
    burger.classList.toggle("open", isOpen);
    burger.setAttribute("aria-expanded", isOpen);
  }

  // Highlight the nav link that matches the current page.
  document.querySelectorAll(".nav__link[data-page]").forEach((btn) => {
    btn.classList.toggle("on", btn.dataset.page === activePage);
    btn.addEventListener("click", function () {
      goto(this.dataset.page);
      if (mobileMenu?.classList.contains("open")) toggleMobileMenu(false);
    });
  });

  // Hamburger button for mobile — toggles the .nav__mobile drawer.
  if (burger && mobileMenu) {
    burger.addEventListener("click", function () {
      toggleMobileMenu();
    });
    burger.addEventListener("keydown", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggleMobileMenu();
      }
    });
  }

  // Close modals with Escape and close mobile drawer on escape.
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    closeModal("detailsModal");
    closeModal("applyModal");
    if (mobileMenu?.classList.contains("open")) toggleMobileMenu(false);
  });

  // Close a modal when clicking outside the box.
  document.querySelectorAll(".modal-overlay").forEach((overlay) => {
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeModal(overlay.id);
    });
  });

  // Add a shadow to the nav bar when the user scrolls down.
  window.addEventListener("scroll", () => {
    const nav = document.getElementById("nav");
    if (nav) nav.classList.toggle("raised", window.scrollY > 8);
  });

  // Allow keyboard users to activate the logo link.
  const logo = document.querySelector(".nav__logo");
  if (logo) {
    logo.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") goto("home");
    });
  }

  // Paint the logged-in user's name + sign-out button.
  paintUserPill();

  // Update the bookmark count badge.
  updateBmCount();
}

/* ══════════════════════════════════════════════════════════════
   8. HOME PAGE  (index.html)
   Renders the 6 soonest-closing opportunities into #homeGrid.
══════════════════════════════════════════════════════════════ */
function renderHome() {
  const grid = document.getElementById("homeGrid");
  if (!grid) return;
  grid.innerHTML = "";
  [...getAllOpps()]
    .filter((o) => daysLeft(o.deadline) > 0) // skip already-closed listings
    .sort((a, b) => new Date(a.deadline) - new Date(b.deadline)) // soonest first
    .slice(0, 6) // only the top 6
    .forEach((o) => grid.appendChild(makeCard(o)));
}

/* ══════════════════════════════════════════════════════════════
   9. OPPORTUNITIES PAGE  (opportunities.html)
   Full filterable/searchable listing with sidebar filters and
   category chips. Supports a ?type= URL parameter so that
   clicking a category card on the home page pre-filters here.
══════════════════════════════════════════════════════════════ */
let activeType = "all"; // which category chip is active
let searchQuery = ""; // current search string

// Read the active filter checkboxes by input[name].
function getChecked(name) {
  return [...document.querySelectorAll(`input[name="${name}"]:checked`)].map(
    (i) => i.value,
  );
}

// Run whenever search, chips, or sidebar filters change.
function renderOpps() {
  const grid = document.getElementById("oppGrid");
  const countEl = document.getElementById("resCount");
  if (!grid) return;

  // Read all active filters from the UI.
  const locs = getChecked("loc"); // e.g. ['remote', 'banjul']
  const pays = getChecked("pay"); // e.g. ['paid']
  const dlRadio = document.querySelector('input[name="dl"]:checked');
  const dlDays = dlRadio ? parseInt(dlRadio.value) || Infinity : Infinity;
  const sort = document.getElementById("sortSel")?.value || "deadline";

  // Filter the full list down to only matching opportunities.
  let res = getAllOpps().filter((o) => {
    if (daysLeft(o.deadline) <= 0) return false; // skip expired
    if (activeType !== "all" && o.type !== activeType) return false; // type chip
    if (
      searchQuery &&
      !(o.title + o.org + o.field + o.desc).toLowerCase().includes(searchQuery)
    )
      return false; // text search
    if (locs.length) {
      const locMatch = locs.some((l) =>
        l === "remote"
          ? o.remote
          : l === "banjul"
            ? o.locTag === "banjul"
            : l === "international"
              ? o.locTag === "international"
              : false,
      );
      if (!locMatch) return false;
    }
    if (pays.length) {
      const payMatch = pays.some((p) => (p === "paid" ? o.paid : !o.paid));
      if (!payMatch) return false;
    }
    if (dlDays !== Infinity && daysLeft(o.deadline) > dlDays) return false; // deadline window
    return true;
  });

  // Sort the filtered results.
  if (sort === "deadline")
    res.sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
  else if (sort === "newest") res.sort((a, b) => b.id - a.id);
  else if (sort === "az") res.sort((a, b) => a.title.localeCompare(b.title));

  // Render the results.
  grid.innerHTML = "";
  if (countEl)
    countEl.textContent = `${res.length} opportunit${res.length === 1 ? "y" : "ies"} found`;

  if (!res.length) {
    grid.innerHTML = `<div class="no-res">
      <div class="big">🔍</div>
      <p>No opportunities match your filters.</p><br/>
      <button class="btn btn-outline btn-sm" onclick="clearAllFilters()">Clear filters</button>
    </div>`;
    saveOppFilters();
    return;
  }
  res.forEach((o) => grid.appendChild(makeCard(o)));
  saveOppFilters();
}

// Trigger a search from the search bar.
function doSearch() {
  const input = document.getElementById("searchInput");
  if (input) {
    searchQuery = input.value.trim().toLowerCase();
    renderOpps();
  }
}

function applyFilters() {
  renderOpps();
}

// Reset every filter control back to its default state.
function clearAllFilters() {
  document
    .querySelectorAll('input[name="loc"],input[name="pay"]')
    .forEach((i) => (i.checked = false));
  const allDl = document.querySelector('input[name="dl"][value="all"]');
  if (allDl) allDl.checked = true;
  const input = document.getElementById("searchInput");
  if (input) input.value = "";
  searchQuery = "";
  activeType = "all";
  document
    .querySelectorAll(".chip")
    .forEach((c) => c.classList.toggle("on", c.dataset.type === "all"));
  renderOpps();
  showToast("Filters cleared", "info");
}

// Wire up the search bar and category chips — only runs on opportunities.html.
function initOppsPage() {
  loadOppFilters();

  // Read an optional ?type= param from the URL (set by gotoFilter on home page).
  const params = new URLSearchParams(window.location.search);
  const typeParam = params.get("type");
  if (typeParam) activeType = typeParam;

  // Highlight the matching chip.
  document.querySelectorAll(".chip").forEach((chip) => {
    chip.classList.toggle("on", chip.dataset.type === activeType);
    chip.addEventListener("click", function () {
      document
        .querySelectorAll(".chip")
        .forEach((c) => c.classList.remove("on"));
      this.classList.add("on");
      activeType = this.dataset.type;
      renderOpps();
    });
  });

  // Search on Enter key and autofocus the query field.
  const input = document.getElementById("searchInput");
  if (input) {
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") doSearch();
    });
    input.focus();
  }

  initSearchAutocomplete();
  renderOpps(); // show the initial (possibly pre-filtered) listing
}

/* ══════════════════════════════════════════════════════════════
  10. BOOKMARKS PAGE  (bookmarks.html)
══════════════════════════════════════════════════════════════ */
function renderBookmarks() {
  const grid = document.getElementById("bmGrid");
  const btn = document.getElementById("clearBmBtn");
  const title = document.getElementById("bmTitle");
  if (!grid) return;

  const bms = getBookmarks(); // array of id strings
  grid.innerHTML = "";

  if (!bms.length) {
    if (btn) btn.style.display = "none";
    if (title) title.textContent = "No saved opportunities yet";
    grid.innerHTML = `
      <div class="empty-bm" style="grid-column:1/-1">
        <div class="ico">🏷️</div>
        <h3>Nothing saved yet</h3>
        <p>Browse opportunities and tap the bookmark icon to save them here.</p>
        <button class="btn btn-primary" onclick="goto('opps')">Browse Opportunities</button>
      </div>`;
    return;
  }

  if (title)
    title.textContent = `${bms.length} saved opportunit${bms.length === 1 ? "y" : "ies"}`;
  if (btn) btn.style.display = "";

  // Show only opportunities whose id is in the bookmarks array.
  getAllOpps()
    .filter((o) => bms.includes(String(o.id)))
    .forEach((o) => grid.appendChild(makeCard(o)));
}

function clearAllBookmarks() {
  if (!confirm("Remove all bookmarks?")) return;
  saveBookmarks([]);
  updateBmCount();
  renderBookmarks();
  showToast("All bookmarks cleared", "info");
}

/* ══════════════════════════════════════════════════════════════
  11. POST OPPORTUNITY PAGE  (post.html)
      Students can add new listings; they go to localStorage and
      appear immediately on Home and Opportunities pages.
══════════════════════════════════════════════════════════════ */
function submitNewOpp() {
  let valid = true;

  // Inline helper: mark a field red and show its error span if the condition fails.
  function check(id, errId, condition) {
    const el = document.getElementById(id);
    const err = document.getElementById(errId);
    const fail = condition(el);
    el.classList.toggle("err", fail);
    if (err) err.classList.toggle("show", fail);
    if (fail) valid = false;
  }

  check("np-title", "err-np-title", (el) => !el.value.trim());
  check("np-org", "err-np-org", (el) => !el.value.trim());
  check("np-type", "err-np-type", (el) => !el.value);
  check("np-loc", "err-np-loc", (el) => !el.value.trim());
  check("np-field", "err-np-field", (el) => !el.value.trim());
  check("np-dl", "err-np-dl", (el) => !el.value);
  check("np-desc", "err-np-desc", (el) => el.value.trim().length < 20);

  if (!valid) {
    showToast("Please fix the highlighted fields", "info");
    return;
  }

  const loc = document.getElementById("np-loc").value.trim();
  const remote = document.getElementById("np-remote").checked;

  // Guess the locTag from the location text so filters work correctly.
  const locTag = remote
    ? "remote"
    : /banjul|kanifing|serrekunda|fajara/i.test(loc)
      ? "banjul"
      : "international";

  addOpportunity({
    title: document.getElementById("np-title").value.trim(),
    org: document.getElementById("np-org").value.trim(),
    loc,
    locTag,
    type: document.getElementById("np-type").value,
    field: document.getElementById("np-field").value.trim(),
    deadline: document.getElementById("np-dl").value, // ISO date string "YYYY-MM-DD"
    remote,
    paid: document.getElementById("np-paid").checked,
    desc: document.getElementById("np-desc").value.trim(),
    link: document.getElementById("np-link").value.trim(),
  });

  // Clear the form after a successful submission.
  [
    "np-title",
    "np-org",
    "np-loc",
    "np-field",
    "np-dl",
    "np-desc",
    "np-link",
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  document.getElementById("np-type").value = "";
  document.getElementById("np-remote").checked = false;
  document.getElementById("np-paid").checked = false;

  showToast("✅ Opportunity posted to the board!", "ok");
  renderMyOpps(); // refresh the "your listings" strip below the form
}

// Render the list of opportunities this student has posted (with a delete button).
function renderMyOpps() {
  const wrap = document.getElementById("myOppsList");
  if (!wrap) return;

  const u = currentUser();
  const mine = getCustomOpps().filter((o) => o.postedBy === u?.email);

  if (!mine.length) {
    wrap.innerHTML = `<p style="color:var(--ink-4);font-size:.85rem">You have not posted any opportunities yet.</p>`;
    return;
  }

  wrap.innerHTML = mine
    .map(
      (o) => `
    <div class="myopp-row">
      <div>
        <div class="mo-title">${o.title}</div>
        <div class="mo-meta">${o.org} &middot; ${cap(o.type)} &middot; Deadline ${fmtDate(o.deadline)}</div>
      </div>
      <button class="mo-del" onclick="removeMyOpp('${o.id}')">Delete</button>
    </div>`,
    )
    .join("");
}

// Delete one of the current student's own postings after confirmation.
function removeMyOpp(id) {
  if (!confirm("Remove this opportunity from the board?")) return;
  deleteMyOpportunity(id);
  renderMyOpps();
  showToast("Opportunity removed", "info");
}

/* ══════════════════════════════════════════════════════════════
  12. CONTACT PAGE  (contact.html)
      Opportunity submission form that notifies the board admin.
      Stored locally for demo — in production this would POST to a server.
══════════════════════════════════════════════════════════════ */
function submitForm() {
  let valid = true;

  function check(id, errId, condition) {
    const el = document.getElementById(id);
    const err = document.getElementById(errId);
    const fail = condition(el);
    el.classList.toggle("err", fail);
    if (err) err.classList.toggle("show", fail);
    if (fail) valid = false;
  }

  check("f-name", "err-name", (el) => !el.value.trim());
  check(
    "f-email",
    "err-email",
    (el) => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim()),
  );
  check("f-opp", "err-opp", (el) => !el.value.trim());
  check("f-type", "err-type", (el) => !el.value);
  check("f-dl", "err-dl", (el) => !el.value);
  check("f-desc", "err-desc", (el) => el.value.trim().length < 20);

  // Optional link must start with https:// if provided.
  const linkEl = document.getElementById("f-link");
  const linkErr = document.getElementById("err-link");
  if (
    linkEl &&
    linkEl.value.trim() &&
    !/^https?:\/\/.+/.test(linkEl.value.trim())
  ) {
    linkEl.classList.add("err");
    if (linkErr) linkErr.classList.add("show");
    valid = false;
  } else if (linkEl) {
    linkEl.classList.remove("err");
    if (linkErr) linkErr.classList.remove("show");
  }

  if (!valid) {
    showToast("Please fix the errors above", "info");
    return;
  }

  // Show the success banner and clear the form.
  const success = document.getElementById("formSuccess");
  if (success) success.classList.add("show");

  ["f-name", "f-email", "f-opp", "f-type", "f-dl", "f-desc", "f-link"].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (el) el.value = el.tagName === "SELECT" ? "" : "";
    },
  );

  showToast("✅ Submission received! Thank you.", "ok");
  setTimeout(() => success && success.classList.remove("show"), 6000);
}

// Clear the red error state on a field as soon as the student starts typing.
function bindContactErrors() {
  ["f-name", "f-email", "f-opp", "f-type", "f-dl", "f-desc", "f-link"].forEach(
    (id) => {
      const el = document.getElementById(id);
      if (el)
        el.addEventListener("input", function () {
          this.classList.remove("err");
          const err = document.getElementById("err-" + id.replace("f-", ""));
          if (err) err.classList.remove("show");
        });
    },
  );
}
