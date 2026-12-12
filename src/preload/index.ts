import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('forelens', { version: 1 })
