import { MyBurns, TopCoins } from "@/components/burn-boxes";
import { Contracts } from "@/components/contracts";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { Lookup } from "@/components/lookup";

export default function Home() {
  return (
    <div id="top">
      <Header />
      <main className="mx-auto max-w-[1240px] space-y-4 px-4 pb-16 sm:px-6">
        <div className="py-8 sm:py-12">
          <span className="label !text-sea">Burns on Elysium mainnet</span>
          <h1 className="mt-3 max-w-[900px] text-[32px] font-semibold leading-[1.08] tracking-tight sm:text-[48px]">
            Burn any coin. <span className="text-gold">Top the board.</span>
          </h1>
          <p className="mt-4 max-w-[720px] text-[15px] leading-relaxed text-soft">
            Buy any coin launched on Montra and burn it in one transaction, or burn tokens you already hold. Every burn goes to the dead address for good and counts toward that
            coin&apos;s public leaderboard of burners.
          </p>
        </div>
        <Lookup />
        <TopCoins index="02" />
        <MyBurns index="03" />
        <Contracts />
      </main>
      <Footer />
    </div>
  );
}
