
// Tabs component for the navigation bar. It highlights the active tab and includes buttons for file upload, manual entry, and saving data.
class Tabs extends HTMLElement {
    connectedCallback() {
        const activeTab = this.getAttribute('active');

        const text_head = `
            <div class="tabs">
                <a href="index.html" class="tab ${activeTab === 'flight' ? 'active' : ''}">🪂 Flight</a>
                <a href="ground.html" class="tab ${activeTab === 'ground' ? 'active' : ''}">💨 Ground</a>
                <a href="flight.html" class="tab ${activeTab === 'track' ? 'active' : ''}">🗺️ Tracks</a>
                <a href="stats.html" class="tab ${activeTab === 'stats' ? 'active' : ''}">📉 Stats</a>
                <div class="right_button">
        `;
        const text_end = `
                    <span id="pwa-offline-badge" title="Mode hors-ligne actif">📡 Offline</span>
                    <button type="button" id="pwa-sync-btn" title="Synchroniser toutes les traces IGC hors-ligne">📦 Sync</button>
                    <button type="button" id="pwa-install-btn" title="Installer Flight Book comme application">📲 Install</button>
                    <button id="auth-status-btn">🔐 Login</button>
                </div>
            </div>
            `;

        const flightTabBtn = `
                    <button type="button" id="my-file-selector">📎 Add</button>
                    <input type="file" id="file-selector" accept=".igc, .gpx">

                    <button id="view_selected_button">👁️ View</button>
        `;

        const manualAndSaveButtons = `
                    <button id="manual_entry_button" type="submit">➕ Entry</button>
                    <button id="save_button_json">💾 Save</button>
        `;

        let rightButtons = text_head;
        if (activeTab === 'flight') {
            rightButtons += flightTabBtn;
        }
        if ((activeTab === 'ground') || (activeTab === 'stats') || (activeTab === 'flight')) {
            rightButtons += manualAndSaveButtons;
        }
        rightButtons += text_end;
        
        this.innerHTML = rightButtons;

        const addBtn = this.querySelector('#my-file-selector');
        const fileInput = this.querySelector('#file-selector');
        if (addBtn && fileInput) {
            addBtn.addEventListener('click', () => fileInput.click());
        }
    }
}
customElements.define('app-tabs', Tabs);