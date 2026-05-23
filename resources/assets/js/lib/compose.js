/**
 * Compose mixin objects into a single Alpine component object.
 *
 * Plain spread (`...mixin()`) invokes getters and copies their *values*, so a
 * computed like `get visible()` ends up frozen at the value it had at spread
 * time. Defining via property descriptors keeps getters as getters, so they
 * stay reactive against `this`.
 */
export function compose ( ...sources ) {
	const target = {};
	for ( const src of sources ) {
		Object.defineProperties( target, Object.getOwnPropertyDescriptors( src ) );
	}
	return target;
}
