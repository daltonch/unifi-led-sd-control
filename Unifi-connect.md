# UniFi Connect API Documentation

This document describes the UniFi Connect API for controlling LED lights, discovered through reverse-engineering the UniFi Connect web UI.

## Base URL

```
https://{HOST}/proxy/connect/api/v2
```

Where `{HOST}` is your UniFi controller address (e.g., `192.168.1.39:443`).

## Authentication

### Login

**Endpoint:** `POST /api/auth/login`

**Request:**
```json
{
  "username": "your_username",
  "password": "your_password"
}
```

**Response Headers:**
- `x-csrf-token`: Required for all subsequent API calls
- `set-cookie`: Contains session token

**Example:**
```javascript
const loginResp = await axios.post(`https://${HOST}/api/auth/login`, {
  username: USERNAME,
  password: PASSWORD
});

const csrf = loginResp.headers['x-csrf-token'];
const cookies = loginResp.headers['set-cookie'];
const cookieStr = cookies.map(c => c.split(';')[0]).join('; ');
```

### Required Headers for API Calls

All API calls require these headers:
```javascript
headers: {
  'x-csrf-token': csrf,
  'Content-Type': 'application/json',
  'Cookie': cookieStr
}
```

## Devices

### Get All Devices

**Endpoint:** `GET /proxy/connect/api/v2/devices?shadow=true`

**Response:**
```json
{
  "err": null,
  "type": "collection",
  "data": [
    {
      "id": "3e1460d1-74f9-3923-bce5-9fa2b9c74c83",
      "name": "LED-Office-Desk",
      "ip": "192.168.1.198",
      "mac": "18:e8:29:84:00:4f",
      "online": true,
      "shadow": {
        "o": true,
        "v": 65,
        "bledEnabled": false,
        "locating": false
      },
      "type": {
        "id": "0f425c36-58bd-4196-ae5b-03cd5e6e09b1",
        "name": "ULED-AT",
        "fullName": "LED Panel AT",
        "supportedActions": [...]
      },
      "typeFK": "0f425c36-58bd-4196-ae5b-03cd5e6e09b1"
    }
  ],
  "offset": 0,
  "limit": 100,
  "total": 2
}
```

### Shadow Properties

The `shadow` object contains the current state of the device:

| Property | Type | Description |
|----------|------|-------------|
| `o` | boolean | Power state (true = on, false = off) |
| `v` | number | Brightness level (0-100) |
| `bledEnabled` | boolean | Bluetooth LED enabled |
| `locating` | boolean | Device locating mode |

## Controlling Devices

### Status Control Endpoint

**Endpoint:** `PATCH /proxy/connect/api/v2/devices/{deviceId}/status`

**Required Headers:**
- `x-csrf-token`: CSRF token from login
- `Content-Type`: `application/json`
- `Cookie`: Session cookies

### Turn On/Off

To turn a device on or off, send a PATCH request with the action ID:

**Request Body:**
```json
{
  "id": "{actionId}"
}
```

**Example - Turn On:**
```javascript
await axios.patch(
  `https://${HOST}/proxy/connect/api/v2/devices/${deviceId}/status`,
  { id: '492e8675-4d78-4b54-996c-f5bd3fc3577b' },  // on action ID
  { headers: { 'x-csrf-token': csrf, 'Content-Type': 'application/json', 'Cookie': cookieStr } }
);
```

**Response:**
```json
{
  "err": null,
  "type": "single",
  "data": "OK"
}
```

## Action IDs

Actions are device-type specific. The action IDs below are for **ULED-AT** (LED Panel AT) devices:

| Action | ID | Description |
|--------|-----|-------------|
| `on` | `492e8675-4d78-4b54-996c-f5bd3fc3577b` | Turn light on |
| `off` | `85ecd8c7-7aeb-464b-8603-957532e0df34` | Turn light off |
| `dimming` | `7b2bfcb6-81c0-40b1-a2bf-f2839d868765` | Set brightness (requires value) |
| `start_locating` | `36f103dc-8e69-41a0-9df0-ae9c2b0a3903` | Start locate/blink mode |
| `stop_locating` | `5dd9330b-997d-46b2-8e6c-d97bbb3e5fe9` | Stop locate/blink mode |
| `reboot` | `4dd57984-e4e9-48a2-a744-fbd6aa5fa1b0` | Reboot device |
| `ble_on` | `77d477f8-878f-41aa-8daf-0890b8bb0ddb` | Enable Bluetooth |
| `ble_off` | `d321162c-2e1c-46de-b8d4-716707b284c6` | Disable Bluetooth |
| `gradient_dimming` | `60f75089-58b7-4a85-88c3-d0507494ad43` | Gradient dimming |
| `fw update` | `2a31b329-47a9-44e2-abc0-49373d019310` | Firmware update |

### Getting Action IDs Dynamically

Action IDs can be retrieved from the device type's `supportedActions` array:

```javascript
const devices = await getDevices(creds);
const device = devices[0];
const actions = device.type.supportedActions;

