import { app, BrowserWindow, ipcMain, Menu, Tray } from 'electron';
import log from './logger';
import { loadRecentDirs } from './recentDirs';

const SHOW_WINDOW_OFFSET = 30;

function showWindows() {
  const windows = BrowserWindow.getAllWindows();

  if (windows.length === 0) {
    log.info('No windows are open, creating a new one...');
    const recentDirs = loadRecentDirs();
    const openDir = recentDirs.length > 0 ? recentDirs[0] : null;
    ipcMain.emit('create-chat-window', {}, undefined, openDir);
    return;
  }

  windows.forEach((win, index) => {
    const bounds = win.getBounds();
    win.setBounds({
      x: bounds.x + SHOW_WINDOW_OFFSET * index,
      y: bounds.y + SHOW_WINDOW_OFFSET * index,
      width: bounds.width,
      height: bounds.height,
    });

    if (!win.isVisible()) {
      win.show();
    }

    win.focus();
  });
}

export function setTrayMenu(tray: Tray) {
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Show Window', click: showWindows },
      { type: 'separator' },
      { label: 'Quit', click: () => app.quit() },
    ])
  );
}
