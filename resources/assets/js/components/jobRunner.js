/**
 * jobRunner — shared background-job polling logic.
 *
 * Mixed into Alpine components that start a job and need to show live progress.
 * Transport is polling (GET /api/jobStatus) — the single mechanism used app-wide.
 */
import { getJSON, postJSON } from '../lib/api.js';

const POLL_INTERVAL_MS = 500;

export function jobRunnerMixin () {
	return {
		job: null,
		_jobTimer: null,

		/** Begin polling a job by id until it leaves the "running" state. */
		trackJob ( jobId, onFinish ) {
			this.stopTracking();
			this._jobTimer = setInterval( async () => {
				try {
					const snapshot = await getJSON( '/api/jobStatus?id=' + encodeURIComponent( jobId ) );
					this.job = snapshot;
					if ( !snapshot.found || ( snapshot.status && snapshot.status !== 'running' ) ) {
						this.stopTracking();
						if ( typeof onFinish === 'function' ) {
							onFinish( snapshot );
						}
					}
				} catch ( err ) {
					console.error( 'job poll failed', err );
				}
			}, POLL_INTERVAL_MS );
		},

		stopTracking () {
			if ( this._jobTimer ) {
				clearInterval( this._jobTimer );
				this._jobTimer = null;
			}
		},

		async cancelJob () {
			if ( this.job && this.job.id ) {
				await postJSON( '/api/cancelJob', { id: this.job.id } );
			}
		},

		/** Progress as a 0-100 percentage (0 when total is unknown). */
		get jobPercent () {
			if ( !this.job || !this.job.progress ) {
				return 0;
			}
			const total = Number( this.job.progress.total ) || 0;
			const current = Number( this.job.progress.current ) || 0;
			return total > 0 ? Math.min( 100, Math.round( ( current / total ) * 100 ) ) : 0;
		},

		get jobRunning () {
			return !!this.job && this.job.status === 'running';
		}
	};
}
