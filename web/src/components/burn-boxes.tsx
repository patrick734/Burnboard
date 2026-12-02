"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { formatUnits, parseEther, parseUnits, type Address } from "viem";
import { useAccount, useBalance, usePublicClient, useReadContract, useReadContracts, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { burnboard, useNames, useTickers } from "@/lib/coins";
import { explorerAddress, explorerTx } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { confirmed, explain, useReadyWallet } from "@/lib/hooks";
import { pctOf, useLeaderboard, useQuote, useStats, type Stats } from "@/lib/burns";
import { ClaimBox } from "./claim-box";
import { Section } from "./ui";

type Msg = { text: string; tx?: string } | null;
const chip = (on: boolean) => `chip ${on ? "border-gold/60 text-gold" : "text-muted"}`;

function Note({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return (
    <p className="num text-[12.5px] text-soft">
      {msg.text}{" "}
      {msg.tx && (
        <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
          tx ↗
        </a>
      )}
    </p>
  );
}

/** Buy-and-burn with HYPE, or burn tokens you hold, with an optional note for the board. */
export function BurnBox({ coin, symbol, decimals = 18, supply, onDone }: { coin: Address; symbol?: string; decimals?: number; supply?: bigint; onDone?: () => unknown }) {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { address } = useAccount();
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const [tab, setTab] = useState<"buy" | "held">("buy");
  const [hypeIn, setHypeIn] = useState<string>(SITE.burnAmounts[1]);
  const [tokIn, setTokIn] = useState("");
  const [slip, setSlip] = useState<number>(SITE.slippages[1]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const sym = symbol ? `$${symbol}` : "tokens";
  const feeBps = (useReadContract({ ...burnboard, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined) ?? 0;
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address, refetchInterval: 10_000 } }).data?.value;
  const held = useReadContract({
    address: coin,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [address!],
    chainId: ELYSIUM.id,
    query: { enabled: !!address, refetchInterval: 10_000 },
  }).data as bigint | undefined;
  let value = 0n;
  let tokens = 0n;
  try {
    value = hypeIn ? parseEther(hypeIn) : 0n;
  } catch {
    value = 0n;
  }
  try {
    tokens = tokIn ? parseUnits(tokIn, decimals) : 0n;
  } catch {
    tokens = 0n;
  }
  const amountIn = value - (value * BigInt(feeBps)) / 10_000n;
  const q = useQuote(coin, amountIn);
  const out = q.data;
  const minOut = out != null ? (out * BigInt(100 - slip)) / 100n : undefined;
  const tooMuch = tab === "buy" ? hype != null && value > hype : held != null && tokens > held;

  const go = async () => {
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      let hash: `0x${string}`;
      if (tab === "buy") {
        setBusy("Confirm in your wallet…");
        const deadline = BigInt(Math.floor(Date.now() / 1000) + SITE.deadlineSeconds);
        hash = await writeContractAsync({ ...burnboard, functionName: "buyAndBurn", args: [coin, minOut ?? 0n, deadline, note.trim()], value });
      } else {
        const allowed = (await pc!.readContract({ address: coin, abi: erc20Abi, functionName: "allowance", args: [address!, burnboard.address] })) as bigint;
        if (allowed < tokens) {
          setBusy(`Approve ${sym} in your wallet…`);
          await confirmed(pc!, await writeContractAsync({ address: coin, abi: erc20Abi, functionName: "approve", args: [burnboard.address, tokens], chainId: ELYSIUM.id }));
        }
        setBusy("Burn: confirm in your wallet…");
        hash = await writeContractAsync({ ...burnboard, functionName: "burn", args: [coin, tokens, note.trim()] });
      }
      setBusy("Burning…");
      await confirmed(pc!, hash);
      setMsg({
        text: tab === "buy" ? `Burned about ${fmt(out ?? 0n, decimals)} ${sym}. They're gone for good.` : `Burned ${fmt(tokens, decimals)} ${sym}. They're gone for good.`,
        tx: hash,
      });
      setNote("");
      setTokIn("");
      await Promise.all([qc.invalidateQueries(), onDone?.()]);
    } catch (e) {
      setMsg({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5">
        {(["buy", "held"] as const).map((t) => (
          <button key={t} onClick={() => (setTab(t), setMsg(null))} className={`btn h-10 ${tab === t ? "btn-gold" : ""}`}>
            {t === "buy" ? "Buy & burn" : "Burn what I hold"}
          </button>
        ))}
      </div>
      {tab === "buy" ? (
        <>
          <div>
            <div className="flex items-center justify-between">
              <span className="label">Spend (HYPE)</span>
              <span className="num text-[11px] text-muted">{hype != null ? `you hold ${fmt(hype)}` : ""}</span>
            </div>
            <input
              value={hypeIn}
              onChange={(e) => (setHypeIn(e.target.value.replace(/[^0-9.]/g, "")), setMsg(null))}
              inputMode="decimal"
              aria-label="hype amount"
              className="num mt-2 h-11 w-full border border-line bg-panel-2 px-3 text-[15px] outline-none focus:border-gold/60"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {SITE.burnAmounts.map((a) => (
                <button key={a} onClick={() => setHypeIn(a)} className={chip(hypeIn === a)}>
                  {a}
                </button>
              ))}
            </div>
          </div>
          <div className="num border border-line bg-panel-2 px-3.5 py-3 text-[12.5px] leading-relaxed">
            <div className="flex justify-between">
              <span className="text-muted">Burns about</span>
              <b className="text-gold">{q.isError ? "no Montra pool" : out != null ? `${fmt(out, decimals)} ${sym}` : value > 0n ? "…" : "—"}</b>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Of the supply</span>
              <span className="text-soft">{out != null ? pctOf(out, supply) : "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">At least, with {slip}% slippage</span>
              <span className="text-soft">{minOut != null ? fmt(minOut, decimals) : "—"}</span>
            </div>
            <div className="mt-1 text-[11px] text-dim">Burnboard&apos;s {feeBps / 100}% (half to the coin&apos;s creator) and the pool&apos;s fee come out first.</div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="label">Slippage</span>
            {SITE.slippages.map((s) => (
              <button key={s} onClick={() => setSlip(s)} className={chip(slip === s)}>
                {s}%
              </button>
            ))}
          </div>
        </>
      ) : (
        <div>
          <div className="flex items-center justify-between">
            <span className="label">Burn ({sym})</span>
            <span className="num text-[11px] text-muted">{held != null ? `you hold ${fmt(held, decimals)}` : ""}</span>
          </div>
          <div className="mt-2 flex gap-2">
            <input
              value={tokIn}
              onChange={(e) => (setTokIn(e.target.value.replace(/[^0-9.]/g, "")), setMsg(null))}
              inputMode="decimal"
              aria-label="token amount"
              className="num h-11 min-w-0 flex-1 border border-line bg-panel-2 px-3 text-[15px] outline-none focus:border-gold/60"
            />
            <button onClick={() => setTokIn(held != null ? formatUnits(held, decimals) : "")} className="btn h-11 px-3 text-[10.5px]">
              All
            </button>
          </div>
          <p className="num mt-2 text-[11.5px] text-muted">{tokens > 0n && supply ? `${pctOf(tokens, supply)} of the supply · free, no fee` : "Free, no fee."}</p>
        </div>
      )}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 80))}
        aria-label="note"
        placeholder="Optional note for the board (80 characters)"
        className="h-10 w-full border border-line bg-panel-2 px-3 text-[13px] outline-none focus:border-gold/60"
      />
      {tooMuch && <p className="num text-[11.5px] text-amber">More than you hold.</p>}
      <button
        onClick={() => void go()}
        disabled={!IS_LIVE || !!busy || tooMuch || (tab === "buy" ? value === 0n || out == null : tokens === 0n)}
        className="btn btn-gold h-12 w-full"
      >
        {busy ?? (!IS_LIVE ? "Opens at launch" : tab === "buy" ? `Buy & burn ${hypeIn || "0"} HYPE` : `Burn ${tokIn || "0"} ${sym}`)}
      </button>
      <Note msg={msg} />
      <p className="text-[11px] leading-relaxed text-dim">Burned tokens go to the dead address, where nobody can ever move them. This can&apos;t be undone.</p>
    </div>
  );
}

/** A coin's biggest burners. */
export function Leaderboard({ coin, burners, decimals = 18, supply, symbol }: { coin: Address; burners: number; decimals?: number; supply?: bigint; symbol?: string }) {
  const { address } = useAccount();
  const board = useLeaderboard(coin, burners);
  const rows = (board.data ?? []).slice(0, SITE.leaderboardSize);
  const names = useNames(rows.map((r) => r.wallet));
  const myRank = address ? (board.data ?? []).findIndex((r) => r.wallet.toLowerCase() === address.toLowerCase()) : -1;
  if (!burners) return <p className="text-[13px] text-muted">Nobody has burned {symbol ? `$${symbol}` : "this coin"} here yet. Be the first on the board.</p>;
  return (
    <div>
      <div className="divide-y divide-line border-y border-line">
        {rows.map((r, i) => {
          const me = !!address && r.wallet.toLowerCase() === address.toLowerCase();
          return (
            <div key={r.wallet} className={`num grid grid-cols-[2.2rem_1fr_auto] items-center gap-2 py-2.5 text-[12.5px] ${me ? "bg-gold/5" : ""}`}>
              <span className={i < 3 ? "font-semibold text-gold" : "text-dim"}>#{i + 1}</span>
              <a href={explorerAddress(r.wallet)} target="_blank" rel="noreferrer" className="truncate text-soft hover:text-sea">
                {me ? "you" : (names(r.wallet) ?? short(r.wallet))}
              </a>
              <span className="text-right">
                <span className="text-text">{fmt(r.burned, decimals)}</span>
                <span className="ml-2 text-[11px] text-muted">
                  {pctOf(r.burned, supply)}
                  {r.hypeSpent > 0n ? ` · ${fmt(r.hypeSpent)} HYPE` : ""}
                </span>
              </span>
            </div>
          );
        })}
      </div>
      {myRank >= SITE.leaderboardSize && <p className="num mt-2 text-[12px] text-soft">You&apos;re #{myRank + 1}.</p>}
    </div>
  );
}

function CoinRows({ stats, mine }: { stats: readonly Stats[]; mine?: (i: number) => bigint | undefined }) {
  const tickers = useTickers(stats.map((s) => s.coin));
  return (
    <div className="divide-y divide-line border-y border-line">
      {stats.map((s, i) => (
        <Link
          key={s.coin}
          href={`/coin/${s.coin}`}
          data-coin={s.coin}
          className="num grid gap-2 py-3 text-[12.5px] hover:bg-panel-2 sm:grid-cols-[2.2rem_1fr_1.2fr_1fr] sm:items-center sm:px-2"
        >
          <span className="text-dim">#{i + 1}</span>
          <span className="font-semibold text-gold">{tickers(s.coin) ?? short(s.coin)}</span>
          <span className="text-soft">
            {fmt(s.burned)} burned
            <span className="block text-[11.5px] text-muted">
              {s.burns} burn{s.burns === 1 ? "" : "s"} by {s.burners} wallet{s.burners === 1 ? "" : "s"}
            </span>
          </span>
          <span className="text-soft sm:text-right">
            {mine ? `${fmt(mine(i) ?? 0n)} by you` : `${fmt(s.hypeSpent)} HYPE`}
            <span className="block text-[11.5px] text-muted">{mine ? "open →" : "spent burning"}</span>
          </span>
        </Link>
      ))}
    </div>
  );
}

/** Coins ranked by HYPE spent burning them, among the newest on the board. */
export function TopCoins({ index }: { index: string }) {
  const count = useReadContract({ ...burnboard, functionName: "coinsCount", query: { enabled: IS_LIVE, refetchInterval: 12_000 } }).data as bigint | undefined;
  const c = Number(count ?? 0n);
  const page = useReadContract({
    ...burnboard,
    functionName: "coinsPage",
    args: [BigInt(Math.max(0, c - SITE.coinsShown)), BigInt(SITE.coinsShown)],
    query: { enabled: IS_LIVE && c > 0, refetchInterval: 12_000 },
  }).data as readonly Address[] | undefined;
  const { stats, isLoading } = useStats(page ?? []);
  const total = useReadContract({ ...burnboard, functionName: "totalHypeSpent", query: { enabled: IS_LIVE, refetchInterval: 12_000 } }).data as bigint | undefined;
  const sorted = [...stats].sort((a, b) => (b.hypeSpent > a.hypeSpent ? 1 : b.hypeSpent < a.hypeSpent ? -1 : b.burns - a.burns));
  return (
    <Section id="burned" index={index} title="Most burned" right={<span className="num text-[11.5px] text-muted">{fmt(total ?? 0n)} HYPE burned in all</span>}>
      {sorted.length ? (
        <CoinRows stats={sorted} />
      ) : (
        <p className="text-[13px] text-muted">
          {!IS_LIVE ? "Coins appear here once Burnboard is live." : isLoading ? "Loading…" : "Nothing burned yet. Open a coin to light the first one."}
        </p>
      )}
    </Section>
  );
}

/** The connected wallet's burns, and its creator fee share. */
export function MyBurns({ index }: { index: string }) {
  const { address } = useAccount();
  const coins =
    (useReadContract({ ...burnboard, functionName: "coinsOf", args: [address!], query: { enabled: IS_LIVE && !!address, refetchInterval: 12_000 } }).data as
      | readonly Address[]
      | undefined) ?? [];
  const list = [...coins].reverse();
  const { stats } = useStats(list);
  const mine = useReadContracts({
    allowFailure: true,
    contracts: list.map((c) => ({ ...burnboard, functionName: "burnedBy" as const, args: [c, address!] })),
    query: { enabled: IS_LIVE && !!address && list.length > 0, refetchInterval: 12_000 },
  });
  return (
    <Section id="mine" index={index} title="My burns">
      {!address ? (
        <p className="text-[13px] text-muted">Connect your wallet to see your burns.</p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          {stats.length ? (
            <CoinRows stats={stats} mine={(i) => mine.data?.[i]?.result as bigint | undefined} />
          ) : (
            <p className="text-[13px] text-muted">You haven&apos;t burned anything yet.</p>
          )}
          <div>
            <span className="label">If you launched a coin: your half of the fee on its burns</span>
            <div className="mt-3">
              <ClaimBox creator={address} mine />
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}
