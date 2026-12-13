import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { modules, type ModuleActivity, type ModuleDefinition } from './module-registry'
import type { ActiveTask } from './active-tasks'

type Report = (module: ModuleDefinition, items: readonly ModuleActivity[]) => void
const Reporter = createContext<Report | null>(null)
const Activity = createContext<ActiveTask[]>([])

export function PhoneActivity({ children }: { children: ReactNode }) {
  const [reports, setReports] = useState<Map<string, ActiveTask[]>>(() => new Map())
  const report = useCallback<Report>((module, items) => {
    const tasks = items.map((item) => ({
      id: item.jobId ? 'job:' + item.jobId : 'module:' + JSON.stringify([module.id, item.id]),
      title: module.title,
      target: '',
      stage: '',
      paused: false,
    }))
    setReports((current) => {
      const previous = current.get(module.id) ?? []
      if (
        previous.length === tasks.length &&
        previous.every((t, i) => t.id === tasks[i].id && t.title === tasks[i].title)
      )
        return current
      const next = new Map(current)
      if (tasks.length) next.set(module.id, tasks)
      else next.delete(module.id)
      return next
    })
  }, [])
  return (
    <Reporter.Provider value={report}>
      <Activity.Provider value={Array.from(reports.values()).flat()}>{children}</Activity.Provider>
    </Reporter.Provider>
  )
}

export function usePhoneActivity() {
  return useContext(Activity)
}

function Indicator({ module, report }: { module: ModuleDefinition; report: Report }) {
  const reportActivity = useCallback(
    (items: readonly ModuleActivity[]) => report(module, items),
    [module, report],
  )
  useEffect(() => () => reportActivity([]), [reportActivity])
  const Component = module.backgroundIndicator!
  return <Component reportActivity={reportActivity} />
}

export function PhoneIndicators() {
  const report = useContext(Reporter)
  return (
    report &&
    modules()
      .filter((m) => m.backgroundIndicator)
      .map((module) => <Indicator key={module.id} module={module} report={report} />)
  )
}
