import { LoginForm } from '@/components/LoginForm'
import { firstParam } from '@/lib/format'

export const metadata = { title: 'Sign in' }

/** @param {{ searchParams: Promise<{ error?: string | string[] }> }} props */
export default async function LoginPage({ searchParams }) {
  const query = await searchParams
  const profileError = firstParam(query.error) === 'profile'

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12 pt-[max(3rem,env(safe-area-inset-top))] pb-[max(3rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md">
        <p className="text-xs font-medium uppercase tracking-[0.16em] text-muted">Internal</p>
        <h1 className="mt-2 font-display text-3xl leading-tight tracking-tight break-words sm:text-4xl">ES Podcast Studio Bookings</h1>
        <p className="mt-2 text-sm leading-6 text-muted">Staff sign in. There is no public booking page.</p>
        <div className="mt-8 rounded-2xl border border-line bg-panel p-5 sm:p-6">
          <LoginForm profileError={profileError} />
        </div>
      </div>
    </main>
  )
}
