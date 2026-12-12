# FLOODGUARD — Frontend Only (6 PM Checkpoint)

This package contains the frontend only. Backend/API/database integration is intentionally left for the later checkpoint.

## Run
1. Install Node.js LTS.
2. Extract this ZIP and open this folder in VS Code.
3. Open Terminal in this folder and run:
   `npm install`
   `npm run dev`
4. Open the localhost URL shown by Vite (normally http://localhost:5173).

## Demo accounts
All passwords: `Flood@123`
- Citizen: `citizen@floodguard.demo`
- Volunteer: `volunteer@floodguard.demo`
- Shelter Admin: `shelter@floodguard.demo`
- Super Admin: `admin@floodguard.demo`

## Included frontend
Landing page, role-specific dashboards, report submission and verification UI, SOS form and assignment UI, volunteer task UI, shelter resource form, illustrative map/route screen and analytics summary.

## Not included yet
Backend, API, database, Firebase, real authentication, persistent storage, live map provider, real routing or emergency-service integration. Data is local React state and resets on refresh. Map/routes and sample data are simulated. Do not represent this as a live emergency system.

## GitHub checkpoint
From this folder:
```bash
git init
git add .
git commit -m "Add FLOODGUARD frontend checkpoint"
git branch -M main
git remote add origin YOUR_REPOSITORY_URL
git push -u origin main
```
