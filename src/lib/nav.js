/** @param {'admin' | 'access' | string | null | undefined} role */
export function navigationFor(role) {
  /** @type {{ href: string, label: string, icon: string }[]} */
  const items = [
    { href: '/calendar', label: 'Calendar', icon: 'calendar' },
    { href: '/bookings', label: 'Bookings', icon: 'bookings' },
    { href: '/clients', label: 'Clients', icon: 'clients' },
    { href: '/payments', label: 'Payments', icon: 'payments' },
  ]

  if (role === 'admin') {
    items.push(
      { href: '/dashboard', label: 'Dashboard', icon: 'dashboard' },
      { href: '/settings', label: 'Settings', icon: 'settings' },
      { href: '/users', label: 'Users', icon: 'users' },
    )
  }

  return items
}
