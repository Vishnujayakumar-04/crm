const { app, BrowserWindow, Menu, shell, ipcMain, nativeTheme } = require('electron')
const path = require('path')
const fs = require('fs')

// Ensure single application instance
const gotTheLock = app.requestSingleInstanceLock()
if (!gotTheLock) {
  app.quit()
}

let mainWindow = null

function getDistIndexPath() {
  return path.join(__dirname, '../frontend/dist/index.html')
}

function getAppIconPath() {
  // frontend/public is copied into frontend/dist at build time
  const builtIcon = path.join(__dirname, '../frontend/dist/icons/icon-512.png')
  if (fs.existsSync(builtIcon)) return builtIcon
  return path.join(__dirname, '../frontend/public/icons/icon-512.png')
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 1024,
    minHeight: 680,
    // Match the app's paper colour so resizing never flashes the wrong shade
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0E1211' : '#F4F5F2',
    show: false,
    title: 'Portfolio CRM',
    icon: getAppIconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })

  // Prevent white flash during initial page load
  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  // Open external links in user's default browser instead of Electron window
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https:') || url.startsWith('http:')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  // Build clean application menu
  const menuTemplate = [
    {
      label: 'File',
      submenu: [
        {
          label: 'Reload Dashboard',
          accelerator: 'CmdOrCtrl+R',
          click: () => mainWindow.reload()
        },
        { type: 'separator' },
        {
          label: 'Exit',
          accelerator: 'Alt+F4',
          click: () => app.quit()
        }
      ]
    },
    {
      label: 'View',
      submenu: [
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(process.env.NODE_ENV === 'development' || !app.isPackaged
          ? [{ role: 'toggleDevTools' }]
          : [])
      ]
    },
    {
      label: 'Help',
      submenu: [
        {
          label: 'About Portfolio CRM',
          click: () => {
            const { dialog } = require('electron')
            dialog.showMessageBox(mainWindow, {
              type: 'info',
              title: 'Portfolio CRM',
              message: 'Portfolio CRM v1.0.0',
              detail: 'Personal Wealth & Investment Manager\nIntegrated with Supabase Cloud sync.\nDesktop edition built with Electron & React.'
            })
          }
        }
      ]
    }
  ]

  const menu = Menu.buildFromTemplate(menuTemplate)
  Menu.setApplicationMenu(menu)

  const isDev = process.env.NODE_ENV === 'development' || process.argv.includes('--dev')

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173').catch(() => {
      // Fallback to local dist file if dev server is unreachable
      mainWindow.loadFile(getDistIndexPath())
    })
  } else {
    mainWindow.loadFile(getDistIndexPath())
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

app.on('second-instance', () => {
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  }
})

app.whenReady().then(() => {
  createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow()
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
