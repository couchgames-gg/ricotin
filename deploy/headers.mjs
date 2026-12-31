/** The security headers of https://ricotin.maxkroner.de. The web server there has its own copy: whoever needs more changes both. */
export const HEADERS = {
  'content-security-policy': [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'", // element.style in code is allowed by this, style="..." in markup is not
    "font-src 'self'", // bundled Vollkorn and Alegreya Sans woff2 fonts
    "img-src 'self' data:", // data: is the icon of index.html
    // 'self': old Safaris fetch() the parts that Vite preloads. wss: Safari 14 does not count it as 'self'.
    "connect-src 'self' wss://ricotin.maxkroner.de",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'self' https://couchgames.maxkroner.de",
  ].join('; '),
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'referrer-policy': 'no-referrer',
  'x-content-type-options': 'nosniff',
};
