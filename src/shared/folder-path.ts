export function cleanFolder(path: string) {
  return path.replace(/\/+$/, '') || (path ? '/' : '')
}

export function withinFolder(path: string, root: string) {
  const base = cleanFolder(root)
  return !!base && (path === base || path.startsWith(base === '/' ? '/' : base + '/'))
}

export function crumbPath(crumbs: string[], index: number) {
  return crumbs
    .slice(0, index + 1)
    .join('/')
    .replace(/^\/\//, '/')
}
