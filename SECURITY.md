# Security

## Reporting a problem

Please report security problems privately through [GitHub's private vulnerability reporting](https://github.com/omkhar-kosuri/AstroFix/security/advisories/new), not as a public issue. Include what you found, how to reproduce it, and what an attacker could do with it. We aim to reply within a week.

## Supported versions

Only the latest commit on `main` is supported.

## How AstroFix protects a public server

AstroFix has no accounts. The protections below are designed for a small public demonstration, not for storing sensitive photos.

### Privacy

- **Each browser only sees its own photos.** The website makes up a random visitor key, keeps it in the browser's local storage, and sends it in the `X-AstroFix-Client` header. The photo list, history and statistics only include photos uploaded with that key. Without a key they are empty.
- **Only the uploader can delete.** Deleting a photo, a calibration frame or a result needs the same visitor key that uploaded it.
- **Links work like private shares.** Every photo and result has a random 128-bit id. Anyone who has the link can open it, but it is never listed, and it cannot be guessed.
- **The key identifies nobody.** It is random and not tied to a person, an address or a device. Clearing the browser's site data starts a new, empty workspace.
- **No tracking.** The website loads no analytics, advertising or third-party scripts, and its fonts are served from the same address.

### Abuse protection (the API "firewall")

- **Rate limits per visitor**, in a sliding one-minute window. Uploads, samples, analysis and processing runs have the tightest limit (30 a minute by default), other changes 120, and reads 1,200. Going over returns `429 Too Many Requests` with a `Retry-After` header.
- **Real addresses behind a proxy.** When `ASTROFIX_TRUSTED_PROXY_HEADER` names a header (like `cf-connecting-ip` behind a Cloudflare tunnel), visitors are counted by the address in it. Only set it when clients cannot reach the server directly, or they could fake that header.
- **Upload limits.** Files are refused above 150 MB or 60 megapixels, and only known image formats are accepted. Every file is fully decoded before it is kept.
- **Safe storage.** Files are saved under random names. The uploaded file name is only display text, and every stored path is checked to stay inside the storage folder.
- **Locked-down CORS.** Only the addresses in `ASTROFIX_ALLOWED_ORIGINS` may call the API from a browser.
- **No internal details in errors.** Unexpected errors are logged on the server and answered with a plain message.

### Headers

The backend and the Vercel website send a strict `Content-Security-Policy`, plus `Strict-Transport-Security` over HTTPS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` and `Cross-Origin-Opener-Policy`. API answers are never cached, and the server does not announce its software.

### Running it publicly

`scripts/start-public.ps1` turns on what a public server needs: the backend listens only on the local machine, the Cloudflare tunnel is the only way in, visitors are counted by Cloudflare's address header, and the interactive API pages at `/docs` are switched off. Cloudflare's network also absorbs floods before they reach your PC.

## Known limits

- There is no login. Anyone with a photo's link can view, process and download it.
- Rate limits live in memory and reset when the server restarts. They cover one server process.
- Photos from before visitor keys existed are not listed for anyone. They can still be opened by their link.
- Anyone who can reach the server directly, without the tunnel, can use any visitor key they know.
