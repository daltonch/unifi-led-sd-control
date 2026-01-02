# Stream Deck Plugin Troubleshooting

## Quick Checks

### 1. Restart Stream Deck
```bash
killall "Stream Deck" 2>/dev/null || killall "Elgato Stream Deck" 2>/dev/null
open -a "Elgato Stream Deck"
```

### 2. Verify Plugin Symlink
```bash
ls -la ~/Library/Application\ Support/com.elgato.StreamDeck/Plugins/ | grep unifi
```

Expected: symlink pointing to your repo's `.sdPlugin` folder

### 3. Verify Plugin Files Exist
```bash
ls -la ~/Documents/git/daltonch/unifi-led-sd-control/com.daltonch.unifi-led.sdPlugin/
```

Should contain: `manifest.json`, `plugin.js`, `package.json`, `node_modules/`, `images/`

### 4. Check node_modules Installed
```bash
cd ~/Documents/git/daltonch/unifi-led-sd-control/com.daltonch.unifi-led.sdPlugin
ls node_modules/@elgato
```

If missing, run:
```bash
npm install
```

## Logs

### Stream Deck App Logs
```bash
tail -200 ~/Library/Logs/ElgatoStreamDeck/StreamDeck*.log
```

### Plugin-Specific Logs
```bash
grep -i "unifi" ~/Library/Logs/ElgatoStreamDeck/*.log
```

### Recent Errors
```bash
grep -i "error\|fail\|exception" ~/Library/Logs/ElgatoStreamDeck/StreamDeck*.log | tail -50
```

## Common Issues

### ? Icons on Buttons
**Cause:** Plugin not loaded or action UUID mismatch

**Fix:**
1. Check `manifest.json` has correct action UUIDs
2. Verify plugin is linked: `streamdeck link`
3. Restart Stream Deck

### Plugin Not Appearing in List
**Cause:** manifest.json invalid or plugin not linked

**Fix:**
```bash
# Validate manifest
cd ~/Documents/git/daltonch/unifi-led-sd-control/com.daltonch.unifi-led.sdPlugin
cat manifest.json | python3 -m json.tool

# Re-link
streamdeck unlink com.daltonch.unifi-led
streamdeck link
```

### Plugin Crashes on Load
**Cause:** JavaScript error or missing dependencies

**Fix:**
```bash
cd ~/Documents/git/daltonch/unifi-led-sd-control/com.daltonch.unifi-led.sdPlugin
node --check plugin.js
npm install
```

## Nuclear Options

### Unlink and Re-link
```bash
streamdeck unlink com.daltonch.unifi-led
cd ~/Documents/git/daltonch/unifi-led-sd-control/com.daltonch.unifi-led.sdPlugin
npm install
streamdeck link
killall "Stream Deck"; open -a "Elgato Stream Deck"
```

### Manual Symlink
```bash
# Remove existing
rm -f ~/Library/Application\ Support/com.elgato.StreamDeck/Plugins/com.daltonch.unifi-led.sdPlugin

# Create fresh symlink
ln -s ~/Documents/git/daltonch/unifi-led-sd-control/com.daltonch.unifi-led.sdPlugin \
   ~/Library/Application\ Support/com.elgato.StreamDeck/Plugins/com.daltonch.unifi-led.sdPlugin

# Restart
killall "Stream Deck"; open -a "Elgato Stream Deck"
```

### Check iCloud Sync Status
If using iCloud-synced config:
```bash
# Verify symlink points to iCloud
ls -la ~/Library/Application\ Support/ | grep -i stream

# Check iCloud folder exists
ls -la ~/Library/Mobile\ Documents/com~apple~CloudDocs/StreamDeck/
```

## Useful Paths

| Item | Path |
|------|------|
| Stream Deck Config | `~/Library/Application Support/com.elgato.StreamDeck/` |
| Plugins | `~/Library/Application Support/com.elgato.StreamDeck/Plugins/` |
| Profiles | `~/Library/Application Support/com.elgato.StreamDeck/ProfilesV2/` |
| Logs | `~/Library/Logs/ElgatoStreamDeck/` |
| iCloud (if synced) | `~/Library/Mobile Documents/com~apple~CloudDocs/StreamDeck/` |
