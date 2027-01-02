import { app, dialog, shell } from 'electron'

// An Apple silicon Mac opens the app for Intel processors too, translated, and then takes minutes for what takes seconds.
// True when the user goes on with it, false when they went to get the other one. Windows has one installer for all.
export async function goesOnTranslated(t: (key: string) => string): Promise<boolean> {
  if (process.platform !== 'darwin' || !app.runningUnderARM64Translation) return true
  const { response } = await dialog.showMessageBox({
    type: 'warning',
    message: t('chip.message'),
    detail: t('chip.detail'),
    buttons: [t('chip.download'), t('chip.goOn')],
    defaultId: 0,
    cancelId: 1,
  })
  if (response === 1) return true
  await shell.openExternal('https://github.com/orime-org/forelens/releases/latest')
  return false
}
