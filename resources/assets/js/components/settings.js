/**
 * Alpine component: the Settings page.
 *
 * The FTP password is encrypted in the renderer via Electron safeStorage
 * (window.desktop.encryptSecret) before it ever reaches BoxLang — only the
 * ciphertext is persisted. Folder pickers use the native Electron dialog.
 */
import { getJSON, postJSON } from '../lib/api.js';

const EMPTY_CONFIG = {
	ftp: { host: '', port: 2121, user: 'anonymous', passwordSet: false },
	phoneRoots: [],
	pcRoots: [],
	transferDest: '',
	maxFileMB: 0
};

export default function settings () {
	return {
		config: structuredClone( EMPTY_CONFIG ),
		newPassword: '',
		saving: false,
		loaded: false,
		message: '',
		messageType: 'success',

		get hasDesktopBridge () {
			return typeof window !== 'undefined' && !!window.desktop;
		},

		async init () {
			try {
				this.config = await getJSON( '/api/settings' );
				this.loaded = true;
			} catch ( err ) {
				this.flash( 'Could not load settings: ' + err.message, 'danger' );
			}
		},

		// --- phone roots (free-text list) ---
		addPhoneRoot () { this.config.phoneRoots.push( '' ); },
		removePhoneRoot ( i ) { this.config.phoneRoots.splice( i, 1 ); },

		// --- PC roots (folder picker) ---
		removePcRoot ( i ) { this.config.pcRoots.splice( i, 1 ); },
		async addPcRoot () {
			if ( !this.hasDesktopBridge ) {
				this.config.pcRoots.push( '' );
				return;
			}
			const dir = await window.desktop.pickFolder( 'Select a PC folder to scan' );
			if ( dir ) {
				this.config.pcRoots.push( dir );
			}
		},
		async pickTransferDest () {
			if ( !this.hasDesktopBridge ) {
				return;
			}
			const dir = await window.desktop.pickFolder( 'Select the transfer destination folder' );
			if ( dir ) {
				this.config.transferDest = dir;
			}
		},

		async save () {
			this.saving = true;
			this.message = '';
			try {
				// 1. If a new password was typed, encrypt it via the OS keychain first.
				if ( this.newPassword ) {
					if ( !this.hasDesktopBridge ) {
						throw new Error( 'Secure storage is only available in the desktop app.' );
					}
					const available = await window.desktop.isEncryptionAvailable();
					if ( !available ) {
						throw new Error( 'OS secure storage is unavailable on this system.' );
					}
					const cipher = await window.desktop.encryptSecret( this.newPassword );
					await postJSON( '/api/savePassword', { passwordEnc: cipher } );
					this.newPassword = '';
					this.config.ftp.passwordSet = true;
				}

				// 2. Persist the non-secret settings.
				const payload = {
					ftp: {
						host: this.config.ftp.host,
						port: Number( this.config.ftp.port ) || 2121,
						user: this.config.ftp.user
					},
					phoneRoots: this.config.phoneRoots.map( ( r ) => r.trim() ).filter( Boolean ),
					pcRoots: this.config.pcRoots.map( ( r ) => r.trim() ).filter( Boolean ),
					transferDest: this.config.transferDest,
					maxFileMB: Number( this.config.maxFileMB ) || 0
				};
				const res = await postJSON( '/api/saveSettings', payload );
				this.config = res.config;
				this.flash( 'Settings saved.', 'success' );
			} catch ( err ) {
				this.flash( 'Save failed: ' + err.message, 'danger' );
			} finally {
				this.saving = false;
			}
		},

		flash ( msg, type ) {
			this.message = msg;
			this.messageType = type || 'success';
			setTimeout( () => { this.message = ''; }, 4500 );
		}
	};
}
