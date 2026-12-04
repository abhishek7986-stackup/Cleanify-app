/**
 * The customer app's manifest (the staff app's is /manifest.webmanifest).
 * Its own id and scope make it a separate installable app, and the one the
 * Play Store package (a Trusted Web Activity) wraps.
 */
export const dynamic = "force-static";

export function GET() {
  return Response.json(
    {
      id: "/book",
      name: "Cleanify: Home Cleaning",
      short_name: "Cleanify",
      description: "Book water tank, sofa, carpet, kitchen and more cleaning in Hyderabad.",
      start_url: "/book?source=pwa",
      scope: "/book/",
      display: "standalone",
      orientation: "portrait",
      background_color: "#eef1f0",
      theme_color: "#0b3532",
      categories: ["lifestyle", "shopping"],
      icons: [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json" } },
  );
}
