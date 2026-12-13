import { tr, locale } from '../i18n/index'
import { useQuery } from '@tanstack/react-query'
import { mdiThermometer } from '@mdi/js'
import { request, type Metrics, type Preferences, type Storage, type Device, type Mount } from '../api/client'
import type { CoolingState } from './cooling'
import { bytes } from '../shared/ui'
import { Ring, Sparkline, WidgetFoot, ZoneBar, useShortHistory } from '../shared/widget-ui'
import { diskTone, tempFraction } from './system-widgets'
import type { WidgetDefinition } from './module-registry'
const flatten = <
  T extends {
    children?: T[]
  },
>(
  nodes: T[],
): T[] => nodes.flatMap((n) => [n, ...flatten(n.children ?? [])])
export const DISK_TEMP = 'disk-temp:'
/**
 * Ключ виджета — серийный номер, а не /dev/sdX: имена устройств переезжают
 * между загрузками, серийный номер остаётся. Набор символов сужен, потому что
 * этот ключ проверяет сервер.
 */
const fold = (value: string) => {
  let hash = 0x811c9dc5
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193) >>> 0
  return hash.toString(36)
}
const safeKey = (value: string) => {
  const cleaned = value.replace(/[^A-Za-z0-9._-]/g, '-')
  // И замена символов, и обрезка по длине склеили бы два разных диска
  // в один виджет, поэтому любой изменённый ключ получает отпечаток оригинала.
  if (cleaned === value && cleaned.length <= 64) return cleaned
  return `${cleaned.slice(0, 48)}-${fold(value)}`
}
export const diskWidgetKind = (d: Device) => DISK_TEMP + safeKey(d.serial || d.kname)
const diskLabel = (d: Device) => d.model?.trim() || d.kname
export const smartKey = (disk: Device) =>
  disk.serial ? `${disk.model?.trim() || ''}:${disk.serial}` : undefined
export const smartBaseline = (disk: Device, preferences?: Preferences) => {
  const key = smartKey(disk)
  return key ? preferences?.smartCrcBaselines?.[key] : undefined
}
export const smartCrcAcknowledged = (sample?: CoolingState['status']['disks'][number], baseline?: number) => {
  const crc = sample?.attributes?.find((attribute) => attribute.id === 199)?.raw?.value
  return (
    baseline !== undefined &&
    crc === baseline &&
    sample?.health === 'warning' &&
    sample.warnings?.length === 1 &&
    sample.warnings[0] === 'UDMA_CRC_Error_Count'
  )
}
const useStorage = () => useQuery({ queryKey: ['storage'], queryFn: () => request<Storage>('storage') })
const useTelemetry = () =>
  useQuery({ queryKey: ['cooling'], queryFn: () => request<CoolingState>('cooling') })
const useMetrics = () => useQuery({ queryKey: ['metrics'], queryFn: () => request<Metrics>('metrics') })
const physicalDisks = (s?: Storage) =>
  flatten((s?.devices ?? []) as Device[]).filter((d) => d.type === 'disk')
