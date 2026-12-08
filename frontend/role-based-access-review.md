### 1. Overview
Project Orion uses role-based access control to restrict application functionality according to a user's assigned role. The React frontend uses protected routes and role-dependent controls, while the FastAPI backend is responsible for authenticating requests and enforcing permissions to protected resources.

### 2. User roles and frontend access
below is a summary of fronent route permissions for each user with access to individual features listed
[ProtectedRoute] and its [allowedRoles] property in 'frontend/client/App.tsx' restrict protected 
routes. Public routes have no [ProtectedRoute] wrapper with those being / , /login , /reset-password ,
/about and /stitch .
**User** 
Standard authenticated functionality including crowd monitoring and analytics  
[Restrictions] Cannot access admin only routes or add players via the frontend

**Player**
Has access to the Dashboard, player performance, reports, profile and settings
[Restrictions] Cannot access admin only routes, crowd monitoring, analytics or add players via the frontend

**Coach**
Has access to the Dashboard, player performance, add players, reports, profile, crowd monitoring analytics and settings
[Restrictions] Cannot access admin only routes

**Admin**
Has access to Every route on the site
[Restrictions] No restrictions

**NOTES**
frontend/client/lib/auth.ts also provides canManagePlayers() to coaches and admins, to manage players and is used in PlayerPerformance.tsx 

### 3. Backend Access
Authenticated requests use an Authorization: Bearer <token> header. Frontend route restrictions 
alone do not prevent direct API access. 

[backend/app/auth/dependencies.py] and [get_current_user()] decodes the Bearer access token and returns 401 when decoding fails. require_admin() rejects non-admin token roles with 403.

[backend/app/main.py] registers routers without global authentication dependencies; protection is applied by individual routes or router configuration.

for more information on how the backend accesses users and restricts access, check the backend folders' documentation.

## 4. issues to fix later

Frontend/backend mismatch: player is blocked from /analytics and /crowd-monitor in the frontend,
but the reviewed backend analytics and crowd-result endpoints permit access to owned jobs 
regardless of non-admin role. Confirm whether this is intended.

Role changes: job and analytics checks use the role in the access-token payload, whereas 
administrative account operations query the database. Verify how quickly role changes take effect 
for existing tokens.

unauthenticated backend endpoints: "Player record" endpoints in backend/app/routes/players.py, 
including adding players, Excel uploads, deleting players and listing players have no 
authentication dependency. POST /api/crowd also has no authentication dependency with these being 
able to be access without logging in regardless of frontend role restrictions. Backend 
authentication should be implemented in future PRs to stop unauthorised access.

further work into the token storage will be reviewed in job #29
