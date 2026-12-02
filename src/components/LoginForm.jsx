'use client'

import { useActionState, useState } from 'react'
import { login } from '@/app/actions/auth'
import { Button, Notice, TextField } from '@/components/ui'

const passwordClass =
  'w-full min-w-0 max-w-full rounded-xl border border-line bg-white py-2.5 pl-3 pr-12 text-sm text-ink outline-none transition placeholder:text-muted/70 focus:border-accent'

/** @param {{ profileError?: boolean }} props */
export function LoginForm({ profileError = false }) {
  const [state, action, pending] = useActionState(login, null)
  const [visible, setVisible] = useState(false)

  return (
    <form action={action} className="space-y-4">
      {profileError ? (
        <Notice>
          This login has no studio profile. Apply the SQL migration, then run <span className="font-medium">npm run seed</span>.
        </Notice>
      ) : null}
      {state?.error ? <Notice>{state.error}</Notice> : null}
      <TextField label="Email" name="email" type="email" autoComplete="username" required />
      <div>
        <label htmlFor="password" className="mb-1.5 block text-sm font-medium">Password</label>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={visible ? 'text' : 'password'}
            autoComplete="current-password"
            required
            className={passwordClass}
          />
          <button
            type="button"
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted"
            aria-label={visible ? 'Hide password' : 'Show password'}
            aria-pressed={visible}
            onClick={() => setVisible((current) => !current)}
          >
            {visible ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        </div>
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  )
}

function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  )
}

function EyeOffIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 4.5 20 19.5" />
      <path d="M9.5 9.8A3 3 0 0 0 14.2 14.5" />
      <path d="M7.2 7.6C5.2 8.9 3.6 11 2.5 12c0 0 3.5 5.5 9.5 5.5 1.5 0 2.9-.4 4.1-1" />
      <path d="M10.2 6.7A9.8 9.8 0 0 1 12 6.5c6 0 9.5 5.5 9.5 5.5a16 16 0 0 1-3.2 3.4" />
    </svg>
  )
}
