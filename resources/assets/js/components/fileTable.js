/**
 * fileTable — shared table behaviour for the Duplicates and Transfer views.
 *
 * Provides the file list, client-side sort & filter, and a selection model
 * (including "select all visible" and "select all in folder").
 */
import { fmtSize, fmtDate } from '../lib/format.js';

export function fileTableMixin () {
	return {
		files: [],
		loading: true,
		error: '',
		selected: {},          // phonePath -> true
		sortKey: 'phonePath',
		sortDir: 1,            // 1 asc, -1 desc
		filterFolder: '',
		filterMinMB: 0,

		// --- derived ---
		get folders () {
			return [ ...new Set( this.files.map( ( f ) => f.folder ) ) ].sort();
		},

		get visible () {
			const minBytes = ( Number( this.filterMinMB ) || 0 ) * 1048576;
			const list = this.files.filter( ( f ) => {
				if ( this.filterFolder && f.folder !== this.filterFolder ) {
					return false;
				}
				if ( minBytes > 0 && ( f.size || 0 ) < minBytes ) {
					return false;
				}
				return true;
			} );
			const k = this.sortKey;
			const d = this.sortDir;
			return list.sort( ( a, b ) => {
				const av = a[ k ];
				const bv = b[ k ];
				if ( typeof av === 'string' ) {
					return av.localeCompare( bv ) * d;
				}
				return ( ( av || 0 ) - ( bv || 0 ) ) * d;
			} );
		},

		// --- sorting ---
		sortBy ( key ) {
			if ( this.sortKey === key ) {
				this.sortDir *= -1;
			} else {
				this.sortKey = key;
				this.sortDir = 1;
			}
		},
		sortIcon ( key ) {
			if ( this.sortKey !== key ) {
				return '';
			}
			return this.sortDir === 1 ? '▲' : '▼';
		},

		// --- selection ---
		toggle ( path ) {
			if ( this.selected[ path ] ) {
				delete this.selected[ path ];
			} else {
				this.selected[ path ] = true;
			}
		},
		isSelected ( path ) {
			return !!this.selected[ path ];
		},
		get selectedPaths () {
			return Object.keys( this.selected );
		},
		get selectedCount () {
			return this.selectedPaths.length;
		},
		get selectedSize () {
			return this.files.reduce(
				( sum, f ) => ( this.selected[ f.phonePath ] ? sum + ( f.size || 0 ) : sum ), 0 );
		},
		get allVisibleSelected () {
			return this.visible.length > 0 && this.visible.every( ( f ) => this.selected[ f.phonePath ] );
		},
		toggleAllVisible () {
			if ( this.allVisibleSelected ) {
				this.visible.forEach( ( f ) => delete this.selected[ f.phonePath ] );
			} else {
				this.visible.forEach( ( f ) => { this.selected[ f.phonePath ] = true; } );
			}
		},
		selectFolder ( folder ) {
			this.files
				.filter( ( f ) => f.folder === folder )
				.forEach( ( f ) => { this.selected[ f.phonePath ] = true; } );
		},
		clearSelection () {
			this.selected = {};
		},

		// --- OS integration ---
		revealPc ( path ) {
			if ( window.desktop ) {
				window.desktop.revealPath( path );
			}
		},

		fmtSize,
		fmtDate
	};
}
