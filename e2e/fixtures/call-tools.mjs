// Stands in for an agent at work: makes the tool calls listed in e2e-calls.json of the project folder, one after
// another, and leaves the answers in e2e-answers.json.
import { readFileSync, writeFileSync } from 'node:fs'

const { mcpServers } = JSON.parse(process.argv[process.argv.indexOf('--mcp-config') + 1])
const answers = []
for (const [name, args] of JSON.parse(readFileSync('e2e-calls.json', 'utf8'))) {
  const reply = await fetch(mcpServers.forelens.url, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: answers.length + 1, method: 'tools/call', params: { name, arguments: args } }) })
  answers.push((await reply.json()).result)
}
writeFileSync('e2e-answers.json', JSON.stringify(answers, null, 1))
