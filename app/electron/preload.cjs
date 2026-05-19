/**
 * Preload bridge
 * --------------
 * Exposes a minimal, safe `window.desktop` API to the BoxLang-served renderer.
 * Used for things the web layer cannot do itself:
 *   - encrypt / decrypt the FTP password via the OS keychain (safeStorage)
 *   - the native folder picker
 *   - revealing a file in the OS file manager
 *
 * contextIsolation is on, so nothing here leaks Node into the page.
 */
const { contextBridge, ipcRenderer } = require( 'electron' );

contextBridge.exposeInMainWorld( 'desktop', {
	// --- OS-keychain-backed secret handling (Electron safeStorage) ---
	isEncryptionAvailable : () => ipcRenderer.invoke( 'secure:available' ),
	encryptSecret         : ( plain ) => ipcRenderer.invoke( 'secure:encrypt', plain ),
	decryptSecret         : ( base64 ) => ipcRenderer.invoke( 'secure:decrypt', base64 ),

	// --- native dialogs / OS integration ---
	pickFolder : ( title ) => ipcRenderer.invoke( 'dialog:pickFolder', title ),
	revealPath : ( targetPath ) => ipcRenderer.invoke( 'shell:reveal', targetPath )
} );
