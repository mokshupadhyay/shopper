// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// Test token for Shopper's on-chain guard demo (Sepolia). It has no value.
///
/// A plain 6-decimal ERC-20 with one extra rule: tokens can only be sent to a payout address that
/// Shopper has cleared. Shopper clears a seller's address after the seller passes the retry test and
/// takes the clearance back when it fails. A clearance runs out on its own, like an ENS result name:
/// a test result is only a promise for a while. The Bloxchain governed Account decides who may move the
/// tokens and which token contract may be called; this token decides who may receive them, because
/// Bloxchain's whitelist checks the contract and the function, not the recipient.
contract ShopperGateUSD {
    string public constant name = "Shopper Gate USD";
    string public constant symbol = "sgUSD";
    uint8 public constant decimals = 6;

    /// The only address that can mint and clear sellers: Shopper's own key.
    address public immutable shopper;

    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    /// Until when (unix seconds) a payout address is cleared. 0 means never cleared or withdrawn.
    mapping(address => uint64) public clearedUntil;

    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    /// `ref` points at the test result (the hash of the seller url, the same one the HCS log carries).
    event SellerCleared(address indexed seller, uint64 until, bytes32 indexed ref);

    error NotShopper();
    error RecipientNotCleared(address recipient);
    error InsufficientBalance();
    error InsufficientAllowance();

    constructor() {
        shopper = msg.sender;
    }

    function mint(address to, uint256 value) external {
        if (msg.sender != shopper) revert NotShopper();
        totalSupply += value;
        balanceOf[to] += value;
        emit Transfer(address(0), to, value);
    }

    /// `until` in the past or 0 withdraws the clearance.
    function setCleared(address seller, uint64 until, bytes32 ref) external {
        if (msg.sender != shopper) revert NotShopper();
        clearedUntil[seller] = until;
        emit SellerCleared(seller, until, ref);
    }

    function isCleared(address seller) public view returns (bool) {
        return clearedUntil[seller] > block.timestamp;
    }

    function transfer(address to, uint256 value) external returns (bool) {
        _move(msg.sender, to, value);
        return true;
    }

    function approve(address spender, uint256 value) external returns (bool) {
        allowance[msg.sender][spender] = value;
        emit Approval(msg.sender, spender, value);
        return true;
    }

    function transferFrom(address from, address to, uint256 value) external returns (bool) {
        uint256 allowed = allowance[from][msg.sender];
        if (allowed < value) revert InsufficientAllowance();
        if (allowed != type(uint256).max) allowance[from][msg.sender] = allowed - value;
        _move(from, to, value);
        return true;
    }

    function _move(address from, address to, uint256 value) private {
        if (!isCleared(to)) revert RecipientNotCleared(to);
        if (balanceOf[from] < value) revert InsufficientBalance();
        unchecked {
            balanceOf[from] -= value;
        }
        balanceOf[to] += value;
        emit Transfer(from, to, value);
    }
}
