import { expect, it } from 'vitest'
import { isPublicWebAddress, resultAddress, speaksOf } from '../web-address.js'

it('opens public pages only', () => {
  for (const ok of ['https://en.wikipedia.org/wiki/Film_noir', 'http://8.8.8.8/', 'https://[2606:4700::1111]/', 'https://100.200.1.1/', 'wss://example.com/'])
    expect(isPublicWebAddress(ok), ok).toBe(true)
  const no = [
    'http://localhost:3000/',
    'http://127.0.0.1/',
    'http://2130706433/',
    'http://0x7f.1/',
    'http://10.0.0.2/',
    'http://172.20.1.1/',
    'http://192.168.1.1/',
    'http://169.254.169.254/latest',
    'http://100.64.0.1/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://[fd00::1]/',
    'http://router/',
    'http://nas.local/',
    'http://localhost./',
    'file:///etc/passwd',
    'chrome://settings',
    'not an address',
  ]
  for (const address of no) expect(isPublicWebAddress(address), address).toBe(false)
})

it('takes the real address out of a Bing result', () => {
  const real = 'https://example.com/黑色电影?a=1'
  const u = Buffer.from(real, 'utf8').toString('base64url')
  expect(resultAddress(`https://www.bing.com/ck/a?!&&p=abc&u=a1${u}&ntb=1`)).toBe(real)
  expect(resultAddress('https://example.com/?u=a1xyz')).toBe('https://example.com/?u=a1xyz')
})

it('tells made-up search results from real ones by the words searched for', () => {
  expect(speaksOf('便利店 夜景 布光', ['Effects of insecticides on frit fly'])).toBe(false)
  expect(speaksOf('便利店 夜景 布光', ['Effects of insecticides', '深夜便利店怎么拍'])).toBe(true)
  expect(speaksOf('Nighthawks lighting', ['Edward Hopper: NIGHTHAWKS'])).toBe(true)
})
