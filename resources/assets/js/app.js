// Import styles
import '../scss/app.scss';

// Import Bootstrap JS
import * as Bootstrap from 'bootstrap';

// Import Alpine.js
import Alpine from 'alpinejs';

// Import Alpine.js store
import ModalStore from "./stores/modal-store.js";

// Import Alpine page components
import dashboard from "./components/dashboard.js";
import settings from "./components/settings.js";
import duplicates from "./components/duplicates.js";
import transfer from "./components/transfer.js";
import activity from "./components/activity.js";

// Initialize Alpine.js stores & components
document.addEventListener( "alpine:init", () => {
    Alpine.store( "modal", ModalStore );
    Alpine.data( "dashboard", dashboard );
    Alpine.data( "settings", settings );
    Alpine.data( "duplicates", duplicates );
    Alpine.data( "transfer", transfer );
    Alpine.data( "activity", activity );
} );

// Start Alpine.js
window.Alpine = Alpine;
Alpine.start();

// Application initialization
document.addEventListener( "DOMContentLoaded", () => {
    console.log( "BX Media Organizer initialized" );
} );

// Hot module replacement for development
if ( import.meta.hot ) {
    import.meta.hot.accept();
}