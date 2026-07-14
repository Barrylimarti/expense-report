# Frontend Mobile (Expo)

React Native mobile client for Expense Report.

## Prerequisites

- Node.js 20+
- npm 10+
- Xcode + iOS simulator (for iOS local testing)

## Setup

```bash
cp .env.example .env
npm install
npm run start
```

## Environment

`EXPO_PUBLIC_API_BASE_URL` must point to backend-mobile API.

Examples:

- iOS simulator to local backend: `http://127.0.0.1:8100`
- Android emulator to local backend: `http://10.0.2.2:8100`

## Build

```bash
eas build --platform ios --profile production
```
