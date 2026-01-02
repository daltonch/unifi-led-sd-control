import streamDeck, { action, SingletonAction, LogLevel } from "@elgato/streamdeck";
import axios from "axios";

process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

const ACTION_IDS = {
    on: "492e8675-4d78-4b54-996c-f5bd3fc3577b",
    off: "85ecd8c7-7aeb-464b-8603-957532e0df34",
    dimming: "7b2bfcb6-81c0-40b1-a2bf-f2839d868765"
};

// ============================================================================
// UnifiClient Class
// ============================================================================

class UnifiClient {
    constructor(host, username, password) {
        this.host = host.startsWith("https://") ? host : `https://${host}`;
        this.host = this.host.replace(/\/$/, "");
        this.username = username;
        this.password = password;
        this.csrfToken = null;
        this.cookies = null;
        this.isLoggedIn = false;
    }

    async login() {
        const response = await axios.post(
            `${this.host}/api/auth/login`,
            { username: this.username, password: this.password },
            { headers: { "Content-Type": "application/json" } }
        );
        this.csrfToken = response.headers["x-csrf-token"];
        const setCookies = response.headers["set-cookie"];
        if (setCookies) {
            this.cookies = setCookies.map(c => c.split(";")[0]).join("; ");
        }
        this.isLoggedIn = true;
        streamDeck.logger.info("UniFi login successful");
    }

    async request(method, url, data = null) {
        if (!this.isLoggedIn) await this.login();
        try {
            const config = {
                method,
                url: `${this.host}${url}`,
                headers: {
                    "Content-Type": "application/json",
                    "X-CSRF-Token": this.csrfToken,
                    "Cookie": this.cookies
                }
            };
            if (data) config.data = data;
            return await axios(config);
        } catch (error) {
            if (error.response?.status === 401) {
                await this.login();
                return this.request(method, url, data);
            }
            throw error;
        }
    }

    async getDevices() {
        const response = await this.request("GET", "/proxy/connect/api/v2/devices?shadow=true");
        return response.data.data || [];
    }

    async setLight(deviceId, on) {
        await this.request("PATCH", `/proxy/connect/api/v2/devices/${deviceId}/status`, {
            id: on ? ACTION_IDS.on : ACTION_IDS.off
        });
    }

    async setBrightness(deviceId, value) {
        await this.request("PATCH", `/proxy/connect/api/v2/devices/${deviceId}/status`, {
            id: ACTION_IDS.dimming,
            args: { value: Math.max(0, Math.min(100, Math.round(value))) }
        });
    }
}

// ============================================================================
// State
// ============================================================================

let unifiClient = null;
const deviceStates = new Map();
const actionContexts = new Map();
let pollingInterval = null;

async function initClient(settings) {
    if (!settings?.host || !settings?.username || !settings?.password) return null;
    const client = new UnifiClient(settings.host, settings.username, settings.password);
    try {
        await client.login();
        return client;
    } catch (e) {
        streamDeck.logger.error(`Init failed: ${e.message}`);
        return null;
    }
}

async function pollDevices() {
    if (!unifiClient) return;
    try {
        const devices = await unifiClient.getDevices();
        for (const d of devices) deviceStates.set(d.id, d);
    } catch (e) {
        streamDeck.logger.error(`Poll failed: ${e.message}`);
    }
}

function startPolling() {
    if (!pollingInterval) pollingInterval = setInterval(pollDevices, 5000);
}

function stopPolling() {
    if (pollingInterval) { clearInterval(pollingInterval); pollingInterval = null; }
}

// ============================================================================
// Toggle Action
// ============================================================================

const toggleAction = action({ UUID: "com.daltonch.unifi-led.toggle" })(
    class extends SingletonAction {
        async onWillAppear(ev) {
            streamDeck.logger.info(`Toggle action appeared on deck: ${ev.action.id}`);
            streamDeck.logger.info(`Toggle settings: ${JSON.stringify(ev.payload.settings)}`);
            actionContexts.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
            startPolling();
        }

        async onWillDisappear(ev) {
            actionContexts.delete(ev.action.id);
            if (actionContexts.size === 0) stopPolling();
        }

        async onKeyDown(ev) {
            streamDeck.logger.info(`onKeyDown triggered`);
            streamDeck.logger.info(`Settings: ${JSON.stringify(ev.payload.settings)}`);
            const deviceId = ev.payload.settings?.deviceId;
            streamDeck.logger.info(`deviceId: ${deviceId}, unifiClient: ${unifiClient ? 'exists' : 'null'}`);
            if (!deviceId || !unifiClient) {
                streamDeck.logger.error(`Missing deviceId or unifiClient`);
                await ev.action.showAlert();
                return;
            }
            try {
                const device = deviceStates.get(deviceId);
                streamDeck.logger.info(`Device from state: ${device ? device.name : 'not found'}`);
                const currentState = device?.shadow?.o ?? false;
                const newState = !currentState;
                streamDeck.logger.info(`Toggling light: ${currentState} -> ${newState}`);
                await unifiClient.setLight(deviceId, newState);
                streamDeck.logger.info(`setLight completed`);
                if (device) device.shadow = { ...device.shadow, o: newState };
                await ev.action.setState(newState ? 1 : 0);
                await ev.action.showOk();
            } catch (e) {
                streamDeck.logger.error(`Toggle failed: ${e.message}`);
                await ev.action.showAlert();
            }
        }
    }
);