// Find action by name
const onAction = actions.find(a => a.name === 'on');
const onActionId = onAction.id;
```

## Dimming (Brightness Control)

To set brightness, use the `dimming` action with an `args` wrapper:

**Request Body:**
```json
{
  "id": "{dimmingActionId}",
  "args": {
    "value": 50
  }
}
```

- `id`: The dimming action ID (e.g., `7b2bfcb6-81c0-40b1-a2bf-f2839d868765` for ULED-AT)
- `args.value`: Brightness percentage (0-100)

**Example - Set Brightness to 50%:**
```javascript
const dimmingActionId = '7b2bfcb6-81c0-40b1-a2bf-f2839d868765';

await axios.patch(
  `https://${HOST}/proxy/connect/api/v2/devices/${deviceId}/status`,
  {
    id: dimmingActionId,
    args: { value: 50 }
  },
  { headers: { 'x-csrf-token': csrf, 'Content-Type': 'application/json', 'Cookie': cookieStr } }
);
```

**Note:** The `args` wrapper is required. Using `{ id: actionId, value: 50 }` directly will fail with "value is required" error.

## Other Useful Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/proxy/connect/api/v2/users/self` | GET | Get current user info |
| `/proxy/connect/api/v2/devices/types` | GET | Get all device types |
| `/proxy/connect/api/v2/groups` | GET | Get device groups |
| `/proxy/connect/api/v2/automation` | GET | Get automations |
| `/proxy/connect/api/v2/devices/{id}/powerStats` | GET | Get power statistics |

## Complete Example

```javascript
const axios = require('axios');

process.env['NODE_TLS_REJECT_UNAUTHORIZED'] = 0;

const HOST = '192.168.1.39:443';
const USERNAME = 'your_username';
const PASSWORD = 'your_password';

async function main() {
  // 1. Login
  const loginResp = await axios.post(`https://${HOST}/api/auth/login`, {
    username: USERNAME,
    password: PASSWORD
  });

  const csrf = loginResp.headers['x-csrf-token'];
  const cookies = loginResp.headers['set-cookie'];
  const cookieStr = cookies.map(c => c.split(';')[0]).join('; ');

  const headers = {
    'x-csrf-token': csrf,
    'Content-Type': 'application/json',
    'Cookie': cookieStr
  };

  // 2. Get devices
  const devicesResp = await axios.get(
    `https://${HOST}/proxy/connect/api/v2/devices?shadow=true`,
    { headers }
  );
  const devices = devicesResp.data.data;
  console.log('Devices:', devices.map(d => ({ name: d.name, id: d.id })));

  // 3. Turn on first device
  const deviceId = devices[0].id;
  const onActionId = '492e8675-4d78-4b54-996c-f5bd3fc3577b';

  await axios.patch(
    `https://${HOST}/proxy/connect/api/v2/devices/${deviceId}/status`,
    { id: onActionId },
    { headers }
  );
  console.log('Light turned on!');

  // 4. Set brightness to 75%
  const dimmingActionId = '7b2bfcb6-81c0-40b1-a2bf-f2839d868765';

  await axios.patch(
    `https://${HOST}/proxy/connect/api/v2/devices/${deviceId}/status`,
    { id: dimmingActionId, args: { value: 75 } },
    { headers }
  );
  console.log('Brightness set to 75%!');

  // 5. Turn off
  const offActionId = '85ecd8c7-7aeb-464b-8603-957532e0df34';

  await axios.patch(
    `https://${HOST}/proxy/connect/api/v2/devices/${deviceId}/status`,
    { id: offActionId },
    { headers }
  );
  console.log('Light turned off!');
}

main().catch(console.error);
```

## API Version Changes

The old API used:
- `GET /proxy/led/v2/devices` - Get devices
- `PUT /proxy/led/v2/devices/{id}` - Control with `{ command: 'config-output', value: 1 }`

The new API uses:
- `GET /proxy/connect/api/v2/devices?shadow=true` - Get devices
- `PATCH /proxy/connect/api/v2/devices/{id}/status` - Control with `{ id: actionId }`
