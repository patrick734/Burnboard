// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {BurnFeeVault} from "../src/BurnFeeVault.sol";
import {Burnboard} from "../src/Burnboard.sol";

/// Burns of a live Montra coin on a fork of Elysium. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract BurnboardFork -vv
contract BurnboardForkTest is Test {
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    address constant ROOM_CREATOR = 0xB08Abe37b9Dd68cc6916061f05b8e75C4c5B5f31;
    address constant DEAD = 0x000000000000000000000000000000000000dEaD;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function test_burnRoom() public {
        BurnFeeVault vault = new BurnFeeVault(address(this), address(this));
        Burnboard board = new Burnboard(
            address(this),
            IPoolManager(0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1),
            payable(address(vault)),
            IHooks(0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC),
            8388608,
            200,
            100,
            5000
        );
        address fan = makeAddr("fan");
        vm.deal(fan, 2 ether);
        uint256 deadBefore = IERC20(ROOM).balanceOf(DEAD);
        (bool ok, bytes memory err) = address(board).call(abi.encodeCall(board.quote, (ROOM, 0.99 ether)));
        assertFalse(ok);
        uint256 q;
        assembly {
            q := mload(add(err, 36))
        }
        vm.prank(fan);
        uint256 got = board.buyAndBurn{value: 1 ether}(ROOM, (q * 99) / 100, block.timestamp + 60, "burn it");
        emit log_named_decimal_uint("ROOM burned for 1 HYPE", got, 18);
        assertEq(got, q);
        assertEq(IERC20(ROOM).balanceOf(DEAD) - deadBefore, got);
        assertEq(board.owed(ROOM_CREATOR), 0.005 ether);
        // Burn held tokens too.
        deal(ROOM, fan, 1_000_000 ether);
        vm.startPrank(fan);
        IERC20(ROOM).approve(address(board), 1_000_000 ether);
        board.burn(ROOM, 1_000_000 ether, "");
        vm.stopPrank();
        assertEq(board.burnedBy(ROOM, fan), got + 1_000_000 ether);
        assertEq(IERC20(ROOM).balanceOf(DEAD) - deadBefore, got + 1_000_000 ether);
    }
}
