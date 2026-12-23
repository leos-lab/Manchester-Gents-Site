"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { signOutMember } from "@/lib/signOut";
import { getDisplayName } from "@/lib/displayName";
import { photoSrc } from "@/lib/memberPhotoRef";
import ToggleAdminModeButton from "@/components/ToggleAdminModeButton";
import NotificationBell from "@/components/NotificationBell";
import Avatar from "@/components/ui/Avatar";
import styles from "./NavBar.module.css";

// The site's nav: the wordmark, then What's on, Photos, Members and Chat, the
// bell and the member's name (a menu with their pages and Log out). Signed
// out: Sign in and Join the club. It has no background of its own, so it sits
// over a night's cover (Cover's `top`) or on plain navy alike. On a phone the
// links move into the menu.

const cx = (...names) => names.filter(Boolean).join(" ");

function Mark() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src="/images/Logo.svg" alt="" width={24} height={29} className={styles.mark} />
  );
}

// The wordmark on its own: for pages with no navigation (coming soon).
export function NavWordmark({ href = null }) {
  const inner = (
    <>
      <Mark />
      <span className={styles.wordmark}>Manchester Gents</span>
    </>
  );
  return (
    <div className={styles.nav}>
      {href ? (
        <Link href={href} className={styles.brand} aria-label="Manchester Gents home">
          {inner}
        </Link>
      ) : (
        <span className={styles.brand}>{inner}</span>
      )}
    </div>
  );
}

function isActive(pathname, key) {
  const path = pathname || "/";
  if (key === "photos") return /^\/events\/[^/]+\/photos/.test(path);
  if (key === "events") return path === "/events" || (path.startsWith("/events/") && !/\/photos/.test(path));
  if (key === "members") return path.startsWith("/members");
  if (key === "chat") return path.startsWith("/chat");
  if (key === "admin") return path.startsWith("/admin");
  return false;
}

