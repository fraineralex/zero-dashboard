import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Zero Dash — Un dashboard sin dashboard",
  description: "Empieza con una pregunta. Zero Dash transforma tus consultas por texto o voz en gráficos y datos útiles, en un solo lienzo. Demo con datos simulados.",
  openGraph: { title: "Zero Dash — Un dashboard sin dashboard", description: "Cero gráficos al entrar. Toda tu empresa cuando preguntas.", siteName: "Zero Dash", locale: "es_DO", type: "website" },
  twitter: { card: "summary_large_image", title: "Zero Dash — Un dashboard sin dashboard", description: "Empieza con una pregunta. Mira cómo cambia tu lienzo." },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="es"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body>{children}</body>
    </html>
  );
}
