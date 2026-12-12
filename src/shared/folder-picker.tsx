import { cleanFolder, withinFolder, crumbPath } from './folder-path'
import type { components } from '../api/schema'
import { useState, useEffect, useRef, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as Dialog from '@radix-ui/react-dialog'
import { mdiChevronDown, mdiFolderOutline, mdiArrowUp, mdiChevronRight, mdiClose, mdiHarddisk } from '@mdi/js'
import { managed } from '../app/operations'
import { tr } from '../i18n'
import { serverText } from '../i18n/server'
import { Button, DialogContent, Icon, Notice } from './ui'

type FolderPolicy = 'share' | 'home' | 'mount' | 'data' | 'personal'
type FolderRow = { name: string; path: string; reason?: string }
type Folders = components['schemas']['FolderLocations']

type ModuleFolderSource = {
  id: string
  list: (path: string) => Promise<{ roots?: FolderRow[]; folders: FolderRow[]; selectable: boolean }>
}
type ModuleProps = {
  source: ModuleFolderSource
  path: string
  onNavigate: (path: string) => void
  onChoose: (path: string) => void
  unavailable: string
  children?: ReactNode
}

function useFolders(policy: FolderPolicy, path: string, enabled: boolean, source?: ModuleFolderSource) {
  return useQuery<{ roots?: (string | FolderRow)[]; folders: FolderRow[]; selectable?: boolean }>({
    queryKey: source ? ['folder-picker', 'module', source.id, path] : ['folder-picker', policy, path],
    queryFn: () => (source ? source.list(path) : managed<Folders>(`${policy}-folders`, undefined, path)),
    enabled,
    ...(source && { retry: false }),
  })
}

export function ModuleFolderPicker(props: ModuleProps) {
  const locations = useFolders('share', '', true, props.source)
  if (locations.error)
    return (
      <>
        <Notice error>{locations.error.message}</Notice>
        <Button type="button" onClick={() => void locations.refetch()}>
          {tr('retry_9e506acb')}
        </Button>
      </>
    )
  if (!locations.data) return <Notice>{tr('loading_interface_f69ec4bd')}</Notice>
  return (
    <Picker
      onChoose={props.onChoose}
      module={props}
      locations={locations.data.roots ?? []}
      checking={locations.isFetching}
    />
  )
}

function FolderBranch({
  source,
  node,
  selected,
  policy,
  choose,
  root = false,
}: {
  source?: ModuleFolderSource
  node: FolderRow
  selected: string
  policy: FolderPolicy
  choose: (path: string) => void
  root?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  useEffect(() => {
    if (withinFolder(selected, node.path)) setExpanded(true)
  }, [selected, node.path])
  const data = useFolders(policy, node.path, expanded && !node.reason, source)
  const title = root && node.name === 'Home' ? tr('picker.home') : node.name
  return (
    <li>
      <div className="folder-tree-row" data-selected={selected === node.path}>
        <Button
          type="button"
          aria-expanded={expanded}
          title={`${tr(expanded ? 'picker.collapse' : 'picker.expand')} · ${title}`}
          disabled={!!node.reason}
          onClick={() => setExpanded(!expanded)}
        >
          <Icon path={expanded ? mdiChevronDown : mdiChevronRight} size={16} />
        </Button>
        <button
          type="button"
          title={node.reason ? serverText(node.reason) : node.path}
          disabled={!!node.reason}
          onClick={() => {
            choose(node.path)
            setExpanded(true)
          }}
        >
          <Icon path={root ? mdiHarddisk : mdiFolderOutline} size={18} />
          <span>{title}</span>
        </button>
      </div>
      {expanded && !node.reason && (
        <ul>
          {data.isPending && <li>{tr('loading_interface_f69ec4bd')}</li>}
          {data.error && (
            <li>
              <Notice error>{data.error.message}</Notice>
            </li>
          )}
          {data.data?.folders.map((child) => (
            <FolderBranch
              source={source}
              key={child.path}
              node={child}
              selected={selected}
              policy={policy}
              choose={choose}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

type PickerProps = {
  onChoose: (path: string) => void
  policy?: FolderPolicy
  newFolder?: boolean
  defaultName?: string
  initialPath?: string
  hint?: string
}
export function FolderPicker(props: PickerProps) {
  return <Picker {...props} />
}

function Picker({
  module,
  locations,
  checking,
  onChoose,
  policy = 'share',
  newFolder = false,
  defaultName = '',
  initialPath = '',
  hint,
}: PickerProps & {
  module?: ModuleProps
  locations?: (string | FolderRow)[]
  checking?: boolean
}) {
  const volumes = useRef<HTMLButtonElement>(null)
  const controlled = !!module
  useEffect(() => {
    if (controlled) volumes.current?.focus()
  }, [controlled])
  const [current, navigate] = useState(initialPath)
  const path = cleanFolder(module?.path ?? current)
  const setPath = module?.onNavigate ?? navigate
  const [name, setName] = useState(defaultName)
  const mountChoice = policy === 'mount' && newFolder
  const [createFolder, setCreateFolder] = useState(newFolder && policy !== 'mount')
  function findRoot(roots: (string | FolderRow)[]) {
    return roots
      .map((row) => (typeof row === 'string' ? { name: row, path: row } : row))
      .filter((r) => withinFolder(path, r.path))
      .sort((a, b) => b.path.length - a.path.length)[0]
  }
  const moduleRoots = locations?.map((row) =>
    typeof row === 'string' ? cleanFolder(row) : { ...row, path: cleanFolder(row.path) },
  )
  const allowed = findRoot(moduleRoots ?? [])
  const blocked = !!module && !!path && (!allowed || !!allowed.reason)
  const data = useFolders(policy, path, !module || (!!path && !blocked), module?.source)
  const roots = (moduleRoots ?? data.data?.roots ?? []).map((row) =>
    typeof row === 'string' ? { name: row, path: row } : row,
  )
  const rows = path ? (blocked || (module && data.error) ? [] : (data.data?.folders ?? [])) : roots
  const root = module ? allowed : findRoot(roots)
  const approved =
    !module ||
    (!!path && !blocked && !checking && !data.isFetching && !data.error && data.data?.selectable === true)
  const crumbs = root ? [root.path, ...path.slice(root.path.length).split('/').filter(Boolean)] : []
  const validName =
    !!name.trim() &&
    name === name.trim() &&
    !/[\/\x00-\x1f\x7f]/.test(name) &&
    !['.', '..', 'lost+found'].includes(name)
  const collision = createFolder && rows.some((row) => row.name === name)
  const destination = path && createFolder ? (path === '/' ? '' : path) + '/' + name : path
  return (
    <div className="folder-picker">
      {mountChoice && (
        <label className="field">
          {tr('ui.mountFolderMode')}
          <select
            value={createFolder ? 'new' : 'existing'}
            onChange={(event) => setCreateFolder(event.target.value === 'new')}
          >
            <option value="existing">{tr('ui.existingFolder')}</option>
            <option value="new">{tr('ui.createSubfolder')}</option>
          </select>
        </label>
      )}
      <div className="folder-picker-heading">
        <Button
          type="button"
          title={tr('ui.up')}
          disabled={!path}
          onClick={() =>
            setPath(
              (module && !root) || root?.path === path
                ? ''
                : path.slice(0, path.lastIndexOf('/')) || (root?.path === '/' ? '/' : ''),
            )
          }
        >
          <Icon path={mdiArrowUp} />
        </Button>
        <nav className="folder-breadcrumbs" aria-label={tr('ui.folderLocation')}>
          <button ref={volumes} type="button" onClick={() => setPath('')}>
            {tr('ui.volumes')}
          </button>
          {crumbs.map((crumb, index) => (
            <span key={index}>
              <Icon path={mdiChevronRight} size={14} />
              <button type="button" onClick={() => setPath(crumbPath(crumbs, index))}>
                {crumb}
              </button>
            </span>
          ))}
        </nav>
      </div>
      {(policy === 'home' || hint) && (
        <p className="folder-policy-hint">{hint ?? tr('ui.homeLocationPolicy')}</p>
      )}
      {module && path && (blocked || (data.isSuccess && !data.isFetching && !approved && !checking)) && (
        <Notice error>{module.unavailable}</Notice>
      )}
      {!blocked && data.isPending && <Notice>{tr('loading_interface_f69ec4bd')}</Notice>}
      {!blocked && data.error && (
        <>
          <Notice error>{data.error.message}</Notice>
          {module && (
            <Button type="button" disabled={data.isFetching} onClick={() => void data.refetch()}>
              {tr('retry_9e506acb')}
            </Button>
          )}
        </>
      )}
      <div className="folder-picker-columns">
        <nav className="folder-picker-tree" aria-label={tr('picker.locations')}>
          <strong>{tr('picker.locations')}</strong>
          <ul>
            {roots.map((root) => (
              <FolderBranch
                source={module?.source}
                key={root.path}
                node={root}
                selected={path}
                policy={policy}
                choose={setPath}
                root
              />
            ))}
          </ul>
        </nav>
        <ul className="folder-picker-list">
          {rows.map((row) => (
            <li key={row.path}>
              <button type="button" disabled={!!row.reason} onClick={() => setPath(row.path)}>
                <Icon path={path ? mdiFolderOutline : mdiHarddisk} />
                <span>
                  <strong>{row.name}</strong>
                  {row.reason && <small>{serverText(row.reason)}</small>}
                </span>
                {!row.reason && <Icon path={mdiChevronRight} size={18} />}
              </button>
            </li>
          ))}
          {!data.isPending && !data.error && !rows.length && (
            <li className="folder-empty">{tr('ui.noSubfolders')}</li>
          )}
        </ul>
      </div>
      {createFolder && (
        <label className="field">
          {tr('folder_name_198ad630')}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!name && (!validName || collision)}
            maxLength={255}
          />
          {name && !validName && (
            <small className="error-text">
              {tr('enter_a_folder_name_without_slashes_and_are_not_al_83215286')}
            </small>
          )}
          {collision && <small className="error-text">{tr('ui.folderExists')}</small>}
        </label>
      )}
      {module?.children && path && !blocked && data.data?.selectable === true && (
        <div key={JSON.stringify([module.source.id, path])} hidden={!approved} inert={!approved}>
          {module.children}
        </div>
      )}
      <div className="folder-picker-footer">
        <span>{destination || tr('ui.chooseFolder')}</span>
        <Button
          type="button"
          className="primary"
          disabled={
            !approved ||
            !path ||
            data.isPending ||
            !!data.error ||
            (createFolder && (!validName || collision))
          }
          onClick={() => onChoose(destination)}
        >
          {tr('ui.selectFolder')}
        </Button>
      </div>
    </div>
  )
}

export function FolderField({
  label,
  value,
  onChange,
  policy = 'share',
  newFolder = false,
  defaultName,
  disabled = false,
  optional = false,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  policy?: FolderPolicy
  newFolder?: boolean
  defaultName?: string
  disabled?: boolean
  optional?: boolean
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="folder-field">
      <span className="field-label">{label}</span>
      <div className="folder-field-control">
        <button
          type="button"
          className="folder-field-trigger"
          disabled={disabled}
          aria-label={label}
          onClick={() => setOpen(true)}
        >
          <Icon path={mdiFolderOutline} />
          <span>{value || tr(optional ? 'ui.defaultLocation' : 'ui.chooseFolder')}</span>
          <Icon path={mdiChevronRight} size={18} />
        </button>
        {optional && value && (
          <Button
            type="button"
            title={tr('ui.defaultLocation')}
            disabled={disabled}
            onClick={() => onChange('')}
          >
            <Icon path={mdiClose} />
          </Button>
        )}
      </div>
      <Dialog.Root open={open} onOpenChange={setOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay folder-picker-overlay" />
          <DialogContent
            className="settings-dialog folder-picker-dialog"
            header={
              <>
                {' '}
                <div className="dialog-heading">
                  <Dialog.Title>{label}</Dialog.Title>
                </div>
                <Dialog.Description>
                  {tr(
                    policy === 'mount' && newFolder
                      ? 'ui.mountFolderDestination'
                      : newFolder
                        ? 'ui.newFolderDestination'
                        : 'ui.chooseFolder',
                  )}
                </Dialog.Description>{' '}
              </>
            }
            variant="form"
            intent="edit"
            dirty={false}
          >
            <FolderPicker
              initialPath={newFolder ? '' : value}
              policy={policy}
              newFolder={newFolder}
              defaultName={defaultName ?? value.split('/').filter(Boolean).at(-1) ?? ''}
              onChoose={(path) => {
                onChange(path)
                setOpen(false)
              }}
            />
          </DialogContent>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
