import Script from "next/script";

/**
 * Droplet-friendly visitor stats via Umami (self-host on the same DO box).
 * Set NEXT_PUBLIC_UMAMI_SCRIPT_URL + NEXT_PUBLIC_UMAMI_WEBSITE_ID after Umami is up.
 * Optional NEXT_PUBLIC_UMAMI_HOST_URL when the tracker is reverse-proxied under a path
 * (e.g. https://kaani.devs.surf/umami).
 */
export function SiteAnalytics() {
  const umamiSrc = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
  const umamiId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;
  const umamiHost = process.env.NEXT_PUBLIC_UMAMI_HOST_URL;

  if (!umamiSrc || !umamiId) return null;

  return (
    <Script
      defer
      src={umamiSrc}
      data-website-id={umamiId}
      {...(umamiHost ? { "data-host-url": umamiHost } : {})}
      strategy="afterInteractive"
    />
  );
}
