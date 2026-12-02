// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

/// @notice Montra coins expose the wallet that launched them.
interface ICreatorToken {
    function creator() external view returns (address);
}

/**
 * @title Burnboard
 * @notice Buy and burn any coin launched on Montra, with public leaderboards. Two ways to burn:
 *          - `buyAndBurn(coin, minOut, deadline)`: send HYPE; it buys the coin through its Uniswap v4 pool and the
 *            tokens go straight to the dead address. A small fee (`feeBps`, at most `MAX_FEE_BPS`) is taken from the
 *            HYPE first; `creatorShareBps` of it is credited to the coin's creator, the rest goes to the fee vault.
 *          - `burn(coin, amount)`: burns tokens you already hold (approve first). Free.
 *         Every burn is counted per coin and per wallet (tokens burned, and HYPE spent on buy-and-burns), so each coin
 *         has a leaderboard of its burners. Burned tokens are at the dead address for good: nobody, including this
 *         contract, can move them. The owner can change only the fee and the creator's share.
 */
contract Burnboard is IUnlockCallback, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    uint256 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 200;
    uint256 public constant MAX_NOTE = 80;

    struct CoinStats {
        uint256 burned; // tokens burned through Burnboard
        uint256 hypeSpent; // HYPE spent on buy-and-burns (including fees)
        uint32 burners;
        uint32 burns;
        uint64 lastBurnAt;
    }

    struct Entry {
        address wallet;
        uint256 burned;
        uint256 hypeSpent;
    }

    IPoolManager public immutable poolManager;
    address payable public immutable feeVault;
    IHooks public immutable hooks;
    uint24 public immutable poolFee;
    int24 public immutable tickSpacing;

    uint16 public feeBps;
    uint16 public creatorShareBps;

    address[] public coins;
    mapping(address coin => CoinStats) private _stats;
    mapping(address coin => address[]) private _burners;
    mapping(address coin => mapping(address wallet => uint256)) public burnedBy;
    mapping(address coin => mapping(address wallet => uint256)) public hypeSpentBy;
    mapping(address wallet => address[]) private _coinsOf;
    uint256 public totalHypeSpent;
    uint256 public totalBurns;
    mapping(address wallet => uint256) public owed;
    mapping(address wallet => uint256) public earned;

    event Burned(address indexed coin, address indexed wallet, uint256 tokens, uint256 hype, uint256 fee, uint256 creatorCut, string note);
    event Claimed(address indexed wallet, uint256 amount);
    event SettingsSet(uint16 feeBps, uint16 creatorShareBps);

    error InvalidConfig();
    error BadAmount();
    error NotACoin();
    error NoteTooLong();
    error Expired();
    error Slippage(uint256 out, uint256 minOut);
    error PartialFill();
    error Overpaid(uint256 paid, uint256 budget);
    error QuoteResult(uint256 out);
    error NotPoolManager();
    error NothingOwed();
    error TransferFailed();

    struct Job {
        address coin;
        uint256 amountIn;
        bool quoting;
    }

    constructor(
        address owner_,
        IPoolManager poolManager_,
        address payable feeVault_,
        IHooks hooks_,
        uint24 poolFee_,
        int24 tickSpacing_,
        uint16 feeBps_,
        uint16 creatorShareBps_
    ) Ownable(owner_) {
        if (address(poolManager_) == address(0) || feeVault_ == address(0) || tickSpacing_ <= 0) {
            revert InvalidConfig();
        }
        poolManager = poolManager_;
        feeVault = feeVault_;
        hooks = hooks_;
        poolFee = poolFee_;
        tickSpacing = tickSpacing_;
        _set(feeBps_, creatorShareBps_);
    }

    receive() external payable {
        if (msg.sender != address(poolManager)) revert TransferFailed();
    }

    // ------------------------------------------------------------------ burns

    /// @notice Buys `coin` with the HYPE sent (minus the fee) and burns every token bought.
    function buyAndBurn(address coin, uint256 minOut, uint256 deadline, string calldata note)
        external
        payable
        nonReentrant
        returns (uint256 tokens)
    {
        if (block.timestamp > deadline) revert Expired();
        if (msg.value == 0) revert BadAmount();
        if (bytes(note).length > MAX_NOTE) revert NoteTooLong();
        if (coin.code.length == 0) revert NotACoin();
        uint256 fee = (msg.value * feeBps) / BPS;
        uint256 amountIn = msg.value - fee;
        uint256 before = IERC20(coin).balanceOf(DEAD);
        (uint256 paid,) = _swap(Job({coin: coin, amountIn: amountIn, quoting: false}));
        if (paid != amountIn) revert PartialFill();
        tokens = IERC20(coin).balanceOf(DEAD) - before;
        if (tokens < minOut || tokens == 0) revert Slippage(tokens, minOut);
        uint256 cut = _takeFee(coin, fee);
        _record(coin, tokens, msg.value);
        emit Burned(coin, msg.sender, tokens, msg.value, fee, cut, note);
    }

    /// @notice Burns `amount` of `coin` you hold (approve first). What counts is what reaches the dead address.
    function burn(address coin, uint256 amount, string calldata note) external nonReentrant returns (uint256 tokens) {
        if (amount == 0) revert BadAmount();
        if (bytes(note).length > MAX_NOTE) revert NoteTooLong();
        if (coin.code.length == 0) revert NotACoin();
        uint256 before = IERC20(coin).balanceOf(DEAD);
        IERC20(coin).safeTransferFrom(msg.sender, DEAD, amount);
        tokens = IERC20(coin).balanceOf(DEAD) - before;
        if (tokens == 0) revert BadAmount();
        _record(coin, tokens, 0);
        emit Burned(coin, msg.sender, tokens, 0, 0, 0, note);
    }

    /// @notice Tokens the pool gives right now for `amountIn` HYPE (before Burnboard's fee). Always reverts with
    ///         QuoteResult(out); call it with eth_call.
    function quote(address coin, uint256 amountIn) external returns (uint256) {
        _swap(Job({coin: coin, amountIn: amountIn, quoting: true}));
        return 0; // unreachable
    }

    /// @notice Sends a creator their share of fees. Anyone may call it; it always pays that wallet.
    function claim(address wallet) external nonReentrant returns (uint256 amount) {
        amount = owed[wallet];
        if (amount == 0) revert NothingOwed();
        owed[wallet] = 0;
        _send(wallet, amount);
        emit Claimed(wallet, amount);
    }

    // ------------------------------------------------------------------ views

    function statsOf(address coin) external view returns (CoinStats memory) {
        return _stats[coin];
    }

    function statsMany(address[] calldata list) external view returns (CoinStats[] memory out) {
        out = new CoinStats[](list.length);
        for (uint256 i; i < list.length; ++i) {
            out[i] = _stats[list[i]];
        }
    }

    function coinsCount() external view returns (uint256) {
        return coins.length;
    }

    function coinsPage(uint256 start, uint256 limit) external view returns (address[] memory out) {
        uint256 n = coins.length;
        if (start >= n) return new address[](0);
        uint256 end = start + limit > n ? n : start + limit;
        out = new address[](end - start);
        for (uint256 i = start; i < end; ++i) {
            out[i - start] = coins[i];
        }
    }

    /// @notice Burners of `coin` from index `start` (in order of their first burn), with their totals. Sort them
    ///         off-chain for the leaderboard.
    function burnersPage(address coin, uint256 start, uint256 limit) external view returns (Entry[] memory out) {
        address[] storage list = _burners[coin];
        uint256 n = list.length;
        if (start >= n) return new Entry[](0);
        uint256 end = start + limit > n ? n : start + limit;
        out = new Entry[](end - start);
        for (uint256 i = start; i < end; ++i) {
            address w = list[i];
            out[i - start] = Entry({wallet: w, burned: burnedBy[coin][w], hypeSpent: hypeSpentBy[coin][w]});
        }
    }

    /// @notice Every coin `wallet` has burned.
    function coinsOf(address wallet) external view returns (address[] memory) {
        return _coinsOf[wallet];
    }

    function keyFor(address coin) public view returns (PoolKey memory) {
        return PoolKey({
            currency0: Currency.wrap(address(0)),
            currency1: Currency.wrap(coin),
            fee: poolFee,
            tickSpacing: tickSpacing,
            hooks: hooks
        });
    }

    function setSettings(uint16 feeBps_, uint16 creatorShareBps_) external onlyOwner {
        _set(feeBps_, creatorShareBps_);
    }

    // --------------------------------------------------------------- internal

    function _record(address coin, uint256 tokens, uint256 hype) private {
        CoinStats storage s = _stats[coin];
        if (s.burns == 0) coins.push(coin);
        if (burnedBy[coin][msg.sender] == 0 && hypeSpentBy[coin][msg.sender] == 0) {
            _burners[coin].push(msg.sender);
            _coinsOf[msg.sender].push(coin);
            s.burners += 1;
        }
        burnedBy[coin][msg.sender] += tokens;
        hypeSpentBy[coin][msg.sender] += hype;
        s.burned += tokens;
        s.hypeSpent += hype;
        s.burns += 1;
        s.lastBurnAt = uint64(block.timestamp);
        totalHypeSpent += hype;
        totalBurns += 1;
    }

    function _set(uint16 feeBps_, uint16 creatorShareBps_) private {
        if (feeBps_ > MAX_FEE_BPS || creatorShareBps_ > BPS) revert InvalidConfig();
        feeBps = feeBps_;
        creatorShareBps = creatorShareBps_;
        emit SettingsSet(feeBps_, creatorShareBps_);
    }

    function _takeFee(address coin, uint256 fee) private returns (uint256 cut) {
        if (fee == 0) return 0;
        address creator = _creatorOf(coin);
        if (creator != address(0)) {
            cut = (fee * creatorShareBps) / BPS;
            owed[creator] += cut;
            earned[creator] += cut;
        }
        if (fee - cut != 0) _send(feeVault, fee - cut);
    }

    function _swap(Job memory job) private returns (uint256 paid, uint256 out) {
        return abi.decode(poolManager.unlock(abi.encode(job)), (uint256, uint256));
    }

    /// @inheritdoc IUnlockCallback
    /// @dev Always a buy (HYPE is currency0); the tokens are taken straight to the dead address.
    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        Job memory j = abi.decode(data, (Job));
        PoolKey memory key = keyFor(j.coin);
        BalanceDelta delta = poolManager.swap(
            key,
            SwapParams({
                zeroForOne: true,
                amountSpecified: -SafeCast.toInt256(j.amountIn),
                sqrtPriceLimitX96: TickMath.MIN_SQRT_PRICE + 1
            }),
            ""
        );
        int128 inDelta = delta.amount0();
        int128 outDelta = delta.amount1();
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 paid = inDelta < 0 ? uint256(uint128(-inDelta)) : 0;
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 out = outDelta > 0 ? uint256(uint128(outDelta)) : 0;
        if (paid > j.amountIn) revert Overpaid(paid, j.amountIn);
        if (j.quoting) revert QuoteResult(out);
        if (paid != 0) poolManager.settle{value: paid}();
        if (out != 0) poolManager.take(key.currency1, DEAD, out);
        return abi.encode(paid, out);
    }

    function _creatorOf(address coin) private view returns (address) {
        try ICreatorToken(coin).creator() returns (address c) {
            return c;
        } catch {
            return address(0);
        }
    }

    function _send(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
