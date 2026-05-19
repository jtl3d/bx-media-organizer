/** Small shared formatters for the UI. */

/** Human-readable file size. */
export function fmtSize ( bytes ) {
	const n = Number( bytes ) || 0;
	if ( n < 1024 ) {
		return n + ' B';
	}
	const units = [ 'KB', 'MB', 'GB', 'TB' ];
	let value = n / 1024;
	let i = 0;
	while ( value >= 1024 && i < units.length - 1 ) {
		value /= 1024;
		i++;
	}
	return value.toFixed( value < 10 ? 1 : 0 ) + ' ' + units[ i ];
}

/** ISO timestamp -> friendly "YYYY-MM-DD HH:MM" (or "—" when empty). */
export function fmtDate ( value ) {
	return value ? String( value ).replace( 'T', ' ' ).slice( 0, 16 ) : '—';
}
