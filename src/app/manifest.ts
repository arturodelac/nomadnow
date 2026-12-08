import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NomadNow",
    short_name: "NomadNow",
    description: "Connect with neighbors in the Nomad building / Conecta con vecinos del edificio Nomad",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#4A82A0",
    theme_color: "#4A82A0",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
