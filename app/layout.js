import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata = {
  title: "Punto Verde Manta · Adopta un punto, limpia Manta",
  description:
    "Mapa en vivo para reportar, adoptar y limpiar puntos de basura en Manta, Ecuador.",
};

export const viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
