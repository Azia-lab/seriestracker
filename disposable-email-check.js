const BLOCKLIST_URL = new URL("./disposable-email-domains.txt", import.meta.url);
const FALLBACK_DOMAINS = new Set([
  "10minutemail.com",
  "dispostable.com",
  "dropmail.me",
  "emailondeck.com",
  "fakeinbox.com",
  "getnada.com",
  "guerrillamail.com",
  "guerrillamailblock.com",
  "maildrop.cc",
  "mailinator.com",
  "mailnesia.com",
  "mintemail.com",
  "mohmal.com",
  "mytemp.email",
  "sharklasers.com",
  "temp-mail.org",
  "tempmail.com",
  "throwawaymail.com",
  "trashmail.com",
  "yopmail.com",
]);

let blocklistPromise = null;

function loadDisposableDomains() {
  if (!blocklistPromise) {
    blocklistPromise = fetch(BLOCKLIST_URL, { cache: "force-cache" })
      .then((response) => {
        if (!response.ok) {
          throw new Error("Disposable email blocklist is unavailable.");
        }
        return response.text();
      })
      .then(
        (content) =>
          new Set(
            content
              .split(/\r?\n/)
              .map((domain) => domain.trim().toLowerCase())
              .filter(Boolean)
          )
      )
      .catch(() => FALLBACK_DOMAINS);
  }

  return blocklistPromise;
}

export async function isDisposableEmailDomain(email) {
  const separatorIndex = String(email).lastIndexOf("@");
  const domain = String(email).slice(separatorIndex + 1).trim().toLowerCase().replace(/\.$/, "");
  const domainParts = domain.split(".").filter(Boolean);

  if (separatorIndex < 0 || domainParts.length < 2) {
    return false;
  }

  const blockedDomains = await loadDisposableDomains();
  for (let index = 0; index < domainParts.length - 1; index += 1) {
    if (blockedDomains.has(domainParts.slice(index).join("."))) {
      return true;
    }
  }

  return false;
}
