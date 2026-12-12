import { useId, useState } from 'react'
import { tr } from '../i18n'

export function useFieldFeedback(hint: string, error: string, scope = '') {
  const id = useId()
  const [edited, setEdited] = useState(false)
  const [failed, setFailed] = useState(false)
  const [owner, setOwner] = useState(scope)
  if (owner !== scope) {
    setOwner(scope)
    setEdited(false)
    setFailed(false)
  }
  if (failed && !error) setFailed(false)
  const invalid = failed && !!error
  return {
    valid: !error,
    input: {
      'aria-invalid': invalid,
      'aria-describedby': invalid ? id + ' ' + id + '-error' : id,
      onInput: () => setEdited(true),
      onBlur: () => {
        if (edited) setFailed(!!error)
      },
    },
    feedback: (
      <>
        <small id={id} className="muted">
          {hint}
        </small>
        {invalid && (
          <p className="error-text" id={id + '-error'} role="alert">
            {error}
          </p>
        )}
      </>
    ),
  }
}

export function PasswordConfirmation({
  password,
  value,
  change,
}: {
  password: string
  value: string
  change: (v: string) => void
}) {
  const id = useId()
  const check = useFieldFeedback(
    tr('forms.repeatPassword'),
    password !== value ? tr('passwords_do_not_match_a73dc9b1') : '',
  )
  return (
    <div className="field">
      <label htmlFor={id}>{tr('repeat_new_password_e32d8bb9')}</label>
      <input
        id={id}
        {...check.input}
        type="password"
        autoComplete="new-password"
        value={value}
        onChange={(e) => change(e.target.value)}
        required
      />
      {check.feedback}
    </div>
  )
}
