"use client";

import type { Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { ELYSIUM } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { useCoin, useNames } from "@/lib/coins";
import { explorerAddress } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { DEAD, pctOf, useStats } from "@/lib/burns";
import { BurnBox, Leaderboard } from "./burn-boxes";
import { ClaimBox } from "./claim-box";
import { CoinArt } from "./coin-art";
import { Stat } from "./ui";

/** A coin's page: burn it, its leaderboard, and its creator's fee share. */
export function CoinView({ coin }: { coin: Address }) {
  const { address } = useAccount();
  const c = useCoin(coin);
  const { stats, refetch } = useStats([coin]);
  const s = stats[0];
  const dec = c.decimals ?? 18;
  const supply = useReadContract({ address: coin, abi: erc20Abi, functionName: "totalSupply", chainId: ELYSIUM.id }).data as bigint | undefined;
  const dead = useReadContract({ address: coin, abi: erc20Abi, functionName: "balanceOf", args: [DEAD], chainId: ELYSIUM.id, query: { refetchInterval: 12_000 } }).data as
    | bigint
    | undefined;
  const creatorName = useNames(c.creator ? [c.creator] : [])(c.creator ?? "");
  const mine = !!address && !!c.creator && address.toLowerCase() === c.creator.toLowerCase();
  const sym = c.symbol ? `$${c.symbol}` : "this coin";
  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-4">
          <CoinArt src={c.image} symbol={c.symbol} size={72} />
          <div className="min-w-0 flex-1">
            <span className="label">Burnboard</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">
              {c.name ?? "…"} <span className="text-gold">{c.symbol ? `$${c.symbol}` : ""}</span>
            </h1>
            {c.description && <p className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-soft">{c.description}</p>}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label="Burned here" accent="gold" value={fmt(s?.burned ?? 0n, dec)} sub={`${pctOf(s?.burned ?? 0n, supply) || "0%"} of supply`} />
          <Stat label="HYPE spent" value={fmt(s?.hypeSpent ?? 0n)} sub={`${s?.burns ?? 0} burns by ${s?.burners ?? 0} wallets`} />
          <Stat label="Dead address" value={fmt(dead ?? 0n, dec)} sub={`${pctOf(dead ?? 0n, supply) || "0%"} of supply, burned anywhere`} />
          <Stat
            label="Creator"
            accent="sea"
            value={c.creator ? (creatorName ?? short(c.creator)) : c.loading ? "…" : "none"}
            sub={
              c.creator ? (
                <a href={explorerAddress(c.creator)} target="_blank" rel="noreferrer" className="hover:text-sea">
                  earns half of the fee ↗
                </a>
              ) : (
                "this coin names no creator"
              )
            }
          />
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <div className="space-y-4">
          <div className="panel p-4 sm:p-5">
            <span className="label">{sym} leaderboard</span>
            <div className="mt-3">
              <Leaderboard coin={coin} burners={s?.burners ?? 0} decimals={dec} supply={supply} symbol={c.symbol} />
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <div className="panel p-4 sm:p-5">
            <BurnBox coin={coin} symbol={c.symbol} decimals={dec} supply={supply} onDone={refetch} />
          </div>
          {c.creator && (
            <div className="panel p-4 sm:p-5">
              <span className="label">{mine ? "Your half of the fee on burns" : "The creator's earnings"}</span>
              <div className="mt-3">
                <ClaimBox creator={c.creator} mine={mine} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
