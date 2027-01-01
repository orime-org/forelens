import { describe, expect, it } from 'vitest'
import { colouredAsInModel, withModelOnly } from '../white-colors.js'

const [RED, GREEN, CYAN, PURPLE, ORANGE, BLUE, GREY] = [0xd62728, 0x2ca02c, 0x17becf, 0x9467bd, 0xff7f0e, 0x1f77b4, 0x7f7f7f]
const room = [
  { name: '胡桃木工位桌', color: RED, looks: '胡桃木工位桌' },
  { name: '窗边木背椅', color: GREEN, looks: '窗边木背椅 深蓝布面' },
  { name: '北窗下墙', color: PURPLE, looks: '北窗下墙' },
  { name: '西侧矮柜', color: CYAN, looks: '西侧矮柜' },
]

describe('the colours of the white model in the words of a clip', () => {
  it('are found where they are given to a thing as its own', () => {
    expect(colouredAsInModel('红桌绿椅、橙窗框紫窗下墙青矮柜按窗边工位{{ref:images:2}}。', room)).toEqual(['红桌', '绿椅', '紫窗下墙', '青矮柜'])
    expect(colouredAsInModel('绿色的椅子在窗边', room)).toEqual(['绿色的椅'])
    expect(colouredAsInModel('He sits down on the green office chair.', [{ name: 'office chair', color: GREEN, looks: '' }])).toEqual(['green office chair'])
  })

  it('are left alone where they only point somebody out, and where the thing really has that colour', () => {
    expect(colouredAsInModel('蓝柱阿明{{ref:images:1}}，坐在窗边的椅子上，红柱是小梅。紫块换成一片金黄吐司。', room)).toEqual([])
    expect(colouredAsInModel('灰地面', [{ name: '走廊灰地面', color: GREY, looks: '走廊灰地面' }])).toEqual([])
    expect(colouredAsInModel('深蓝布面的椅子', [{ name: '椅子', color: BLUE, looks: '椅子 深蓝布面' }])).toEqual([])
    expect(colouredAsInModel('橙光照在桌上。他说"那把绿椅"。', [{ name: '桌子', color: ORANGE, looks: '' }, room[1]!])).toEqual([])
  })

  it('are said to stay out of the film, once, with every clip made from a white model', () => {
    const videos = ['renders/s1/0-120-white-abcd1234.mp4']
    const once = withModelOnly({ prompt: '{{ref:videos:1}}定机位。', videos })
    expect(once['prompt']).toContain('一概不进成片')
    expect(withModelOnly(once)).toEqual(once)
    expect(withModelOnly({ prompt: 'a city at night' })).toEqual({ prompt: 'a city at night' })
  })
})
