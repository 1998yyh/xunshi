export type InlineNode =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; children: InlineNode[] }
  | { kind: 'em'; children: InlineNode[] }
  | { kind: 'code'; text: string }
  | { kind: 'link'; text: string; href: string }

export type MarkdownBlock =
  | { kind: 'heading'; key: string; level: 1 | 2 | 3 | 4; children: InlineNode[] }
  | { kind: 'paragraph'; key: string; children: InlineNode[] }
  | { kind: 'list'; key: string; ordered: boolean; items: InlineNode[][] }
  | { kind: 'blockquote'; key: string; lines: InlineNode[][] }
  | { kind: 'table'; key: string; headers: InlineNode[][]; rows: InlineNode[][][] }
  | { kind: 'code'; key: string; language: string; content: string }
  | { kind: 'hr'; key: string }

function sanitizeHref(raw: string): string | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  try {
    const parsed = new URL(trimmed)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null
  } catch {
    return null
  }
}

/** 仅解析安全的结构化行内标记，HTML 标签与非 http(s) 协议一律保留为纯文本。 */
export function parseInline(text: string): InlineNode[] {
  const nodes: InlineNode[] = []
  let i = 0

  const pushText = (chunk: string) => {
    if (!chunk) return
    const last = nodes[nodes.length - 1]
    if (last?.kind === 'text') last.text += chunk
    else nodes.push({ kind: 'text', text: chunk })
  }

  while (i < text.length) {
    if (text[i] === '`') {
      const end = text.indexOf('`', i + 1)
      if (end > i + 1) {
        nodes.push({ kind: 'code', text: text.slice(i + 1, end) })
        i = end + 1
        continue
      }
    }

    if (text.startsWith('**', i)) {
      const end = text.indexOf('**', i + 2)
      if (end > i + 2) {
        nodes.push({ kind: 'strong', children: parseInline(text.slice(i + 2, end)) })
        i = end + 2
        continue
      }
    }

    if (text[i] === '[' ) {
      const closeBracket = text.indexOf(']', i + 1)
      if (closeBracket > i + 1 && text[closeBracket + 1] === '(') {
        const closeParen = text.indexOf(')', closeBracket + 2)
        if (closeParen > closeBracket + 2) {
          const label = text.slice(i + 1, closeBracket)
          const rawUrl = text.slice(closeBracket + 2, closeParen)
          const safeUrl = sanitizeHref(rawUrl)
          if (safeUrl) {
            nodes.push({ kind: 'link', text: label, href: safeUrl })
          } else {
            pushText(label)
          }
          i = closeParen + 1
          continue
        }
      }
    }

    if (text[i] === '*' && text[i + 1] !== '*') {
      const end = text.indexOf('*', i + 1)
      if (end > i + 1) {
        nodes.push({ kind: 'em', children: parseInline(text.slice(i + 1, end)) })
        i = end + 1
        continue
      }
    }

    if (text.startsWith('http://', i) || text.startsWith('https://', i)) {
      const match = /^https?:\/\/[^\s<>()]+/.exec(text.slice(i))
      if (match) {
        let raw = match[0]
        let trailing = ''
        while (/[.,;:!?。，；：！？、]$/.test(raw)) {
          trailing = raw.slice(-1) + trailing
          raw = raw.slice(0, -1)
        }
        const safeUrl = sanitizeHref(raw)
        if (safeUrl) {
          nodes.push({ kind: 'link', text: raw, href: safeUrl })
          pushText(trailing)
          i += match[0].length
          continue
        }
      }
    }

    pushText(text[i]!)
    i++
  }

  return nodes
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim()
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1)
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1)
  return trimmed.split('|').map((cell) => cell.trim())
}

function isTableSeparator(line: string): boolean {
  const cells = splitTableRow(line)
  return cells.length > 0 && cells.every((cell) => /^:?-{2,}:?$/.test(cell))
}

function isTableStart(lines: string[], index: number): boolean {
  const current = lines[index] ?? ''
  const next = lines[index + 1] ?? ''
  if (!current.includes('|') || !next.includes('|')) return false
  return isTableSeparator(next)
}

