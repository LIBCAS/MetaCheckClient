# MetaCheckClient
MetaCheckClient

## Keycloak

Authentication uses the same public Keycloak client as ProArc (keycloak-js 26.2.4,
Authorization Code + PKCE S256). Server, realm and client ID are loaded from
<apiUrl>/auth/config; set apiUrl in src/assets/shared/globals.js.
There is no client secret or duplicate realm configuration in the frontend.

For each deployed frontend URL, configure the corresponding Valid Redirect URIs,
Valid Post Logout Redirect URIs and Web Origins on the existing proarcClient
in Keycloak. Include routed frontend URLs (for example https://metacheck.example.org/*)
so login can return to an opened batch. Serve production deployments over HTTPS.

The app checks SSO on startup and shows a sign-in screen when there is no session.
It loads protected pages and client configuration only after sign-in. Access and
refresh tokens stay in memory; the client refreshes tokens before protected API
requests and sends bearer headers only to the configured API origin and path.
Thumbnails also use authenticated HTTP blob requests. HTTP 401 clears the local
identity, 403 displays an access-denied message, and failed requests are never
automatically replayed. Sign-out uses Keycloak's shared SSO logout.

The API controls the required realm role with keycloak.requiredRole (default
proarc). Application info at GET /rest/v1/application remains public.
