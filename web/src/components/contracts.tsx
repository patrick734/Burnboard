"use client";

import { SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";
import { Section } from "./ui";

/** What the contracts guarantee, and every address worth checking. */
export function Contracts() {
  const a = SITE.addresses;
  const rows: [string, string][] = [
    ["Burnboard", a.burnboard],
    ["Fee vault", a.feeVault],
    ["$" + SITE.brand.ticker + " token", a.token],
  ];
  const rules = [
    "Buy-and-burns swap straight through the coin's own Montra pool, with a slippage limit and a deadline, and the pool sends the tokens directly to the dead address. Burnboard never holds them.",
    "Burning held tokens moves them from your wallet straight to the dead address. Nobody, Burnboard included, can ever move tokens out of the dead address.",
    "What counts on the leaderboard is what actually reached the dead address, measured on-chain in the same transaction.",
    "Buy-and-burns pay a 1% fee (never more than 2%) in HYPE: half to the coin's creator, read from the coin, the rest to the fee vault. Burning held tokens is free.",
    "The team can change only the fee and that split, nothing else.",
  ];
  return (
    <Section id="contracts" index="05" title="Contracts & guarantees">
      <div className="grid gap-5 lg:grid-cols-2">
        <ul className="space-y-2 text-[13.5px] leading-relaxed text-soft">
          {rules.map((r) => (
            <li key={r} className="flex gap-2.5">
              <span className="num text-gold">›</span>
              {r}
            </li>
          ))}
        </ul>
        <div className="divide-y divide-line self-start border border-line">
          {rows.map(([label, addr]) => (
            <div key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3.5 py-2.5">
              <span className="text-[13px] text-soft">{label}</span>
              {addr ? (
                <a href={explorerAddress(addr)} target="_blank" rel="noreferrer" className="num break-all text-[11.5px] text-sea hover:underline">
                  {addr} ↗
                </a>
              ) : (
                <span className="num text-[11.5px] text-dim">at launch</span>
              )}
            </div>
          ))}
        </div>
      </div>
    </Section>
  );
}
