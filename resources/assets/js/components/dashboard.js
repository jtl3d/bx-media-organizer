/**
 * Alpine component: the main dashboard.
 * Shows at-a-glance stats and drives the Rescan PC / Rescan Phone jobs.
 */
import { getJSON, postJSON } from '../lib/api.js';
import { compose } from '../lib/compose.js';
import { jobRunnerMixin } from './jobRunner.js';

export default function dashboard () {
	return compose( jobRunnerMixin(), {

		stats: null,
		statsError: '',
		actionError: '',

		async init () {
			await this.loadStats();
			await this.reattachJob();
		},

		async loadStats () {
			try {
				this.stats = await getJSON( '/api/stats' );
				this.statsError = '';
			} catch ( err ) {
				this.statsError = err.message;
			}
		},

		/** If a scan is already running (e.g. user navigated away and back), re-attach. */
		async reattachJob () {
			try {
				const jobs = await getJSON( '/api/jobs' );
				const running = jobs.find( ( j ) =>
					j.status === 'running' && ( j.type === 'pcScan' || j.type === 'phoneScan' ) );
				if ( running ) {
					this.job = running;
					this.trackJob( running.id, () => this.loadStats() );
				}
			} catch ( err ) {
				/* best-effort — ignore */
			}
		},

		async rescanPc () {
			this.actionError = '';
			try {
				const res = await postJSON( '/api/rescanPc' );
				if ( !res.ok ) {
					this.actionError = res.error || 'Could not start the PC scan.';
					if ( res.jobId ) {
						this.trackJob( res.jobId, () => this.loadStats() );
					}
					return;
				}
				this.job = null;
				this.trackJob( res.jobId, () => this.loadStats() );
			} catch ( err ) {
				this.actionError = err.message;
			}
		},

		async rescanPhone () {
			this.actionError = '';
			try {
				// The FTP password is decrypted renderer-side via Electron safeStorage,
				// then sent (over localhost only) for this scan — never persisted.
				let password = '';
				const cipher = await getJSON( '/api/ftpPasswordCipher' );
				if ( cipher.passwordEnc ) {
					if ( !window.desktop ) {
						throw new Error( 'Secure storage is only available in the desktop app.' );
					}
					password = await window.desktop.decryptSecret( cipher.passwordEnc );
				}
				const res = await postJSON( '/api/rescanPhone', { password } );
				if ( !res.ok ) {
					this.actionError = res.error || 'Could not start the phone scan.';
					if ( res.jobId ) {
						this.trackJob( res.jobId, () => this.loadStats() );
					}
					return;
				}
				this.job = null;
				this.trackJob( res.jobId, () => this.loadStats() );
			} catch ( err ) {
				this.actionError = err.message;
			}
		},

		/** Counts reported by a scan job (hashed / unchanged / …), or null. */
		get jobExtra () {
			return this.job && this.job.progress ? this.job.progress.extra || null : null;
		},

		fmtDate ( value ) {
			return value ? value.replace( 'T', ' ' ) : '—';
		}
	} );
}
