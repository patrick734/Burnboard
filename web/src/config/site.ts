/**
 * Every setting for the Burnboard site lives here. Until Burnboard's address is set, the site shows its pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Burnboard",
    ticker: "BURN",
    tagline: "Buy and burn any Montra coin on Elysium in one click, or burn what you hold. Every coin gets a public leaderboard of its burners.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    burnboard: "0x1a2e177F86F9B45B3DeBD15012d7fAb1c1b4448A" as `0x${string}` | "",
    feeVault: "0x61A1b9d4eAAd18196ce74F6E0cc0a62C02A60B1E" as `0x${string}` | "",
    /** The $BURN token, once launched on Montra. */
    token: "0x00408f8d17897c249c19b186285f1eca5c975450" as `0x${string}` | "",
  },
  /** Block Burnboard was deployed at. */
  deployBlock: 15731168,

  /** ElyNames on Elysium, for showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  /** Quick picks for a buy-and-burn, in HYPE. */
  burnAmounts: ["0.1", "0.5", "1", "5"],
  /** Slippage choices for buy-and-burns, in percent. */
  slippages: [1, 3, 5, 10],
  /** How long a buy-and-burn may wait to confirm before it's refused, in seconds. */
  deadlineSeconds: 300,
  /** How many burners a coin's leaderboard shows, and how many it reads at most. */
  leaderboardSize: 25,
  leaderboardReadMax: 2000,
  /** How many of the newest coins the home page ranks. */
  coinsShown: 60,

  links: {
    /** The site's own address: share cards and links on X point here. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://burnboard.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once Burnboard's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.burnboard);
