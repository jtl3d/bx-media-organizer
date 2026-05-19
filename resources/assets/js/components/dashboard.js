/**
 * Alpine component: the main dashboard.
 * Shows the at-a-glance stats and (Phase 1) a demo background job that proves
 * the job + polling pipeline end-to-end.
 */
import { getJSON, postJSON } from '../lib/api.js';
import { jobRunnerMixin } from './jobRunner.js';

export default function dashboard () {
	return {
		...jobRunnerMixin(),

		stats: null,
		statsError: '',

		async init () {
			await this.loadStats();
		},

		async loadStats () {
			try {
				this.stats = await getJSON( '/api/stats' );
				this.statsError = '';
			} catch ( err ) {
				this.statsError = err.message;
			}
		},

		async runDemoJob () {
			try {
				const res = await postJSON( '/api/runDemoJob' );
				this.job = null;
				this.trackJob( res.jobId, () => this.loadStats() );
			} catch ( err ) {
				this.statsError = 'Could not start demo job: ' + err.message;
			}
		},

		fmtDate ( value ) {
			return value ? value.replace( 'T', ' ' ) : '—';
		}
	};
}
