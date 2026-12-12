import { tr } from '../i18n'
import { useFieldFeedback } from '../shared/field-feedback'

export function useAccessPointFields(ssid: string, password: string, existing: boolean, scope = '') {
  const bytes = new TextEncoder().encode(ssid).length
  const name = useFieldFeedback(
    tr('wifi.ssidBytes', { count: String(bytes) }),
    bytes >= 1 && bytes <= 32 ? '' : tr('wifi.error.4'),
    scope,
  )
  const secret = useFieldFeedback(
    [tr('wifi.apPasswordHint'), existing ? tr('network.keepPassword') : ''].join(' ').trim(),
    (existing && !password) || /^[\x20-\x7E]{8,63}$/.test(password) ? '' : tr('share.error.24'),
    scope,
  )
  return { name, secret, valid: name.valid && secret.valid }
}
