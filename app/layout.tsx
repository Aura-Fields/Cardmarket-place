import "@/styles/globals.css";
import type { Metadata } from "next";
import SolanaProviders from "@/components/SolanaProviders";
import Header from "@/components/Header";

// Estilos necessários para o botão da carteira Solana funcionar visualmente
import "@solana/wallet-adapter-react-ui/styles.css";

export const metadata: Metadata = {
  title: "Card Marketplace",
  description: "Web3/Fiat crowdfunding card marketplace",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-carbon text-zinc-100 min-h-screen antialiased flex flex-col">
        <SolanaProviders>
          <Header />
          <div className="flex-1">
            {children}
          </div>
        </SolanaProviders>
      </body>
    </html>
  );
}