const diskLoadName = (name: string) => /^(sd[a-z]+|md\d+|nvme\d+n\d+|mmcblk\d+)$/.test(name)
type DiskLoadDevice = { name: string; key: string; label: string }
export const diskLoadDevices = (storage?: Storage, metrics?: Metrics): DiskLoadDevice[] => {
  const devices = new Map<string, DiskLoadDevice>()
  const disks = physicalDisks(storage)
  const serialCounts = new Map<string, number>()
  for (const disk of disks) {
    if (disk.serial) serialCounts.set(disk.serial, (serialCounts.get(disk.serial) ?? 0) + 1)
  }
  for (const disk of disks) {
    if (!diskLoadName(disk.kname)) continue
    devices.set(disk.kname, {
      name: disk.kname,
      key:
        disk.serial && serialCounts.get(disk.serial) === 1
          ? `disk:${safeKey(disk.serial)}`
          : `name:${disk.kname}`,
      label: disk.model?.trim() ? `${disk.model.trim()} · ${disk.kname}` : disk.kname,
    })
  }
  for (const array of storage?.arrays ?? []) {
    const name = array.device.replace(/^\/dev\//, '')
    if (!diskLoadName(name)) continue
    devices.set(name, {
      name,
      key: array.uuid ? `array:${safeKey(array.uuid)}` : `name:${name}`,
      label: array.name && array.name !== name ? `${array.name} · ${name}` : name,
    })
  }
  for (const name of Object.keys(metrics?.disks ?? {})) {
    if (diskLoadName(name) && !devices.has(name))
      devices.set(name, { name, key: `name:${name}`, label: name })
  }
  return [...devices.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}
export const selectedDiskLoadDevices = (config?: Record<string, string>) =>
  config?.devices === undefined ? null : new Set(config.devices.split(',').filter(Boolean))
export const mountedVolumes = (s?: Storage) =>
  flatten((s?.mounts ?? []) as Mount[])
    .filter(
      (mount) =>
        mount.source.startsWith('/dev/') &&
        Number(mount.size) > 0 &&
        mount.used != null &&
        mount.avail != null,
    )
    .sort((a, b) => Number(b.size) - Number(a.size))
export const diskTemperatureCurrent = (disk?: CoolingState['status']['disks'][number]) =>
  !!disk &&
  disk.temperature != null &&
  !disk.stale &&
  (disk.state === 'active' || (disk.state === 'sleeping' && !!disk.sleepTemperature))

export function SystemDiskWidget() {
  const metrics = useMetrics()
  const m = metrics.data
  const used = m ? m.systemTotal - m.systemAvailable : 0
  const percent = m?.systemTotal ? (100 * used) / m.systemTotal : null
  return (
    <>
      <div className="widget-ring-row">
        <Ring
          fraction={percent == null ? null : percent / 100}
          center={percent == null ? '—' : `${Math.round(percent)}%`}
          sub={tr('used_fe26786c')}
          label={tr('system_drive_usage_e5c9ca63', {
            v0:
              percent == null
                ? ' ' + tr('unknown_478fa305')
                : tr('percent_024d1473', { v0: Math.round(percent) }),
          })}
        />
      </div>
      <WidgetFoot>
        {m
          ? tr('of_ad242546', { v0: bytes(used), v1: bytes(m.systemTotal) })
          : metrics.isError
            ? tr('data_unavailable_9d99b9e6')
            : tr('loading_b6819e91')}
      </WidgetFoot>
    </>
  )
}

export function VolumesWidget() {
  const storage = useStorage()
  const volumes = mountedVolumes(storage.data)
  if (storage.isPending || storage.error || !volumes.length)
    return (
      <WidgetFoot>
        {storage.isPending
          ? tr('loading_b6819e91')
          : storage.error
            ? tr('data_unavailable_9d99b9e6')
            : tr('widget.noMountedVolumes')}
      </WidgetFoot>
    )
  return (
    <div className="widget-summary-list">
      {volumes.slice(0, 4).map((volume) => {
        const size = Number(volume.size)
        const used = Number(volume.used)
        const available = Number(volume.avail)
        return (
          <div className="widget-volume" key={volume.target}>
            <div className="widget-summary-row">
              <strong title={volume.target}>{volume.target}</strong>
              <span>{tr('widget.freeSpace', { value: bytes(available) })}</span>
            </div>
            <progress
              max={size}
              value={Math.min(size, Math.max(0, used))}
              aria-label={tr('widget.volumeUsage', { name: volume.target })}
              aria-valuetext={tr('of_ad242546', { v0: bytes(used), v1: bytes(size) })}
            />
          </div>
        )
      })}
      {volumes.length > 4 && (
        <small className="widget-summary-extra">
          {tr('widget.moreItems', { count: volumes.length - 4 })}
        </small>
      )}
    </div>
  )
}

export function SmartWidget() {
  const storage = useStorage()
  const telemetry = useTelemetry()
  const preferences = useQuery({
    queryKey: ['preferences'],
    queryFn: () => request<Preferences>('preferences'),
  })
  const disks = physicalDisks(storage.data).filter((disk) => disk.tran !== 'mmc')
  if (storage.isPending || telemetry.isPending || storage.error || telemetry.error || !disks.length)
    return (
      <WidgetFoot>
        {storage.isPending || telemetry.isPending
          ? tr('loading_b6819e91')
          : storage.error || telemetry.error
            ? tr('data_unavailable_9d99b9e6')
            : tr('widget.noSmartDisks')}
      </WidgetFoot>
    )
  const labels = {
    passed: tr('widget.smartPassed'),
    warning: tr('widget.smartWarning'),
    failed: tr('widget.smartFailed'),
    unknown: tr('widget.smartUnknown'),
  }
  return (
    <div className="widget-summary-list">
      {disks.slice(0, 4).map((disk) => {
        const sample = telemetry.data?.status.disks.find((item) => item.device === disk.path)
        const health = sample?.health ?? 'unknown'
        const acknowledged = smartCrcAcknowledged(sample, smartBaseline(disk, preferences.data))
        const cached =
          health !== 'unknown' &&
          (!telemetry.data?.available || !!sample?.smartStale || !sample?.smartObservedAt)
        const observedAt = sample?.smartObservedAt
        const reading = observedAt
          ? `${tr('last_reading_8cb720b8')}: ${new Date(observedAt * 1000).toLocaleString(locale())}`
          : undefined
        return (
          <div className="widget-summary-row" key={disk.path} title={reading}>
            <strong title={`${diskLabel(disk)} · ${disk.path}`}>{disk.kname}</strong>
            <span
              className={`tone-${health === 'failed' ? 'crit' : health === 'warning' && !acknowledged ? 'warn' : (health === 'passed' || acknowledged) && !cached ? 'good' : 'muted'}`}
            >
              {acknowledged ? tr('widget.smartAcknowledged') : labels[health]}
              {cached ? ` · ${tr('widget.smartCached')}` : ''}
            </span>
          </div>
        )
      })}
      {disks.length > 4 && (
        <small className="widget-summary-extra">{tr('widget.moreItems', { count: disks.length - 4 })}</small>
      )}
    </div>
  )
}
export function DiskLoadWidget({ config }: { config?: Record<string, string> }) {
  const metrics = useMetrics()
  const storage = useStorage()
  const selected = selectedDiskLoadDevices(config)
  const names = new Map(
    diskLoadDevices(storage.data, metrics.data).map((device) => [device.name, device.key]),
  )
  const rows = Object.entries(metrics.data?.disks ?? {}).filter(
    ([name]) => diskLoadName(name) && (selected === null || selected.has(names.get(name) ?? `name:${name}`)),
  )
  if (metrics.isPending || (selected !== null && storage.isPending))
    return <WidgetFoot>{tr('loading_b6819e91')}</WidgetFoot>
  if (metrics.error || (selected !== null && storage.error))
    return <WidgetFoot>{tr('data_unavailable_9d99b9e6')}</WidgetFoot>
  if (selected?.size === 0) return <WidgetFoot>{tr('widget.diskLoadNoSelection')}</WidgetFoot>
  if (!rows.length) return <WidgetFoot>{tr('no_activity_data_0dad95e5')}</WidgetFoot>
  return (
    <div className="widget-rates">
      {rows.map(([name, r]) => (
        <div key={name}>
          <strong>{name}</strong>
          <span>
            ↓ {bytes(r.read)}
            {tr('s_a9208f04')}
            <br />↑ {bytes(r.write)}
            {tr('s_a9208f04')}
          </span>
        </div>
      ))}
    </div>
  )
}

export function DiskLoadConfigure({
  value,
  onChange,
}: {
  value: Record<string, string>
  onChange: (value: Record<string, string>) => void
}) {
  const storage = useStorage()
  const metrics = useMetrics()
  const devices = diskLoadDevices(storage.data, metrics.data)
  const selected = selectedDiskLoadDevices(value)
  const available = new Set(devices.map((device) => device.key))
  const missing = [...(selected ?? [])].filter((key) => !available.has(key))
  const choose = (key: string, checked: boolean) => {
    const next = new Set(selected ?? devices.map((device) => device.key))
    if (checked) next.add(key)
    else next.delete(key)
    onChange({ ...value, devices: [...next].join(',') })
  }
  return (
    <div className="disk-load-options">
      <p className="muted">{tr('widget.diskLoadChooseDevices')}</p>
      <label className="check">
        <input
          type="checkbox"
          checked={selected === null}
          onChange={(event) => {
            if (event.target.checked) {
              const { devices: _, ...rest } = value
              onChange(rest)
            } else onChange({ ...value, devices: devices.map((device) => device.key).join(',') })
          }}
        />
        {tr('widget.diskLoadAllDevices')}
      </label>
      {storage.isPending ? (
        <p className="muted">{tr('loading_b6819e91')}</p>
      ) : storage.error ? (
        <p className="muted">{tr('data_unavailable_9d99b9e6')}</p>
      ) : devices.length === 0 ? (
        <p className="muted">{tr('widget.diskLoadNoDevices')}</p>
      ) : (
        devices.map((device) => (
          <label className="check" key={device.key}>
            <input
              type="checkbox"
              checked={selected === null || selected.has(device.key)}
              onChange={(event) => choose(device.key, event.target.checked)}
            />
            {device.label}
          </label>
        ))
      )}
      {missing.map((key) => (
        <label className="check" key={key}>
          <input type="checkbox" checked onChange={() => choose(key, false)} />
          {tr('widget.diskLoadMissingDevice', { name: key })}
        </label>
      ))}
    </div>
  )
}
export function DiskTemperatureWidget({ kind }: { kind: string }) {
  const storage = useStorage()
  const telemetry = useTelemetry()
  const history = useShortHistory()
  const disk = physicalDisks(storage.data).find((d) => diskWidgetKind(d) === kind)
  if (!disk)
    return (
      <div className="widget-strip">
        <span className="widget-strip-name">
          {storage.isPending
            ? tr('loading_b6819e91')
            : storage.error
              ? tr('data_unavailable_9d99b9e6')
              : tr('disk_not_found_a43d67e3')}
        </span>
        <span className="widget-strip-note">
          {storage.data
            ? tr('it_was_disconnected_or_replaced_5d14142c')
            : tr('waiting_for_storage_data_cdd4d36f')}
        </span>
      </div>
    )
  const sample = telemetry.data?.status.disks.find((s) => s.device === disk.path)
  const value = sample?.temperature ?? null
  const stale = !diskTemperatureCurrent(sample) || telemetry.isError || !telemetry.data?.available
  const asleep = sample?.state === 'sleeping'
  const values = (history.data ?? []).map((row) => row.diskTemperatures?.[disk.path])
  // Some disks report their temperature in standby; that reading is current, not a cached one.
  const asleepCurrent = asleep && !stale
  return (
    <div className="widget-strip">
      <div className="widget-strip-head">
        <span className="widget-strip-name" title={`${diskLabel(disk)} · ${disk.path}`}>
          {diskLabel(disk)}
        </span>
        <strong className={`widget-strip-value tone-${value == null ? 'muted' : diskTone(value)}`}>
          {value == null ? '—' : `${Math.round(value)} °C`}
        </strong>
      </div>
      <ZoneBar
        fraction={value == null ? null : tempFraction(value, 70)}
        tone={value == null ? 'muted' : diskTone(value)}
        zones={[
          { share: 0.5, tone: 'good' },
          { share: 0.2, tone: 'warn' },
          { share: 0.3, tone: 'crit' },
        ]}
        label={tr('temperature_3a03d001', {
          v0: diskLabel(disk),
          v1:
            value == null ? ' ' + tr('unknown_8fe3b697') : tr('degrees_980ea19d', { v0: Math.round(value) }),
        })}
      />
      <span className="widget-strip-note">
        {value == null
          ? tr('no_reading_fc98df5e')
          : asleep
            ? tr(asleepCurrent ? 'disk_asleep_current_reading_fb7f6db1' : 'disk_asleep_last_reading_c6138350')
            : stale
              ? tr('data_is_out_of_date_ea94b7bf')
              : disk.path}
      </span>
      <Sparkline
        values={values}
        max={70}
        height={24}
        tone={value == null || stale ? 'muted' : diskTone(value)}
        label={`${tr('widget.diskTemperatureHistory', { v0: diskLabel(disk) })} · ${disk.path}`}
      />
    </div>
  )
}
/**
 * Состав этих виджетов известен только во время работы — по одному на найденный
 * диск. Плитки, уже стоящие на столе, остаются в каталоге даже если их диск
 * пропал: иначе плитка молча исчезла бы вместе с сохранённой раскладкой.
 */
export function useDiskTemperatureWidgets(): Record<string, WidgetDefinition> {
  const storage = useStorage()
  const prefs = useQuery({ queryKey: ['preferences'], queryFn: () => request<Preferences>('preferences') })
  const result: Record<string, WidgetDefinition> = {}
  const shared = {
    width: 2,
    height: 1,
    module: tr('storage_5347bdf6'),
    icon: mdiThermometer,
    bare: true,
    component: DiskTemperatureWidget,
  } as const
  for (const d of physicalDisks(storage.data))
    result[diskWidgetKind(d)] = {
      ...shared,
      title: tr('temperature_dd3a7636', { v0: diskLabel(d), v1: d.serial || d.kname }),
    }
  for (const tiles of Object.values(prefs.data?.desktopLayouts ?? {}))
    for (const tile of tiles)
      if (tile.kind.startsWith(DISK_TEMP) && !result[tile.kind])
        result[tile.kind] = { ...shared, title: tr('disk_temperature_0cbaf9a7') }
  return result
}
export function HddCoolingWidget() {
  const telemetry = useTelemetry()
  const history = useShortHistory()
  const state = telemetry.data
  const disks = state?.status.disks ?? []
  const temperatures = disks.flatMap((disk) => (disk.temperature == null ? [] : [disk.temperature]))
  const temperature = temperatures.length ? Math.max(...temperatures) : null
  const stale = !state?.available || telemetry.isError || disks.some((disk) => !diskTemperatureCurrent(disk))
  const fan = state?.available && state.config.hardwareMode !== 'none' ? state.status.dutyPercent : null
  const status =
    state?.status.reason === 'initializing-sensors'
      ? tr('cooling_initializing_sensors')
      : temperature == null
        ? tr('no_temperature_data_d4c65083')
        : stale
          ? tr('last_readings_de14326f')
          : temperature >= 55
            ? tr('overheating_17bd9f41')
            : temperature >= 45
              ? tr('hot_a52970c6')
              : tr('widget.temperatureNormal')
  const values = (history.data ?? []).map((row) => {
    const readings = Object.values(row.diskTemperatures ?? {})
    return readings.length ? Math.max(...readings) : null
  })
  return (
    <>
      <div className="widget-ring-row widget-ring-pair with-spark">
        <Ring
          fraction={temperature == null ? null : tempFraction(temperature, 70)}
          tone={temperature == null || stale ? 'muted' : diskTone(temperature)}
          center={temperature == null ? '—' : `${Math.round(temperature)}°`}
          sub={tr('widget.temperature')}
          label={`${
            temperature == null
              ? tr('hdd_temperature_unknown_5736696c')
              : tr('hottest_hdd_temperature_degrees_41857569', { v0: Math.round(temperature) })
          } · ${status}`}
        />
        <Ring
          fraction={fan == null ? null : fan / 100}
          tone={fan == null ? 'muted' : 'accent'}
          center={fan == null ? '—' : `${Math.round(fan)}%`}
          sub={tr('widget.fan')}
          label={
            fan == null
              ? tr('fan_speed_unavailable_0afbdb35')
              : tr('widget.fanPercent', { value: Math.round(fan) })
          }
        />
      </div>
      {temperature == null || stale ? (
        <WidgetFoot>{status}</WidgetFoot>
      ) : (
        <Sparkline
          values={values}
          max={70}
          tone={diskTone(temperature)}
          label={tr('widget.hddTemperatureHistory')}
        />
      )}
    </>
  )
}

/** State of every array with the temperature of each member disk. */
export function ArrayWidget() {
  const storage = useStorage()
  const telemetry = useTelemetry()
  const arrays = storage.data?.arrays ?? []
  if (!arrays.length)
    return (
      <WidgetFoot>
        {storage.isPending
          ? tr('loading_b6819e91')
          : storage.error
            ? tr('data_unavailable_9d99b9e6')
            : tr('widget.noArrays')}
      </WidgetFoot>
    )
  const disks = physicalDisks(storage.data)
  return (
    <div className="widget-arrays">
      {arrays.slice(0, 2).map((array) => {
        const missing = array.missing ?? 0
        const syncing = ['recover', 'resync', 'reshape', 'check', 'repair'].includes(array.sync)
        const healthy = array.degraded === '0' || array.level === 'raid0'
        const state =
          missing > 0
            ? tr('unavailable_70053813', { v0: missing })
            : syncing
              ? `${tr('widget.syncing')} ${Math.round(array.syncPercent ?? 0)}%`
              : healthy
                ? tr('widget.healthy')
                : tr('widget.degraded')
        const members = array.members.map((kname) => {
          const disk = disks.find((d) => flatten([d]).some((x) => x.kname === kname))
          const sample = telemetry.data?.status.disks.find((item) => item.device === disk?.path)
          const faulty = !!array.memberStates?.[kname]?.includes('faulty')
          // A cached reading is not a current one: say so instead of colouring it as live.
          const asleep = sample?.state === 'sleeping'
          const stale = !diskTemperatureCurrent(sample) || telemetry.isError || !telemetry.data?.available
          return {
            name: disk?.kname ?? kname,
            value: sample?.temperature ?? null,
            faulty,
            old: (asleep && !sample?.sleepTemperature) || stale,
            note: asleep
              ? tr(!stale ? 'disk_asleep_current_reading_fb7f6db1' : 'disk_asleep_last_reading_c6138350')
              : stale
                ? tr('data_is_out_of_date_ea94b7bf')
                : '',
          }
        })
        return (
          <div className="widget-array" key={array.uuid || array.device}>
            <div className="widget-array-head">
              <span>
                <strong>{array.name || array.device}</strong>
                <small>
                  {array.level.toUpperCase()} · {bytes(array.size)}
                </small>
              </span>
              <span
                className={`badge ${missing > 0 || (!healthy && !syncing) ? 'warn' : syncing ? '' : 'ok'}`}
              >
                {state}
              </span>
            </div>
            <div className="widget-array-members">
              {members.map((member) => (
                <span
                  key={member.name}
                  className={
                    member.faulty
                      ? 'tone-crit'
                      : member.value == null || member.old
                        ? 'tone-muted'
                        : `tone-${diskTone(member.value)}`
                  }
                  title={member.note || undefined}
                >
                  <small>{member.name}</small>
                  <b>{member.faulty ? '!' : member.value == null ? '—' : `${Math.round(member.value)}°`}</b>
                  {member.old && member.value != null && <span className="sr-only">{member.note}</span>}
                </span>
              ))}
            </div>
            {members.some((member) => member.old && member.value != null) && (
              <small className="widget-array-note">{tr('last_readings_de14326f')}</small>
            )}
          </div>
        )
      })}
    </div>
  )
}
