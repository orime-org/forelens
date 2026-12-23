// Stands in for an agent at work: makes the tool calls listed in e2e-calls.json of the project folder, one after
// another, leaves the answers in e2e-answers.json, reads what the user said meanwhile, and answers with one fixed line.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'

const print = (event) => process.stdout.write(JSON.stringify(event) + '\n')
let unread = ''
process.stdin.setEncoding('utf8').on('data', (chunk) => (unread += chunk))

if (existsSync('e2e-calls.json')) {
  const { mcpServers } = JSON.parse(process.argv[process.argv.indexOf('--mcp-config') + 1])
  const answers = []
  for (const [name, args] of JSON.parse(readFileSync('e2e-calls.json', 'utf8'))) {
    const reply = await fetch(mcpServers.forelens.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: answers.length + 1, method: 'tools/call', params: { name, arguments: args } }) })
    answers.push((await reply.json()).result)
  }
  writeFileSync('e2e-answers.json', JSON.stringify(answers, null, 1))
}
while (!unread.includes('\n')) await new Promise((done) => setTimeout(done, 5))
for (const line of unread.split('\n').filter(Boolean)) print({ ...JSON.parse(line), isReplay: true })
print({ type: 'stream_event', event: { type: 'content_block_start', content_block: { type: 'text' } } })
print({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'E2E_DIRECTOR_REPLY' } } })
print({ type: 'result', subtype: 'success', is_error: false, result: 'E2E_DIRECTOR_REPLY' })
process.exit()