function isHr(line: string): boolean {
  return /^(?:-{3,}|\*{3,}|_{3,})$/.test(line.trim())
}

function isSpecialLine(lines: string[], index: number): boolean {
  const line = lines[index] ?? ''
  const trimmed = line.trim()
  if (!trimmed) return true
  if (trimmed.startsWith('```')) return true
  if (/^#{1,4}\s+/.test(trimmed)) return true
  if (/^>\s?/.test(trimmed)) return true
  if (/^[-*+]\s+/.test(trimmed)) return true
  if (/^\d+\.\s+/.test(trimmed)) return true
  if (isHr(trimmed)) return true
  if (isTableStart(lines, index)) return true
  return false
}

/** 零 v-html 安全 Markdown 块级解析器，适配 AI 助手回复中的标题、表格、列表与代码片段。 */
export function parseAssistantMarkdown(input: string): MarkdownBlock[] {
  if (!input) return []
  const lines = input.replace(/\r\n/g, '\n').split('\n')
  const blocks: MarkdownBlock[] = []
  let i = 0
  let seq = 0

  while (i < lines.length) {
    const line = lines[i] ?? ''
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    if (trimmed.startsWith('```')) {
      const language = (trimmed.slice(3).trim().split(/\s+/)[0] || 'text').replace(/[^a-zA-Z0-9+#-]/g, '') || 'text'
      const codeLines: string[] = []
      i++
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '')
        i++
      }
      if (i < lines.length) i++
      blocks.push({ kind: 'code', key: `b-${seq++}`, language, content: codeLines.join('\n') })
      continue
    }

    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed)
    if (headingMatch) {
      const level = headingMatch[1]!.length as 1 | 2 | 3 | 4
      blocks.push({ kind: 'heading', key: `b-${seq++}`, level, children: parseInline(headingMatch[2]!.trim()) })
      i++
      continue
    }

    if (isHr(trimmed)) {
      blocks.push({ kind: 'hr', key: `b-${seq++}` })
      i++
      continue
    }

    if (isTableStart(lines, i)) {
      const headers = splitTableRow(line).map((cell) => parseInline(cell))
      i += 2
      const rows: InlineNode[][][] = []
      while (i < lines.length && (lines[i] ?? '').trim().includes('|') && (lines[i] ?? '').trim() !== '') {
        const cells = splitTableRow(lines[i]!)
        const padded = headers.map((_, col) => parseInline(cells[col] ?? ''))
        rows.push(padded)
        i++
      }
      blocks.push({ kind: 'table', key: `b-${seq++}`, headers, rows })
      continue
    }

    if (/^>\s?/.test(trimmed)) {
      const quoteLines: InlineNode[][] = []
      while (i < lines.length && /^>\s?/.test((lines[i] ?? '').trim())) {
        quoteLines.push(parseInline((lines[i] ?? '').trim().replace(/^>\s?/, '')))
        i++
      }
      blocks.push({ kind: 'blockquote', key: `b-${seq++}`, lines: quoteLines })
      continue
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: InlineNode[][] = []
      while (i < lines.length && /^[-*+]\s+/.test((lines[i] ?? '').trim())) {
        items.push(parseInline((lines[i] ?? '').trim().replace(/^[-*+]\s+/, '')))
        i++
      }
      blocks.push({ kind: 'list', key: `b-${seq++}`, ordered: false, items })
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: InlineNode[][] = []
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        items.push(parseInline((lines[i] ?? '').trim().replace(/^\d+\.\s+/, '')))
        i++
      }
      blocks.push({ kind: 'list', key: `b-${seq++}`, ordered: true, items })
      continue
    }

    const paragraphLines: string[] = []
    while (i < lines.length && !isSpecialLine(lines, i)) {
      paragraphLines.push((lines[i] ?? '').trim())
      i++
    }
    if (paragraphLines.length) {
      blocks.push({ kind: 'paragraph', key: `b-${seq++}`, children: parseInline(paragraphLines.join('\n')) })
    } else {
      blocks.push({ kind: 'paragraph', key: `b-${seq++}`, children: parseInline(trimmed) })
      i++
    }
  }

  return blocks
}
