import "./style.css";
import { createClient } from "@supabase/supabase-js";

/* -------------------------------------------------------
   Config & Supabase client
------------------------------------------------------- */
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY;

// Sesión efímera estricta: nunca persiste entre recargas o aperturas de modal.
const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
  },
});

/* -------------------------------------------------------
   State
------------------------------------------------------- */
const state = {
  user: null,           // authenticated email/password user
  profile: null,        // row from perfiles
  deck: [],             // profiles to explore
  deckIndex: 0,
  matches: [],          // mutual match profiles
  likedIds: new Set(),
  loadingExplore: false,
  savingProfile: false,
  liking: false,
  authMode: "signin",   // "signin" | "signup"
  authBusy: false,
  hydratedUserId: null, // avoids double hydration on INITIAL_SESSION + getSession
  profileSaveSeq: 0,    // descarta hidrataciones anteriores a un guardado reciente
};

/* -------------------------------------------------------
   Helpers
------------------------------------------------------- */
function avatarSrc(kind) {
  const k = kind === "f" || kind === "m" || kind === "n" ? kind : "n";
  return `${import.meta.env.BASE_URL}assets/avatars/avatar-${k}.png`;
}

// Pixel-art fallback (inline SVG) so the app works even without PNG assets.
function fallbackAvatarDataUri(kind) {
  const k = kind === "f" || kind === "m" || kind === "n" ? kind : "n";
  const palettes = {
    f: { bg: "#f6d6e6", shirt: "#e07ab5", hair: "#6b3f2a", skin: "#f2c9a0", accent: "#ffb3d9" },
    m: { bg: "#d6e8f6", shirt: "#4a90d9", hair: "#3b2a1a", skin: "#f2c9a0", accent: "#9ec9ff" },
    n: { bg: "#e6f0d6", shirt: "#7fb069", hair: "#5a4a3a", skin: "#f2c9a0", accent: "#c9e6a3" },
  };
  const p = palettes[k];
  // 16x16 pixel art drawn as crisp rectangles in a 128x128 SVG
  const px = (x, y, w, h, c) => `<rect x="${x * 8}" y="${y * 8}" width="${w * 8}" height="${h * 8}" fill="${c}"/>`;
  // Simple cute pixel character
  let hair = "";
  if (k === "f") {
    hair =
      px(4, 2, 8, 2, p.hair) +
      px(3, 3, 2, 6, p.hair) +
      px(11, 3, 2, 6, p.hair) +
      px(4, 4, 8, 2, p.hair) +
      px(3, 9, 2, 2, p.hair) +
      px(11, 9, 2, 2, p.hair);
  } else if (k === "m") {
    hair =
      px(4, 2, 8, 2, p.hair) +
      px(3, 3, 2, 2, p.hair) +
      px(11, 3, 2, 2, p.hair) +
      px(4, 3, 8, 2, p.hair);
  } else {
    hair =
      px(4, 2, 8, 2, p.hair) +
      px(3, 3, 2, 3, p.hair) +
      px(11, 3, 2, 3, p.hair) +
      px(4, 3, 8, 2, p.hair) +
      px(5, 1, 2, 1, p.hair) +
      px(9, 1, 2, 1, p.hair);
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128" shape-rendering="crispEdges">
  <rect width="128" height="128" fill="${p.bg}"/>
  ${px(2, 13, 12, 3, "#00000022")}
  ${hair}
  ${px(5, 4, 6, 1, p.skin)}
  ${px(4, 5, 8, 5, p.skin)}
  ${px(5, 10, 6, 1, p.skin)}
  ${px(5, 6, 1, 1, "#2b2b2b")}
  ${px(10, 6, 1, 1, "#2b2b2b")}
  ${px(6, 6, 1, 1, "#ffffff")}
  ${px(11, 6, 1, 1, "#ffffff")}
  ${px(7, 8, 2, 1, "#d99b7a")}
  ${px(6, 9, 4, 1, "#c96b6b")}
  ${px(5, 11, 6, 4, p.shirt)}
  ${px(3, 11, 2, 3, p.shirt)}
  ${px(11, 11, 2, 3, p.shirt)}
  ${px(7, 12, 2, 2, p.accent)}
  ${px(4, 14, 3, 1, p.skin)}
  ${px(9, 14, 3, 1, p.skin)}
  <rect x="0" y="0" width="128" height="128" fill="none" stroke="#00000018" stroke-width="8"/>
</svg>`;
  return "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(svg);
}

function applyAvatar(imgEl, kind) {
  const k = kind === "f" || kind === "m" || kind === "n" ? kind : "n";
  imgEl.dataset.avatarKind = k;
  imgEl.onerror = () => {
    imgEl.onerror = null; // prevent loop
    imgEl.src = fallbackAvatarDataUri(k);
  };
  imgEl.src = avatarSrc(k);
}

function cleanInstagram(value) {
  return (value || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/\s+/g, "")
    .slice(0, 30);
}

function normalizeProfile(row) {
  if (!row) return null;
  return {
    id: row.id,
    apodo: row.apodo || "",
    carrera: row.carrera || "",
    avatar: ["f", "m", "n"].includes(row.avatar) ? row.avatar : "n",
    bio: row.bio || "",
    instagram: cleanInstagram(row.instagram || ""),
    actualizado_en: row.actualizado_en || null,
  };
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function showToast(message, tone = "info") {
  const container = document.getElementById("toast-container");
  const el = document.createElement("div");
  el.className = `toast toast-${tone}`;
  el.textContent = message;
  container.appendChild(el);
  requestAnimationFrame(() => el.classList.add("show"));
  setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => el.remove(), 250);
  }, 2600);
}

function setStatus(text) {
  const el = document.getElementById("status-pill");
  if (el) el.textContent = text;
}

function $(id) {
  return document.getElementById(id);
}

function show(el) { el.classList.remove("hidden"); }
function hide(el) { el.classList.add("hidden"); }
/* -------------------------------------------------------
   Auth (email + contraseña, sesión persistida)
------------------------------------------------------- */
let hydrationInFlight = null;

// Borra cualquier clave de sesión guardada (incluidos restos de versiones anteriores).
function clearAuthStorage() {
  try {
    for (const storage of [window.localStorage, window.sessionStorage]) {
      for (let i = storage.length - 1; i >= 0; i--) {
        const key = storage.key(i);
        if (key && (key.includes("auth-token") || key.startsWith("sb-"))) {
          storage.removeItem(key);
        }
      }
    }
  } catch (_) {
    // Almacenamiento no disponible: la sesión en memoria igual se cierra.
  }
}

// Al cerrar o desmontar la pantalla, se cierra la sesión local y se limpia el storage.
function handlePageUnload() {
  try {
    supabase.auth.signOut({ scope: "local" }).catch(() => {});
  } catch (_) {}
  clearAuthStorage();
}

function notifyParentClosed() {
  try {
    if (window.parent && window.parent !== window) {
      window.parent.postMessage({ source: "unahur-swipe", type: "MATCH_CAMPUS_CLOSE" }, "*");
      window.parent.postMessage({ source: "unahur-swipe", type: "SWIPE_CLOSE" }, "*");
    }
  } catch (_) {}
}

function bindSessionCleanup() {
  window.addEventListener("pagehide", () => {
    handlePageUnload();
    notifyParentClosed();
  });
  window.addEventListener("beforeunload", () => {
    handlePageUnload();
    notifyParentClosed();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      handlePageUnload();
    }
  });
  window.addEventListener("message", (event) => {
    if (event.data && typeof event.data === "object" && event.data.type === "MATCH_CAMPUS_CLOSE") {
      handlePageUnload();
    }
  });
}

function setAuthRequired(required) {
  document.body.classList.toggle("auth-required", required);
  $("btn-sign-out").classList.toggle("hidden", required);
  if (required) {
    setStatus("sin sesión");
    document.querySelector(".main").scrollTop = 0;
  }
}

function isEmailSession(session) {
  return !!(session?.user && !session.user.is_anonymous && session.user.email);
}

function clearAuthError() {
  const el = $("auth-error");
  el.textContent = "";
  el.classList.add("hidden");
  el.classList.remove("auth-error-info");
  $("auth-email").removeAttribute("aria-invalid");
  $("auth-password").removeAttribute("aria-invalid");
}

function showAuthError(message, tone = "error") {
  const el = $("auth-error");
  el.textContent = message;
  el.classList.toggle("auth-error-info", tone === "info");
  el.classList.remove("hidden");
}

function resetPasswordVisibility() {
  const input = $("auth-password");
  const btn = $("auth-toggle-password");
  input.type = "password";
  btn.textContent = "Ver";
  btn.setAttribute("aria-label", "Mostrar contraseña");
  btn.setAttribute("aria-pressed", "false");
}

function clearLocalState() {
  state.user = null;
  state.profile = null;
  state.deck = [];
  state.deckIndex = 0;
  state.matches = [];
  state.likedIds = new Set();
  state.loadingExplore = false;
  state.savingProfile = false;
  state.liking = false;

  $("field-apodo").value = "";
  $("field-carrera").value = "";
  $("field-bio").value = "";
  $("field-instagram").value = "";
  const defaultAvatar = document.querySelector('input[name="avatar"][value="n"]');
  if (defaultAvatar) defaultAvatar.checked = true;
  syncProfilePreview();
  updateBioCount();

  $("matches-badge").textContent = "0";
  $("matches-badge").classList.remove("has-items");
  $("matches-list").innerHTML = "";
  $("matches-list").classList.add("hidden");
  $("matches-empty").classList.remove("hidden");
  $("matches-loading").classList.add("hidden");
  closeMatchOverlay();
  switchTab("perfil");
}

function handleSignedOut() {
  state.hydratedUserId = null;
  clearLocalState();
  setAuthRequired(true);
}

async function hydrateUser(session) {
  if (!isEmailSession(session)) {
    // Sesiones anónimas anteriores no cuentan: se limpian y se pide login real.
    if (session?.user?.is_anonymous) {
      try { await supabase.auth.signOut(); } catch (_) { /* ignore */ }
    }
    handleSignedOut();
    return;
  }

  const user = session.user;
  state.user = user;
  setAuthRequired(false);
  setStatus("en línea");
  if (state.hydratedUserId === user.id) return;

  if (hydrationInFlight) {
    await hydrationInFlight;
    return hydrateUser(session);
  }

  hydrationInFlight = (async () => {
    const saveSeqAtStart = state.profileSaveSeq;
    state.hydratedUserId = user.id;
    const profile = await loadProfile();
    // Si el usuario guardó el perfil mientras se cargaba, no rehidrates encima.
    if (state.user?.id !== user.id || state.profileSaveSeq !== saveSeqAtStart) return;
    // No sobrescribas campos existentes del perfil al rehidratar la sesión.
    populateProfileForm();
    loadMatches({ silent: true });
    loadExploreDeck();
    // Tras iniciar sesión se entra siempre directo a Explorar (perfil y matches quedan ocultos).
    switchTab("explorar");
  })().finally(() => { hydrationInFlight = null; });

  return hydrationInFlight;
}

function setupAuthListener() {
  supabase.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      handleSignedOut();
      return;
    }
    hydrateUser(session);
  });
}

function setAuthMode(mode) {
  state.authMode = mode === "signup" ? "signup" : "signin";
  const isSignUp = state.authMode === "signup";
  document.querySelectorAll(".auth-tab").forEach((tab) => {
    const active = tab.dataset.authMode === state.authMode;
    tab.classList.toggle("active", active);
    tab.setAttribute("aria-selected", String(active));
  });
  $("auth-submit-label").textContent = isSignUp ? "Crear cuenta" : "Iniciar sesión";
  $("auth-password").autocomplete = isSignUp ? "new-password" : "current-password";
  resetPasswordVisibility();
  clearAuthError();
}

function authErrorMessage(error, mode) {
  const text = `${error?.message || ""} ${error?.error_description || ""}`.toLowerCase();
  const code = `${error?.code || error?.error_code || ""}`.toLowerCase();
  const status = error?.status;

  if (text.includes("at least 6 characters") || text.includes("password should be at least") || code === "weak_password") {
    return "La contraseña es muy corta: usá al menos 6 caracteres.";
  }
  if (
    mode === "signup" &&
    (code === "user_already_exists" || text.includes("already registered") || text.includes("user already exists") || status === 422)
  ) {
    return "Ese correo ya está registrado. Iniciá sesión o probá con otro correo.";
  }
  if (
    code === "invalid_credentials" ||
    text.includes("invalid login credentials") ||
    text.includes("email or password") ||
    status === 400
  ) {
    return "Correo o contraseña incorrectos. Revisá los datos e intentá de nuevo.";
  }
  if (text.includes("email not confirmed") || code === "email_not_confirmed") {
    return "Confirmá tu correo antes de iniciar sesión.";
  }
  if (text.includes("rate limit") || status === 429) {
    return "Demasiados intentos. Esperá un momento y volvé a intentar.";
  }
  if (text.includes("failed to fetch") || text.includes("network") || text.includes("offline")) {
    return "No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.";
  }
  return error?.message || "No se pudo completar la operación. Intentá de nuevo.";
}

async function handleAuthSubmit(ev) {
  ev.preventDefault();
  if (state.authBusy) return;

  const email = $("auth-email").value.trim().toLowerCase();
  const password = $("auth-password").value;
  const mode = state.authMode;
  clearAuthError();

  if (!email) {
    showAuthError("Ingresá tu correo electrónico.");
    $("auth-email").setAttribute("aria-invalid", "true");
    $("auth-email").focus();
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAuthError("Ingresá un correo electrónico válido.");
    $("auth-email").setAttribute("aria-invalid", "true");
    $("auth-email").focus();
    return;
  }
  if (!password) {
    showAuthError("Ingresá tu contraseña.");
    $("auth-password").setAttribute("aria-invalid", "true");
    $("auth-password").focus();
    return;
  }
  if (password.length < 6) {
    showAuthError("La contraseña es muy corta: usá al menos 6 caracteres.");
    $("auth-password").setAttribute("aria-invalid", "true");
    $("auth-password").focus();
    return;
  }

  state.authBusy = true;
  const submit = $("auth-submit");
  submit.disabled = true;
  submit.classList.add("is-busy");
  setStatus("conectando...");

  try {
    const result = mode === "signup"
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password });

    if (result.error) throw result.error;

    if (!isEmailSession(result.data?.session)) {
      // Confirmación de correo requerida: no hay sesión todavía.
      setAuthMode("signin");
      $("auth-email").value = email;
      $("auth-password").value = "";
      resetPasswordVisibility();
      showAuthError("Cuenta creada. Revisá tu correo para confirmarla antes de iniciar sesión.", "info");
      setStatus("sin sesión");
      return;
    }

    await hydrateUser(result.data.session);
    $("auth-password").value = "";
    resetPasswordVisibility();
    showToast(mode === "signup" ? "¡Cuenta creada! Bienvenido/a a MatchCampus." : "¡Bienvenido/a de nuevo!", "success");
  } catch (error) {
    console.error("auth error:", error);
    showAuthError(authErrorMessage(error, mode));
    setStatus("sin sesión");
    if (mode === "signup" && /ya está registrado/i.test($("auth-error").textContent)) {
      $("auth-email").focus();
    } else {
      $("auth-password").focus();
    }
  } finally {
    state.authBusy = false;
    submit.disabled = false;
    submit.classList.remove("is-busy");
  }
}

async function handleSignOut() {
  if (state.authBusy) return;
  state.authBusy = true;
  const btn = $("btn-sign-out");
  btn.disabled = true;
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
    clearAuthStorage();
    handleSignedOut();
    $("auth-email").value = "";
    $("auth-password").value = "";
    resetPasswordVisibility();
    setAuthMode("signin");
    showToast("Cerraste sesión.", "info");
  } catch (error) {
    console.error("signOut error:", error);
    showToast("No se pudo cerrar sesión. Intentá de nuevo.", "error");
  } finally {
    state.authBusy = false;
    btn.disabled = false;
  }
}

/* -------------------------------------------------------
   Profile
------------------------------------------------------- */
async function loadProfile() {
  const userId = state.user?.id;
  if (!userId) return null;
  const { data, error } = await supabase
    .from("perfiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();

  if (state.user?.id !== userId) return null;

  if (error) {
    console.error("loadProfile error:", error);
    showToast("Error al cargar tu perfil.", "error");
    return null;
  }

  if (data) {
    state.profile = normalizeProfile(data);
    return state.profile;
  }

  // Create a default empty profile row for this user.
  const fresh = {
    id: userId,
    apodo: "",
    carrera: "",
    avatar: "n",
    bio: "",
    instagram: "",
    actualizado_en: new Date().toISOString(),
  };
  const { data: created, error: insertError } = await supabase
    .from("perfiles")
    .insert(fresh)
    .select()
    .single();

  if (insertError) {
    // If a race/duplicate happened, try reading again.
    console.warn("insert profile error:", insertError);
    const { data: retry } = await supabase
      .from("perfiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle();
    if (state.user?.id !== userId) return null;
    state.profile = normalizeProfile(retry || fresh);
    return state.profile;
  }

  if (state.user?.id !== userId) return null;
  state.profile = normalizeProfile(created);
  return state.profile;
}

function hasSavedProfile(profile) {
  // El perfil se considera guardado cuando tiene apodo (campo obligatorio al guardar).
  return !!(profile && profile.apodo && profile.apodo.trim().length > 0);
}

function populateProfileForm() {
  const p = state.profile || {};
  $("field-apodo").value = p.apodo || "";
  $("field-carrera").value = p.carrera || "";
  $("field-bio").value = p.bio || "";
  $("field-instagram").value = p.instagram || "";
  const avatar = p.avatar || "n";
  const radio = document.querySelector(`input[name="avatar"][value="${avatar}"]`);
  if (radio) radio.checked = true;
  syncProfilePreview();
  updateBioCount();
}

function readProfileForm() {
  const avatarInput = document.querySelector('input[name="avatar"]:checked');
  return {
    apodo: $("field-apodo").value.trim().slice(0, 24),
    carrera: $("field-carrera").value.trim().slice(0, 60),
    avatar: avatarInput ? avatarInput.value : "n",
    bio: $("field-bio").value.trim().slice(0, 140),
    instagram: cleanInstagram($("field-instagram").value),
  };
}

function syncProfilePreview() {
  const { apodo, carrera, avatar } = readProfileForm();
  $("preview-apodo").textContent = apodo || "Tu apodo";
  $("preview-carrera").textContent = carrera || "Tu carrera";
  applyAvatar($("avatar-preview"), avatar);

  // Also sync the small avatar option images (so fallback works there too)
  document.querySelectorAll("[data-avatar-option]").forEach((img) => {
    applyAvatar(img, img.dataset.avatarOption);
  });
}

function updateBioCount() {
  const len = $("field-bio").value.length;
  $("bio-count").textContent = `${len}/140`;
}

async function saveProfile(ev) {
  ev.preventDefault();
  if (state.savingProfile) return;
  const payload = readProfileForm();

  if (!payload.apodo) {
    showToast("Ponete un apodo para que te reconozcan.", "warn");
    $("field-apodo").focus();
    return;
  }

  state.savingProfile = true;
  const btn = $("btn-save-profile");
  btn.disabled = true;
  btn.classList.add("is-busy");

  const row = {
    id: state.user.id,
    ...payload,
    actualizado_en: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("perfiles")
    .upsert(row, { onConflict: "id" })
    .select()
    .single();

  state.savingProfile = false;
  btn.disabled = false;
  btn.classList.remove("is-busy");

  if (error) {
    console.error("saveProfile error:", error);
    showToast("No se pudo guardar. Intentá de nuevo.", "error");
    return;
  }

  state.profile = normalizeProfile(data);
  state.profileSaveSeq += 1;
  syncProfilePreview();
  // Éxito en Supabase: ocultar explícitamente Perfil y activar Explorar.
  showPanel("explorar");
  loadExploreDeck();
  showToast("Perfil guardado \u2713", "success");
  pulseStatus("guardado");
}

function pulseStatus(text) {
  setStatus(text);
  setTimeout(() => {
    if (!document.body.classList.contains("auth-required")) setStatus("en línea");
  }, 1800);
}
/* -------------------------------------------------------
   Explore / Swipe
------------------------------------------------------- */
async function loadExploreDeck() {
  const userId = state.user?.id;
  if (!userId || state.loadingExplore) return;
  state.loadingExplore = true;

  const loading = $("explore-loading");
  const empty = $("explore-empty");
  const card = $("swipe-card");
  show(loading);
  hide(empty);
  hide(card);

  // Fetch who I already liked
  const { data: likesData, error: likesError } = await supabase
    .from("likes")
    .select("destino_id")
    .eq("origen_id", userId);

  if (state.user?.id !== userId) return;
  if (likesError) {
    console.error("load likes error:", likesError);
  }
  state.likedIds = new Set((likesData || []).map((r) => r.destino_id));

  // Fetch candidate profiles (excluding myself). We filter liked ones client-side.
  const { data: perfiles, error: perfilesError } = await supabase
    .from("perfiles")
    .select("id, apodo, carrera, avatar, bio, actualizado_en")
    .neq("id", userId)
    .order("actualizado_en", { ascending: false })
    .limit(100);

  if (state.user?.id !== userId) return;
  state.loadingExplore = false;
  hide(loading);

  if (perfilesError) {
    console.error("load perfiles error:", perfilesError);
    showToast("No se pudieron cargar perfiles.", "error");
    show(empty);
    return;
  }

  const deck = (perfiles || [])
    .map(normalizeProfile)
    .filter((p) => p && p.id && !state.likedIds.has(p.id))
    // Only show profiles that have at least a nickname (avoid empty ghosts)
    .filter((p) => p.apodo && p.apodo.trim().length > 0);

  // Shuffle lightly so it feels fresh
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  state.deck = deck;
  state.deckIndex = 0;

  if (state.deck.length === 0) {
    show(empty);
  } else {
    renderCurrentCard();
  }
}

function currentCandidate() {
  return state.deck[state.deckIndex] || null;
}

function renderCurrentCard() {
  const card = $("swipe-card");
  const empty = $("explore-empty");
  const candidate = currentCandidate();

  if (!candidate) {
    hide(card);
    show(empty);
    return;
  }

  $("swipe-apodo").textContent = candidate.apodo || "Sin nombre";
  $("swipe-carrera").textContent = candidate.carrera || "Carrera no especificada";
  const bio = (candidate.bio || "").trim();
  $("swipe-bio").textContent = bio || "Sin bio por ahora.";
  $("swipe-bio").classList.toggle("is-empty", !bio);
  applyAvatar($("swipe-avatar"), candidate.avatar);

  card.classList.remove("swipe-out-left", "swipe-out-right", "swipe-in");
  hide($("explore-empty"));
  show(card);
  // trigger enter animation
  void card.offsetWidth;
  card.classList.add("swipe-in");
}

function advanceDeck() {
  state.deckIndex += 1;
  if (state.deckIndex >= state.deck.length) {
    renderCurrentCard(); // will show empty
  } else {
    renderCurrentCard();
  }
}

async function handlePass() {
  const candidate = currentCandidate();
  if (!candidate || state.liking) return;
  const card = $("swipe-card");
  card.classList.remove("swipe-in");
  card.classList.add("swipe-out-left");
  setTimeout(() => {
    advanceDeck();
  }, 220);
}

async function handleLike() {
  const candidate = currentCandidate();
  if (!candidate || state.liking) return;
  state.liking = true;
  const likeBtn = $("btn-like");
  const passBtn = $("btn-pass");
  likeBtn.disabled = true;
  passBtn.disabled = true;

  // Insert like (ignore duplicate)
  const { error: likeError } = await supabase
    .from("likes")
    .insert({ origen_id: state.user.id, destino_id: candidate.id });

  if (likeError) {
    // 23505 = unique violation (already liked) - treat as ok
    const isDuplicate = likeError.code === "23505" || (likeError.message || "").toLowerCase().includes("duplicate");
    if (!isDuplicate) {
      console.error("like error:", likeError);
      showToast("No se pudo registrar el like. Intentá de nuevo.", "error");
      state.liking = false;
      likeBtn.disabled = false;
      passBtn.disabled = false;
      return;
    }
  }

  state.likedIds.add(candidate.id);

  // Check for mutual match
  const { data: reciprocal, error: recError } = await supabase
    .from("likes")
    .select("origen_id")
    .eq("origen_id", candidate.id)
    .eq("destino_id", state.user.id)
    .maybeSingle();

  if (recError) {
    console.error("reciprocal check error:", recError);
  }

  const isMatch = !!reciprocal;

  // Animate card out
  const card = $("swipe-card");
  card.classList.remove("swipe-in");
  card.classList.add("swipe-out-right");

  // Pre-fetch full profile for instagram reveal if it's a match
  let matchProfile = candidate;
  if (isMatch) {
    const { data: full } = await supabase
      .from("perfiles")
      .select("id, apodo, carrera, avatar, bio, instagram")
      .eq("id", candidate.id)
      .maybeSingle();
    if (full) matchProfile = normalizeProfile(full);
  }

  setTimeout(() => {
    state.liking = false;
    likeBtn.disabled = false;
    passBtn.disabled = false;
    advanceDeck();
    if (isMatch) {
      openMatchOverlay(matchProfile);
      // Refresh matches list in background so the tab is up to date
      loadMatches({ silent: true });
    }
  }, 240);
}
/* -------------------------------------------------------
   Match overlay
------------------------------------------------------- */
function openMatchOverlay(otherProfile) {
  const overlay = $("match-overlay");
  const myAvatar = (state.profile && state.profile.avatar) || "n";
  applyAvatar($("match-my-avatar"), myAvatar);
  applyAvatar($("match-their-avatar"), otherProfile.avatar || "n");
  $("match-their-name").textContent = otherProfile.apodo || "alguien";
  const ig = cleanInstagram(otherProfile.instagram || "");
  $("match-their-ig").textContent = ig ? `@${ig}` : "Sin Instagram";
  $("btn-copy-match-ig").dataset.ig = ig;
  $("btn-copy-match-ig").disabled = !ig;
  overlay.classList.remove("hidden");
  // focus close for accessibility
  $("btn-close-match").focus({ preventScroll: true });
}

function closeMatchOverlay() {
  $("match-overlay").classList.add("hidden");
}

async function copyToClipboard(text) {
  const value = (text || "").trim();
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    // Fallback
    const ta = document.createElement("textarea");
    ta.value = value;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch { ok = false; }
    document.body.removeChild(ta);
    return ok;
  }
}

/* -------------------------------------------------------
   Matches list
------------------------------------------------------- */
async function loadMatches({ silent = false } = {}) {
  const userId = state.user?.id;
  if (!userId) return;
  const loading = $("matches-loading");
  const empty = $("matches-empty");
  const list = $("matches-list");

  if (!silent) {
    show(loading);
    hide(empty);
    hide(list);
  }

  // Mutual matches: people I liked who also liked me.
  // 1. IDs I liked
  const { data: myLikes, error: myErr } = await supabase
    .from("likes")
    .select("destino_id")
    .eq("origen_id", userId);

  if (state.user?.id !== userId) return;
  if (myErr) {
    console.error("loadMatches myLikes error:", myErr);
    if (!silent) { hide(loading); show(empty); }
    return;
  }

  const likedIds = (myLikes || []).map((r) => r.destino_id);
  if (likedIds.length === 0) {
    state.matches = [];
    renderMatches();
    if (!silent) hide(loading);
    return;
  }

  // 2. Which of those liked me back?
  const { data: reciprocal, error: recErr } = await supabase
    .from("likes")
    .select("origen_id")
    .eq("destino_id", userId)
    .in("origen_id", likedIds);

  if (state.user?.id !== userId) return;
  if (recErr) {
    console.error("loadMatches reciprocal error:", recErr);
    if (!silent) { hide(loading); show(empty); }
    return;
  }

  const matchIds = (reciprocal || []).map((r) => r.origen_id);
  if (matchIds.length === 0) {
    state.matches = [];
    renderMatches();
    if (!silent) hide(loading);
    return;
  }

  // 3. Fetch their profiles (including instagram)
  const { data: profiles, error: profErr } = await supabase
    .from("perfiles")
    .select("id, apodo, carrera, avatar, bio, instagram, actualizado_en")
    .in("id", matchIds)
    .order("actualizado_en", { ascending: false });

  if (state.user?.id !== userId) return;
  if (profErr) {
    console.error("loadMatches profiles error:", profErr);
    if (!silent) { hide(loading); show(empty); }
    return;
  }

  state.matches = (profiles || []).map(normalizeProfile);
  renderMatches();
  if (!silent) hide(loading);
}

function renderMatches() {
  const list = $("matches-list");
  const empty = $("matches-empty");
  const loading = $("matches-loading");
  const badge = $("matches-badge");

  badge.textContent = String(state.matches.length);
  badge.classList.toggle("has-items", state.matches.length > 0);

  hide(loading);

  if (state.matches.length === 0) {
    hide(list);
    show(empty);
    list.innerHTML = "";
    return;
  }

  hide(empty);
  show(list);

  list.innerHTML = state.matches.map((p) => {
    const ig = cleanInstagram(p.instagram || "");
    const igLine = ig
      ? `<p class="match-ig">@${escapeHtml(ig)}</p>`
      : `<p class="match-ig match-ig-empty">Sin Instagram</p>`;
    const bio = (p.bio || "").trim();
    const bioLine = bio
      ? `<p class="match-bio">${escapeHtml(bio)}</p>`
      : `<p class="match-bio match-bio-empty">Sin bio</p>`;
    const copyBtn = ig
      ? `<button class="btn btn-small btn-copy-ig" type="button" data-copy-ig="${escapeHtml(ig)}">Copiar @</button>`
      : `<button class="btn btn-small btn-copy-ig" type="button" disabled>Sin @</button>`;

    return `
      <li class="match-card">
        <div class="match-card-avatar">
          <div class="avatar-frame avatar-frame-sm">
            <img class="avatar-img" data-match-avatar="${escapeHtml(p.avatar)}" src="${avatarSrc(p.avatar)}" alt="Avatar de ${escapeHtml(p.apodo || "usuario")}" width="72" height="72" />
          </div>
        </div>
        <div class="match-card-body">
          <p class="match-name">${escapeHtml(p.apodo || "Sin nombre")}</p>
          <p class="match-career">${escapeHtml(p.carrera || "Carrera no especificada")}</p>
          ${bioLine}
          ${igLine}
        </div>
        <div class="match-card-actions">
          ${copyBtn}
        </div>
      </li>
    `;
  }).join("");

  // Wire avatar fallbacks and copy buttons
  list.querySelectorAll("[data-match-avatar]").forEach((img) => {
    applyAvatar(img, img.getAttribute("data-match-avatar"));
  });
  list.querySelectorAll("[data-copy-ig]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const ig = btn.getAttribute("data-copy-ig");
      const ok = await copyToClipboard(`@${ig}`);
      showToast(ok ? `Copiado: @${ig}` : "No se pudo copiar", ok ? "success" : "error");
    });
  });
}
/* -------------------------------------------------------
   Tabs / navigation (mutuamente excluyentes)
------------------------------------------------------- */
const TAB_NAMES = ["perfil", "explorar", "matches"];

// Muestra una sola vista y oculta explícitamente las demás.
function showPanel(tabName) {
  const activeName = TAB_NAMES.includes(tabName) ? tabName : "perfil";

  document.querySelectorAll(".tab").forEach((btn) => {
    const isActive = btn.dataset.tab === activeName;
    btn.classList.toggle("active", isActive);
    btn.setAttribute("aria-selected", String(isActive));
    btn.tabIndex = isActive ? 0 : -1;
  });

  document.querySelectorAll(".panel").forEach((panel) => {
    const isActive = panel.dataset.panel === activeName;
    panel.classList.toggle("active", isActive);
    panel.classList.toggle("hidden", !isActive);
    panel.toggleAttribute("hidden", !isActive);
  });

  const main = document.querySelector(".main");
  main.scrollTo(0, 0);
  main.scrollTop = 0;
}

function switchTab(tabName) {
  const activeName = TAB_NAMES.includes(tabName) ? tabName : "perfil";
  showPanel(activeName);

  // Lazy-load per tab
  if (activeName === "explorar") {
    // Refresh deck if empty and not already loading
    if (state.deck.length === 0 && !state.loadingExplore) {
      loadExploreDeck();
    }
  } else if (activeName === "matches") {
    loadMatches();
  }
}

/* -------------------------------------------------------
   Events
------------------------------------------------------- */
function bindEvents() {
  // Auth
  document.querySelectorAll(".auth-tab").forEach((btn) => {
    btn.addEventListener("click", () => setAuthMode(btn.dataset.authMode));
  });
  $("auth-form").addEventListener("submit", handleAuthSubmit);
  $("auth-toggle-password").addEventListener("click", () => {
    const input = $("auth-password");
    const btn = $("auth-toggle-password");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.textContent = show ? "Ocultar" : "Ver";
    btn.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
    btn.setAttribute("aria-pressed", String(show));
  });
  $("btn-sign-out").addEventListener("click", handleSignOut);

  // Tabs
  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  // Profile form
  $("profile-form").addEventListener("submit", saveProfile);
  $("field-apodo").addEventListener("input", syncProfilePreview);
  $("field-carrera").addEventListener("input", syncProfilePreview);
  $("field-bio").addEventListener("input", () => {
    updateBioCount();
  });
  $("field-instagram").addEventListener("input", (e) => {
    // Soft-clean on input (remove leading @ visually)
    const cleaned = e.target.value.replace(/^@+/, "");
    if (cleaned !== e.target.value) e.target.value = cleaned;
  });
  document.querySelectorAll('input[name="avatar"]').forEach((r) => {
    r.addEventListener("change", syncProfilePreview);
  });

  // Explore
  $("btn-pass").addEventListener("click", handlePass);
  $("btn-like").addEventListener("click", handleLike);
  $("btn-refresh-explore").addEventListener("click", () => loadExploreDeck());

  // Match overlay
  $("btn-close-match").addEventListener("click", closeMatchOverlay);
  $("match-overlay").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) closeMatchOverlay();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeMatchOverlay();
  });
  $("btn-copy-match-ig").addEventListener("click", async (e) => {
    const ig = e.currentTarget.dataset.ig || "";
    const ok = await copyToClipboard(ig ? `@${ig}` : "");
    showToast(ok ? `Copiado: @${ig}` : "No se pudo copiar", ok ? "success" : "error");
  });
}

/* -------------------------------------------------------
   Init
------------------------------------------------------- */
async function init() {
  bindEvents();
  setAuthMode("signin");
  syncProfilePreview();
  updateBioCount();
  bindSessionCleanup();

  // Limpieza estricta inicial: forzar siempre login al cargar o recargar.
  clearAuthStorage();
  try {
    await supabase.auth.signOut({ scope: "local" });
  } catch (_) {}
  handleSignedOut();
  setupAuthListener();

  setStatus("sin sesión");
}

init();
