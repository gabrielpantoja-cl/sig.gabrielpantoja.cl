import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { UpdateNotice } from "@/components/UpdateNotice";
import { Analytics } from "@/components/Analytics";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "SIG de suelo — Compraventas de suelo | gabrielpantoja.cl",
  description:
    "Mapa interactivo y datos de consulta pública de compraventas de suelo en Chile, elaborados a partir de registros públicos del SII y de los Conservadores de Bienes Raíces (CBR). Consulta por comuna, año, monto, superficie y ROL; descarga CSV/GeoJSON.",
  metadataBase: new URL("https://sig.gabrielpantoja.cl"),
};

// Color de la barra de estado en Android: el mismo fondo del header (los
// valores de --background en globals.css), así la barra no corta la página.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0a" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        {/* Monitor de despliegues: vive en el layout, no en la página, para
            que siga vigilando en cualquier ruta que se agregue después. */}
        <UpdateNotice />
        {/* Analítica interna sin cookies (ver lib/analytics-events.ts). */}
        <Analytics />
      </body>
    </html>
  );
}
