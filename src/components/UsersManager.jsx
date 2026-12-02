'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createStaffUser, removeStaffUser, updateUserRole } from '@/app/actions/users'
import { Button, Dialog, Notice, Panel, SelectField, TextField } from '@/components/ui'
import { roleLabel } from '@/lib/format'

/**
 * @param {object} props
 * @param {object[]} props.users
 * @param {string} props.currentUserId
 */
export function UsersManager({ users, currentUserId }) {
  return (
    <div className="space-y-5">
      <Panel>
        <h2 className="mb-1 font-medium">New staff login</h2>
        <p className="mb-4 text-sm text-muted">The password is not emailed. Share it with them directly.</p>
        <CreateUserForm />
      </Panel>
      <div className="grid gap-3">
        {users.map((user) => (
          <UserRow key={user.id} user={user} isCurrent={user.id === currentUserId} />
        ))}
      </div>
    </div>
  )
}

function CreateUserForm() {
  const router = useRouter()
  const [values, setValues] = useState({ name: '', email: '', password: '', role: 'access' })
  const [error, setError] = useState('')
  const [pending, startTransition] = useTransition()

  function onSubmit(event) {
    event.preventDefault()
    setError('')
    startTransition(async () => {
      const result = await createStaffUser(values)
      if (result?.error) {
        setError(result.error)
        return
      }
      setValues({ name: '', email: '', password: '', role: 'access' })
      router.refresh()
    })
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-3 sm:grid-cols-2">
      {error ? <div className="sm:col-span-2"><Notice>{error}</Notice></div> : null}
      <TextField label="Name" value={values.name} onChange={(event) => setValues((current) => ({ ...current, name: event.target.value }))} required />
      <TextField label="Email" type="email" value={values.email} onChange={(event) => setValues((current) => ({ ...current, email: event.target.value }))} required />
      <TextField label="Password" type="password" autoComplete="new-password" value={values.password} onChange={(event) => setValues((current) => ({ ...current, password: event.target.value }))} required minLength={8} hint="At least 8 characters. It stays on this screen only until you save." />
      <SelectField label="Role" value={values.role} onChange={(event) => setValues((current) => ({ ...current, role: event.target.value }))}>
        <option value="access">Access — bookings, clients, payments</option>
        <option value="admin">Admin — full access, including reports and users</option>
      </SelectField>
      <div>
        <Button type="submit" disabled={pending}>{pending ? 'Creating…' : 'Create user'}</Button>
      </div>
    </form>
  )
}

function UserRow({ user, isCurrent }) {
  const router = useRouter()
  const [role, setRole] = useState(user.role)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState(false)
  const [pending, startTransition] = useTransition()
  const dirty = role !== user.role

  return (
    <Panel>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-medium">
            {user.name} {isCurrent ? <span className="text-sm font-normal text-muted">(you)</span> : null}
          </p>
          <p className="text-sm text-muted">{user.email}</p>
          <p className="mt-1 text-xs uppercase tracking-wide text-muted">{roleLabel(user.role)}</p>
        </div>
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault()
            setError('')
            startTransition(async () => {
              const result = await updateUserRole(user.id, role)
              if (result?.error) {
                setError(result.error)
                return
              }
              router.refresh()
            })
          }}
        >
          <SelectField label="Role" value={role} onChange={(event) => setRole(event.target.value)}>
            <option value="access">Access</option>
            <option value="admin">Admin</option>
          </SelectField>
          <Button type="submit" variant="secondary" disabled={!dirty || pending}>
            {pending ? 'Saving…' : 'Save role'}
          </Button>
          {isCurrent ? null : (
            <Button type="button" variant="ghost" disabled={pending} onClick={() => setRemoving(true)}>
              Remove
            </Button>
          )}
        </form>
      </div>
      {error ? <div className="mt-3"><Notice>{error}</Notice></div> : null}
      {removing ? (
        <Dialog title={`Remove ${user.name}?`} onClose={() => !pending && setRemoving(false)}>
          <p className="text-sm leading-6 text-muted">They will no longer be able to sign in. Bookings they recorded stay in the studio.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Button
              type="button"
              variant="danger"
              disabled={pending}
              onClick={() => {
                setError('')
                startTransition(async () => {
                  const result = await removeStaffUser(user.id)
                  if (result?.error) {
                    setError(result.error)
                    return
                  }
                  setRemoving(false)
                  router.refresh()
                })
              }}
            >
              {pending ? 'Removing…' : 'Remove user'}
            </Button>
            <Button type="button" variant="secondary" onClick={() => setRemoving(false)}>Keep</Button>
          </div>
        </Dialog>
      ) : null}
    </Panel>
  )
}
