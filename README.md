# MetaCheckClient
MetaCheckClient tvoří společně s MetaCheckAPI https://github.com/LIBCAS/MetaCheckAPI kompletní softwarové řešení MetaCheck.

Software MetaCheck zajišťuje proces kontroly a zlepšování nástrojů digitalizační linky využívajích umělou inteligenci a strojové účení, které slouží k automatizovanému vytváření metadat. Systém je propojený na nástroj Metakat https://github.com/DCGM/MetaKat vyhodnocuje jeho výstupy a s přihlédnutím k automatizovaným hodnocením kvality těchto kroků upozorňuje operátora na nutnost řešení specifických problémů a umožňuje korekce případných nedostatků. Aplikace současně zajišťuje zpětnou vazbu předáním ručně opravených výstupů k přetrénování nástrojů strojového učení.

MetaCheck je výstupem projektu Smart digilinka – strojové učení pro digitalizaci tištěného dědictví (ID: DH23P03OVV066) podpořeného z dotačního programu Ministerstva kultury ČR NAKI III. Více o projektu https://smart.lib.cas.cz/.

Více informací na https://github.com/LIBCAS/MetaCheck a na wiki jednotlivých částí MetaCheckClient a MetaCheckAPI.


## Build

Run `npm ci` and `npm run build`. Before compilation, the build downloads the latest
ProArc form definitions and translations from `proarc/proarc-client` on GitHub
(branch `master`). Network access to GitHub is required; a failed import stops the build.
See [ProArc form import](src/assets/proarc-ndk/README.md) for details.

## Confidence icon colors

Each installation can override confidence and provenance icon colors in
`assets/shared/globals.js` (source: `src/assets/shared/globals.js`):

```javascript
var METACHECK_GLOBAL = {
  apiUrl: '/metacheck',
  confidenceColors: {
    none: '#444746',     // Missing score or unknown/mixed origin
    low: '#d32f2f',      // Automatic confidence below 70%
    medium: '#a87900',   // Automatic confidence from 70% to below 90%
    high: '#008a36',     // Automatic confidence from 90% to 100%
    imported: '#54616f', // Imported values
    edited: '#1565c0',   // Manual entries and unsaved edits
  },
};
```

The colors apply to forms, tables, thumbnails, the structure tree and the legend.
Use `#RGB` or `#RRGGBB`; omitted or invalid values keep the existing defaults.
The confidence thresholds and provenance rules remain the same. Edit the deployed
file and reload the page to apply changes; rebuilding the application is not required.
Serve this configuration file with revalidation or a short cache lifetime so browsers
receive installation changes.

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
