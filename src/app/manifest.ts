import type { MetadataRoute } from "next";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ChessClone — Play Chess Online",
    short_name: "ChessClone",
    description:
      "Play live online chess against friends, challenge adaptive bots, and review games.",
    start_url: "/",
    display: "standalone",
    background_color: "#302e2b",
    theme_color: "#262421",
    orientation: "portrait",
    icons: [
      {
        src: "/icon.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/favicon.ico",
        sizes: "48x48",
        type: "image/x-icon",
      },
    ],
  };
}
