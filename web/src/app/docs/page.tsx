import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Burnboard does",
      body: (
        <p>
          Burnboard burns any coin launched on Montra on Elysium (chain {ELYSIUM.id}): buy it with HYPE and burn it in one transaction, or burn tokens you already hold. Every burn
          is counted, so each coin has a public leaderboard of its burners.
        </p>
      ),
    },
    {
      id: "burn",
      title: "Burning",
      body: (
        <Bullets
          items={[
            <>
              Buy &amp; burn: pick an amount of HYPE. The site shows a live quote and the least you&apos;ll accept with your slippage setting; the pool sends the tokens straight to
              the dead address.
            </>,
            <>Burn what you hold: approve and burn any amount. It&apos;s free.</>,
            <>Add an optional note (up to 80 characters); it&apos;s recorded with the burn.</>,
          ]}
        />
      ),
    },
    {
      id: "board",
      title: "Leaderboards",
      body: (
        <p>
          Each coin&apos;s leaderboard ranks wallets by tokens burned through Burnboard, with their share of the supply and the HYPE they spent. The coin page also shows everything
          at the dead address, including burns made elsewhere. The home page ranks coins by HYPE spent burning them.
        </p>
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          Buy-and-burns pay 1% (capped at 2%). Half goes to the coin&apos;s creator, who can claim it any time; the rest goes to the fee vault, which sends it only to the treasury.
          Burning held tokens is free. ${t} is Burnboard&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Burnboard", SITE.addresses.burnboard],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">buyAndBurn(coin, minOut, deadline, note)</span> (payable), <span className="num">burn(coin, amount, note)</span>,{" "}
          <span className="num">quote(coin, amountIn)</span> (reverts <span className="num">QuoteResult(out)</span>), <span className="num">claim(wallet)</span>. Reads:{" "}
          <span className="num">statsOf</span>, <span className="num">statsMany</span>, <span className="num">burnersPage(coin, start, limit)</span>,{" "}
          <span className="num">burnedBy</span>, <span className="num">coinsPage</span>, <span className="num">coinsOf</span>. Event:{" "}
          <span className="num">Burned(coin, wallet, tokens, hype, fee, creatorCut, note)</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>Buy and burn any Montra coin in one transaction, or burn what you hold, with a public leaderboard per coin.</p>}
      sections={sections}
    />
  );
}
