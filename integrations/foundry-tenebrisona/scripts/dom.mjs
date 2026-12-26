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
