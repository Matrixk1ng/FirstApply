# Mobile Environment Setup

Create a `.env` file in this directory with the following content:

## For Android Emulator (default)

```env
EXPO_PUBLIC_API_URL=http://10.0.2.2:8000
```

## For Physical Android Device

Replace with your computer's local IP address:

```env
EXPO_PUBLIC_API_URL=http://YOUR_COMPUTER_IP:8000
```

**How to find your IP:**
- Windows: Run `ipconfig` → look for IPv4 Address
- macOS/Linux: Run `ifconfig` → look for inet address

## For Production

After deploying to Render:

```env
EXPO_PUBLIC_API_URL=https://firstapply-api.onrender.com
```

---

## Why Different URLs?

- **Android Emulator** uses `10.0.2.2` to access the host machine's localhost
- **Physical Device** needs your computer's actual IP address on the network
- **Production** uses your Render deployment URL