// ============================================================================
// Brightness Action
// ============================================================================

const brightnessAction = action({ UUID: "com.daltonch.unifi-led.brightness" })(
    class extends SingletonAction {
        debounceTimers = new Map();
        pending = new Map();

        async onWillAppear(ev) {
            actionContexts.set(ev.action.id, { action: ev.action, settings: ev.payload.settings });
            startPolling();
        }

        async onWillDisappear(ev) {
            actionContexts.delete(ev.action.id);
            this.debounceTimers.delete(ev.action.id);
            this.pending.delete(ev.action.id);
            if (actionContexts.size === 0) stopPolling();
        }

        async onDialRotate(ev) {
            const deviceId = ev.payload.settings?.deviceId;
            if (!deviceId || !unifiClient) return;
            const id = ev.action.id;
            const device = deviceStates.get(deviceId);
            let val = this.pending.get(id) ?? device?.shadow?.v ?? 100;
            val = Math.max(0, Math.min(100, val + (ev.payload.ticks || 0) * 5));
            this.pending.set(id, val);
            await ev.action.setFeedback({ value: `${val}%`, indicator: { value: val } });

            if (this.debounceTimers.has(id)) clearTimeout(this.debounceTimers.get(id));
            this.debounceTimers.set(id, setTimeout(async () => {
                try {
                    await unifiClient.setBrightness(deviceId, val);
                    if (device) device.shadow = { ...device.shadow, v: val };
                } catch (e) { streamDeck.logger.error(`Brightness failed: ${e.message}`); }
                this.pending.delete(id);
                this.debounceTimers.delete(id);
            }, 100));
        }

        async onDialPress(ev) {
            if (!ev.payload.pressed) return;
            const deviceId = ev.payload.settings?.deviceId;
            if (!deviceId || !unifiClient) return;
            try {
                const device = deviceStates.get(deviceId);
                const newState = !(device?.shadow?.o ?? false);
                await unifiClient.setLight(deviceId, newState);
                if (device) device.shadow = { ...device.shadow, o: newState };
            } catch (e) { streamDeck.logger.error(`Dial press failed: ${e.message}`); }
        }
    }
);

// ============================================================================
// Setup
// ============================================================================

streamDeck.logger.setLevel(LogLevel.DEBUG);

// Log all willAppear events globally
streamDeck.actions.onWillAppear((ev) => {
    streamDeck.logger.info(`[GLOBAL] Action appeared: ${ev.action.manifestId}, id: ${ev.action.id}`);
});

// Track pending brightness changes for debouncing
const pendingBrightness = new Map();
const brightnessTimers = new Map();

// Handle dial rotation for brightness
streamDeck.actions.onDialRotate(async (ev) => {
    streamDeck.logger.info(`[GLOBAL] DialRotate: ${ev.action.manifestId}, ticks: ${ev.payload.ticks}`);

    if (ev.action.manifestId === "com.daltonch.unifi-led.brightness") {
        const deviceId = ev.payload.settings?.deviceId;
        if (!deviceId || !unifiClient) {
            streamDeck.logger.error(`Brightness - Missing deviceId or unifiClient`);
            return;
        }

        const device = deviceStates.get(deviceId);
        const actionId = ev.action.id;

        // Get current value (from pending or device state)
        let currentVal = pendingBrightness.get(actionId) ?? device?.shadow?.v ?? 100;
        let newVal = Math.max(0, Math.min(100, currentVal + (ev.payload.ticks * 5)));
        pendingBrightness.set(actionId, newVal);

        // Update dial feedback immediately
        await ev.action.setFeedback({
            value: `${newVal}%`,
            indicator: { value: newVal }
        });

        // Debounce the actual API call
        if (brightnessTimers.has(actionId)) {
            clearTimeout(brightnessTimers.get(actionId));
        }

        brightnessTimers.set(actionId, setTimeout(async () => {
            try {
                streamDeck.logger.info(`Setting brightness to ${newVal}%`);
                await unifiClient.setBrightness(deviceId, newVal);
                if (device) device.shadow = { ...device.shadow, v: newVal };
            } catch (e) {
                streamDeck.logger.error(`Brightness failed: ${e.message}`);
            }
            pendingBrightness.delete(actionId);
            brightnessTimers.delete(actionId);
        }, 150));
    }
});

