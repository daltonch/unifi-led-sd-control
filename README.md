# UniFi LED Stream Deck Plugin

A Stream Deck+ plugin to control UniFi LED lights via the local Connect API.

## Features

- **Toggle Action (Buttons)** - Turn lights on/off with visual state feedback
- **Brightness Action (Dials)** - Adjust brightness 0-100% with LCD display
- **Auto-sync** - Polls device state to reflect external changes
- **Multi-device** - Configure each button/dial for different lights

## Requirements

- Stream Deck+ (or compatible Stream Deck device)
- UniFi Cloud Key with Connect API
- Node.js 18+

## Installation

1. Clone this repository
2. Install dependencies:
   ```bash
   cd com.daltonch.unifi-led.sdPlugin
   npm install
   ```
3. Link the plugin to Stream Deck:
   ```bash
   ln -s "$(pwd)/com.daltonch.unifi-led.sdPlugin" \
     ~/Library/Application\ Support/com.elgato.StreamDeck/Plugins/
   ```
4. Restart Stream Deck

## Configuration

Add the action to your Stream Deck, then configure in the Property Inspector:

- **Host** - UniFi controller address (e.g., `192.168.1.39:443`)
- **Username/Password** - UniFi credentials
- **Device** - Select which LED light to control

## Project Structure

```
com.daltonch.unifi-led.sdPlugin/
├── manifest.json           # Plugin metadata
├── plugin.js               # Main plugin logic
├── property-inspector/     # Settings UI
└── images/                 # Button icons
```

## API Documentation

See [Unifi-connect.md](Unifi-connect.md) for the reverse-engineered UniFi Connect API documentation.

## License

MIT
