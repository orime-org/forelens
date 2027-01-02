// Stands in for an agent at work: makes the tool calls listed in e2e-calls.json of the project folder, one after
// another, leaves the answers in e2e-answers.json, reads what the user said meanwhile, and answers with one fixed line.
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'

const print = (event) => process.stdout.write(JSON.stringify(event) + '\n')
let unread = ''
process.stdin.setEncoding('utf8').on('data', (chunk) => (unread += chunk))

const { mcpServers } = JSON.parse(process.argv[process.argv.indexOf('--mcp-config') + 1])
const told = readFileSync(process.argv[process.argv.indexOf('--append-system-prompt-file') + 1], 'utf8')
const callTool = async (id, name, args) => {
  const reply = await fetch(mcpServers.forelens.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } }) })
  return (await reply.json()).result
}
if (told.startsWith('You judge ')) {
  // Asked to judge something: everything holds, or the first thing does not while e2e-severe is there. Whoever looks at
  // what is their own finds nothing: the user is asked only about what somebody with no part in it found.
  while (!unread.includes('\n')) await new Promise((done) => setTimeout(done, 5))
  const { message } = JSON.parse(unread.split('\n')[0])
  const asked = typeof message.content === 'string' ? message.content : message.content.map((c) => c.text ?? '').join('\n')
  const severe = existsSync('e2e-severe') && !/^You judge (yourself|what is yours|a scene of a film as its director)/.test(told)
  await callTool(1, 'judge', { verdicts: [...asked.matchAll(/^(\d+)\. /gm)].map((m, i) => severe && i === 0 ? { n: Number(m[1]), noticed: 'The bag is another one', found: 'two bags', holds: false, weight: 'severe', mend: 'one bag' } : { n: Number(m[1]), found: 'as written', holds: true }),
    // The actor of a scene in 3D has an idea of their own.
    ...(asked.includes('Its shots as they stand in 3D') ? { proposals: ['Shot 1: nearer, so that my face is seen'] } : {}),
  })
} else if (existsSync('e2e-calls.json')) {
  const answers = []
  const calls = JSON.parse(readFileSync('e2e-calls.json', 'utf8'))
  // Once: a turn of its own that follows, about something that was finished, makes them no second time.
  rmSync('e2e-calls.json')
  for (const [name, args] of calls) {
    // `next`: the calls the run after this one makes, such as the job it starts in the background.
    if (name === 'next') {
      writeFileSync('e2e-calls.json', JSON.stringify(args))
      continue
    }
    // `say`: words of its reply, before it goes on; `until`: goes on once that file is there.
    if (name === 'say') {
      print({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } })
      print({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: args } } })
      continue
    }
    if (name === 'until') {
      while (!existsSync(args)) await new Promise((done) => setTimeout(done, 20))
      continue
    }
    answers.push(await callTool(answers.length + 1, name, args))
  }
  writeFileSync('e2e-answers.json', JSON.stringify(answers, null, 1))
}
while (!unread.includes('\n')) await new Promise((done) => setTimeout(done, 5))
for (const line of unread.split('\n').filter(Boolean)) print({ ...JSON.parse(line), isReplay: true })
print({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } })
print({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'E2E_DIRECTOR_REPLY' } } })
print({ type: 'result', subtype: 'success', is_error: false, result: 'E2E_DIRECTOR_REPLY' })
process.exit()
