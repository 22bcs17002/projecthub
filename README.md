PROJECTHUB – TEAM TASK MANAGER
================================

A full-stack web application designed to help teams manage projects, assign tasks, and track progress efficiently with role-based access.

Live Demo:
projecthub-production-3d37.up.railway.app

GitHub Repository:
https://github.com/22bcs17002/projecthub.git

--------------------------------------------------

PROJECT OVERVIEW

ProjectHub is a web-based task management system where users can:
- Create and manage projects
- Assign tasks to team members
- Track task progress
- Monitor overall project status via dashboard

This project demonstrates full-stack development including frontend, backend, database integration, and cloud deployment.

--------------------------------------------------

KEY FEATURES

1. USER AUTHENTICATION
- Signup and Login system
- Password hashing for security
- Role-based access (Admin / Member)

2. PROJECT MANAGEMENT
- Create new projects
- View project details
- Track project ownership and members

3. TASK MANAGEMENT
- Create tasks inside projects
- Assign tasks to users
- Set task status:
  - To Do
  - Doing
  - Done
- Add due dates

4. DASHBOARD ANALYTICS
- Total number of projects
- Total number of tasks
- Tasks assigned to current user
- Overdue tasks

5. TASK FILTERING
- View tasks based on status:
  - All
  - To Do
  - Doing
  - Done

6. MODERN UI
- Clean card-based layout
- Responsive design
- Interactive elements with hover effects

--------------------------------------------------

TECH STACK

Frontend:
- HTML (structure)
- CSS (styling)
- JavaScript (logic and API calls)

Backend:
- Node.js (without frameworks like Express)
- Built-in HTTP module

Database:
- SQLite (lightweight file-based database)

Deployment:
- Railway (cloud hosting)

--------------------------------------------------

PROJECT STRUCTURE

projecthub/
│
├── public/
│   ├── index.html      → Main UI
│   ├── styles.css      → Styling
│   └── app.js          → Frontend logic
│
├── server.js           → Backend server
├── package.json        → Project config
├── package-lock.json   → Dependency lock
└── projecthub.sqlite   → Database file

--------------------------------------------------

HOW THE SYSTEM WORKS

1. The frontend (HTML + JS) sends requests to backend APIs.
2. Backend (Node.js) processes requests.
3. Data is stored/retrieved from SQLite database.
4. Server sends response back to frontend.
5. UI updates dynamically.

Example Flow:
User creates task → request sent → backend stores in DB → dashboard updates

--------------------------------------------------

API FUNCTIONALITY

The backend provides endpoints for:
- User signup and login
- Project creation and retrieval
- Task creation and updates
- Fetching dashboard metrics

All APIs are handled using Node.js HTTP module.

--------------------------------------------------

DATABASE DESIGN

Tables used:

1. USERS
- id
- name
- email
- password_hash
- role

2. PROJECTS
- id
- name
- owner_id

3. TASKS
- id
- title
- status
- assigned_to
- project_id
- due_date

--------------------------------------------------

INSTALLATION (LOCAL SETUP)

Step 1: Clone repository
git clone https://github.com/22bcs117002/projecthub.git
cd projecthub

Step 2: Install dependencies
npm install

Step 3: Start server
node server.js

Step 4: Open browser
http://localhost:3000

--------------------------------------------------

DEPLOYMENT PROCESS

This project is deployed using Railway.

Steps:
1. Push code to GitHub
2. Create new Railway project
3. Connect GitHub repository
4. Railway auto-detects Node.js app
5. Deploy automatically
6. Generate public domain

--------------------------------------------------

ENVIRONMENT CONFIGURATION

The application uses:

PORT = process.env.PORT || 3000

This allows it to run both locally and on cloud platforms.

No .env file is required for this project.

--------------------------------------------------

LIMITATIONS

- SQLite is used (not scalable for large production apps)
- Data may reset on redeployment
- No JWT/session-based authentication
- No real-time updates

--------------------------------------------------

FUTURE IMPROVEMENTS

- Use PostgreSQL or MongoDB
- Implement JWT authentication
- Add notifications system
- Add file attachments to tasks
- Add team collaboration features
- Improve UI using React

--------------------------------------------------

LEARNING OUTCOMES

From this project, the following concepts were learned:

- Full-stack development
- REST API creation
- Database integration
- Authentication system
- Deployment on cloud (Railway)
- Debugging and UI design

--------------------------------------------------

AUTHOR

Rakshit

--------------------------------------------------

ACKNOWLEDGEMENT

This project was developed as part of an academic assignment to understand full-stack development and deployment.

--------------------------------------------------
