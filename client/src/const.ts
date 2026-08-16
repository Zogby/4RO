export { COOKIE_NAME, ONE_YEAR_MS } from "@shared/const";

// Navigate to the email+password login page.
export const startLogin = () => {
  if (typeof window === "undefined") return;
  const current = window.location.pathname + window.location.search;
  // Avoid redirect loops when already on the login page.
  if (current.startsWith("/login")) return;
  // Preserve the page the user was trying to reach.
  const target = `/login?next=${encodeURIComponent(current || "/")}`;
  window.location.href = target;
};

// Logout helper: calls the REST endpoint, then redirects to /login.
export const requestLogout = async (): Promise<void> => {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    });
  } catch {
    // ignore — the cookie will be cleared anyway
  }
  if (typeof window !== "undefined") {
    window.location.href = "/login";
  }
};
