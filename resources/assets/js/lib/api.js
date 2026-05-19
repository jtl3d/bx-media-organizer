/**
 * Tiny fetch wrappers for the BoxLang JSON API.
 * All endpoints live under /api/<action>.
 */

export async function getJSON ( url ) {
	const res = await fetch( url, { headers: { Accept: 'application/json' } } );
	if ( !res.ok ) {
		throw new Error( `${res.status} ${res.statusText}` );
	}
	return res.json();
}

export async function postJSON ( url, body ) {
	const res = await fetch( url, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
		body: body === undefined ? undefined : JSON.stringify( body )
	} );
	if ( !res.ok ) {
		throw new Error( `${res.status} ${res.statusText}` );
	}
	return res.json();
}
