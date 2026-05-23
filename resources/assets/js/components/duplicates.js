/**
 * Alpine component: the Duplicates view.
 * Phone files already on the PC — with bulk "delete from phone" (background
 * job, confirmation modal) and "keep on phone" (ignore list) actions.
 */
import { getJSON, postJSON } from '../lib/api.js';
import { compose } from '../lib/compose.js';
import { fileTableMixin } from './fileTable.js';
import { jobRunnerMixin } from './jobRunner.js';

export default function duplicates () {
	return compose( fileTableMixin(), jobRunnerMixin(), {

		showConfirm: false,

		async init () {
			await this.load();
		},

		async load () {
			this.loading = true;
			try {
				this.files = await getJSON( '/api/duplicates' );
				this.error = '';
			} catch ( err ) {
				this.error = err.message;
			} finally {
				this.loading = false;
			}
		},

		/** Mark the selected files "keep on phone" — drops them from this view. */
		async keepOnPhone () {
			if ( !this.selectedCount ) {
				return;
			}
			try {
				await postJSON( '/api/keepOnPhone', { paths: this.selectedPaths } );
				this.clearSelection();
				await this.load();
			} catch ( err ) {
				this.error = err.message;
			}
		},

		// --- delete-from-phone flow ---
		openConfirm () {
			if ( this.selectedCount ) {
				this.showConfirm = true;
			}
		},
		closeConfirm () {
			this.showConfirm = false;
		},

		async confirmDelete () {
			this.showConfirm = false;
			const paths = this.selectedPaths;
			this.error = '';
			try {
				let password = '';
				const cipher = await getJSON( '/api/ftpPasswordCipher' );
				if ( cipher.passwordEnc ) {
					if ( !window.desktop ) {
						throw new Error( 'Secure storage is only available in the desktop app.' );
					}
					password = await window.desktop.decryptSecret( cipher.passwordEnc );
				}
				const res = await postJSON( '/api/deleteFromPhone', { paths, password } );
				if ( !res.ok ) {
					this.error = res.error || 'Could not start the delete.';
					return;
				}
				this.job = null;
				this.trackJob( res.jobId, () => {
					this.clearSelection();
					this.load();
				} );
			} catch ( err ) {
				this.error = err.message;
			}
		}
	} );
}
