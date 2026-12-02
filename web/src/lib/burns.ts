"use client";

import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { BaseError, ContractFunctionRevertedError, type Address, type PublicClient } from "viem";
import { usePublicClient, useReadContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { burnboard } from "./coins";

export const DEAD = "0x000000000000000000000000000000000000dEaD" as Address;

export type Stats = { coin: Address; burned: bigint; hypeSpent: bigint; burners: number; burns: number; lastBurnAt: number };
export type Entry = { wallet: Address; burned: bigint; hypeSpent: bigint };

const toStats = (coin: Address, x: unknown): Stats => {
  const s = x as Record<string, unknown>;
  return { coin, burned: s.burned as bigint, hypeSpent: s.hypeSpent as bigint, burners: Number(s.burners), burns: Number(s.burns), lastBurnAt: Number(s.lastBurnAt) };
};

/** Tokens the pool gives right now for `amountIn` HYPE (the contract's quote reverts with the answer). */
export async function quote(pc: PublicClient, coin: Address, amountIn: bigint): Promise<bigint> {
  try {
    await pc.simulateContract({ ...burnboard, functionName: "quote", args: [coin, amountIn] });
  } catch (e) {
    const r = e instanceof BaseError ? (e.walk((x) => x instanceof ContractFunctionRevertedError) as ContractFunctionRevertedError | null) : null;
    if (r?.data?.errorName === "QuoteResult") return r.data.args?.[0] as bigint;
    throw e;
  }
  throw new Error("No quote");
}

export function useDebounced<T>(value: T, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** A live quote for burning `amountIn` HYPE worth of `coin`, refreshed every few seconds. */
export function useQuote(coin: Address, amountIn: bigint) {
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const amt = useDebounced(amountIn);
  return useQuery({
    queryKey: ["quote", coin, String(amt)],
    enabled: IS_LIVE && !!pc && amt > 0n,
    refetchInterval: 8_000,
    retry: false,
    queryFn: () => quote(pc!, coin, amt),
  });
}

export function useStats(coins: readonly Address[]) {
  const q = useReadContract({ ...burnboard, functionName: "statsMany", args: [coins as Address[]], query: { enabled: IS_LIVE && coins.length > 0, refetchInterval: 12_000 } });
  return { stats: ((q.data as unknown[] | undefined) ?? []).map((x, i) => toStats(coins[i], x)), refetch: q.refetch, isLoading: q.isLoading && coins.length > 0 };
}

/** A coin's burners, read in pages, biggest first. */
export function useLeaderboard(coin: Address, burners: number) {
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  return useQuery({
    queryKey: ["board", coin, burners],
    enabled: IS_LIVE && !!pc && burners > 0,
    refetchInterval: 15_000,
    queryFn: async () => {
      const all: Entry[] = [];
      const n = Math.min(burners, SITE.leaderboardReadMax);
      for (let start = 0; start < n; start += 200) {
        const page = (await pc!.readContract({ ...burnboard, functionName: "burnersPage", args: [coin, BigInt(start), 200n] })) as readonly Entry[];
        all.push(...page.map((e) => ({ wallet: e.wallet, burned: e.burned, hypeSpent: e.hypeSpent })));
      }
      return all.sort((a, b) => (b.burned > a.burned ? 1 : b.burned < a.burned ? -1 : 0));
    },
  });
}

/** "4.21%" of supply, to two decimals (or "<0.01%"). */
export function pctOf(part: bigint, supply: bigint | undefined) {
  if (!supply || supply === 0n) return "";
  const bp = Number((part * 1_000_000n) / supply) / 10_000;
  if (part > 0n && bp < 0.01) return "<0.01%";
  return `${bp.toFixed(2)}%`;
}
