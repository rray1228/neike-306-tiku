function tableCells(line) {
  const row = line?.trim()
  if (!row?.startsWith('|') || !row.endsWith('|')) return null
  const cells = row.slice(1, -1).split(/(?<!\\)\|/).map(cell => cell.trim().replaceAll('\\|', '|'))
  return cells.length > 1 ? cells : null
}

export function explanationBlocks(text) {
  if (!text.includes('|')) return [{ text }]
  const lines = text.split(/\r?\n/)
  const blocks = []
  let paragraphStart = 0

  function addParagraph(end) {
    const content = lines.slice(paragraphStart, end).join('\n').trim()
    if (content) blocks.push({ text: content })
  }

  for (let index = 0; index < lines.length; index++) {
    const header = tableCells(lines[index])
    if (!header) continue
    const separator = tableCells(lines[index + 1])
    if (separator?.length !== header.length || !separator.every(cell => /^:?-{3,}:?$/.test(cell))) continue

    const rows = []
    let end = index + 2
    let row = tableCells(lines[end])
    while (row?.length === header.length) {
      rows.push(row)
      row = tableCells(lines[++end])
    }
    if (!rows.length || row) continue

    addParagraph(index)
    blocks.push({ header, rows })
    paragraphStart = end
    index = end - 1
  }

  if (!blocks.length) return [{ text }]
  addParagraph(lines.length)
  return blocks
}
