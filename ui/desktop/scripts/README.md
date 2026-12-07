# Oriony

Put `oriony` in your $PATH if you want to launch via:

```
oriony .
```

This will open orion GUI from any path you specify

# Unregister Deeplink Protocols (macos only)

`unregister-deeplink-protocols.js` is a script to unregister the deeplink protocol used by orion like `orion://`.
This is handy when you want to test deeplinks with the development version of Orion.

# Usage

To unregister the deeplink protocols, run the following command in your terminal:
Then launch Orion again and your deeplinks should work from the latest launched orion application as it is registered on startup.

```bash
node scripts/unregister-deeplink-protocols.js
```

