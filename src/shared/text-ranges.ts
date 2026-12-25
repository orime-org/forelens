// Finding words in a text on screen. Both functions are also sent into an agent's page as text (page-bridge.ts), so they
// use nothing from outside themselves.

// Every place the words stand in, as ranges. What is selected across lines has breaks the page's text nodes do not, so
// the two are compared without white space.
export function rangesOf(root: Node, quote: string): Range[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let text = ''
  const at: [Node, number][] = []
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const words = node.textContent ?? ''
    for (let i = 0; i < words.length; i++) {
      if (/\s/.test(words[i]!)) continue
      text += words[i]
      at.push([node, i])
    }
  }
  const words = quote.replace(/\s/g, '')
  const found: Range[] = []
  for (let i = words ? text.indexOf(words) : -1; i >= 0; i = text.indexOf(words, i + words.length)) {
    const range = new Range()
    range.setStart(...at[i]!)
    const [last, end] = at[i + words.length - 1]!
    range.setEnd(last, end + 1)
    found.push(range)
  }
  return found
}

// The box around the selected words themselves. A range over whole paragraphs measures as wide as the page.
export function boxOfWords(range: Range): { right: number; top: number; bottom: number } {
  const root = range.commonAncestorContainer
  const rects: DOMRect[] = []
  const measure = (node: Node): void => {
    const part = new Range()
    part.setStart(node, node === range.startContainer ? range.startOffset : 0)
    part.setEnd(node, node === range.endContainer ? range.endOffset : (node.textContent ?? '').length)
    if (part.toString().trim()) rects.push(...part.getClientRects())
  }
  if (root.nodeType === Node.TEXT_NODE) measure(root)
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (range.intersectsNode(node)) measure(node)
  if (rects.length === 0) return range.getBoundingClientRect()
  return { right: Math.max(...rects.map((r) => r.right)), top: Math.min(...rects.map((r) => r.top)), bottom: Math.max(...rects.map((r) => r.bottom)) }
}