function NavBarContent() {
  const pathname = usePathname();
  const onLogin = Boolean(pathname?.startsWith("/login"));
  const onRegister = Boolean(pathname?.startsWith("/register"));
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const buttonRef = useRef(null);
  const signedIn = Boolean(session?.user);
  const isAdmin = session?.user?.role === "ADMIN";
  const displayName = getDisplayName(session?.user);
  const shortName = session?.user?.preferredName || session?.user?.firstName || displayName || "You";
  // Stored as a Pinstripe reference; served (to the member) via /api/member-photos.
  const avatarUrl = photoSrc(session?.user?.profilePhotoUrl, "thumb");

  const redirectPath = useMemo(() => {
    const basePath = pathname || "/";
    if (basePath.startsWith("/login") || basePath.startsWith("/register")) return "/";
    const query = searchParams?.toString();
    return query ? `${basePath}?${query}` : basePath;
  }, [pathname, searchParams]);

  const loginHref = `/login${redirectPath === "/" ? "" : `?redirect=${encodeURIComponent(redirectPath)}`}`;
  const registerHref = `/register${redirectPath === "/" ? "" : `?redirect=${encodeURIComponent(redirectPath)}`}`;

  // Close the menu on a new page, on Escape and on a click elsewhere.
  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onPointer = (event) => {
      if (!menuRef.current?.contains(event.target) && !buttonRef.current?.contains(event.target)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointer);
    };
  }, [menuOpen]);

  const links = [
    { key: "events", href: "/events", label: "What’s on" },
    { key: "photos", href: "/events#past-nights", label: "Photos" },
    ...(signedIn
      ? [
          { key: "members", href: "/members", label: "Members" },
          { key: "chat", href: "/chat", label: "Chat" }
        ]
      : []),
    ...(isAdmin ? [{ key: "admin", href: "/admin", label: "Admin" }] : [])
  ];

  const linkItems = (className) =>
    links.map((link) => {
      const active = isActive(pathname, link.key);
      return (
        <Link
          key={link.key}
          href={link.href}
          className={cx(className, active && styles.on)}
          aria-current={active ? "page" : undefined}
        >
          {link.label}
        </Link>
      );
    });

  return (
    <header className={styles.nav}>
      <Link href="/" className={styles.brand} aria-label="Manchester Gents home">
        <Mark />
        <span className={styles.wordmark}>Manchester Gents</span>
      </Link>
      <span className={styles.spacer} />
      <nav aria-label="Main" className={styles.links}>
        {linkItems(styles.link)}
      </nav>

      {status === "loading" ? null : signedIn ? (
        <div className={styles.end}>
          {isAdmin ? (
            <span className={styles.adminToggle}>
              <ToggleAdminModeButton />
            </span>
          ) : null}
          <span className={styles.bell}>
            <NotificationBell />
          </span>
          <button
            ref={buttonRef}
            type="button"
            className={styles.me}
            aria-expanded={menuOpen}
            aria-controls="nav-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {avatarUrl ? <Avatar src={avatarUrl} size={28} priority /> : null}
            <span className={styles.meName}>{shortName}</span>
            <span className={styles.srOnly}>{menuOpen ? ", close your menu" : ", open your menu"}</span>
            <span className={cx(styles.caret, menuOpen && styles.caretOpen)} aria-hidden="true" />
          </button>
        </div>
      ) : (
        <div className={styles.end}>
          {/* Not the page you're already on. */}
          {onLogin ? null : (
            <Link href={loginHref} className={cx(styles.link, styles.signIn)}>
              Sign in
            </Link>
          )}
          {onRegister ? null : (
            <Link href={registerHref} className={styles.join}>
              Join the club
            </Link>
          )}
          <button
            ref={buttonRef}
            type="button"
            className={cx(styles.me, styles.menuOnly)}
            aria-expanded={menuOpen}
            aria-controls="nav-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            Menu
            <span className={cx(styles.caret, menuOpen && styles.caretOpen)} aria-hidden="true" />
          </button>
        </div>
      )}

      {menuOpen ? (
        // Any link closes it, also one to a part of the page they're on.
        <div
          id="nav-menu"
          ref={menuRef}
          className={cx(styles.menu, !signedIn && styles.menuSignedOut)}
          onClick={(event) => {
            if (event.target.closest("a")) setMenuOpen(false);
          }}
        >
          <nav aria-label="Main" className={styles.menuLinks}>
            {linkItems(styles.menuLink)}
          </nav>
          {signedIn ? (
            <>
              {isAdmin ? (
                <div className={styles.menuToggle}>
                  <ToggleAdminModeButton />
                </div>
              ) : null}
              <ul className={styles.menuList}>
                <li>
                  <Link href="/dashboard" className={styles.menuLink}>
                    Your evenings
                  </Link>
                </li>
                <li>
                  <Link href="/notifications" className={styles.menuLink}>
                    Notifications
                  </Link>
                </li>
                <li>
                  <Link href="/profile" className={styles.menuLink}>
                    Profile and settings
                  </Link>
                </li>
                {session.supportOpen ? (
                  <li>
                    <Link href="/support-the-club" className={styles.menuLink}>
                      Support the club
                    </Link>
                  </li>
                ) : null}
                <li>
                  <button type="button" className={styles.menuLink} onClick={() => signOutMember({ callbackUrl: "/" })}>
                    Sign out
                  </button>
                </li>
              </ul>
            </>
          ) : (
            <ul className={styles.menuList}>
              <li>
                <Link href={loginHref} className={styles.menuLink}>
                  Sign in
                </Link>
              </li>
              <li>
                <Link href={registerHref} className={styles.menuLink}>
                  Join the club
                </Link>
              </li>
            </ul>
          )}
        </div>
      ) : null}
    </header>
  );
}

export default function NavBar() {
  return (
    <Suspense
      fallback={
        <header className={styles.nav}>
          <Link href="/" className={styles.brand} aria-label="Manchester Gents home">
            <Mark />
            <span className={styles.wordmark}>Manchester Gents</span>
          </Link>
        </header>
      }
    >
      <NavBarContent />
    </Suspense>
  );
}
