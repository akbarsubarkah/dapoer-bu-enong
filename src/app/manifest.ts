import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dapoer Bu Enong",
    short_name: "Dapoer Bu Enong",
    description: "Masakan Rumahan, Rasa Istimewa. Pesan makanan & cemilan khas Jiput, Pandeglang.",
    start_url: "/",
    display: "standalone",
    background_color: "#fffaf4",
    theme_color: "#7b232b",
    orientation: "portrait",
    icons: [
      {
        src: "/images/logo.jpg",
        sizes: "512x512",
        type: "image/jpeg",
      },
    ],
  };
}
