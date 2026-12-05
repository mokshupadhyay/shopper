// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// A second, ungated test token. The governed Account never whitelists it, so a payment in this token is
/// refused by the Account itself (TargetNotWhitelisted). It exists only to show that refusal.
contract ShopperTestUSD {
    string public constant name = "Shopper Test USD";
    string public constant symbol = "sUSD";
    uint8 public constant decimals = 6;
    address public immutable minter;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;

    event Transfer(address indexed from, address indexed to, uint256 value);

    error NotMinter();
    error InsufficientBalance();

    constructor() {
        minter = msg.sender;
    }

    function mint(address to, uint256 value) external {
        if (msg.sender != minter) revert NotMinter();
        totalSupply += value;
        balanceOf[to] += value;
        emit Transfer(address(0), to, value);
    }

    function transfer(address to, uint256 value) external returns (bool) {
        if (balanceOf[msg.sender] < value) revert InsufficientBalance();
        unchecked {
            balanceOf[msg.sender] -= value;
        }
        balanceOf[to] += value;
        emit Transfer(msg.sender, to, value);
        return true;
    }
}