// Handle dial press for toggle
streamDeck.actions.onDialDown(async (ev) => {
    streamDeck.logger.info(`[GLOBAL] DialDown: ${ev.action.manifestId}`);

    if (ev.action.manifestId === "com.daltonch.unifi-led.brightness") {
        const deviceId = ev.payload.settings?.deviceId;
        if (!deviceId || !unifiClient) {
            streamDeck.logger.error(`Dial toggle - Missing deviceId or unifiClient`);
            return;
        }

        try {
            const device = deviceStates.get(deviceId);
            const currentState = device?.shadow?.o ?? false;
            const newState = !currentState;
            streamDeck.logger.info(`Dial toggling light: ${currentState} -> ${newState}`);
            await unifiClient.setLight(deviceId, newState);
            if (device) device.shadow = { ...device.shadow, o: newState };
        } catch (e) {
            streamDeck.logger.error(`Dial toggle failed: ${e.message}`);
        }
    }
});

// Handle keyDown events globally
streamDeck.actions.onKeyDown(async (ev) => {
    streamDeck.logger.info(`[GLOBAL] KeyDown: ${ev.action.manifestId}, settings: ${JSON.stringify(ev.payload.settings)}`);

    // Handle toggle action
    if (ev.action.manifestId === "com.daltonch.unifi-led.toggle") {
        const deviceId = ev.payload.settings?.deviceId;
        streamDeck.logger.info(`Toggle - deviceId: ${deviceId}, unifiClient: ${unifiClient ? 'exists' : 'null'}`);

        if (!deviceId || !unifiClient) {
            streamDeck.logger.error(`Missing deviceId or unifiClient`);
            await ev.action.showAlert();
            return;
        }

        try {
            const device = deviceStates.get(deviceId);
            streamDeck.logger.info(`Device from state: ${device ? device.name : 'not found'}`);
            const currentState = device?.shadow?.o ?? false;
            const newState = !currentState;
            streamDeck.logger.info(`Toggling light: ${currentState} -> ${newState}`);
            await unifiClient.setLight(deviceId, newState);
            streamDeck.logger.info(`setLight completed`);
            if (device) device.shadow = { ...device.shadow, o: newState };
            await ev.action.setState(newState ? 0 : 1);
            await ev.action.showOk();
        } catch (e) {
            streamDeck.logger.error(`Toggle failed: ${e.message}`);
            await ev.action.showAlert();
        }
    }
});

streamDeck.settings.onDidReceiveGlobalSettings(async (ev) => {
    streamDeck.logger.info("Got global settings");
    unifiClient = await initClient(ev.settings);
    if (unifiClient) await pollDevices();
});

streamDeck.ui.onSendToPlugin(async (ev) => {
    streamDeck.logger.info(`Received sendToPlugin: ${JSON.stringify(ev.payload)}`);

    if (ev.payload?.action === "refreshDevices") {
        const sendResponse = async (data) => {
            try {
                const pi = streamDeck.ui.current;
                if (pi) {
                    await pi.sendToPropertyInspector(data);
                    streamDeck.logger.info(`Sent response to PI: ${data.event}`);
                } else {
                    streamDeck.logger.error("No current property inspector");
                }
            } catch (e) {
                streamDeck.logger.error(`Failed to send to PI: ${e.message}`);
            }
        };

        try {
            streamDeck.logger.info(`Connecting to ${ev.payload.host}`);
            const client = new UnifiClient(ev.payload.host, ev.payload.username, ev.payload.password);
            await client.login();
            streamDeck.logger.info("Login successful, fetching devices...");
            const devices = await client.getDevices();
            streamDeck.logger.info(`Found ${devices.length} devices`);
            streamDeck.logger.info(`Raw devices: ${JSON.stringify(devices)}`);
            for (const d of devices) deviceStates.set(d.id, d);
            const mappedDevices = devices.map(d => ({ id: d.id, name: d.name, status: d.online ? "online" : "offline" }));
            streamDeck.logger.info(`Mapped devices: ${JSON.stringify(mappedDevices)}`);
            await sendResponse({
                event: "devicesLoaded",
                devices: mappedDevices
            });
        } catch (error) {
            streamDeck.logger.error(`Connection failed: ${error.message}`);
            await sendResponse({ event: "connectionError", message: error.message });
        }
    }
});

streamDeck.connect().then(() => {
    streamDeck.logger.info("Connected - requesting global settings");
    streamDeck.settings.getGlobalSettings();
});
