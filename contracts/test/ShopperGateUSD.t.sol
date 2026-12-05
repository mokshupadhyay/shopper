// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ShopperGateUSD} from "../ShopperGateUSD.sol";

interface Vm {
    function warp(uint256) external;
}

// Plain test functions, no forge-std: a failed require makes `forge test` report the test as failed.
contract ShopperGateUSDTest {
    ShopperGateUSD token;
    address constant ACCOUNT = address(0xA11CE);
    address constant PASSED = address(0xB0B);
    address constant FAILED = address(0xBAD);
    Vm constant vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);
    uint64 constant DAY = 1 days;

    function setUp() public {
        token = new ShopperGateUSD();
        token.mint(ACCOUNT, 1_000_000);
        vm.warp(1_000_000);
        token.setCleared(PASSED, uint64(block.timestamp) + DAY, bytes32(uint256(1)));
    }

    function test_mint_works_for_shopper_and_is_refused_for_others() public {
        require(token.balanceOf(ACCOUNT) == 1_000_000, "minted");
        try this.mintFrom(address(0xDEAD)) {
            revert("a stranger minted");
        } catch (bytes memory err) {
            require(bytes4(err) == ShopperGateUSD.NotShopper.selector, "wrong error");
        }
    }

    function test_a_cleared_recipient_is_paid() public {
        // The token reads msg.sender, so the transfer is made from this test contract after funding it.
        token.mint(address(this), 500);
        require(token.transfer(PASSED, 500), "transfer");
        require(token.balanceOf(PASSED) == 500, "received");
    }

    function test_a_recipient_that_is_not_cleared_is_refused() public {
        token.mint(address(this), 500);
        try token.transfer(FAILED, 500) {
            revert("paid an uncleared recipient");
        } catch (bytes memory err) {
            require(bytes4(err) == ShopperGateUSD.RecipientNotCleared.selector, "wrong error");
        }
        require(token.balanceOf(address(this)) == 500, "balance changed");
    }

    function test_taking_the_clearance_back_stops_payments() public {
        token.mint(address(this), 500);
        token.setCleared(PASSED, 0, bytes32(uint256(2)));
        try token.transfer(PASSED, 500) {
            revert("paid after the clearance was withdrawn");
        } catch (bytes memory err) {
            require(bytes4(err) == ShopperGateUSD.RecipientNotCleared.selector, "wrong error");
        }
    }

    function test_a_clearance_runs_out_after_its_time() public {
        token.mint(address(this), 500);
        vm.warp(block.timestamp + DAY - 1);
        require(token.isCleared(PASSED), "still cleared just before the end");
        vm.warp(block.timestamp + 2);
        require(!token.isCleared(PASSED), "cleared after the end");
        try token.transfer(PASSED, 500) {
            revert("paid after the clearance ran out");
        } catch (bytes memory err) {
            require(bytes4(err) == ShopperGateUSD.RecipientNotCleared.selector, "wrong error");
        }
    }

    function test_transferFrom_is_gated_too() public {
        token.mint(address(this), 500);
        token.approve(address(this), 500);
        try token.transferFrom(address(this), FAILED, 500) {
            revert("transferFrom paid an uncleared recipient");
        } catch (bytes memory err) {
            require(bytes4(err) == ShopperGateUSD.RecipientNotCleared.selector, "wrong error");
        }
    }

    function test_only_shopper_can_clear_a_seller() public {
        try this.clearFrom(address(0xDEAD)) {
            revert("a stranger cleared a seller");
        } catch (bytes memory err) {
            require(bytes4(err) == ShopperGateUSD.NotShopper.selector, "wrong error");
        }
    }

    // Helpers that call the token from another address through a tiny proxy contract.
    function mintFrom(address who) external {
        Caller c = new Caller(token);
        c.mint(who);
    }

    function clearFrom(address who) external {
        Caller c = new Caller(token);
        c.clear(who);
    }
}

contract Caller {
    ShopperGateUSD immutable token;

    constructor(ShopperGateUSD t) {
        token = t;
    }

    function mint(address to) external {
        token.mint(to, 1); // msg.sender is this contract, not Shopper
    }

    function clear(address seller) external {
        token.setCleared(seller, type(uint64).max, bytes32(0));
    }
}
