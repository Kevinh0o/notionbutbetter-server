// Project an acyclic tree. Every replica drops the edge from the smallest ID in each cycle.
export function effectiveParents (nodes) {
  const parents = new Map()
  for (const [id, node] of nodes) {
    const parent = node.has('placement') ? node.get('placement')[0] : node.get('parent')
    parents.set(id, nodes.has(parent) ? parent : null)
  }
  const visited = new Set()
  for (const id of parents.keys()) {
    const path = new Map()
    let cursor = id
    while (cursor !== null && !visited.has(cursor) && !path.has(cursor)) {
      path.set(cursor, path.size)
      cursor = parents.get(cursor)
    }
    if (path.has(cursor)) {
      const start = path.get(cursor)
      const cut = [...path].filter(([, index]) => index >= start).map(([node]) => node).sort()[0]
      parents.set(cut, null)
    }
    for (const item of path.keys()) visited.add(item)
  }
  return parents
}
