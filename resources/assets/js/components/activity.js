/**
 * Alpine component: the Activity Log view.
 * Shows recent completed operations (scans, deletes, transfers).
 */
import { getJSON } from '../lib/api.js';
import { fmtDate } from '../lib/format.js';

export default function activity () {
	return {
		entries: [],
		loading: true,
		error: '',

		async init () {
			await this.load();
		},

		async load () {
			this.loading = true;
			try {
				this.entries = await getJSON( '/api/activity' );
				this.error = '';
			} catch ( err ) {
				this.error = err.message;
			} finally {
				this.loading = false;
			}
		},

		badgeClass ( status ) {
			return {
				'text-bg-success': status === 'completed',
				'text-bg-danger': status === 'failed',
				'text-bg-secondary': status === 'cancelled'
			};
		},

		fmtDate
	};
}
