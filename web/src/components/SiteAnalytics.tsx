import Script from "next/script";

/**
 * Droplet-friendly visitor stats via Umami (self-host on the same DO box).
 * Set NEXT_PUBLIC_UMAMI_SCRIPT_URL + NEXT_PUBLIC_UMAMI_WEBSITE_ID after Umami is up.
 */
export function SiteAnalytics() {
  const umamiSrc = process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL;
  const umamiId = process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID;

  if (!umamiSrc || !umamiId) return null;

  return (
    <Script
      defer
      src={umamiSrc}
      data-website-id={umamiId}
      strategy="afterInteractive"
    />
  );
}
