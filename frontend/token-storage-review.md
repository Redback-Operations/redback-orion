### 1. Overview 
This review is about examining how Project Orion generates, stores, retrieves and manages authentication tokens across the frontend and some insight into the backend.

### 2. Token generation
The backend generates access and refresh tokens through the [_issue_tokens()] in 'backend/app/routes/auth.py'
utilising the JWT functions from 'backend/app/auth/jwt.py'.

Both tokens contain the user's ID, email, role, expiration timestamp and token type

**Access token** Authenticates requests to protected backend endpoints, 
    Expiration = 60 minutes
**refresh token** obtains the replacement access and refresh tokens 
    Expiration = 7 days

### 3. Frontend token storage
In 'frontend/client/lib/auth.ts', the [saveAuthSession()] function stores authentication data in the browser's [localStorage]
LocalStorage retains this data across page refreshes and browser restarts

The shared [getAccessToken()] function also checks the historical keys [access_token] and [authToken] for backwards compatibility. Frontend API requests attach the access token using the Authorization: Bearer <token> header, as shown in 'frontend/client/lib/api.ts'.

### 4. Backend token storage
In 'backend/app/routes/auth.py', the JWT token is stored in the database when tokens are issued.
The [RefreshToken] in 'backend/app/models.py' defines the [refresh_tokens] table which records the token, user id, expiry and creation timestamps.

Access tokens are validated via the backend using their JWT signature and token type

### 5. Token refresh and removal
The backend '/refresh' endpoint checks the submitted refresh JWT token, its active database record and expiration, deactivating the existiing refresh token before replacing the existing one with a new one

The backend '/logout' endpoint deactivates the submitted refresh token with the frontend 'clearAuthSession()' function removing the current and old access token keys, the refresh token and stored user information. 

A potential problem however is for example the dashboard logout only clears the browser storage and redirects
to login showing t hat not every logout path requests a backend removal of tokens.

### 6. Security recommendations and fixes
**Replace [localStorage] token storage**
Tokens in 'frontend/client/lib/auth.ts' are accessible to JS which exposes the site to a 
cross site scripting attacks
*Potential fix* store short lived access tokens in application memory, refresh tokens in site cookies
and review CSRF and CORS protections with this change

**Hash database tokens**
'backend/app/routes/auth.py' and 'backend/app/models.py' both store the original refresh token 
in the database meaning unauthorised database read access can expose usable refresh tokens
*Potential fix* increase security of tokens by hashing them in storage instead of its original
values and plan a migration strategy for existing tokens.
