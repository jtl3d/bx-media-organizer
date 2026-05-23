/**
 * Alpine component: the Transfer view.
 * Phone files with no PC match — with a bulk "transfer to PC" background job
 * that files each download into <dest>/YYYY/MM/ by capture date.
 */
import { getJSON, postJSON } from '../lib/api.js';
import { compose } from '../lib/compose.js';
import { fileTableMixin } from './fileTable.js';
import { jobRunnerMixin } from './jobRunner.js';

export default function transfer () {
	return compose( fileTableMixin(), jobRunnerMixin(), {

		async init () {
			await this.load();
		},

		async load () {
			this.loading = true;
			try {
				this.files = await getJSON( '/api/transferCandidates' );
				this.error = '';
			} catch ( err ) {
				this.error = err.message;
			} finally {
				this.loading = false;
			}
		},

		async transferSelected () {
			if ( !this.selectedCount ) {
				return;
			}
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
				const res = await postJSON( '/api/transferToPc', { paths, password } );
				if ( !res.ok ) {
					this.error = res.error || 'Could not start the transfer.';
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
