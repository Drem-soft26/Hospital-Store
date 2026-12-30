
"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "../providers";

export default function Navbar() {
  const [open, setOpen] = useState(false);

  const { user, logout, loading } = useAuth();

  const closeMenu = () => {
    setOpen(false);
  };

  return (
    <nav className="sticky top-0 z-50 border-b border-gray-200 bg-white shadow-sm">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">

        <div className="flex h-16 items-center justify-between">

          {/* Logo */}
          <Link
            href="/dashboard"
            onClick={closeMenu}
            className="flex items-center gap-2"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600 text-lg font-bold text-white">
              D
            </div>

            <div>
              <h1 className="text-lg font-bold text-gray-900">
                DreamSoft
              </h1>

              <p className="text-xs text-gray-500">
                Software Solutions
              </p>
            </div>
          </Link>

          {/* Desktop Menu */}
          <div className="hidden items-center gap-6 md:flex">

            <Link
              href="/dashboard"
              className="text-sm font-medium text-gray-700 transition hover:text-blue-600"
            >
              Home
            </Link>

            <Link
              href="/about"
              className="text-sm font-medium text-gray-700 transition hover:text-blue-600"
            >
              About
            </Link>

            <Link
              href="/daily-receive-payment-outdoor"
              className="text-sm font-medium text-gray-700 transition hover:text-blue-600"
            >
              Outdoor
            </Link>

            <Link
              href="/daily-receive-payment-outdoor-indoor"
              className="text-sm font-medium text-gray-700 transition hover:text-blue-600"
            >
              Outdoor & Indoor
            </Link>

            <Link
              href="/software"
              className="text-sm font-medium text-gray-700 transition hover:text-blue-600"
            >
              Software
            </Link>

            <Link
              href="/contact"
              className="text-sm font-medium text-gray-700 transition hover:text-blue-600"
            >
              Contact
            </Link>

            {/* User */}
            {!loading && user && (
              <span className="text-sm font-semibold text-gray-700">
                {user.Name}
              </span>
            )}

            {/* Login / Logout */}
            {!loading && user ? (
              <button
                type="button"
                onClick={logout}
                className="rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-red-700"
              >
                Logout
              </button>
            ) : (
              <Link
                href="/login"
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                Login
              </Link>
            )}

          </div>

          {/* Mobile Button */}
          <button
            type="button"
            onClick={() => setOpen((value) => !value)}
            className="rounded-lg p-2 text-gray-700 transition hover:bg-gray-100 md:hidden"
            aria-label="Toggle menu"
            aria-expanded={open}
          >
            {open ? "✕" : "☰"}
          </button>

        </div>

        {/* Mobile Menu */}
        {open && (
          <div className="border-t border-gray-100 py-4 md:hidden">

            <div className="flex flex-col gap-1">

              <Link
                href="/dashboard"
                onClick={closeMenu}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 hover:text-blue-600"
              >
                Home
              </Link>

              <Link
                href="/about"
                onClick={closeMenu}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 hover:text-blue-600"
              >
                About
              </Link>

              <Link
                href="/daily-receive-payment-outdoor"
                onClick={closeMenu}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 hover:text-blue-600"
              >
                Outdoor
              </Link>

              <Link
                href="/daily-receive-payment-outdoor-indoor"
                onClick={closeMenu}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 hover:text-blue-600"
              >
                Outdoor & Indoor
              </Link>

              <Link
                href="/software"
                onClick={closeMenu}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 hover:text-blue-600"
              >
                Software
              </Link>

              <Link
                href="/contact"
                onClick={closeMenu}
                className="rounded-lg px-3 py-2.5 text-sm font-medium text-gray-700 transition hover:bg-gray-50 hover:text-blue-600"
              >
                Contact
              </Link>

              {/* Mobile User */}
              {!loading && user && (
                <div className="mt-2 rounded-lg bg-gray-50 px-3 py-3">
                  <p className="text-xs text-gray-500">
                    Logged in as
                  </p>

                  <p className="text-sm font-semibold text-gray-800">
                    {user.Name}
                  </p>
                </div>
              )}

              {/* Mobile Login / Logout */}
              {!loading && user ? (
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    closeMenu();
                  }}
                  className="mt-2 rounded-lg bg-red-600 px-3 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-red-700"
                >
                  Logout
                </button>
              ) : (
                <Link
                  href="/login"
                  onClick={closeMenu}
                  className="mt-2 rounded-lg bg-blue-600 px-3 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-blue-700"
                >
                  Login
                </Link>
              )}

            </div>
          </div>
        )}

      </div>
    </nav>
  );
}
