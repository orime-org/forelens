import { BrowserWindow, Menu, type MenuItemConstructorOptions } from 'electron'
import type { Locale } from '../shared/locales.js'
import { textFor } from './text.js'

// The macOS menu bar in the interface language; Windows and Linux show no menu bar, the window has its own toolbar.
export function setAppMenu(language: Locale | null): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  const t = textFor(language)
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'ForeLens',
      submenu: [
        { label: t('menu.about'), click: () => BrowserWindow.getAllWindows()[0]?.webContents.send('about:show') },
        { type: 'separator' },
        { role: 'hide', label: t('menu.hide') },
        { role: 'hideOthers', label: t('menu.hideOthers') },
        { role: 'unhide', label: t('menu.showAll') },
        { type: 'separator' },
        { role: 'quit', label: t('menu.quit') },
      ],
    },
    {
      label: t('menu.edit'),
      submenu: [
        { role: 'undo', label: t('menu.undo') },
        { role: 'redo', label: t('menu.redo') },
        { type: 'separator' },
        { role: 'cut', label: t('menu.cut') },
        { role: 'copy', label: t('menu.copy') },
        { role: 'paste', label: t('menu.paste') },
        { role: 'selectAll', label: t('menu.selectAll') },
      ],
    },
    {
      label: t('menu.window'),
      submenu: [
        { role: 'minimize', label: t('menu.minimize') },
        { role: 'close', label: t('menu.close') },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}
