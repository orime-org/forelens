import { isValidElement, memo, useEffect, useMemo, useRef, useState, type JSX, type ReactNode } from 'react'
import { Check, Copy } from 'lucide-react'
import type { Translate } from '../i18n.js'
import Markdown, { type Components, type Options } from 'react-markdown'
import remarkCjkFriendly from 'remark-cjk-friendly'
import remarkGfm from 'remark-gfm'
import { useOpenLink } from './MadeFiles.js'

// Links in a reply point at files of the project or the web. One that cannot be opened says why beside it.
function ChatLink({ href, children, t }: { href?: string | undefined; children?: ReactNode | undefined; t: Translate }): JSX.Element {
  const [problem, open] = useOpenLink()
  return (
    <>
      <a
        href={href}
        onClick={(event) => {
          event.preventDefault()
          if (href) open(href)
        }}
      >
        {children}
      </a>
      {problem && <span className="hint"> {t(problem)}</span>}
    </>
  )
}

// What the agent called a block of text: the words after the fence that opens it. `text` says nothing about it.
function blockName(block: ReactNode): string | null {
  if (!isValidElement<{ className?: string; node?: { data?: { meta?: string | null } } }>(block)) return null
  const first = /language-(\S+)/.exec(block.props.className ?? '')?.[1]
  return first && !/^(text|txt|plaintext)$/i.test(first) ? [first, block.props.node?.data?.meta].filter(Boolean).join(' ') : null
}

// Text an agent sets apart to be taken as it is, such as a prompt or a command: what it is and a copy button in a bar
// on top, the text under it wrapped to the panel and copied whole.
function CodeBlock({ children, t }: { children?: ReactNode | undefined; t: Translate }): JSX.Element {
  const box = useRef<HTMLPreElement>(null)
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 1500)
    return () => clearTimeout(timer)
  }, [copied])
  return (
    <div className="code-block">
      <div className="code-block-bar">
        <span>{blockName(children) ?? t('chat.textBlock')}</span>
        <button
          className="icon-button"
          data-testid="copy-block"
          title={t(copied ? 'chat.copied' : 'chat.copy')}
          onClick={() => void navigator.clipboard.writeText((box.current?.textContent ?? '').trimEnd()).then(() => setCopied(true))}
        >
          {copied ? <Check /> : <Copy />}
        </button>
      </div>
      <pre ref={box}>{children}</pre>
    </div>
  )
}

// Made once: a link made anew on every render would forget what it says.
export const useLinks = (t: Translate): Components =>
  useMemo(
    () => ({
      a: (link) => (
        <ChatLink href={link.href} t={t}>
          {link.children}
        </ChatLink>
      ),
      img: (picture) => (
        <ChatLink href={typeof picture.src === 'string' ? picture.src : undefined} t={t}>
          {picture.alt || picture.src}
        </ChatLink>
      ),
      pre: (block) => <CodeBlock t={t}>{block.children}</CodeBlock>,
    }),
    [t],
  )

// Bold and italics are found beside Chinese, Japanese and Korean punctuation too, where plain Markdown shows the stars.
// A long chat holds hundreds of these, and only the one being written changes.
export const ChatMarkdown = memo(function ChatMarkdown({
  links,
  text,
  rehypePlugins,
}: { links: Components; text: string } & Pick<Options, 'rehypePlugins'>): JSX.Element {
  return (
    <Markdown remarkPlugins={[remarkGfm, remarkCjkFriendly]} rehypePlugins={rehypePlugins} components={links}>
      {text}
    </Markdown>
  )
})
