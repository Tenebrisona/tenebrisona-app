/** An element with its attributes and what is inside. Text never becomes HTML. */
export function make(tag, attributes = {}, ...children) {
  const node = document.createElement(tag)
  for (const [name, value] of Object.entries(attributes)) {
    if (value === true) node.setAttribute(name, '')
    else if (value !== false && value !== undefined) node.setAttribute(name, value)
  }
  node.append(...children)
  return node
}

export const icon = (name) => make('i', { class: `fa-solid ${name}`, 'aria-hidden': 'true' })

/** Writes only what changed: a node that is written again may lose the focus, and a reader says it again. */
export function write(node, text) {
  if (node.textContent !== String(text)) node.textContent = text
}

/**
 * Rows that are made once for each item and change in place. `create` returns `{ node, update }`. A row moves only when
 * the order changes, so the one with the focus of the keyboard stays.
 */
export function createRows(container, create) {
  const rows = new Map()
  return (items) => {
    const kept = new Set(items.map(({ id }) => id))
    for (const [id, { node }] of rows) {
      if (kept.has(id)) continue
      node.remove()
      rows.delete(id)
    }
    items.forEach((item, index) => {
      if (!rows.has(item.id)) rows.set(item.id, create(item))
      const { node, update } = rows.get(item.id)
      update(item, index)
      if (container.children[index] !== node) container.insertBefore(node, container.children[index] ?? null)
    })
  }
}

/** The choices of a list. Writing them again would close it while it is open, so it only happens when they change. */
export function fillSelect(select, options, chosen = select.value) {
  const key = JSON.stringify(options)
  if (select.dataset.key === key) return
  select.dataset.key = key
  const groups = new Map()
  const nodes = []
  for (const { value, label, group } of options) {
    const option = make('option', { value, selected: String(value) === String(chosen) }, label)
    if (group === undefined) {
      nodes.push(option)
      continue
    }
    if (!groups.has(group)) {
      groups.set(group, make('optgroup', { label: group }))
      nodes.push(groups.get(group))
    }
    groups.get(group).append(option)
  }
  select.replaceChildren(...nodes)
}
