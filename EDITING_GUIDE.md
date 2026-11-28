# Jarvis Command Center — Editing Guide

This is a small, editable Windows project. An AI coding assistant can open this folder and update the source directly.

## Files

- `index.html` — page structure and accessible labels.
- `styles.css` — layout, colors, sizing, and visual effects.
- `app.js` — interactive buttons, local tasks/calendar/workflows, voice controls, screen share UI, and local browser storage.
- `server.js` — local-only web server and optional connection to Ollama on this computer.
- `start-jarvis.ps1` and `Start Jarvis.cmd` — start the local page in the Windows browser.
- `assets/jarvis-background.png` — the reference dashboard image used as the page background.
- `README.md` — current abilities, limitations, and setup.

## Run on Windows

Open the project folder in File Explorer and double-click `Start Jarvis.cmd`. Do not open the `.cmd` file inside a code editor. The page is served at `http://127.0.0.1:4317/` while its local server is running. Node.js is required.

## Editing notes

- Preserve the supplied Jarvis dashboard image and its dark cyan visual style unless the owner asks for a redesign.
- Do not claim that placeholder numbers on the image are live computer measurements.
- Keep microphone and screen work local. Never add cloud audio or image uploads without the owner's explicit choice.
- Keep WhatsApp messages, browser submissions, computer control, and code self-modification behind an explicit review and approval step.
- Update this guide and `README.md` when adding or removing a capability.

This archive excludes model weights, API keys, WhatsApp data, and other personal data.

