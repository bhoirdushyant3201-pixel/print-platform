"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export default function NavLinks({ signedIn, isAdmin }: { signedIn: boolean; isAdmin: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  const links = [
    { href: "/", label: "Home" },
    { href: "/gallery", label: "Gallery" },
    ...(signedIn ? [{ href: "/dashboard", label: "Dashboard" }] : []),
    ...(isAdmin
      ? [
          { href: "/admin", label: "Admin" },
          { href: "/admin/products", label: "Catalogue" },
        ]
      : []),
  ];

  const linkClass = (href: string) =>
    `rounded-md px-3 py-2 text-sm font-medium transition ${
      pathname === href ? "bg-neutral-800 text-accent" : "text-neutral-300 hover:bg-neutral-800 hover:text-white"
    }`;

  const button = "rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-fg transition hover:opacity-90";

  const account = signedIn ? (
    <form action="/auth/signout" method="post" className="flex flex-col">
      <button type="submit" className="rounded-md border border-neutral-600 px-3 py-2 text-sm font-medium text-white hover:bg-neutral-800">
        Sign out
      </button>
    </form>
  ) : (
    <>
      <Link href="/login" onClick={close} className={linkClass("/login")}>
        Log in
      </Link>
      <Link href="/signup" onClick={close} className={`${button} text-center`}>
        Sign up
      </Link>
    </>
  );

  return (
    <>
      {/* Desktop */}
      <nav className="hidden items-center gap-1 md:flex">
        {links.map((l) => (
          <Link key={l.href} href={l.href} className={linkClass(l.href)}>
            {l.label}
          </Link>
        ))}
        <div className="ml-3 flex items-center gap-2">{account}</div>
      </nav>

      {/* Mobile menu button */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={open ? "Close menu" : "Open menu"}
        className="rounded-md border border-neutral-600 px-3 py-2 text-white md:hidden"
      >
        <span aria-hidden className="block text-lg leading-none">
          {open ? "✕" : "☰"}
        </span>
      </button>

      {/* Mobile menu */}
      {open && (
        <nav className="absolute inset-x-0 top-full flex flex-col gap-1 border-b-4 border-accent bg-neutral-900 px-4 py-3 shadow-lg md:hidden">
          {links.map((l) => (
            <Link key={l.href} href={l.href} onClick={close} className={linkClass(l.href)}>
              {l.label}
            </Link>
          ))}
          <div className="mt-2 flex flex-col gap-2 border-t border-neutral-700 pt-3">{account}</div>
        </nav>
      )}
    </>
  );
}
