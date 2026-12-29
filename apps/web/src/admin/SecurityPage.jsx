import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { TextField } from './components/Field'
import { Alert, Button, Card, PageHeader } from './components/ui'
import { useAdminTitle } from './adminUtils'

/** Turning the phone code on and off for the signed-in admin's own account. */
export default function SecurityPage() {
  useAdminTitle('Sign-in security')
  const [enabled, setEnabled] = useState(null)
  const [setup, setSetup] = useState(null)
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api.get('/auth/two-step').then((status) => setEnabled(status.enabled), (e) => setError(e.message))
  }, [])

  const run = async (work) => {
    setBusy(true)
    setError(null)
    try {
      await work()
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const submit = (e) => {
    e.preventDefault()
    run(async () => {
      const path = enabled ? 'disable' : 'enable'
      const status = await api.post(`/auth/two-step/${path}`, { password, code, ...(!enabled && { secret: setup.secret }) })
      setEnabled(status.enabled)
      setSetup(null)
      setPassword('')
      setCode('')
    })
  }

  return (
    <div className="max-w-xl">
      <PageHeader title="Sign-in security" description="Ask for a code from your phone as well as your password." />
      <Card className="mt-4 flex flex-col gap-4 p-4 text-sm sm:p-6">
        {enabled !== null && (
          <p role="status">
            Phone codes are <strong>{enabled ? 'on' : 'off'}</strong> for your account.
          </p>
        )}
        {enabled === false && !setup && (
          <Button variant="primary" disabled={busy} className="w-fit" onClick={() => run(async () => setSetup(await api.post('/auth/two-step/start', {})))}>
            Turn on phone codes
          </Button>
        )}
        {(enabled || setup) && (
          <form onSubmit={submit} className="flex flex-col gap-4">
            {setup && (
              <ol className="flex list-decimal flex-col gap-3 pl-5 text-bone-2">
                <li>Install an authenticator app on your phone, such as Google Authenticator.</li>
                <li>
                  In the app, choose to enter a setup key, and type this one. Time-based, 6 digits.
                  <code className="mt-2 block break-words rounded-lg bg-white/5 p-3 font-mono text-[15px] tracking-wider text-bone select-all">
                    {setup.secret.match(/.{4}/g).join(' ')}
                  </code>
                  <a href={setup.link} className="mt-2 inline-block underline underline-offset-4">
                    On your phone now? Open it in the app
                  </a>
                </li>
                <li>Type your password and the 6 digits the app shows.</li>
              </ol>
            )}
            {enabled && <p className="text-bone-2">To turn them off, or to change phone, type your password and a code.</p>}
            <TextField label="Password" type="password" required value={password} onChange={setPassword} />
            <TextField label="Code from your phone" required value={code} onChange={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))} />
            <Button type="submit" variant={enabled ? undefined : 'primary'} disabled={busy || code.length !== 6 || !password} className="w-fit">
              {enabled ? 'Turn off phone codes' : 'Confirm and turn on'}
            </Button>
          </form>
        )}
        {error && <Alert>{error}</Alert>}
        <p className="text-xs text-bone-3">Lost your phone? Setting a new password for the account on the server turns the codes off.</p>
      </Card>
    </div>
  )
}
