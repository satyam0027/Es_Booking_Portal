'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useState } from 'react'
import { logout } from '@/app/actions/auth'
import { roleLabel } from '@/lib/format'
import { navigationFor } from '@/lib/nav'

/**
 * @param {object} props
 * @param {{ name: string, email: string, role: string }} props.profile
 * @param {import('react').ReactNode} props.children
 */
export function PortalShell({ profile, children }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const items = navigationFor(profile.role)

  useEffect(() => {
    setOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!open) return undefined
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previous
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <a
        href="#content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-xl focus:bg-white focus:px-3 focus:py-2"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-sidebar text-white md:flex">
        <Brand />
        <Nav items={items} pathname={pathname} />
        <Account profile={profile} />
      </aside>

      {open ? (
        <div className="fixed inset-0 z-40 h-dvh md:hidden">
          <button
            type="button"
            className="absolute inset-0 bg-ink/50"
            aria-label="Close menu"
            onClick={() => setOpen(false)}
          />
          <aside className="relative flex h-full w-72 max-w-[85vw] flex-col bg-sidebar text-white shadow-xl">
            <Brand onClose={() => setOpen(false)} />
            <Nav items={items} pathname={pathname} />
            <Account profile={profile} />
          </aside>
        </div>
      ) : null}

      <div className="min-w-0 md:pl-64">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b border-line bg-paper/95 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur md:hidden">
          <button
            type="button"
            className="min-h-11 shrink-0 rounded-xl border border-line bg-white px-3 py-2 text-sm font-medium"
            aria-label="Open menu"
            onClick={() => setOpen(true)}
          >
            Menu
          </button>
          <p className="min-w-0 flex-1 truncate text-center font-display text-lg">ES Studio</p>
          <span className="w-14 shrink-0 truncate text-right text-xs text-muted">{roleLabel(profile.role)}</span>
        </header>
        <main id="content" className="mx-auto w-full min-w-0 max-w-6xl px-4 py-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:px-6 md:px-8 md:py-8">
          {children}
        </main>
      </div>
    </div>
  )
}

function Brand({ onClose }) {
  return (
    <div className="flex items-start justify-between gap-3 px-5 py-6">
      <Link href="/calendar" className="block">
        <span className="flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-xl bg-white/10 font-display text-sm">ES</span>
          <span>
            <span className="block font-display text-lg leading-none">ES Podcast</span>
            <span className="mt-1 block text-xs text-white/60">Studio bookings</span>
          </span>
        </span>
      </Link>
      {onClose ? (
        <button type="button" className="rounded-lg px-2 py-1 text-sm text-white/70" onClick={onClose} aria-label="Close menu">
          Close
        </button>
      ) : null}
    </div>
  )
}

function Nav({ items, pathname }) {
  return (
    <nav className="flex-1 space-y-1 px-3" aria-label="Studio">
      {items.map((item) => {
        const active = pathname === item.href || pathname.startsWith(`${item.href}/`)
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={
              active
                ? 'flex items-center gap-3 rounded-xl bg-white/10 px-3 py-2.5 text-sm font-medium text-white'
                : 'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-white/70 hover:bg-white/5 hover:text-white'
            }
          >
            <NavIcon name={item.icon} />
            {item.label}
          </Link>
        )
      })}
    </nav>
  )
}

function Account({ profile }) {
  return (
    <div className="border-t border-white/10 px-4 py-4">
      <p className="truncate text-sm font-medium">{profile.name}</p>
      <p className="truncate text-xs text-white/55">{profile.email}</p>
      <p className="mt-1 text-xs uppercase tracking-wide text-white/40">{roleLabel(profile.role)}</p>
      <form action={logout} className="mt-3">
        <button type="submit" className="text-sm text-white/80 underline-offset-2 hover:underline">
          Log out
        </button>
      </form>
    </div>
  )
}

function NavIcon({ name }) {
  const common = {
    viewBox: '0 0 24 24',
    className: 'size-4 shrink-0',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  }

  if (name === 'calendar') {
    return (
      <svg {...common}>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M8 3.5V7M16 3.5V7M4 10h16" />
      </svg>
    )
  }
  if (name === 'bookings') {
    return (
      <svg {...common}>
        <path d="M8 6h11M8 12h11M8 18h11" />
        <path d="M5 6h.01M5 12h.01M5 18h.01" />
      </svg>
    )
  }
  if (name === 'clients') {
    return (
      <svg {...common}>
        <circle cx="9" cy="9" r="3" />
        <path d="M4.5 19a4.5 4.5 0 0 1 9 0" />
        <circle cx="17" cy="10" r="2.2" />
        <path d="M16 19a3.8 3.8 0 0 1 4-3.2" />
      </svg>
    )
  }
  if (name === 'payments') {
    return (
      <svg {...common}>
        <rect x="3.5" y="6" width="17" height="12" rx="2" />
        <path d="M3.5 10h17" />
      </svg>
    )
  }
  if (name === 'dashboard') {
    return (
      <svg {...common}>
        <path d="M5 19V10M10 19V5M15 19v-7M20 19V8" />
      </svg>
    )
  }
  if (name === 'settings') {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="3" />
        <path d="M12 4.5v2M12 17.5v2M4.5 12h2M17.5 12h2M6.4 6.4l1.4 1.4M16.2 16.2l1.4 1.4M17.6 6.4l-1.4 1.4M7.8 16.2l-1.4 1.4" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="8" r="3" />
      <path d="M5 19a7 7 0 0 1 14 0" />
    </svg>
  )
}
