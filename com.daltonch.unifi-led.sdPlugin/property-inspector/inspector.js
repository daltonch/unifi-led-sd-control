let websocket = null;
let pluginUUID = null;
let actionInfo = null;
let settings = {};
let globalSettings = {};

function connectElgatoStreamDeckSocket(inPort, inPropertyInspectorUUID, inRegisterEvent, inInfo, inActionInfo) {
    pluginUUID = inPropertyInspectorUUID;
    actionInfo = JSON.parse(inActionInfo);
    settings = actionInfo.payload.settings || {};

    websocket = new WebSocket('ws://127.0.0.1:' + inPort);

    websocket.onopen = function() {
        websocket.send(JSON.stringify({ event: inRegisterEvent, uuid: pluginUUID }));
        requestGlobalSettings();
        initializeUI();
    };

    websocket.onmessage = function(evt) {
        const jsonObj = JSON.parse(evt.data);
        switch (jsonObj.event) {
            case 'didReceiveSettings': didReceiveSettings(jsonObj); break;
            case 'didReceiveGlobalSettings': didReceiveGlobalSettings(jsonObj); break;
            case 'sendToPropertyInspector': handlePluginMessage(jsonObj); break;
        }
    };
}

function requestGlobalSettings() {
    if (websocket?.readyState === WebSocket.OPEN) {
        websocket.send(JSON.stringify({ event: 'getGlobalSettings', context: pluginUUID }));
    }
}

function didReceiveSettings(jsonObj) {
    settings = jsonObj.payload.settings || {};
    // Select device radio if exists
    if (settings.deviceId) {
        const radio = document.querySelector(`input[name="device"][value="${settings.deviceId}"]`);
        if (radio) {
            radio.checked = true;
            radio.closest('.device-item')?.classList.add('selected');
        }
    }
    // Select poll interval radio
    if (settings.pollInterval) {
        const radio = document.querySelector(`input[name="pollInterval"][value="${settings.pollInterval}"]`);
        if (radio) radio.checked = true;
    }
}

function didReceiveGlobalSettings(jsonObj) {
    console.log('[PI] didReceiveGlobalSettings:', JSON.stringify(jsonObj.payload.settings));
    globalSettings = jsonObj.payload.settings || {};
    if (globalSettings.host) document.getElementById('host').value = globalSettings.host;
    if (globalSettings.username) document.getElementById('username').value = globalSettings.username;
    if (globalSettings.password) document.getElementById('password').value = globalSettings.password;

    // Populate device list if we have cached devices
    if (globalSettings.cachedDevices?.length > 0) {
        populateDeviceDropdown(globalSettings.cachedDevices);
    }
}

function initializeUI() {
    document.getElementById('connectBtn').addEventListener('click', onConnectClick);
    // Poll interval radio buttons
    document.querySelectorAll('input[name="pollInterval"]').forEach(radio => {
        radio.addEventListener('change', onPollIntervalChange);
    });
    // Set saved poll interval
    if (settings.pollInterval) {
        const radio = document.querySelector(`input[name="pollInterval"][value="${settings.pollInterval}"]`);
        if (radio) radio.checked = true;
    }
}

function onConnectClick() {
    const host = document.getElementById('host').value.trim() || '192.168.1.39:443';
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value;

    if (!username || !password) {
        showStatus('Please enter username and password', 'error');
        return;
    }

    globalSettings.host = host;
    globalSettings.username = username;
    globalSettings.password = password;
    saveGlobalSettings();

    const btn = document.getElementById('connectBtn');
    btn.disabled = true;
    btn.textContent = 'Connecting...';

    showStatus('Connecting to UniFi LED controller...', 'info');
    sendToPlugin({ action: 'refreshDevices', host, username, password });
}

function onDeviceChange() {
    const selected = document.querySelector('input[name="device"]:checked');
    if (selected) {
        settings.deviceId = selected.value;
        const label = selected.closest('.device-item');
        settings.deviceName = label?.querySelector('.device-name')?.textContent || '';
        saveSettings();
    }
}

function onPollIntervalChange() {
    const selected = document.querySelector('input[name="pollInterval"]:checked');
    if (selected) {
        settings.pollInterval = parseInt(selected.value, 10);
        saveSettings();
    }
}

function handlePluginMessage(jsonObj) {
    console.log('[PI] handlePluginMessage received:', JSON.stringify(jsonObj));
    const payload = jsonObj.payload;
    console.log('[PI] payload:', JSON.stringify(payload));
    if (!payload) {
        console.log('[PI] No payload, returning');
        return;
    }

    const btn = document.getElementById('connectBtn');
    btn.disabled = false;
    btn.textContent = 'Connect & Load Devices';

    console.log('[PI] payload.event:', payload.event);
    if (payload.event === 'devicesLoaded') {
        const devices = payload.devices || [];
        console.log('[PI] devices:', JSON.stringify(devices));
        if (devices.length > 0) {
            console.log('[PI] Populating device list with', devices.length, 'devices');
            populateDeviceDropdown(devices);
            showStatus(`Found ${devices.length} device(s)`, 'success');
            globalSettings.cachedDevices = devices;
            saveGlobalSettings();
        } else {
            console.log('[PI] No devices in array');
            showStatus('No devices found', 'error');
        }
    } else if (payload.event === 'connectionError') {
        showStatus(payload.message || 'Connection failed', 'error');
    } else {
        console.log('[PI] Unknown event:', payload.event);
    }
}

function populateDeviceDropdown(devices) {
    console.log('[PI] populateDeviceDropdown called with:', JSON.stringify(devices));
    const container = document.getElementById('deviceList');

    // Build device list HTML
    let html = '';
    devices.forEach((d, i) => {
        console.log(`[PI] Adding device ${i}:`, d.id, d.name);
        const statusClass = d.status === 'offline' ? 'offline' : '';
        const checked = settings.deviceId === d.id ? 'checked' : '';
        const selected = settings.deviceId === d.id ? 'selected' : '';
        html += `
            <label class="device-item ${selected}" data-device-id="${d.id}">
                <input type="radio" name="device" value="${d.id}" ${checked}>
                <span class="device-name">${d.name || d.id}</span>
                <span class="device-status ${statusClass}">${d.status || ''}</span>
            </label>
        `;
    });

    container.innerHTML = html;

    // Add click handlers
    container.querySelectorAll('.device-item').forEach(item => {
        item.addEventListener('click', function() {
            // Update visual selection
            container.querySelectorAll('.device-item').forEach(el => el.classList.remove('selected'));
            this.classList.add('selected');
            // Trigger change
            const radio = this.querySelector('input[type="radio"]');
            radio.checked = true;
            onDeviceChange();
        });
    });

    console.log('[PI] Final device count:', devices.length);
}

function showStatus(message, type) {
    const container = document.getElementById('statusContainer');
    container.innerHTML = `<div class="status-message ${type}">${message}</div>`;
    if (type === 'success') setTimeout(() => container.innerHTML = '', 5000);
}

function saveSettings() {
    if (websocket?.readyState === WebSocket.OPEN) {
        websocket.send(JSON.stringify({ event: 'setSettings', context: pluginUUID, payload: settings }));
    }
}

function saveGlobalSettings() {
    if (websocket?.readyState === WebSocket.OPEN) {
        websocket.send(JSON.stringify({ event: 'setGlobalSettings', context: pluginUUID, payload: globalSettings }));
    }
}

function sendToPlugin(payload) {
    if (websocket?.readyState === WebSocket.OPEN) {
        websocket.send(JSON.stringify({ event: 'sendToPlugin', action: actionInfo.action, context: pluginUUID, payload }));
    }
}
