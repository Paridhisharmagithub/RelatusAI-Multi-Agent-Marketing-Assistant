import './globals.css';
import { Rowdies } from 'next/font/google';

const rowdies = Rowdies({
  subsets: ['latin'],
  weight: ['300'], // only use thin weight
  variable: '--font-rowdies',
});

export const metadata = {
  title: "CampaignAI",
  description: "AI-powered marketing platform",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={`${rowdies.variable} antialiased`}>
        {children}
      </body>
    </html>
  );
}
