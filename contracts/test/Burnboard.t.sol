// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {PoolManager} from "@uniswap/v4-core/src/PoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {ModifyLiquidityParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolModifyLiquidityTest} from "@uniswap/v4-core/src/test/PoolModifyLiquidityTest.sol";
import {BurnFeeVault} from "../src/BurnFeeVault.sol";
import {Burnboard} from "../src/Burnboard.sol";

contract Coin is ERC20 {
    address public creator;

    constructor(address creator_) ERC20("Coin", "COIN") {
        creator = creator_;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract PlainCoin is ERC20 {
    constructor() ERC20("Plain", "PLN") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract BurnboardTest is Test {
    uint160 constant SQRT_PRICE_1_1 = 79228162514264337593543950336;
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;

    PoolManager manager;
    PoolModifyLiquidityTest lp;
    BurnFeeVault vault;
    Burnboard board;
    Coin coin;
    address dev = makeAddr("dev");
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    function setUp() public {
        manager = new PoolManager(address(this));
        lp = new PoolModifyLiquidityTest(manager);
        vault = new BurnFeeVault(address(this), makeAddr("treasury"));
        board = new Burnboard(address(this), manager, payable(address(vault)), IHooks(address(0)), 3000, 60, 100, 5000);
        coin = new Coin(dev);
        _pool(address(coin));
        vm.deal(alice, 100 ether);
        vm.deal(bob, 100 ether);
    }

    receive() external payable {}

    function _pool(address c) internal {
        PoolKey memory k = board.keyFor(c);
        manager.initialize(k, SQRT_PRICE_1_1);
        Coin(c).mint(address(this), 1e30);
        ERC20(c).approve(address(lp), type(uint256).max);
        vm.deal(address(this), address(this).balance + 1e22);
        lp.modifyLiquidity{value: 1e21}(
            k,
            ModifyLiquidityParams({tickLower: -887_220, tickUpper: 887_220, liquidityDelta: SafeCast.toInt256(1e21), salt: 0}),
            ""
        );
    }

    function _quote(address c, uint256 amountIn) internal returns (uint256 out) {
        (bool ok, bytes memory err) = address(board).call(abi.encodeCall(board.quote, (c, amountIn)));
        require(!ok);
        assembly {
            out := mload(add(err, 36))
        }
    }

    function test_buyAndBurn_sendsEveryTokenToDead_andCounts() public {
        uint256 q = _quote(address(coin), 0.99 ether);
        vm.prank(alice);
        uint256 got = board.buyAndBurn{value: 1 ether}(address(coin), q, block.timestamp, "gm");
        assertEq(got, q);
        assertEq(coin.balanceOf(DEAD), got);
        assertEq(coin.balanceOf(address(board)), 0);
        // 1% fee: half to the creator, half to the vault.
        assertEq(board.owed(dev), 0.005 ether);
        assertEq(address(vault).balance, 0.005 ether);
        assertEq(address(board).balance, 0.005 ether);
        Burnboard.CoinStats memory s = board.statsOf(address(coin));
        assertEq(s.burned, got);
        assertEq(s.hypeSpent, 1 ether);
        assertEq(s.burners, 1);
        assertEq(s.burns, 1);
        assertEq(board.burnedBy(address(coin), alice), got);
        assertEq(board.totalHypeSpent(), 1 ether);
    }

    function test_burnHeldTokens_andLeaderboard() public {
        vm.prank(alice);
        uint256 a = board.buyAndBurn{value: 2 ether}(address(coin), 0, block.timestamp, "");
        // Bob buys some normally, then burns them himself (free).
        coin.mint(bob, 500 ether);
        vm.startPrank(bob);
        coin.approve(address(board), type(uint256).max);
        board.burn(address(coin), 300 ether, "for the culture");
        board.burn(address(coin), 200 ether, "");
        vm.stopPrank();
        vm.prank(alice);
        board.buyAndBurn{value: 1 ether}(address(coin), 0, block.timestamp, "");
        Burnboard.Entry[] memory e = board.burnersPage(address(coin), 0, 10);
        assertEq(e.length, 2);
        assertEq(e[0].wallet, alice);
        assertGt(e[0].burned, a);
        assertEq(e[0].hypeSpent, 3 ether);
        assertEq(e[1].wallet, bob);
        assertEq(e[1].burned, 500 ether);
        assertEq(e[1].hypeSpent, 0);
        Burnboard.CoinStats memory s = board.statsOf(address(coin));
        assertEq(s.burners, 2);
        assertEq(s.burns, 4);
        assertEq(s.burned, coin.balanceOf(DEAD));
        assertEq(board.coinsOf(bob)[0], address(coin));
        assertEq(board.coinsCount(), 1);
        assertEq(board.burnersPage(address(coin), 5, 10).length, 0);
    }

    function test_slippageDeadlineAndValidation() public {
        uint256 q = _quote(address(coin), 0.99 ether);
        vm.prank(alice);
        vm.expectRevert();
        board.buyAndBurn{value: 1 ether}(address(coin), q + 1, block.timestamp, "");
        vm.prank(alice);
        vm.expectRevert(Burnboard.Expired.selector);
        board.buyAndBurn{value: 1 ether}(address(coin), 0, block.timestamp - 1, "");
        vm.prank(alice);
        vm.expectRevert(Burnboard.BadAmount.selector);
        board.buyAndBurn(address(coin), 0, block.timestamp, "");
        vm.prank(alice);
        vm.expectRevert(Burnboard.NoteTooLong.selector);
        board.buyAndBurn{value: 1 ether}(address(coin), 0, block.timestamp, "this note is far too long for the board: it goes on and on and on and on and on and on");
        vm.prank(alice);
        vm.expectRevert(Burnboard.NotACoin.selector);
        board.burn(makeAddr("eoa"), 1, "");
        vm.prank(alice);
        vm.expectRevert(Burnboard.BadAmount.selector);
        board.burn(address(coin), 0, "");
        vm.expectRevert(Burnboard.InvalidConfig.selector);
        board.setSettings(201, 5000);
        vm.prank(alice);
        vm.expectRevert();
        board.setSettings(0, 0);
        vm.prank(alice);
        vm.expectRevert(Burnboard.TransferFailed.selector);
        payable(address(board)).transfer(1);
    }

    function test_noCreator_feeAllToVault_andClaim() public {
        PlainCoin plain = new PlainCoin();
        _pool(address(plain));
        vm.prank(alice);
        board.buyAndBurn{value: 1 ether}(address(plain), 0, block.timestamp, "");
        assertEq(address(vault).balance, 0.01 ether);
        vm.prank(alice);
        board.buyAndBurn{value: 1 ether}(address(coin), 0, block.timestamp, "");
        vm.prank(bob);
        board.claim(dev);
        assertEq(dev.balance, 0.005 ether);
        assertEq(board.earned(dev), 0.005 ether);
        vm.expectRevert(Burnboard.NothingOwed.selector);
        board.claim(dev);
        board.setSettings(0, 0);
        vm.prank(alice);
        board.buyAndBurn{value: 1 ether}(address(coin), 0, block.timestamp, "fee off");
        assertEq(address(board).balance, 0);
    }

    /// HYPE adds up for any amount: spent = swapped + fee; nothing but creators' earnings stays in the contract.
    function testFuzz_hypeAddsUp(uint96 raw) public {
        uint256 v = bound(raw, 1e9, 50 ether);
        vm.deal(alice, v);
        vm.prank(alice);
        board.buyAndBurn{value: v}(address(coin), 0, block.timestamp, "");
        uint256 fee = (v * 100) / 10_000;
        assertEq(board.owed(dev) + address(vault).balance, fee);
        assertEq(address(board).balance, board.owed(dev));
        assertEq(coin.balanceOf(address(board)), 0);
        assertEq(board.statsOf(address(coin)).burned, coin.balanceOf(DEAD));
    }
}
