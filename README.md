# Department-Wise Digital Notice Board

A responsive ABES Engineering College campus notice board built with React and Vite, backed by a local SQLite database and a Python standard-library API. Students can view and search notices without signing in. Administrators create an account on first use and can publish, edit, pin, and delete notices.

## Requirements

- Node.js 18 or newer
- Python 3.10 or newer (no additional Python packages required)

## Start the project

On Windows, double-click `start-project.bat`. Or open one terminal in this folder and run `npm install` (first run only), then `npm run dev`. This starts both the website and the SQLite API together. Open the **Local** address printed by Vite and keep the terminal open while using the board.

Select **Admin sign in** and create the first administrator account. Use a unique password of at least 10 characters and keep it private. The admin account is stored as a salted PBKDF2 password hash in SQLite. Sign-in sessions expire when the server restarts or after eight hours.

For a production build, run `npm run build`; the generated website is in `dist`. Then run `python server.py` and open `http://127.0.0.1:8000`. The server listens on localhost only.

## Features

- SQLite database persists notices between browser sessions.
- Administrator login protects all create, edit, and delete operations.
- Search supports `Ctrl+K` / `⌘K`; filter by department and category; sort by posting date.
- Pinned notices stay at the top. Expired notices automatically leave the public board.
- Responsive layout supports desktop and mobile screens.
- TV display mode filters to one department, refreshes notices every minute, and supports full-screen viewing. Open `/?display=Mechanical%20Engineering` (replace the department name as needed).

The first run inserts clearly illustrative sample notices. The database file `notice_board.db` is created beside `server.py` and is excluded from version control. Back up this file to preserve your notices. The application is configured for a local class demonstration; a public deployment needs HTTPS, managed hosting, stronger session storage, account recovery, and production security review.

## Show notices on department TVs

Build the website and run the server on a computer or campus server that stays on. Connect each TV to that server over the campus network and open its department URL, for example `http://<server-address>:8000/?display=Mechanical%20Engineering`. The display page hides admin controls, fits large screens, refreshes notices every minute, and has a full-screen button. The current server binds to localhost, so other devices cannot reach it until it is configured for campus network access and secured for that environment.

## Deploy on Render

This repository includes a Dockerfile that builds the Vite website and runs the Python API in one Render web service.

1. Push this repository to GitHub and sign in to Render.
2. In Render, choose **New → Web Service**, connect GitHub, and select this repository and the `main` branch.
3. Choose **Docker** as the runtime. Keep the Dockerfile path as `./Dockerfile` and the context as the repository root.
4. For persistent notices, attach a paid persistent disk mounted at `/var/data`. The container stores SQLite at `/var/data/notice_board.db`. Without a disk, the site can run, but notices and the admin account may be lost on restart or redeploy.
5. Create the service. Render supplies the public HTTPS URL after the first deploy. Open it and create the administrator account before sharing the link.

The TV URLs use the deployed address, for example `https://<your-service>.onrender.com/?display=Mechanical%20Engineering`. Render requires the service to listen on `0.0.0.0` and its `PORT`; the Dockerfile and server are configured for this. Review the app's security and data backup needs before using it for real campus announcements.
