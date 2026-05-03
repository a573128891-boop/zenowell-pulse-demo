# ZenoWell Partner Pulse Link

A lightweight React prototype for the ZenoWell frontend task. It visualizes simulated breathing and heartbeat signals, then updates the partner heartbeat waveform when a subscribed partner stream receives fresh mock packets.

## Highlights

- Canvas-rendered heartbeat and breathing waveforms with smooth continuous motion.
- Simulated local vitals and partner wearable packets.
- Partner subscription control with live, paused, and manual sync states.
- Responsive health-tech dashboard UI for desktop and mobile.

## Run Locally

```bash
npm install
npm start
```

Local preview: [http://localhost:3000](http://localhost:3000)

After building, the static preview server can also be used:

```bash
npm run preview
```

## Verify

```bash
npm test -- --watchAll=false
npm run build
```

## Delivery Notes

The app is self-contained and does not connect to real hardware. The partner stream is modeled with timed React state updates, which makes the waveform and metrics refresh as new packets arrive.
